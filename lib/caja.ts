// Caja proyectada por semana (lunes a domingo). Función pura: no toca la base.
//
// Supuestos (se muestran en la pantalla):
//  · Punto de partida: el saldo más reciente de cada banco.
//  · Solo cuentan movimientos con fecha desde hoy en adelante. Lo anterior se asume ya reflejado en el saldo.
//  · Cobros de plataformas: si la semana ya tiene cobro cargado, se usa ese. Si no, se estima con el promedio
//    de las últimas 4 semanas cargadas. Se asume que el cobro entra en la misma semana.
//  · Cheques: entran o salen en la semana de su fecha de pago. Se excluyen rechazados y anulados.
//  · Gastos: salen en la semana de su fecha. Los gastos que no se cargan por adelantado no aparecen.
//  · Compras pendientes (estado pendiente o parcial): salen en la semana de su vencimiento (fecha + plazo del
//    proveedor), solo si la forma de pago es cuenta corriente, contado o transferencia. ECHEQ no se cuenta acá.
//    Estado "parcial" se toma por el total: no hay monto pagado registrado.
//  · Vencidas sin pagar: se asumen pagadas en la primera semana. Si ya están pagadas, marcarlas como pagadas.

export type SaldoBanco = { banco: string; fecha: string; monto: number };
export type CobroSemana = { semana: string; monto: number };
export type ChequeCaja = { fecha_pago: string; monto: number; tipo: "pago" | "cobro" };
export type GastoCaja = { fecha: string; monto: number };
export type CompraCaja = {
  fecha: string;
  total: number;
  forma_pago: string | null;
  plazo_dias: number | null;
};

export type FilaSemana = {
  semana: string;
  cobros: number;
  cobrosEstimados: boolean;
  chequesCobro: number;
  chequesPago: number;
  gastos: number;
  proveedores: number;
  saldoInicial: number;
  saldoFinal: number;
};

export type Proyeccion = {
  saldoInicial: number;
  filas: FilaSemana[];
  minimo: { semana: string; saldo: number } | null;
  primerNegativo: string | null;
  /** Compras con vencimiento ya pasado y sin pagar. Se asume que salen en la primera semana. */
  atrasadas: number;
  /** Compras pendientes de un proveedor sin plazo cargado. No entran en la proyección. */
  sinPlazo: number;
};

// Formas de pago que salen de caja. ECHEQ no: ya viene en la tabla de cheques.
const FORMAS_DE_CAJA = ["cuenta_corriente", "contado", "transferencia"];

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
  compras: CompraCaja[];
}): Proyeccion {
  const { hoy, semanas, saldos, cobros, cheques, gastos, compras } = args;
  const inicioActual = lunesDe(hoy);

  // Compras pendientes: cada una sale en la semana de su vencimiento (fecha + plazo).
  const proveedoresPorSemana = new Map<string, number>();
  let atrasadas = 0;
  let sinPlazo = 0;
  for (const c of compras) {
    if (!c.forma_pago || !FORMAS_DE_CAJA.includes(c.forma_pago)) continue;
    if (c.plazo_dias === null) {
      sinPlazo++;
      continue;
    }
    const vencimiento = sumarDias(c.fecha, Number(c.plazo_dias));
    if (vencimiento < hoy) {
      atrasadas += Number(c.total);
      continue;
    }
    const semanaVenc = lunesDe(vencimiento);
    proveedoresPorSemana.set(semanaVenc, (proveedoresPorSemana.get(semanaVenc) ?? 0) + Number(c.total));
  }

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
    const proveedoresSemana = (proveedoresPorSemana.get(semana) ?? 0) + (i === 0 ? atrasadas : 0);

    const saldoInicialSemana = saldo;
    saldo = saldo + cobrosSemana + chequesCobro - chequesPago - gastosSemana - proveedoresSemana;

    if (saldo < 0 && primerNegativo === null) primerNegativo = semana;
    if (minimo === null || saldo < minimo.saldo) minimo = { semana, saldo };

    filas.push({
      semana,
      cobros: cobrosSemana,
      cobrosEstimados: cargado === undefined,
      chequesCobro,
      chequesPago,
      gastos: gastosSemana,
      proveedores: proveedoresSemana,
      saldoInicial: saldoInicialSemana,
      saldoFinal: saldo,
    });
  }

  return { saldoInicial, filas, minimo, primerNegativo, atrasadas, sinPlazo };
}
