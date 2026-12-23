import Link from "next/link";
import { redirect } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, CARD, INPUT } from "@/components/ui";
import { formatARS } from "@/lib/format";
import {
  lunesDe,
  SEMANAS_CAJA,
  agruparRegalias,
  proyectar,
  sumarDias,
  type ChequeCaja,
  type CobroSemana,
  type CompraCaja,
  type GastoCaja,
  type RegaliaCaja,
  type SaldoBanco,
} from "@/lib/caja";
import { getPerfil, puedeVerFinanzas } from "@/lib/perfil";
import { rangoSemana } from "@/lib/semanas";
import { createClient } from "@/lib/supabase/server";
import { guardarSaldo } from "./actions";

const SEMANAS = SEMANAS_CAJA;

/** Enlace al detalle de un número de la proyección. */
function enlace(semana: string, concepto: string): string {
  return `/caja/detalle?semana=${semana}&concepto=${concepto}`;
}

type Props = { searchParams: Promise<{ error?: string; ok?: string }> };

function hoyBA(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function rangoMesCorto(primerDia: string): string {
  const [y, m] = primerDia.split("-");
  return `${MESES_CORTOS[Number(m) - 1]} ${y}`;
}

function fechaCorta(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export default async function CajaPage({ searchParams }: Props) {
  const sp = await searchParams;
  const perfil = await getPerfil();
  // Finanzas: solo dueño. La administrativa no las ve.
  if (!puedeVerFinanzas(perfil?.rol)) redirect("/insumos");

  const hoy = hoyBA();
  const hasta = sumarDias(hoy, SEMANAS * 7 + 7);
  // Cuatro semanas anteriores al lunes actual, para estimar el cobro promedio.
  const desdeCobros = sumarDias(lunesDe(hoy), -28);
  // Gastos pagados hace poco pueden estar después del último saldo: se traen los de los últimos 60 días.
  const desdeGastos = sumarDias(hoy, -60);
  // Regalías: ventas del mes anterior al primer vencimiento hasta el mes anterior al último.
  const desdeVentas = `${hoy.slice(0, 7)}-01`;
  const hastaVentas = `${hasta.slice(0, 7)}-01`;

  const supabase = await createClient();
  const [
    { data: saldosData, error: errorSaldos },
    { data: cobrosData },
    { data: chequesData },
    { data: gastosData },
    { data: comprasData },
    { data: regaliasData },
  ] = await Promise.all([
    supabase.from("saldos_bancarios").select("banco, fecha, monto, created_at").order("fecha", { ascending: false }),
    supabase.from("semanas_plataforma").select("semana_inicio, monto, canales(codigo)").eq("tipo", "cobro").gte("semana_inicio", desdeCobros),
    supabase
      .from("cheques")
      .select("fecha_pago, monto, tipo, realizado_fecha, realizado_at")
      .lte("fecha_pago", hasta)
      .not("estado", "in", "(rechazado,anulado,cobrado)")
      // Cheques vencidos sin marcar: se traen hasta 60 días atrás para que salgan en la primera semana.
      .or(`and(fecha_pago.gte.${desdeGastos},realizado_fecha.is.null),realizado_fecha.gte.${desdeGastos}`),
    supabase
      .from("gastos")
      .select("fecha, monto, pagado_fecha, pagado_at")
      .lte("fecha", hasta)
      .or(`pagado_fecha.is.null,pagado_fecha.gte.${desdeGastos}`),
    // Sin filtro de fecha: las compras vencidas también salen en la primera semana.
    supabase
      .from("compras")
      .select("fecha, total, fecha_pago_programada, proveedores(forma_pago, plazo_dias)")
      .in("estado", ["pendiente", "parcial"]),
    supabase
      .from("v_margen_canal_mensual")
      .select("periodo, empresa, regalia")
      .gte("periodo", sumarDias(desdeVentas, -1).slice(0, 7) + "-01")
      .lte("periodo", hastaVentas),
  ]);

  const saldos = (saldosData ?? []) as SaldoBanco[];
  const { data: recibidosData } = await supabase
    .from("cobros_recibidos")
    .select("semana_inicio, plataforma, fecha, monto, recibido_at")
    .gte("semana_inicio", desdeCobros);
  const recibidos = ((recibidosData ?? []) as Array<{ semana_inicio: string; plataforma: string; fecha: string; recibido_at: string | null; monto: number | string }>).map(
    (r) => ({ semana: r.semana_inicio, plataforma: r.plataforma, fecha: r.fecha, recibido_at: r.recibido_at, monto: Number(r.monto) }),
  );
  const cobros: CobroSemana[] = ((cobrosData ?? []) as unknown as Array<{ semana_inicio: string; monto: number | string; canales: { codigo: string } | null }>).map((c) => ({
    semana: c.semana_inicio,
    plataforma: c.canales?.codigo ?? "",
    monto: Number(c.monto),
  }));
  const cheques = (chequesData ?? []) as ChequeCaja[];
  const gastos = (gastosData ?? []) as GastoCaja[];
  const compras: CompraCaja[] = (
    (comprasData ?? []) as unknown as Array<{
      fecha: string;
      total: number | string;
      fecha_pago_programada: string | null;
      proveedores: { forma_pago: string | null; plazo_dias: number | null } | null;
    }>
  ).map((c) => ({
    fecha: c.fecha,
    fecha_pago_programada: c.fecha_pago_programada,
    total: Number(c.total),
    forma_pago: c.proveedores?.forma_pago ?? null,
    plazo_dias: c.proveedores?.plazo_dias ?? null,
  }));
  const regalias = agruparRegalias((regaliasData ?? []) as Array<{ periodo: string; empresa: string; regalia: number | string }>);
  const bancos = [...new Set(saldos.map((s) => s.banco))].sort();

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
  const proy = proyectar({ hoy, semanas: SEMANAS, saldos, cobros, cheques, gastos, compras, regalias, recibidos, comprasPagadas, recientes });
  const sinSaldos = saldos.length === 0;

  return (
    <>
      <PageHeader
        title="Caja proyectada"
        description="Cuánto dinero tendrías en los bancos, semana a semana, con lo que ya está cargado."
      />

      {sp.error && <div className="mb-6"><Aviso tipo="error">{sp.error}</Aviso></div>}
      {sp.ok === "1" && <div className="mb-6"><Aviso tipo="ok">Saldo guardado.</Aviso></div>}
      {errorSaldos && <div className="mb-6"><Aviso tipo="error">No se pudieron cargar los saldos.</Aviso></div>}
      {sinSaldos && (
        <div className="mb-6">
          <Aviso tipo="info">Cargá el saldo de cada banco para que la proyección tenga un punto de partida.</Aviso>
        </div>
      )}
      {proy.atrasadas > 0 && (
        <div className="mb-6">
          <Aviso tipo="error">
            Hay compras vencidas por{" "}
            <Link href="/compras?vencidas=1" className="font-semibold underline">
              {formatARS(proy.atrasadas)}
            </Link>{" "}
            que siguen pendientes. Se restaron en la primera semana.
            Si ya las pagaste, marcalas como pagadas en su detalle.
          </Aviso>
        </div>
      )}
      {proy.gastosAtrasados > 0 && (
        <div className="mb-6">
          <Aviso tipo="error">
            Hay gastos vencidos por {formatARS(proy.gastosAtrasados)} sin marcar como pagados. Se restaron en la primera semana. Si ya los pagaste, marcalos como pagados en Gastos.
          </Aviso>
        </div>
      )}
      {proy.regaliasSinVentas.length > 0 && (
        <div className="mb-6">
          <Aviso tipo="error">
            Falta cargar las ventas de {proy.regaliasSinVentas.map((p) => rangoMesCorto(p)).join(", ")}. Sin esas ventas,
            la regalía que vence en la proyección figura en cero. Cargalas en Ventas.
          </Aviso>
        </div>
      )}
      {proy.regaliasSinFecha.length > 0 && (
        <div className="mb-6">
          <Aviso tipo="error">
            Hay regalías de {proy.regaliasSinFecha.join(", ")} sin día de pago definido. No entran en la proyección.
          </Aviso>
        </div>
      )}
      {proy.sinPlazo > 0 && (
        <div className="mb-6">
          <Aviso tipo="info">
            {proy.sinPlazo} compra(s) de proveedores sin plazo cargado no entran en la proyección. Completalo en Proveedores.
          </Aviso>
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Saldo de hoy" value={formatARS(proy.saldoInicial)} hint="Último saldo más cobros, cheques cobrados y gastos, cheques o compras pagados desde su fecha" />
        <KpiCard
          label="Saldo más bajo"
          value={proy.minimo ? formatARS(proy.minimo.saldo) : "—"}
          hint={proy.minimo ? `Semana del ${rangoSemana(proy.minimo.semana)}` : "Sin datos"}
          tone={proy.minimo && proy.minimo.saldo < 0 ? "negative" : "default"}
        />
        <KpiCard
          label="Primera semana en negativo"
          value={proy.primerNegativo ? rangoSemana(proy.primerNegativo) : "Ninguna"}
          hint={`En las próximas ${SEMANAS} semanas`}
          tone={proy.primerNegativo ? "negative" : "default"}
        />
      </section>

      <section className={`${CARD} mt-6 overflow-x-auto`}>
        <h2 className="px-5 pt-5 text-sm font-semibold">Proyección por semana <span className="ml-2 text-xs font-normal text-ink-subtle">Tocá un número para ver de dónde sale</span></h2>
        <table className="mt-3 w-full min-w-[980px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">Semana</th>
              <th className="py-3 text-right font-medium">Saldo inicial</th>
              <th className="py-3 text-right font-medium">Cobros plataformas</th>
              <th className="py-3 text-right font-medium">Cheques a cobrar</th>
              <th className="py-3 text-right font-medium">Cheques a pagar</th>
              <th className="py-3 text-right font-medium">Gastos</th>
              <th className="py-3 text-right font-medium">Proveedores</th>
              <th className="py-3 text-right font-medium">Regalías</th>
              <th className="px-5 py-3 text-right font-medium">Saldo final</th>
            </tr>
          </thead>
          <tbody>
            {proy.filas.map((f) => (
              <tr key={f.semana} className="border-b border-line last:border-0">
                <td className="px-5 py-3 font-medium">{rangoSemana(f.semana)}</td>
                <td className={`py-3 text-right tabular-nums ${f.saldoInicial < 0 ? "text-negative" : ""}`}><Link href={enlace(f.semana, "resumen")} className="hover:underline">{formatARS(f.saldoInicial)}</Link></td>
                <td className="py-3 text-right tabular-nums">
                  <Link href={enlace(f.semana, "cobros")} className="hover:underline">{formatARS(f.cobros)}</Link>
                  {f.cobrosEstimados && <span className="ml-2 text-xs text-ink-subtle">estimado</span>}
                </td>
                <td className="py-3 text-right tabular-nums"><Link href={enlace(f.semana, "cheques_cobro")} className="hover:underline">{formatARS(f.chequesCobro)}</Link></td>
                <td className="py-3 text-right tabular-nums"><Link href={enlace(f.semana, "cheques_pago")} className="hover:underline">{formatARS(f.chequesPago)}</Link></td>
                <td className="py-3 text-right tabular-nums"><Link href={enlace(f.semana, "gastos")} className="hover:underline">{formatARS(f.gastos)}</Link></td>
                <td className="py-3 text-right tabular-nums"><Link href={enlace(f.semana, "proveedores")} className="hover:underline">{formatARS(f.proveedores)}</Link>{f.proveedoresEstimados > 0 && <span className="ml-2 text-xs text-ink-subtle">estimado</span>}</td>
                <td className="py-3 text-right tabular-nums"><Link href={enlace(f.semana, "regalias")} className="hover:underline">{formatARS(f.regalias)}</Link></td>
                <td className={`px-5 py-3 text-right font-semibold tabular-nums ${f.saldoFinal < 0 ? "text-negative" : ""}`}>
                  <Link href={enlace(f.semana, "resumen")} className="hover:underline">{formatARS(f.saldoFinal)}</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={`${CARD} mt-6 p-5`}>
        <h2 className="text-sm font-semibold">Qué supone esta proyección</h2>
        <ul className="mt-3 space-y-1.5 text-sm text-ink-muted">
          <li>Parte del último saldo cargado de cada banco. Lo anterior a hoy se asume ya reflejado en ese saldo.</li>
          <li>Cobros de plataformas: la semana cargada en Cobros es la semana en que entra la plata (corresponde a la venta de la semana anterior). Si no hay carga, se usa el promedio de las últimas 4 semanas. Cada plataforma marcada como recibida no se cuenta de nuevo.</li>
          <li>Saldo de hoy: último saldo cargado, más cobros recibidos y cheques cobrados, menos gastos y cheques pagados desde su fecha. Un cheque marcado como pagado o cobrado no se proyecta.</li>
          <li>Cheques: entran o salen en la semana de su fecha de pago. Rechazados, anulados y cobrados no cuentan.</li>
          <li>Gastos: solo los que cargues con fecha futura. Los fijos mensuales hay que cargarlos por adelantado.</li>
          <li>Proveedores: compras pendientes en cuenta corriente, contado o transferencia, en la semana de su vencimiento (fecha + plazo). Las de ECHEQ no se cuentan: ya están en cheques.</li>
          <li>Proveedores estimados: si una semana no tiene compras cargadas, se estima con el promedio semanal de los últimos 30 días (sin ECHEQ). Cuando cargás compras que vencen esa semana, reemplazan al estimado; no se suman encima. La semana en curso no se estima.</li>
          <li>Compras con estado "parcial" se toman por el total, porque no hay monto pagado registrado.</li>
          <li>Regalías: se pagan a un externo el mes siguiente a la venta. Panino (con Nino) el día 10 y Boom el día 20, con IVA incluido.</li>
          <li>Comisiones de plataformas: ya están descontadas en Cobros, no se restan de nuevo.</li>
        </ul>
      </section>

      <section className={`${CARD} mt-6 p-5`}>
        <h2 className="text-sm font-semibold">Cargar saldo de un banco</h2>
        <p className="mt-1 text-xs text-ink-subtle">Si ya cargaste ese banco en esa fecha, lo reemplaza.</p>
        <form action={guardarSaldo} className="mt-4 grid gap-3 sm:grid-cols-4">
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Banco</span>
            <input name="banco" list="bancos-cargados" required maxLength={60} className={`${INPUT} mt-1.5 w-full`} />
            <datalist id="bancos-cargados">
              {bancos.map((b) => <option key={b} value={b} />)}
            </datalist>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Fecha del saldo</span>
            <input name="fecha" type="date" required defaultValue={hoy} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Saldo</span>
            <input name="monto" required inputMode="decimal" placeholder="Ej: 150000,50 o -20000" className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <div className="flex items-end">
            <button type="submit" className={`${BTN} w-full`}>Guardar saldo</button>
          </div>
        </form>

        {saldos.length > 0 && (
          <table className="mt-6 w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
                <th className="py-2 font-medium">Banco</th>
                <th className="py-2 font-medium">Fecha</th>
                <th className="py-2 text-right font-medium">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {saldos.slice(0, 12).map((s) => (
                <tr key={`${s.banco}-${s.fecha}`} className="border-b border-line last:border-0">
                  <td className="py-2">{s.banco}</td>
                  <td className="py-2 tabular-nums">{fechaCorta(s.fecha)}</td>
                  <td className={`py-2 text-right tabular-nums ${Number(s.monto) < 0 ? "text-negative" : ""}`}>{formatARS(s.monto)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
