import { redirect } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { BTN_GHOST, INPUT } from "@/components/ui";
import { formatARS, formatPct } from "@/lib/format";
import { MESES, mesActualBA, rangoMes } from "@/lib/gastos";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";

type Props = { searchParams: Promise<{ anio?: string; mes?: string }> };

type Acumulado = {
  marca: string;
  empresa: string;
  ventas: number;
  costo: number;
  incompleto: boolean;
};

function hoyBA(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

function sumarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

const suma = (xs: { total?: unknown; monto?: unknown }[], campo: "total" | "monto") =>
  xs.reduce((s, x) => s + Number(x[campo] ?? 0), 0);

export default async function ResumenPage({ searchParams }: Props) {
  // El resumen muestra márgenes de marca: solo dueño y administrativa.
  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");

  const sp = await searchParams;
  const actual = mesActualBA();
  const anio = /^\d{4}$/.test(sp.anio ?? "") ? Number(sp.anio) : actual.anio;
  const mes = /^(1[0-2]|[1-9])$/.test(sp.mes ?? "") ? Number(sp.mes) : actual.mes;
  const { desde, hasta } = rangoMes(anio, mes);

  const hoy = hoyBA();
  const hasta30 = sumarDias(hoy, 30);

  const supabase = await createClient();
  const [margen, compras, pendientes, cheques] = await Promise.all([
    supabase
      .from("v_margen_canal_mensual")
      .select("marca, empresa, ventas_brutas, costo_asignado")
      .eq("periodo", desde),
    supabase.from("compras").select("total").gte("fecha", desde).lt("fecha", hasta),
    supabase.from("compras").select("total").in("estado", ["pendiente", "parcial"]),
    supabase
      .from("cheques")
      .select("monto, armado")
      .eq("tipo", "pago")
      .in("estado", ["emitido", "entregado"])
      .gte("fecha_pago", hoy)
      .lte("fecha_pago", hasta30),
  ]);

  const error = margen.error ?? compras.error ?? pendientes.error ?? cheques.error;

  // Una fila por marca: ventas y costo sumados sobre sus canales.
  const porMarca = new Map<string, Acumulado>();
  for (const r of margen.data ?? []) {
    const acum = porMarca.get(r.marca) ?? { marca: r.marca, empresa: r.empresa, ventas: 0, costo: 0, incompleto: false };
    acum.ventas += Number(r.ventas_brutas ?? 0);
    if (r.costo_asignado == null) acum.incompleto = true;
    else acum.costo += Number(r.costo_asignado);
    porMarca.set(r.marca, acum);
  }
  const filas = [...porMarca.values()].sort((a, b) => b.ventas - a.ventas);

  const ventasTotal = filas.reduce((s, f) => s + f.ventas, 0);
  // El margen total solo suma marcas con costo completo; si no, quedaría inflado.
  const completas = filas.filter((f) => !f.incompleto);
  const ventasComparables = completas.reduce((s, f) => s + f.ventas, 0);
  const margenTotal = completas.reduce((s, f) => s + (f.ventas - f.costo), 0);
  const margenPct = ventasComparables > 0 ? (margenTotal / ventasComparables) * 100 : null;
  const incompletas = filas.length - completas.length;

  const comprasMes = suma(compras.data ?? [], "total");
  const cantPendientes = pendientes.data?.length ?? 0;
  const chequesData = cheques.data ?? [];
  const chequesTotal = suma(chequesData, "monto");
  const chequesSinArmar = chequesData.filter((c) => !c.armado).length;

  return (
    <>
      <PageHeader
        title="Resumen"
        description="Margen bruto: ventas menos costo de insumos (compras del mes repartidas por ventas)."
      />

      <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-ink-subtle">
          Mes
          <select name="mes" defaultValue={mes} className={INPUT}>
            {MESES.map((nombre, i) => (
              <option key={nombre} value={i + 1}>{nombre}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-subtle">
          Año
          <select name="anio" defaultValue={anio} className={INPUT}>
            {[actual.anio - 1, actual.anio, actual.anio + 1].map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </label>
        <button type="submit" className={BTN_GHOST}>
          Ver
        </button>
      </form>

      {error && (
        <p className="mb-6 text-sm text-negative">No se pudieron leer todos los datos: {error.message}</p>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Ventas consolidadas"
          value={formatARS(ventasTotal)}
          hint={`${MESES[mes - 1]} ${anio} · todas las marcas`}
        />
        <KpiCard
          label="Margen bruto"
          value={formatARS(margenTotal)}
          hint={
            margenPct == null
              ? "Sin marcas con costo completo"
              : `${formatPct(margenPct)} sobre ventas${incompletas ? ` · ${incompletas} sin costo completo` : ""}`
          }
          tone={margenTotal >= 0 ? "positive" : "negative"}
        />
        <KpiCard
          label="Cheques a vencer"
          value={formatARS(chequesTotal)}
          hint={`${chequesData.length} en los próximos 30 días · ${chequesSinArmar} sin armar`}
        />
        <KpiCard
          label="Compras del mes"
          value={formatARS(comprasMes)}
          hint={`Pendientes de pago: ${cantPendientes}`}
        />
      </section>

      <section className="mt-8 rounded-card border border-line bg-surface shadow-card">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold">Margen bruto por marca</h2>
          <span className="text-xs text-ink-subtle">{MESES[mes - 1]} {anio}</span>
        </div>

        {filas.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-muted">No hay ventas cargadas para este mes.</p>
        ) : (
          <ul className="divide-y divide-line">
            {filas.map((f) => {
              const pct = f.incompleto || f.ventas === 0 ? null : ((f.ventas - f.costo) / f.ventas) * 100;
              return (
                <li
                  key={f.marca}
                  className="grid grid-cols-[1fr_auto] items-center gap-4 px-5 py-3.5 sm:grid-cols-[200px_1fr_140px_120px]"
                >
                  <div>
                    <p className="text-sm font-medium">{f.marca}</p>
                    <p className="text-xs text-ink-subtle">{f.empresa}</p>
                  </div>

                  <div className="hidden sm:block">
                    <div className="h-1.5 overflow-hidden rounded-full bg-canvas">
                      <div
                        className="h-full rounded-full bg-petrol transition-[width] duration-500"
                        style={{ width: `${Math.max(0, Math.min(100, pct ?? 0))}%` }}
                      />
                    </div>
                  </div>

                  <p className="hidden text-right text-sm text-ink-muted tabular-nums sm:block">
                    {formatARS(f.ventas)}
                  </p>

                  <p className="text-right text-sm font-medium tabular-nums text-forest">
                    {pct == null ? <span className="text-ink-subtle">Costo incompleto</span> : formatPct(pct)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <p className="mt-4 text-xs text-ink-subtle">
        El costo sale de las compras del mes repartidas según ventas; si una marca no tiene compras, usa el costo estimado de sus recetas.
        Las marcas con costo incompleto no entran en el margen total.
      </p>
    </>
  );
}
