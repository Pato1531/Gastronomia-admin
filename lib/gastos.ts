// Categorías de gasto y rangos de mes compartidos por Gastos y Resultado.

export const CATEGORIAS = [
  "Sueldos y cargas sociales",
  "Alquiler",
  "Servicios (luz, gas, agua, internet)",
  "Packaging y descartables",
  "Mantenimiento y reparaciones",
  "Marketing y publicidad",
  "Impuestos y tasas",
  "Otros",
] as const;

export const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
] as const;

/** Primer día del mes y primer día del mes siguiente (para filtrar con gte y lt). */
export function rangoMes(anio: number, mes: number): { desde: string; hasta: string } {
  const m = String(mes).padStart(2, "0");
  const desde = `${anio}-${m}-01`;
  const hasta = mes === 12 ? `${anio + 1}-01-01` : `${anio}-${String(mes + 1).padStart(2, "0")}-01`;
  return { desde, hasta };
}

/** Mes y año actuales en Buenos Aires. */
export function mesActualBA(): { anio: number; mes: number } {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
  return { anio: Number(hoy.slice(0, 4)), mes: Number(hoy.slice(5, 7)) };
}
