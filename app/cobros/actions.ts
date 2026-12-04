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

export async function guardarSemana(formData: FormData) {
  await exigirGestion();

  const tipo = String(formData.get("tipo") ?? "");
  const semana = String(formData.get("semana") ?? "");

  if (!["cobro", "venta"].includes(tipo)) volver("Elegí si es cobro o venta.", "cobro");
  if (!FECHA.test(semana) || !esLunes(semana)) volver("La fecha tiene que ser un lunes.", tipo);

  const supabase = await createClient();
  const { data: canalesData, error: errorCanales } = await supabase
    .from("canales")
    .select("id, codigo")
    .in("codigo", ["pedidosya", "rappi"]);
  if (errorCanales) volver("No se pudieron leer las plataformas.", tipo);

  const idDe = new Map(((canalesData ?? []) as Array<{ id: string; codigo: string }>).map((c) => [c.codigo, c.id]));

  const filas: Array<{ tipo: string; semana_inicio: string; canal_id: string; segmento: string; monto: number }> = [];
  for (const { campo, canal, segmento } of CAMPOS) {
    const raw = formData.get(campo);
    if (String(raw ?? "").trim() === "") continue; // campo vacío: no se toca
    const monto = parseDecimal(raw, { min: 0, max: 1_000_000_000 });
    if (monto === null) volver(`Monto no válido en ${campo.replace("_", " ")}.`, tipo);
    const canalId = idDe.get(canal);
    if (!canalId) volver(`Falta el canal ${canal} en Canales.`, tipo);
    filas.push({ tipo, semana_inicio: semana, canal_id: canalId, segmento, monto });
  }

  if (filas.length === 0) volver("Cargá al menos un monto.", tipo);

  const { error } = await supabase
    .from("semanas_plataforma")
    .upsert(filas, { onConflict: "tipo,semana_inicio,canal_id,segmento" });
  if (error) volver("No se pudo guardar la semana.", tipo);

  revalidatePath("/cobros");
  redirect(`/cobros?tipo=${tipo}&ok=${filas.length}`);
}
