// Lógica de semanas (lunes a domingo) y estimación del mes.
// Pura: no toca la base ni el navegador.

const DIA = 86_400_000;

/** true si la fecha ISO (YYYY-MM-DD) es lunes. */
export function esLunes(iso: string): boolean {
  return new Date(`${iso}T00:00:00Z`).getUTCDay() === 1;
}

/** Mes (YYYY-MM) donde cae el jueves de la semana. Así una semana se asigna a un solo mes. */
export function mesDeSemana(lunes: string): string {
  const jueves = new Date(new Date(`${lunes}T00:00:00Z`).getTime() + 3 * DIA);
  return jueves.toISOString().slice(0, 7);
}

/** Texto corto del rango de la semana, por ejemplo "07/12 al 13/12". */
export function rangoSemana(lunes: string): string {
  const ini = new Date(`${lunes}T00:00:00Z`);
  const fin = new Date(ini.getTime() + 6 * DIA);
  const f = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return `${f(ini)} al ${f(fin)}`;
}

/** Mes actual en hora de Argentina (UTC-3). */
export function mesActualAR(ahora: Date = new Date()): string {
  return new Date(ahora.getTime() - 3 * 3_600_000).toISOString().slice(0, 7);
}

/** Cantidad de días del mes (YYYY-MM). */
export function diasDelMes(mes: string): number {
  const [anio, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(anio, m, 0)).getUTCDate();
}

export type SemanaMes = { lunes: string; total: number };

export type Estimacion = {
  mes: string;
  semanasCargadas: number;
  acumulado: number;
  metodo: "perfil" | "ritmo" | "sin-datos";
  estimado: number | null;
  mesesHistoricos: number;
  porcentajeHistorico: number | null;
};

/**
 * Estima el total del mes en curso.
 *
 * Método "perfil" (si hay al menos 2 meses cerrados con semanas completas):
 *   cada mes cerrado tiene una curva: qué % del total llevaba cada semana acumulada.
 *   Se promedia esa curva en la semana n (la última cargada del mes actual)
 *   y el estimado es acumulado / ese promedio.
 *
 * Método "ritmo" (fallback): acumulado / días cargados × días del mes.
 */
export function estimarMes(
  semanasPorMes: Map<string, SemanaMes[]>,
  mesActual: string
): Estimacion {
  const semanasActuales = [...(semanasPorMes.get(mesActual) ?? [])].sort((a, b) => a.lunes.localeCompare(b.lunes));
  const n = semanasActuales.length;
  const acumulado = semanasActuales.reduce((s, w) => s + w.total, 0);

  // Meses cerrados: anteriores al actual, con al menos 4 semanas y total > 0.
  const cerrados = [...semanasPorMes.entries()]
    .filter(([mes, semanas]) => mes < mesActual && semanas.length >= 4 && semanas.some((w) => w.total > 0))
    .map(([, semanas]) => [...semanas].sort((a, b) => a.lunes.localeCompare(b.lunes)));

  if (n === 0) {
    return { mes: mesActual, semanasCargadas: 0, acumulado: 0, metodo: "sin-datos", estimado: null, mesesHistoricos: cerrados.length, porcentajeHistorico: null };
  }

  // Porcentaje acumulado a la semana n, promediado sobre los meses cerrados que tienen al menos n semanas.
  const curvas = cerrados
    .filter((semanas) => semanas.length >= n)
    .map((semanas) => {
      const total = semanas.reduce((s, w) => s + w.total, 0);
      const hastaN = semanas.slice(0, n).reduce((s, w) => s + w.total, 0);
      return total > 0 ? hastaN / total : null;
    })
    .filter((x): x is number => x !== null);

  if (cerrados.length >= 2 && curvas.length >= 2) {
    const pct = curvas.reduce((s, x) => s + x, 0) / curvas.length;
    if (pct > 0) {
      return {
        mes: mesActual,
        semanasCargadas: n,
        acumulado,
        metodo: "perfil",
        estimado: acumulado / pct,
        mesesHistoricos: cerrados.length,
        porcentajeHistorico: pct * 100,
      };
    }
  }

  // Fallback: ritmo de las semanas cargadas, proyectado a los días del mes.
  const diasCargados = n * 7;
  return {
    mes: mesActual,
    semanasCargadas: n,
    acumulado,
    metodo: "ritmo",
    estimado: (acumulado / diasCargados) * diasDelMes(mesActual),
    mesesHistoricos: cerrados.length,
    porcentajeHistorico: null,
  };
}
