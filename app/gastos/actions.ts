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

export async function crearGasto(formData: FormData) {
  await exigirGestion();

  const anio = String(formData.get("anio") ?? "");
  const mes = String(formData.get("mes") ?? "");
  const fallo = (m: string) => volver(anio, mes, `error=${encodeURIComponent(m)}`);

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

  const supabase = await createClient();
  const { error } = await supabase
    .from("gastos")
    .insert({ fecha, concepto, categoria, monto, marca_id: marcaId, notas });
  if (error) fallo("No se pudo guardar el gasto.");

  revalidatePath("/gastos");
  revalidatePath("/resultado");
  volver(anio, mes, "ok=1");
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
  const { error } = await supabase.from("gastos").update({ pagado_fecha: hoyBAGasto() }).eq("id", id);
  if (error) volver(anio, mes, `error=${encodeURIComponent("No se pudo marcar el gasto como pagado.")}`);

  revalidatePath("/gastos");
  revalidatePath("/caja");
  volver(anio, mes, "ok=2");
}

/** Quita la marca de pagado de un gasto. */
export async function desmarcarGastoPagado(formData: FormData) {
  await exigirGestion();
  const anio = String(formData.get("anio") ?? "");
  const mes = String(formData.get("mes") ?? "");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) volver(anio, mes, `error=${encodeURIComponent("Gasto no válido.")}`);

  const supabase = await createClient();
  const { error } = await supabase.from("gastos").update({ pagado_fecha: null }).eq("id", id);
  if (error) volver(anio, mes, `error=${encodeURIComponent("No se pudo quitar la marca de pagado.")}`);

  revalidatePath("/gastos");
  revalidatePath("/caja");
  volver(anio, mes, "ok=2");
}
