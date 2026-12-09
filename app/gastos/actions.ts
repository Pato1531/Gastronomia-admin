"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CATEGORIAS } from "@/lib/gastos";
import { parseDecimal } from "@/lib/numeros";
import { exigirGestion } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Vuelve a la lista del mismo mes, con el mensaje de error o de éxito. */
function volver(anio: string, mes: string, extra: string): never {
  const base = /^\d{4}$/.test(anio) && /^(1[0-2]|[1-9])$/.test(mes) ? `anio=${anio}&mes=${mes}&` : "";
  redirect(`/gastos?${base}${extra}`);
}

type DatosGasto = {
  fecha: string;
  concepto: string;
  categoria: string;
  monto: number;
  marcaId: string | null;
  notas: string | null;
};

/** Valida los campos del formulario de gasto (alta y edición). */
function leerDatosGasto(formData: FormData, fallo: (m: string) => never): DatosGasto {
  const fecha = String(formData.get("fecha") ?? "");
  if (!FECHA.test(fecha)) fallo("La fecha no es válida.");

  const concepto = String(formData.get("concepto") ?? "").trim();
  if (!concepto || concepto.length > 120) fallo("Ingresá el concepto (hasta 120 caracteres).");

  const categoria = String(formData.get("categoria") ?? "");
  if (!(CATEGORIAS as readonly string[]).includes(categoria)) fallo("Elegí una categoría.");

  const monto = parseDecimal(formData.get("monto"), { min: 0.01, max: 1_000_000_000 });
  if (monto === null) fallo("El monto no es válido.");

  // Sin marca = gasto compartido. No se reparte entre marcas.
  const marcaRaw = String(formData.get("marca") ?? "");
  const marcaId = UUID.test(marcaRaw) ? marcaRaw : null;

  const notas = String(formData.get("notas") ?? "").trim().slice(0, 500) || null;

  return { fecha, concepto, categoria, monto, marcaId, notas };
}

export async function crearGasto(formData: FormData) {
  await exigirGestion();

  const anio = String(formData.get("anio") ?? "");
  const mes = String(formData.get("mes") ?? "");
  const datos = leerDatosGasto(formData, (m) => volver(anio, mes, `error=${encodeURIComponent(m)}`));

  const supabase = await createClient();
  const { error } = await supabase.from("gastos").insert({
    fecha: datos.fecha,
    concepto: datos.concepto,
    categoria: datos.categoria,
    monto: datos.monto,
    marca_id: datos.marcaId,
    notas: datos.notas,
  });
  if (error) volver(anio, mes, `error=${encodeURIComponent("No se pudo guardar el gasto.")}`);

  revalidatePath("/gastos");
  revalidatePath("/resultado");
  revalidatePath("/caja");
  volver(anio, mes, "ok=1");
}

/** Edita un gasto. Si la fecha queda en otro mes, vuelve a ese mes. No toca si ya estaba marcado como pagado. */
export async function actualizarGasto(formData: FormData) {
  await exigirGestion();

  const anio = String(formData.get("anio") ?? "");
  const mes = String(formData.get("mes") ?? "");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) volver(anio, mes, `error=${encodeURIComponent("Gasto no válido.")}`);

  const datos = leerDatosGasto(formData, (m) => volver(anio, mes, `error=${encodeURIComponent(m)}`));

  const supabase = await createClient();
  const { error } = await supabase
    .from("gastos")
    .update({
      fecha: datos.fecha,
      concepto: datos.concepto,
      categoria: datos.categoria,
      monto: datos.monto,
      marca_id: datos.marcaId,
      notas: datos.notas,
    })
    .eq("id", id);
  if (error) volver(anio, mes, `error=${encodeURIComponent("No se pudo guardar el cambio.")}`);

  revalidatePath("/gastos");
  revalidatePath("/resultado");
  revalidatePath("/caja");
  const [y, m] = datos.fecha.split("-");
  volver(String(Number(y)), String(Number(m)), "ok=3");
}

export async function borrarGasto(formData: FormData) {
  await exigirGestion();

  const anio = String(formData.get("anio") ?? "");
  const mes = String(formData.get("mes") ?? "");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) volver(anio, mes, `error=${encodeURIComponent("Gasto no válido.")}`);

  const supabase = await createClient();
  const { error } = await supabase.from("gastos").delete().eq("id", id);
  if (error) volver(anio, mes, `error=${encodeURIComponent("No se pudo borrar el gasto.")}`);

  revalidatePath("/gastos");
  revalidatePath("/resultado");
  volver(anio, mes, "ok=2");
}

function hoyBAGasto(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

/** Marca un gasto como pagado (la fecha es hoy). Caja lo resta del saldo de hoy. */
export async function marcarGastoPagado(formData: FormData) {
  await exigirGestion();
  const anio = String(formData.get("anio") ?? "");
  const mes = String(formData.get("mes") ?? "");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) volver(anio, mes, `error=${encodeURIComponent("Gasto no válido.")}`);

  const supabase = await createClient();
  const { error } = await supabase.from("gastos").update({ pagado_fecha: hoyBAGasto(), pagado_at: new Date().toISOString() }).eq("id", id);
  if (error) volver(anio, mes, `error=${encodeURIComponent("No se pudo marcar el gasto como pagado.")}`);

  revalidatePath("/gastos");
  revalidatePath("/caja");
  volver(anio, mes, "ok=4");
}

/** Quita la marca de pagado de un gasto. */
export async function desmarcarGastoPagado(formData: FormData) {
  await exigirGestion();
  const anio = String(formData.get("anio") ?? "");
  const mes = String(formData.get("mes") ?? "");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) volver(anio, mes, `error=${encodeURIComponent("Gasto no válido.")}`);

  const supabase = await createClient();
  const { error } = await supabase.from("gastos").update({ pagado_fecha: null, pagado_at: null }).eq("id", id);
  if (error) volver(anio, mes, `error=${encodeURIComponent("No se pudo quitar la marca de pagado.")}`);

  revalidatePath("/gastos");
  revalidatePath("/caja");
  volver(anio, mes, "ok=4");
}
