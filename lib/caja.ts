// Caja proyectada por semana (lunes a domingo). Función pura: no toca la base.
//
// Supuestos (se muestran en la pantalla):
//  · Punto de partida: el saldo más reciente de cada banco.
//  · Solo cuentan movimientos con fecha desde hoy en adelante. Lo anterior se asume ya reflejado en el saldo.
//  · Cobros de plataformas: la semana cargada en Cobros es la semana en que entra la plata (corresponde a la venta
//    de la semana anterior). Si no hay carga, se estima con el promedio de las últimas 4 semanas cargadas.
//  · Cheques: entran o salen en la semana de su fecha de pago. Se excluyen rechazados y anulados.
//  · Gastos: salen en la semana de su fecha. Los gastos que no se cargan por adelantado no aparecen.
//  · Compras pendientes (estado pendiente o parcial): salen en la semana de su vencimiento (fecha + plazo del
//    proveedor), solo si la forma de pago es cuenta corriente, contado o transferencia. ECHEQ no se cuenta acá.
//    Estado "parcial" se toma por el total: no hay monto pagado registrado.
//  · Vencidas sin pagar: se asumen pagadas en la primera semana. Si ya están pagadas, marcarlas como pagadas.
//  · Regalías: se pagan a un externo, el mes siguiente a la venta bruta. Panino (incluye Nino) el día 10 y
//    Boom el día 20. Se restan en la semana del día de pago, con la regalía (ya con IVA) del mes anterior.
//  · Comisiones de plataformas: ya vienen descontadas en Cobros, no se restan de nuevo.

export type SaldoBanco = { banco: string; fecha: string; monto: number; created_at?: string | null };
export type CobroSemana = { semana: string; plataforma: string; monto: number };
/** realizado_fecha: día en que se pagó o cobró por transferencia, antes de la fecha de pago. */
export type ChequeCaja = { fecha_pago: string; monto: number; tipo: "pago" | "cobro"; realizado_fecha?: string | null; realizado_at?: string | null };
export type GastoCaja = { fecha: string; monto: number; pagado_fecha?: string | null; pagado_at?: string | null };
/** Cobro de plataforma ya recibido. semana = lunes; fecha = día en que se marcó como recibido. */
export type CobroRecibido = { semana: string; plataforma: string; fecha: string; monto: number; recibido_at?: string | null };
/** Regalía de un mes de ventas, por empresa (ya incluye IVA). periodo = primer día del mes de venta. */
export type RegaliaCaja = { periodo: string; empresa: string; monto: number };
export type CompraCaja = {
  fecha: string;
  total: number;
  forma_pago: string | null;
  plazo_dias: number | null;
  fecha_pago_programada?: string | null; // tarjeta o débito: tiene prioridad sobre el plazo
};

export type FilaSemana = {
  semana: string;
  cobros: number;
  cobrosEstimados: boolean;
  proveedoresEstimados: number; // parte de proveedores que es estimado (no hay compra real que la cubra)
  chequesCobro: number;
  chequesPago: number;
  gastos: number;
  proveedores: number;
  regalias: number;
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
  /** Gastos con fecha anterior a hoy y sin marcar como pagados. Salen en la primera semana. */
  gastosAtrasados: number;
  /** Compras pendientes de un proveedor sin plazo cargado. No entran en la proyección. */
  sinPlazo: number;
  /** Meses de venta cuya regalía vence en la ventana pero no hay ventas cargadas. */
  regaliasSinVentas: string[];
  /** Empresas con regalía cargada pero sin día de pago definido. No entran en la proyección. */
  regaliasSinFecha: string[];
};

/** Día del mes en que vence la regalía de las ventas del mes anterior, por empresa (columna empresa de margen). */
export const VENCIMIENTO_REGALIA: Record<string, number> = { Panino: 10, Boom: 20 };

export type VencimientoRegalia = { fecha: string; empresa: string; monto: number; periodoOrigen: string };

// Formas de pago que salen de caja. ECHEQ no: ya viene en la tabla de cheques.
const FORMAS_DE_CAJA = ["cuenta_corriente", "contado", "transferencia"];

/** Semanas que muestra la proyección, desde la semana actual. */
export const SEMANAS_CAJA = 8;

export function formaEnCaja(forma: string | null): boolean {
  return !!forma && FORMAS_DE_CAJA.includes(forma);
}

/** Vencimiento de una compra (fecha + plazo del proveedor). null si el proveedor no tiene plazo. */
export function vencimientoCompra(fecha: string, plazo: number | string | null): string | null {
  if (plazo === null || plazo === undefined) return null;
  return sumarDias(fecha, Number(plazo));
}

