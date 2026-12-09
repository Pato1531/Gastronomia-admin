"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirGestion } from "@/lib/perfil";
import { parseDecimal } from "@/lib/numeros";
import { esLunes } from "@/lib/semanas";
import { createClient } from "@/lib/supabase/server";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function volver(mensaje: string, tipo: string): never {
  redirect(`/cobros?tipo=${tipo}&error=${encodeURIComponent(mensaje)}`);
}

// Campo del formulario -> plataforma y segmento.
const CAMPOS = [
  { campo: "pedidosya_panino", canal: "pedidosya", segmento: "panino" },
  { campo: "pedidosya_resto", canal: "pedidosya", segmento: "resto" },
  { campo: "rappi_panino", canal: "rappi", segmento: "panino" },
  { campo: "rappi_resto", canal: "rappi", segmento: "resto" },
] as const;

/**
 * Carga o edita una semana.
 * - Alta (modo "nueva"): un campo vacío no toca lo que ya estaba cargado.
 * - Edición (modo "editar"): el formulario reemplaza la semana. Un campo vacío queda en cero,
 *   y si cambió el lunes, la semana original se borra después de guardar la nueva.
 */
export async function guardarSemana(formData: FormData) {
  await exigirGestion();

  const tipo = String(formData.get("tipo") ?? "");
  const semana = String(formData.get("semana") ?? "");
  const editando = formData.get("modo") === "editar";
  const original = String(formData.get("semana_original") ?? "");

  if (!["cobro", "venta"].includes(tipo)) volver("Elegí si es cobro o venta.", "cobro");
  if (!FECHA.test(semana) || !esLunes(semana)) volver("La fecha tiene que ser un lunes.", tipo);
  if (editando && (!FECHA.test(original) || !esLunes(original))) volver("Semana original no válida.", tipo);

  const supabase = await createClient();
  const { data: canalesData, error: errorCanales } = await supabase
    .from("canales")
    .select("id, codigo")
    .in("codigo", ["pedidosya", "rappi"]);
  if (errorCanales) volver("No se pudieron leer las plataformas.", tipo);

  const idDe = new Map(((canalesData ?? []) as Array<{ id: string; codigo: string }>).map((c) => [c.codigo, c.id]));

  const filas: Array<{ tipo: string; semana_inicio: string; canal_id: string; segmento: string; monto: number }> = [];
  const presentes = new Set<string>();
  for (const { campo, canal, segmento } of CAMPOS) {
    const raw = formData.get(campo);
    if (String(raw ?? "").trim() === "") continue; // campo vacío: no se toca (alta) o queda en cero (edición)
    const monto = parseDecimal(raw, { min: 0, max: 1_000_000_000 });
    if (monto === null) volver(`Monto no válido en ${campo.replace("_", " ")}.`, tipo);
    const canalId = idDe.get(canal);
    if (!canalId) volver(`Falta el canal ${canal} en Canales.`, tipo);
    filas.push({ tipo, semana_inicio: semana, canal_id: canalId, segmento, monto });
    presentes.add(`${canalId}|${segmento}`);
  }

  if (filas.length === 0 && !editando) volver("Cargá al menos un monto.", tipo);

  if (editando && original !== semana) {
    // No pisamos otra semana que ya tenga datos al mover el lunes.
    const { data: destino, error: errorDestino } = await supabase
      .from("semanas_plataforma")
      .select("id")
      .eq("tipo", tipo)
      .eq("semana_inicio", semana)
      .limit(1);
    if (errorDestino) volver("No se pudo verificar la semana destino.", tipo);
    if ((destino ?? []).length > 0) volver("Ya hay una semana cargada con ese lunes.", tipo);
  }

  if (filas.length > 0) {
    const { error } = await supabase
      .from("semanas_plataforma")
      .upsert(filas, { onConflict: "tipo,semana_inicio,canal_id,segmento" });
    if (error) volver("No se pudo guardar la semana.", tipo);
  }

  if (editando) {
    // Borra los montos que el formulario dejó vacíos (quedan en cero).
    const { data: existentes, error: errorExistentes } = await supabase
      .from("semanas_plataforma")
      .select("id, canal_id, segmento")
      .eq("tipo", tipo)
      .eq("semana_inicio", semana);
    if (errorExistentes) volver("No se pudo leer la semana.", tipo);
    const aBorrar = ((existentes ?? []) as Array<{ id: string; canal_id: string; segmento: string }>)
      .filter((e) => !presentes.has(`${e.canal_id}|${e.segmento}`))
      .map((e) => e.id);
    if (aBorrar.length > 0) {
      const { error } = await supabase.from("semanas_plataforma").delete().in("id", aBorrar);
      if (error) volver("No se pudieron quitar los montos vacíos.", tipo);
    }

    // Si se cambió el lunes, la semana original se borra ahora que la nueva está guardada.
    if (original !== semana) {
      const { error } = await supabase
        .from("semanas_plataforma")
        .delete()
        .eq("tipo", tipo)
        .eq("semana_inicio", original);
      if (error) volver("La semana se guardó con el lunes nuevo, pero no se pudo quitar la anterior.", tipo);
    }
  }

  revalidatePath("/cobros");
  redirect(editando ? `/cobros?tipo=${tipo}&ok=editada` : `/cobros?tipo=${tipo}&ok=${filas.length}`);
}

