import Link from "next/link";
import { redirect } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Aviso, CARD } from "@/components/ui";
import { formatARS } from "@/lib/format";
import {
  SEMANAS_CAJA,
  agruparRegalias,
  enSemanaCaja,
  formaEnCaja,
  lunesDe,
  proyectar,
  sumarDias,
  enCajaCompra,
  fechaPagoCompra,
  vencimientosRegalia,
  type ChequeCaja,
  type CobroRecibido,
  type CobroSemana,
  type CompraCaja,
  type GastoCaja,
  type SaldoBanco,
} from "@/lib/caja";
import { getPerfil, puedeVerFinanzas } from "@/lib/perfil";
import { rangoSemana } from "@/lib/semanas";
import { createClient } from "@/lib/supabase/server";
import { marcarChequeRealizado } from "./actions";

type Props = { searchParams: Promise<{ semana?: string; concepto?: string; error?: string }> };

const CONCEPTOS = {
  cobros: "Cobros plataformas",
  cheques_cobro: "Cheques a cobrar",
  cheques_pago: "Cheques a pagar",
  gastos: "Gastos",
  proveedores: "Proveedores",
  regalias: "Regalías",
  resumen: "Resumen de la semana",
} as const;
type Concepto = keyof typeof CONCEPTOS;

/** Renglón del detalle. cuenta = false si no entra en el total (por ejemplo, un cobro ya recibido). */
type Item = {
  fecha: string | null;
  detalle: string;
  monto: number;
  cuenta: boolean;
  nota?: string;
  href?: string;
  /** Botón para marcar o desmarcar un cheque como pagado (o cobrado). */
  accion?: { id: string; marcar: boolean; tipo: "pago" | "cobro" };
};