/** Día en que sale la plata de una compra: la fecha de débito si se cargó, o si no el vencimiento por plazo. */
export function fechaPagoCompra(c: { fecha: string; plazo_dias: number | string | null; fecha_pago_programada?: string | null }): string | null {
  return c.fecha_pago_programada ?? vencimientoCompra(c.fecha, c.plazo_dias);
}

/** Una compra entra en la caja si tiene fecha de débito, o si su proveedor paga de una forma que cuenta en caja. */
export function enCajaCompra(c: { forma_pago: string | null; fecha_pago_programada?: string | null }): boolean {
  return !!c.fecha_pago_programada || formaEnCaja(c.forma_pago);
}

/** La fecha cae en la semana y no es anterior a hoy. */
export function enSemanaCaja(f: string, hoy: string, semana: string): boolean {
  const fin = sumarDias(semana, 6);
  return f >= hoy && f >= semana && f <= fin;
}

/** Promedio de las últimas 4 semanas de cobro cargadas, anteriores a la semana actual. */
export function promedioCobrosCargados(cobros: CobroSemana[], inicioActual: string): number {
  const porSemana = new Map<string, number>();
  for (const c of cobros) porSemana.set(c.semana, (porSemana.get(c.semana) ?? 0) + Number(c.monto));
  const pasadas = [...porSemana.keys()]
    .filter((semana) => semana < inicioActual)
    .sort((a, b) => (a < b ? 1 : -1))
    .slice(0, 4);
  return pasadas.length > 0
    ? pasadas.reduce((s, semana) => s + (porSemana.get(semana) ?? 0), 0) / pasadas.length
    : 0;
}

/** Suma las filas de regalía por empresa y mes (una por marca y canal). */
export function agruparRegalias(
  filas: Array<{ periodo: string; empresa: string; regalia: number | string }>,
): RegaliaCaja[] {
  const mapa = new Map<string, RegaliaCaja>();
  for (const r of filas) {
    const clave = `${r.periodo}|${r.empresa}`;
    const previo = mapa.get(clave);
    mapa.set(clave, { periodo: r.periodo, empresa: r.empresa, monto: (previo?.monto ?? 0) + Number(r.regalia) });
  }
  return [...mapa.values()];
}

export function lunesDe(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const offset = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - offset);
  return d.toISOString().slice(0, 10);
}