/** Borra una semana completa (todas sus plataformas y segmentos) de cobros o ventas. */
export async function eliminarSemana(formData: FormData) {
  await exigirGestion();

  const tipo = String(formData.get("tipo") ?? "");
  const semana = String(formData.get("semana") ?? "");

  if (!["cobro", "venta"].includes(tipo)) volver("Elegí si es cobro o venta.", "cobro");
  if (!FECHA.test(semana)) volver("Semana no válida.", tipo);

  const supabase = await createClient();
  const { error } = await supabase
    .from("semanas_plataforma")
    .delete()
    .eq("tipo", tipo)
    .eq("semana_inicio", semana);
  if (error) volver("No se pudo eliminar la semana.", tipo);

  revalidatePath("/cobros");
  redirect(`/cobros?tipo=${tipo}&ok=eliminada`);
}

const PLATAFORMAS = ["pedidosya", "rappi"];

function hoyBA(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

/**
 * Marca como recibido el cobro de una plataforma de una semana de venta.
 * Guarda el monto cargado en ese momento y la fecha en que llegó la plata.
 */
export async function marcarCobroRecibido(formData: FormData) {
  await exigirGestion();

  const semana = String(formData.get("semana") ?? "");
  const plataforma = String(formData.get("plataforma") ?? "");
  if (!FECHA.test(semana) || !esLunes(semana)) volver("Semana no válida.", "cobro");
  if (!PLATAFORMAS.includes(plataforma)) volver("Plataforma no válida.", "cobro");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("semanas_plataforma")
    .select("monto, canales!inner(codigo)")
    .eq("tipo", "cobro")
    .eq("semana_inicio", semana)
    .eq("canales.codigo", plataforma);
  if (error) volver("No se pudo leer la semana.", "cobro");

  const total = (data ?? []).reduce((s, r) => s + Number((r as { monto: number | string }).monto), 0);
  if (total <= 0) volver("Esa plataforma no tiene cobro cargado en esa semana.", "cobro");

  const { error: errorGuardar } = await supabase
    .from("cobros_recibidos")
    .upsert(
      { semana_inicio: semana, plataforma, fecha: hoyBA(), recibido_at: new Date().toISOString(), monto: total },
      { onConflict: "semana_inicio,plataforma" },
    );
  if (errorGuardar) volver("No se pudo marcar el cobro como recibido.", "cobro");

  revalidatePath("/cobros");
  revalidatePath("/caja");
  redirect("/cobros?tipo=cobro");
}

/** Quita la marca de recibido de un cobro de plataforma. */
export async function desmarcarCobroRecibido(formData: FormData) {
  await exigirGestion();

  const semana = String(formData.get("semana") ?? "");
  const plataforma = String(formData.get("plataforma") ?? "");
  if (!FECHA.test(semana)) volver("Semana no válida.", "cobro");
  if (!PLATAFORMAS.includes(plataforma)) volver("Plataforma no válida.", "cobro");

  const supabase = await createClient();
  const { error } = await supabase
    .from("cobros_recibidos")
    .delete()
    .eq("semana_inicio", semana)
    .eq("plataforma", plataforma);
  if (error) volver("No se pudo quitar la marca de recibido.", "cobro");

  revalidatePath("/cobros");
  revalidatePath("/caja");
  redirect("/cobros?tipo=cobro");
}
