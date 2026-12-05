// Caja proyectada por semana (lunes a domingo). Función pura: no toca la base.
//
// Supuestos (se muestran en la pantalla):
//  · Punto de partida: el saldo más reciente de cada banco.
//  · Solo cuentan movimientos con fecha desde hoy en adelante. Lo anterior se asume ya reflejado en el saldo.
//  · Cobros de plataformas: si la semana ya tiene cobro cargado, se usa ese. Si no, se estima con el promedio
//    de las últimas 4 semanas cargadas. Se asume que el cobro entra en la misma semana.
//  · Cheques: entran o salen en la semana de su fecha de pago. Se excluyen rechazados y anulados.
//  · Gastos: salen en la semana de su fecha. Los gastos que no se cargan por adelantado no aparecen.
//  · Compras pagadas en efectivo o transferencia NO están incluidas: no hay fecha de pago registrada.

export type SaldoBanco = { banco: string; fecha: string; monto: number };
export type CobroSemana = { semana: string; monto: number };
export type ChequeCaja = { fecha_pago: string; monto: number; tipo: "pago" | "cobro" };
export type GastoCaja = { fecha: string; monto: number };

export type FilaSemana = {
  semana: string;
  cobros: number;
  cobrosEstimados: boolean;
  chequesCobro: number;
  chequesPago: number;
  gastos: number;
  saldoInicial: number;
  saldoFinal: number;
};

export type Proyeccion = {
  saldoInicial: number;
  filas: FilaSemana[];
  minimo: { semana: string; saldo: number } | null;
  primerNegativo: string | null;
};

export function lunesDe(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const offset = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - offset);
  return d.toISOString().slice(0, 10);
}

export function sumarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Saldo más reciente de cada banco, sumado. */
export function saldoDeHoy(saldos: SaldoBanco[]): number {
  const ultimo = new Map<string, SaldoBanco>();
  for (const s of saldos) {
    const previo = ultimo.get(s.banco);
    if (!previo || s.fecha > previo.fecha) ultimo.set(s.banco, s);
  }
  return [...ultimo.values()].reduce((acc, s) => acc + Number(s.monto), 0);
}

export function proyectar(args: {
  hoy: string;
  semanas: number;
  saldos: SaldoBanco[];
  cobros: CobroSemana[];
  cheques: ChequeCaja[];
  gastos: GastoCaja[];
}): Proyeccion {
  const { hoy, semanas, saldos, cobros, cheques, gastos } = args;
  const inicioActual = lunesDe(hoy);

  // Cobros cargados por semana (ya sumados entre plataformas y segmentos).
  const cobrosPorSemana = new Map<string, number>();
  for (const c of cobros) {
    cobrosPorSemana.set(c.semana, (cobrosPorSemana.get(c.semana) ?? 0) + Number(c.monto));
  }
  // Promedio de las últimas 4 semanas cargadas, anteriores a la actual.
  const pasadas = [...cobrosPorSemana.entries()]
    .filter(([semana]) => semana < inicioActual)
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, 4);
  const promedioCobros = pasadas.length > 0
    ? pasadas.reduce((s, [, m]) => s + m, 0) / pasadas.length
    : 0;

  let saldo = saldoDeHoy(saldos);
  const saldoInicial = saldo;
  const filas: FilaSemana[] = [];
  let minimo: Proyeccion["minimo"] = null;
  let primerNegativo: string | null = null;

  for (let i = 0; i < semanas; i++) {
    const semana = sumarDias(inicioActual, i * 7);
    const fin = sumarDias(semana, 6);
    const enSemana = (f: string) => f >= hoy && f >= semana && f <= fin;

    const cargado = cobrosPorSemana.get(semana);
    const cobrosSemana = cargado ?? promedioCobros;

    const chequesCobro = cheques
      .filter((c) => c.tipo === "cobro" && enSemana(c.fecha_pago))
      .reduce((s, c) => s + Number(c.monto), 0);
    const chequesPago = cheques
      .filter((c) => c.tipo === "pago" && enSemana(c.fecha_pago))
      .reduce((s, c) => s + Number(c.monto), 0);
    const gastosSemana = gastos
      .filter((g) => enSemana(g.fecha))
      .reduce((s, g) => s + Number(g.monto), 0);

    const saldoInicialSemana = saldo;
    saldo = saldo + cobrosSemana + chequesCobro - chequesPago - gastosSemana;

    if (saldo < 0 && primerNegativo === null) primerNegativo = semana;
    if (minimo === null || saldo < minimo.saldo) minimo = { semana, saldo };

    filas.push({
      semana,
      cobros: cobrosSemana,
      cobrosEstimados: cargado === undefined,
      chequesCobro,
      chequesPago,
      gastos: gastosSemana,
      saldoInicial: saldoInicialSemana,
      saldoFinal: saldo,
    });
  }

  return { saldoInicial, filas, minimo, primerNegativo };
}