/** Compra pendiente que cuenta como vencida en caja: tiene plazo y su vencimiento ya pasó. */
export function esVencidaCompra(
  c: { fecha: string; forma_pago: string | null; plazo_dias: number | string | null; fecha_pago_programada?: string | null },
  hoy: string,
): boolean {
  if (!enCajaCompra(c)) return false;
  const pago = fechaPagoCompra(c);
  return pago !== null && pago < hoy;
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

function primerDiaDelMes(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

function sumarMeses(primerDia: string, meses: number): string {
  const d = new Date(`${primerDia}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + meses);
  return d.toISOString().slice(0, 10);
}

/** Vencimientos de regalía dentro de la ventana [lunes de hoy, fin de la última semana]. */
export function vencimientosRegalia(
  hoy: string,
  semanas: number,
  regalias: RegaliaCaja[],
): { vencimientos: VencimientoRegalia[]; periodosSinVentas: string[]; empresasSinFecha: string[] } {
  const fin = sumarDias(lunesDe(hoy), semanas * 7 - 1);
  const periodosCargados = new Set(regalias.map((r) => r.periodo));
  const vencimientos: VencimientoRegalia[] = [];
  const periodosSinVentas = new Set<string>();

  for (let mes = primerDiaDelMes(hoy); mes <= fin; mes = sumarMeses(mes, 1)) {
    const periodoOrigen = sumarMeses(mes, -1);
    for (const [empresa, dia] of Object.entries(VENCIMIENTO_REGALIA)) {
      const fecha = `${mes.slice(0, 8)}${String(dia).padStart(2, "0")}`;
      if (fecha < hoy || fecha > fin) continue;
      if (!periodosCargados.has(periodoOrigen)) periodosSinVentas.add(periodoOrigen);
      const monto = regalias
        .filter((r) => r.periodo === periodoOrigen && r.empresa === empresa)
        .reduce((s, r) => s + Number(r.monto), 0);
      vencimientos.push({ fecha, empresa, monto, periodoOrigen });
    }
  }

  const empresasSinFecha = [
    ...new Set(
      regalias
        .filter((r) => Number(r.monto) > 0 && VENCIMIENTO_REGALIA[r.empresa] === undefined)
        .map((r) => r.empresa),
    ),
  ];

  return { vencimientos, periodosSinVentas: [...periodosSinVentas].sort(), empresasSinFecha };
}

export function proyectar(args: {
  hoy: string;
  semanas: number;
  saldos: SaldoBanco[];
  cobros: CobroSemana[];
  cheques: ChequeCaja[];
  gastos: GastoCaja[];
  compras: CompraCaja[];
  regalias?: RegaliaCaja[];
  recibidos?: CobroRecibido[];
  /** Compras ya pagadas. pagado_fecha = día en que salió la plata. */
  comprasPagadas?: Array<{ pagado_fecha: string | null; pagado_at?: string | null; total: number | string }>;
  /** Compras de los últimos 30 días, para estimar proveedores. */
  recientes?: Array<{ total: number; forma_pago: string | null }>;
}): Proyeccion {
  const { hoy, semanas, saldos, cobros, cheques, gastos, compras } = args;
  // Promedio semanal de compras de los últimos 30 días, sin ECHEQ (esas ya están en cheques).
  const totalRecientes = (args.recientes ?? [])
    .filter((c) => formaEnCaja(c.forma_pago))
    .reduce((s, c) => s + c.total, 0);
  const promedioProveedores = (totalRecientes * 7) / 30;
  const comprasPagadas = args.comprasPagadas ?? [];
  const regalias = args.regalias ?? [];
  const inicioActual = lunesDe(hoy);
  const venc = vencimientosRegalia(hoy, semanas, regalias);

  // Compras pendientes: cada una sale en la semana de su vencimiento (fecha + plazo).
  const proveedoresPorSemana = new Map<string, number>();
  let atrasadas = 0;
  let sinPlazo = 0;
  for (const c of compras) {
    if (!enCajaCompra(c)) continue;
    const vencimiento = fechaPagoCompra(c);
    if (vencimiento === null) {
      sinPlazo++;
      continue;
    }
    if (vencimiento < hoy) {
      atrasadas += Number(c.total);
      continue;
    }
    const semanaVenc = lunesDe(vencimiento);
    proveedoresPorSemana.set(semanaVenc, (proveedoresPorSemana.get(semanaVenc) ?? 0) + Number(c.total));
  }

  // Cobros cargados por semana de cobro, separados por plataforma (sumados entre segmentos).
  const cobrosPorSemana = new Map<string, Map<string, number>>();
  for (const c of cobros) {
    const porPlataforma = cobrosPorSemana.get(c.semana) ?? new Map<string, number>();
    porPlataforma.set(c.plataforma, (porPlataforma.get(c.plataforma) ?? 0) + Number(c.monto));
    cobrosPorSemana.set(c.semana, porPlataforma);
  }
  const promedioCobros = promedioCobrosCargados(cobros, inicioActual);

  // Plataformas ya recibidas, por semana de cobro.
  const recibidos = args.recibidos ?? [];
  const recibidosPorSemana = new Map<string, Set<string>>();
  for (const r of recibidos) {
    const set = recibidosPorSemana.get(r.semana) ?? new Set<string>();
    set.add(r.plataforma);
    recibidosPorSemana.set(r.semana, set);
  }
  // Lo que ya pasó después del último saldo cargado: cobros recibidos y gastos pagados.
  // Corte: la última vez que se cargó un saldo bancario (su hora de carga). Lo pagado o cobrado después de ese
  // momento todavía no está en el saldo. Sin saldos cargados, cuenta todo.
  const corte = saldos.reduce((m, s) => (s.created_at ? Math.max(m, Date.parse(s.created_at)) : m), -Infinity);
  const despuesDelCorte = (ts: string | null | undefined) => !!ts && Date.parse(ts) > corte;
  const chequesRealizadosDesdeSaldo = cheques.filter((c) => despuesDelCorte(c.realizado_at));
  const cobradoDesdeSaldo = recibidos
    .filter((r) => despuesDelCorte(r.recibido_at))
    .reduce((s, r) => s + Number(r.monto), 0)
    + chequesRealizadosDesdeSaldo.filter((c) => c.tipo === "cobro").reduce((s, c) => s + Number(c.monto), 0);
  const pagadoDesdeSaldo = gastos
    .filter((g) => despuesDelCorte(g.pagado_at))
    .reduce((s, g) => s + Number(g.monto), 0)
    + chequesRealizadosDesdeSaldo.filter((c) => c.tipo === "pago").reduce((s, c) => s + Number(c.monto), 0)
    + comprasPagadas
      .filter((c) => despuesDelCorte(c.pagado_at))
      .reduce((s, c) => s + Number(c.total), 0);
  // Gastos sin pagar con fecha anterior a hoy: se asumen atrasados y salen en la primera semana.
  let gastosAtrasados = 0;
  for (const g of gastos) {
    if (!g.pagado_fecha && g.fecha < hoy) gastosAtrasados += Number(g.monto);
  }

  // Cheques con fecha anterior a hoy y sin marcar como cobrados o pagados: salen en la primera semana.
  let chequesAtrasadosCobro = 0;
  let chequesAtrasadosPago = 0;
  for (const c of cheques) {
    if (c.realizado_fecha || c.fecha_pago >= hoy) continue;
    if (c.tipo === "cobro") chequesAtrasadosCobro += Number(c.monto);
    else chequesAtrasadosPago += Number(c.monto);
  }
  // Cobros de semanas anteriores sin marcar como recibidos: se asumen pendientes y entran en la primera semana.
  let cobrosAtrasados = 0;
  for (const [semanaCobro, plataformas] of cobrosPorSemana) {
    if (semanaCobro >= inicioActual) continue;
    const recibidasSemana = recibidosPorSemana.get(semanaCobro) ?? new Set<string>();
    for (const [plataforma, monto] of plataformas) {
      if (!recibidasSemana.has(plataforma)) cobrosAtrasados += monto;
    }
  }

  let saldo = saldoDeHoy(saldos) + cobradoDesdeSaldo - pagadoDesdeSaldo;
  const saldoInicial = saldo;
  const filas: FilaSemana[] = [];
  let minimo: Proyeccion["minimo"] = null;
  let primerNegativo: string | null = null;

  for (let i = 0; i < semanas; i++) {
    const semana = sumarDias(inicioActual, i * 7);
    const enSemana = (f: string) => enSemanaCaja(f, hoy, semana);

    // Cada plataforma ya recibida está en el saldo de hoy o en uno anterior, así que no se cuenta de nuevo.
    const porPlataforma = cobrosPorSemana.get(semana);
    const recibidasSemana = recibidosPorSemana.get(semana) ?? new Set<string>();
    const cargado = porPlataforma !== undefined;
    const cobrosSemana = (cargado
      ? [...porPlataforma.entries()]
          .filter(([plataforma]) => !recibidasSemana.has(plataforma))
          .reduce((s, [, m]) => s + m, 0)
      : recibidasSemana.size > 0 ? 0 : promedioCobros) + (i === 0 ? cobrosAtrasados : 0);

    const chequesCobro = cheques
      .filter((c) => c.tipo === "cobro" && !c.realizado_fecha && enSemana(c.fecha_pago))
      .reduce((s, c) => s + Number(c.monto), 0) + (i === 0 ? chequesAtrasadosCobro : 0);
    const chequesPago = cheques
      .filter((c) => c.tipo === "pago" && !c.realizado_fecha && enSemana(c.fecha_pago))
      .reduce((s, c) => s + Number(c.monto), 0) + (i === 0 ? chequesAtrasadosPago : 0);
    const gastosSemana =
      gastos
        .filter((g) => !g.pagado_fecha && enSemana(g.fecha))
        .reduce((s, g) => s + Number(g.monto), 0) + (i === 0 ? gastosAtrasados : 0);
    // Lo real (compras pendientes que vencen esta semana, más atrasadas en la primera) reemplaza al estimado: no se suman.
    const proveedoresReales = (proveedoresPorSemana.get(semana) ?? 0) + (i === 0 ? atrasadas : 0);
    // La semana en curso no se estima: sus compras ya están cargadas, así que el estimado solo distorsiona.
    const proveedoresEstimados = i === 0 ? 0 : Math.max(0, promedioProveedores - proveedoresReales);
    const proveedoresSemana = proveedoresReales + proveedoresEstimados;
    const regaliasSemana = venc.vencimientos
      .filter((v) => enSemana(v.fecha))
      .reduce((s, v) => s + v.monto, 0);

    const saldoInicialSemana = saldo;
    saldo = saldo + cobrosSemana + chequesCobro - chequesPago - gastosSemana - proveedoresSemana - regaliasSemana;

    if (saldo < 0 && primerNegativo === null) primerNegativo = semana;
    if (minimo === null || saldo < minimo.saldo) minimo = { semana, saldo };

    filas.push({
      semana,
      cobros: cobrosSemana,
      cobrosEstimados: !cargado,
      chequesCobro,
      chequesPago,
      gastos: gastosSemana,
      proveedores: proveedoresSemana,
      proveedoresEstimados,
      regalias: regaliasSemana,
      saldoInicial: saldoInicialSemana,
      saldoFinal: saldo,
    });
  }

  return {
    saldoInicial,
    filas,
    minimo,
    primerNegativo,
    atrasadas,
    gastosAtrasados,
    sinPlazo,
    regaliasSinVentas: venc.periodosSinVentas,
    regaliasSinFecha: venc.empresasSinFecha,
  };
}
