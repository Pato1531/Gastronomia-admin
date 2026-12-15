"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirGestion } from "@/lib/perfil";
import { leerCsv, normalizarNombre } from "@/lib/csv";
import { parseDecimal } from "@/lib/numeros";
import { createClient } from "@/lib/supabase/server";

const MAX_LINEAS = 500;
const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function volver(mensaje: string): never {
  redirect(`/ventas/importar?error=${encodeURIComponent(mensaje)}`);
}

/** Acepta "2026-03", "03/2026" o "marzo 2026". Devuelve YYYY-MM-01 o null. */
function leerMes(raw: string): string | null {
  const texto = normalizarNombre(raw);
  let m = texto.match(/^(\d{4})-(\d{1,2})$/);
  if (m) return fechaMes(Number(m[1]), Number(m[2]));
  m = texto.match(/^(\d{1,2})\/(\d{4})$/);
  if (m) return fechaMes(Number(m[2]), Number(m[1]));
  m = texto.match(/^([a-z]+) (\d{4})$/);
  if (m) {
    const indice = MESES.indexOf(m[1]);
    if (indice >= 0) return fechaMes(Number(m[2]), indice + 1);
  }
  return null;
}

function fechaMes(anio: number, mes: number): string | null {
  if (mes < 1 || mes > 12 || anio < 2000 || anio > 2100) return null;
  return `${anio}-${String(mes).padStart(2, "0")}-01`;
}

function columna(encabezados: string[], patrones: RegExp): number {
  return encabezados.findIndex((h) => patrones.test(normalizarNombre(h)));
}

export async function importarVentas(formData: FormData) {
  await exigirGestion();

  const texto = String(formData.get("texto") ?? "").trim();
  if (!texto) volver("Pegá la tabla con encabezado: Mes, Marca, Canal, Monto.");

  const { encabezados, filas } = leerCsv(texto);
  const iMes = columna(encabezados, /^mes|periodo/);
  const iMarca = columna(encabezados, /^marca|empresa/);
  const iCanal = columna(encabezados, /^canal/);
  const iMonto = columna(encabezados, /monto|total|venta|facturad/);
  if (iMes < 0 || iMarca < 0 || iCanal < 0 || iMonto < 0) {
    volver("No reconozco las columnas. El encabezado tiene que tener Mes, Marca, Canal y Monto.");
  }
  if (filas.length === 0) volver("No hay filas debajo del encabezado.");
  if (filas.length > MAX_LINEAS) volver(`Máximo ${MAX_LINEAS} filas por importación.`);

  const supabase = await createClient();
  const [{ data: marcasData }, { data: canalesData }] = await Promise.all([
    supabase.from("marcas").select("id, nombre"),
    supabase.from("canales").select("id, codigo, nombre"),
  ]);
  const marcas = new Map(
    ((marcasData ?? []) as Array<{ id: string; nombre: string }>).map((m) => [normalizarNombre(m.nombre), m.id])
  );
  const canales = new Map<string, string>();
  for (const c of (canalesData ?? []) as Array<{ id: string; codigo: string; nombre: string }>) {
    canales.set(normalizarNombre(c.codigo), c.id);
    canales.set(normalizarNombre(c.nombre), c.id);
  }

  // Se valida todo antes de guardar: si una línea falla, no se guarda nada.
  const errores: string[] = [];
  const items: Array<{ marca_id: string; canal_id: string; periodo: string; monto: number }> = [];
  const vistos = new Set<string>();

  filas.forEach((fila, n) => {
    const linea = n + 2; // +1 por el encabezado, +1 porque la numeración empieza en 1
    // Fila sin monto = sin venta: se saltea, así la planilla puede traer todas las combinaciones.
    if (!(fila[iMonto] ?? "").trim()) return;
    const mes = leerMes(fila[iMes] ?? "");
    const marcaId = marcas.get(normalizarNombre(fila[iMarca] ?? ""));
    const canalId = canales.get(normalizarNombre(fila[iCanal] ?? ""));
    const monto = parseDecimal((fila[iMonto] ?? "").replace(/\$/g, ""), { max: 1_000_000_000 });

    if (!mes) return errores.push(`Línea ${linea}: mes no reconocido ("${fila[iMes] ?? ""}").`);
    if (!marcaId) return errores.push(`Línea ${linea}: marca no existe ("${fila[iMarca] ?? ""}").`);
    if (!canalId) return errores.push(`Línea ${linea}: canal no existe ("${fila[iCanal] ?? ""}").`);
    if (monto === null) return errores.push(`Línea ${linea}: monto no válido ("${fila[iMonto] ?? ""}").`);

    const clave = `${marcaId}|${canalId}|${mes}`;
    if (vistos.has(clave)) return errores.push(`Línea ${linea}: repetida para ese mes, marca y canal.`);
    vistos.add(clave);

    items.push({ marca_id: marcaId, canal_id: canalId, periodo: mes, monto });
  });

  if (items.length === 0) volver("No hay filas con monto para importar.");

  if (errores.length > 0) {
    volver(`No se guardó nada. ${errores.slice(0, 5).join(" ")}${errores.length > 5 ? ` Y ${errores.length - 5} más.` : ""}`);
  }

  const { error } = await supabase.rpc("importar_ventas_mensuales", { p_items: items });
  if (error) volver("No se pudieron guardar las ventas.");

  revalidatePath("/ventas");
  revalidatePath("/metricas");
  redirect(`/ventas?ok=${items.length}`);
}