function hoyBA(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

function fechaCorta(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function mesDePeriodo(periodo: string): string {
  return `${periodo.slice(5, 7)}/${periodo.slice(0, 4)}`;
}

const SEGMENTO = { panino: "Panino", resto: "Resto" } as const;

export default async function CajaDetallePage({ searchParams }: Props) {
  const sp = await searchParams;
  const perfil = await getPerfil();
  // Finanzas: solo dueño.
  if (!puedeVerFinanzas(perfil?.rol)) redirect("/insumos");

  const semana = sp.semana ?? "";
  const concepto = (sp.concepto ?? "") as Concepto;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(semana) || lunesDe(semana) !== semana || !(concepto in CONCEPTOS)) {
    redirect("/caja");
  }

  // Mismas consultas y reglas que la página de Caja, para que los números coincidan.
  const hoy = hoyBA();
  const inicioActual = lunesDe(hoy);
  const primera = semana === inicioActual;
  const hasta = sumarDias(hoy, SEMANAS_CAJA * 7 + 7);
  const desdeCobros = sumarDias(inicioActual, -28);
  const desdeGastos = sumarDias(hoy, -60);
  const desdeVentas = `${hoy.slice(0, 7)}-01`;
  const hastaVentas = `${hasta.slice(0, 7)}-01`;

  const supabase = await createClient();
  const [
    { data: saldosData },
    { data: cobrosData },
    { data: chequesData },
    { data: gastosData },
    { data: comprasData },
    { data: regaliasData },
    { data: recibidosData },
  ] = await Promise.all([
    supabase.from("saldos_bancarios").select("banco, fecha, monto, created_at").order("fecha", { ascending: false }),
    supabase
      .from("semanas_plataforma")
      .select("semana_inicio, segmento, monto, canales(codigo, nombre)")
      .eq("tipo", "cobro")
      .gte("semana_inicio", desdeCobros),
    supabase
      .from("cheques")
      .select("id, fecha_pago, banco, numero, monto, tipo, realizado_fecha, realizado_at, proveedores(nombre)")
      .lte("fecha_pago", hasta)
      .not("estado", "in", "(rechazado,anulado,cobrado)")
      // Cheques vencidos sin marcar: se traen hasta 60 días atrás para que salgan en la primera semana.
      .or(`and(fecha_pago.gte.${desdeGastos},realizado_fecha.is.null),realizado_fecha.gte.${desdeGastos}`),
    supabase
      .from("gastos")
      .select("fecha, concepto, monto, pagado_fecha, pagado_at")
      .lte("fecha", hasta)
      .or(`pagado_fecha.is.null,pagado_fecha.gte.${desdeGastos}`),
    supabase
      .from("compras")
      .select("fecha, total, numero_factura, fecha_pago_programada, proveedores(nombre, forma_pago, plazo_dias)")
      .in("estado", ["pendiente", "parcial"]),
    supabase
      .from("v_margen_canal_mensual")
      .select("periodo, empresa, regalia")
      .gte("periodo", sumarDias(desdeVentas, -1).slice(0, 7) + "-01")
      .lte("periodo", hastaVentas),
    supabase
      .from("cobros_recibidos")
      .select("semana_inicio, plataforma, fecha, monto, recibido_at")
      .gte("semana_inicio", desdeCobros),
  ]);

  const saldos = (saldosData ?? []) as SaldoBanco[];

  type FilaCobro = {
    semana_inicio: string;
    segmento: keyof typeof SEGMENTO;
    monto: number | string;
    canales: { codigo: string; nombre: string } | null;
  };
  const cobrosFilas = (cobrosData ?? []) as unknown as FilaCobro[];
  const cobros: CobroSemana[] = cobrosFilas.map((c) => ({
    semana: c.semana_inicio,
    plataforma: c.canales?.codigo ?? "",
    monto: Number(c.monto),
  }));

  type FilaCheque = {
    id: string;
    realizado_fecha: string | null;
    realizado_at: string | null;
    fecha_pago: string;
    banco: string;
    numero: string | null;
    monto: number | string;
    tipo: "pago" | "cobro";
    proveedores: { nombre: string } | null;
  };
  const chequesFilas = (chequesData ?? []) as unknown as FilaCheque[];
  const cheques: ChequeCaja[] = chequesFilas.map((c) => ({
    fecha_pago: c.fecha_pago,
    monto: Number(c.monto),
    tipo: c.tipo,
    realizado_fecha: c.realizado_fecha,
    realizado_at: c.realizado_at,
  }));

  type FilaGasto = { fecha: string; concepto: string; monto: number | string; pagado_fecha: string | null; pagado_at: string | null };
  const gastosFilas = (gastosData ?? []) as unknown as FilaGasto[];
  const gastos: GastoCaja[] = gastosFilas.map((g) => ({ fecha: g.fecha, monto: Number(g.monto), pagado_fecha: g.pagado_fecha, pagado_at: g.pagado_at }));

  type FilaCompra = {
    fecha: string;
    total: number | string;
    numero_factura: string | null;
    fecha_pago_programada: string | null;
    proveedores: { nombre: string; forma_pago: string | null; plazo_dias: number | null } | null;
  };
  const comprasFilas = (comprasData ?? []) as unknown as FilaCompra[];
  const compras: CompraCaja[] = comprasFilas.map((c) => ({
    fecha: c.fecha,
    total: Number(c.total),
    forma_pago: c.proveedores?.forma_pago ?? null,
    plazo_dias: c.proveedores?.plazo_dias ?? null,
    fecha_pago_programada: c.fecha_pago_programada,
  }));

  const regalias = agruparRegalias((regaliasData ?? []) as Array<{ periodo: string; empresa: string; regalia: number | string }>);

  const recibidos: CobroRecibido[] = ((recibidosData ?? []) as Array<{
    semana_inicio: string;
    plataforma: string;
    fecha: string;
    recibido_at: string | null;
    monto: number | string;
  }>).map((r) => ({ semana: r.semana_inicio, plataforma: r.plataforma, fecha: r.fecha, recibido_at: r.recibido_at, monto: Number(r.monto) }));

  // Compras pagadas después del último saldo: ya salió la plata, se descuenta del saldo de hoy.
  const { data: comprasPagadasData } = await supabase
    .from("compras")
    .select("total, pagado_fecha, pagado_at")
    .eq("estado", "pagada")
    .not("pagado_fecha", "is", null)
    .gte("pagado_fecha", desdeGastos);
  const comprasPagadas = ((comprasPagadasData ?? []) as unknown as Array<{ total: number | string; pagado_fecha: string; pagado_at: string }>)
    .map((c) => ({ pagado_fecha: c.pagado_fecha, pagado_at: c.pagado_at, total: Number(c.total) }));

  // Compras de los últimos 30 días: base del estimado de proveedores.
  const { data: recientesData } = await supabase
    .from("compras")
    .select("total, proveedores(forma_pago)")
    .gte("fecha", sumarDias(hoy, -30))
    .lt("fecha", hoy);
  const recientes = ((recientesData ?? []) as unknown as Array<{ total: number | string; proveedores: { forma_pago: string | null } | null }>).map(
    (c) => ({ total: Number(c.total), forma_pago: c.proveedores?.forma_pago ?? null }),
  );
  const proy = proyectar({ hoy, semanas: SEMANAS_CAJA, saldos, cobros, cheques, gastos, compras, regalias, recibidos, comprasPagadas, recientes });
  const fila = proy.filas.find((f) => f.semana === semana);

  const cabecera = (
    <>
      <PageHeader title={CONCEPTOS[concepto]} description={`Semana del ${rangoSemana(semana)}`} conPeriodo={false} />
      {sp.error && <div className="mb-6"><Aviso tipo="error">{sp.error}</Aviso></div>}
      <div className="mb-6">
        <Link href="/caja" className="text-sm font-medium text-petrol hover:underline">← Volver a Caja proyectada</Link>
      </div>
    </>
  );

  if (!fila) {
    return (
      <>
        {cabecera}
        <Aviso tipo="error">Esa semana no está en la proyección.</Aviso>
      </>
    );
  }

  if (concepto === "resumen") {
    const renglones: Array<{ label: string; monto: number; concepto?: string }> = [
      { label: "Saldo inicial", monto: fila.saldoInicial },
      { label: "Cobros plataformas", monto: fila.cobros, concepto: "cobros" },
      { label: "Cheques a cobrar", monto: fila.chequesCobro, concepto: "cheques_cobro" },
      { label: "Cheques a pagar", monto: -fila.chequesPago, concepto: "cheques_pago" },
      { label: "Gastos", monto: -fila.gastos, concepto: "gastos" },
      { label: "Proveedores", monto: -fila.proveedores, concepto: "proveedores" },
      { label: "Regalías", monto: -fila.regalias, concepto: "regalias" },
      { label: "Saldo final", monto: fila.saldoFinal },
    ];
    return (
      <>
        {cabecera}
        <section className={`${CARD} overflow-x-auto`}>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-line">
              {renglones.map((r) => (
                <tr key={r.label}>
                  <td className="px-5 py-3 font-medium">
                    {r.concepto ? (
                      <Link href={`/caja/detalle?semana=${semana}&concepto=${r.concepto}`} className="hover:underline">{r.label}</Link>
                    ) : r.label}
                  </td>
                  <td className={`px-5 py-3 text-right tabular-nums ${r.monto < 0 ? "text-negative" : ""}`}>{formatARS(r.monto)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <p className="mt-3 text-xs text-ink-subtle">Los importes de salida se muestran en negativo. Tocá un renglón para ver su detalle.</p>
      </>
    );
  }

  // Renglones del concepto elegido.
  const items: Item[] = [];
  let total = 0;

  if (concepto === "cobros") {
    const recibidasSemana = new Set(recibidos.filter((r) => r.semana === semana).map((r) => r.plataforma));
    const filasSemana = cobrosFilas.filter((c) => c.semana_inicio === semana);
    for (const c of filasSemana) {
      const codigo = c.canales?.codigo ?? "";
      const yaRecibida = recibidasSemana.has(codigo);
      const marca = recibidos.find((r) => r.semana === semana && r.plataforma === codigo);
      items.push({
        fecha: null,
        detalle: `${c.canales?.nombre ?? codigo} · ${SEGMENTO[c.segmento]}`,
        monto: Number(c.monto),
        cuenta: !yaRecibida,
        nota: yaRecibida ? `Recibido el ${fechaCorta(marca?.fecha ?? "")}. No cuenta en la proyección.` : undefined,
        href: "/cobros?tipo=cobro",
      });
    }
    if (filasSemana.length === 0) {
      items.push({
        fecha: null,
        detalle: "Sin cobro cargado: se usa el promedio de las últimas 4 semanas",
        monto: fila.cobros,
        cuenta: true,
        href: "/cobros?tipo=cobro",
      });
    }
    // Cobros de semanas anteriores sin marcar como recibidos: entran en la primera semana.
    if (semana === lunesDe(hoy)) {
      for (const c of cobrosFilas.filter((f) => f.semana_inicio < semana)) {
        const codigo = c.canales?.codigo ?? "";
        const yaRecibida = recibidos.some((r) => r.semana === c.semana_inicio && r.plataforma === codigo);
        if (yaRecibida) continue;
        items.push({
          fecha: null,
          detalle: `${c.canales?.nombre ?? codigo} · ${SEGMENTO[c.segmento]} · semana del ${fechaCorta(c.semana_inicio)}`,
          monto: Number(c.monto),
          cuenta: true,
          nota: "Semana anterior sin marcar como recibida",
          href: "/cobros?tipo=cobro",
        });
      }
    }
    total = fila.cobros;
  }

  if (concepto === "cheques_cobro" || concepto === "cheques_pago") {
    const tipo = concepto === "cheques_cobro" ? "cobro" : "pago";
    for (const c of chequesFilas) {
      const atrasado = !c.realizado_fecha && c.fecha_pago < hoy;
      if (c.tipo !== tipo || !(enSemanaCaja(c.fecha_pago, hoy, semana) || (atrasado && semana === lunesDe(hoy)))) continue;
      const realizado = c.realizado_fecha;
      const verbo = tipo === "cobro" ? "Cobrado" : "Pagado";
      items.push({
        fecha: c.fecha_pago,
        detalle: [c.banco, c.numero ? `N° ${c.numero}` : null, c.proveedores?.nombre ?? null].filter(Boolean).join(" · "),
        monto: Number(c.monto),
        cuenta: !realizado,
        nota: realizado
          ? `${verbo} el ${fechaCorta(realizado)}. No cuenta en la proyección.`
          : atrasado
            ? "Vencido sin marcar: sale en la primera semana."
            : undefined,
        href: "/cheques",
        accion: { id: c.id, marcar: !realizado, tipo },
      });
    }
    total = concepto === "cheques_cobro" ? fila.chequesCobro : fila.chequesPago;
  }

  if (concepto === "gastos") {
    for (const g of gastosFilas) {
      if (g.pagado_fecha) continue;
      const atrasado = g.fecha < hoy;
      if (!(enSemanaCaja(g.fecha, hoy, semana) || (primera && atrasado))) continue;
      items.push({
        fecha: g.fecha,
        detalle: g.concepto,
        monto: Number(g.monto),
        cuenta: true,
        nota: atrasado ? "Vencido sin marcar como pagado" : undefined,
        href: "/gastos",
      });
    }
    total = fila.gastos;
  }

  if (concepto === "proveedores") {
    for (const c of comprasFilas) {
      const cc = {
        fecha: c.fecha,
        forma_pago: c.proveedores?.forma_pago ?? null,
        plazo_dias: c.proveedores?.plazo_dias ?? null,
        fecha_pago_programada: c.fecha_pago_programada,
      };
      if (!enCajaCompra(cc)) continue;
      const venc = fechaPagoCompra(cc);
      if (venc === null) continue;
      const atrasada = venc < hoy;
      if (atrasada ? !primera : lunesDe(venc) !== semana) continue;
      items.push({
        fecha: venc,
        detalle: `${c.proveedores?.nombre ?? "Proveedor"} · Factura ${c.numero_factura ?? "s/n"} · compra del ${fechaCorta(c.fecha)}${c.fecha_pago_programada ? ` · débito ${fechaCorta(c.fecha_pago_programada)}` : ""}`,
        monto: Number(c.total),
        cuenta: true,
        nota: atrasada ? "Vencida sin pagar" : undefined,
        href: atrasada ? "/compras?vencidas=1" : "/compras",
      });
    }
    if (fila.proveedoresEstimados > 0) {
      items.push({
        fecha: null,
        detalle: "Estimado: promedio semanal de compras de los últimos 30 días, menos lo ya cargado para esta semana",
        monto: fila.proveedoresEstimados,
        cuenta: true,
        nota: "Se reemplaza por las compras reales cuando las cargues",
        href: "/compras",
      });
    }
    total = fila.proveedores;
  }

  if (concepto === "regalias") {
    for (const v of vencimientosRegalia(hoy, SEMANAS_CAJA, regalias).vencimientos) {
      if (!enSemanaCaja(v.fecha, hoy, semana)) continue;
      items.push({
        fecha: v.fecha,
        detalle: `${v.empresa} · regalía de las ventas de ${mesDePeriodo(v.periodoOrigen)}`,
        monto: v.monto,
        cuenta: true,
      });
    }
    total = fila.regalias;
  }

  items.sort((a, b) => (a.fecha ?? "").localeCompare(b.fecha ?? ""));
  const sumaRenglones = items.filter((i) => i.cuenta).reduce((s, i) => s + i.monto, 0);
  const diferencia = Math.round((total - sumaRenglones) * 100) / 100;

  return (
    <>
      {cabecera}
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <KpiCard label="Total en la proyección" value={formatARS(total)} hint={`${items.length} renglón(es)`} />
        <KpiCard label="Saldo final de la semana" value={formatARS(fila.saldoFinal)} tone={fila.saldoFinal < 0 ? "negative" : undefined} />
      </div>
      {Math.abs(diferencia) >= 0.5 && (
        <div className="mb-6">
          <Aviso tipo="error">
            Los renglones suman {formatARS(sumaRenglones)} y la proyección tiene {formatARS(total)}. No cuadra: no confíes en este detalle hasta revisarlo.
          </Aviso>
        </div>
      )}
      <section className={`${CARD} overflow-x-auto`}>
        {items.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-muted">Esta semana no tiene movimientos de este tipo.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                <th className="px-5 py-3 font-medium">Fecha</th>
                <th className="py-3 font-medium">Detalle</th>
                <th className="py-3 text-right font-medium">Monto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((i, idx) => (
                <tr key={idx} className={i.cuenta ? "" : "text-ink-subtle"}>
                  <td className="px-5 py-3 tabular-nums">{i.fecha ? fechaCorta(i.fecha) : "—"}</td>
                  <td className="py-3">
                    {i.href ? <Link href={i.href} className="hover:underline">{i.detalle}</Link> : i.detalle}
                    {i.nota && <span className="ml-2 text-xs text-ink-subtle">{i.nota}</span>}
                    {i.accion && (
                      <form action={marcarChequeRealizado} className="mt-1">
                        <input type="hidden" name="id" value={i.accion.id} />
                        <input type="hidden" name="semana" value={semana} />
                        <input type="hidden" name="concepto" value={concepto} />
                        <input type="hidden" name="marcar" value={i.accion.marcar ? "1" : "0"} />
                        <button type="submit" className="text-xs font-medium text-petrol hover:underline">
                          {i.accion.marcar
                            ? i.accion.tipo === "cobro" ? "Marcar cobrado" : "Marcar pagado"
                            : "Desmarcar"}
                        </button>
                      </form>
                    )}
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums">{formatARS(i.monto)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-line font-semibold">
                <td className="px-5 py-3" colSpan={2}>Total que cuenta</td>
                <td className="px-5 py-3 text-right tabular-nums">{formatARS(sumaRenglones)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </section>
    </>
  );
}
