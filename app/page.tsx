import { redirect } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import {
  consolidado,
  formatARS,
  formatPct,
  margenBrutoPct,
  marcas,
} from "@/lib/mock-data";
import { getPerfil, puedeGestionar } from "@/lib/perfil";

export default async function ResumenPage() {
  // El resumen muestra márgenes de marca: solo dueño y administrativa.
  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");

  const c = consolidado();

  return (
    <>
      <PageHeader
        title="Resumen"
        description="Datos de ejemplo. El margen es bruto: ventas menos costo de insumos."
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Ventas consolidadas"
          value={formatARS(c.ventas)}
          hint="Todas las marcas"
        />
        <KpiCard
          label="Margen bruto"
          value={formatARS(c.margenBruto)}
          hint={`${formatPct(c.margenPct)} sobre ventas`}
          tone="positive"
        />
        <KpiCard
          label="Cheques a vencer"
          value={formatARS(1_850_000)}
          hint="Próximos 30 días"
        />
        <KpiCard
          label="Compras del mes"
          value={formatARS(2_640_000)}
          hint="Pendientes de pago: 3"
        />
      </section>

      <section className="mt-8 rounded-card border border-line bg-surface shadow-card">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold">Margen bruto por marca</h2>
          <span className="text-xs text-ink-subtle">Ejemplo</span>
        </div>

        <ul className="divide-y divide-line">
          {marcas.map((m) => {
            const pct = margenBrutoPct(m);
            return (
              <li
                key={m.nombre}
                className="grid grid-cols-[1fr_auto] items-center gap-4 px-5 py-3.5 sm:grid-cols-[200px_1fr_140px_80px]"
              >
                <div>
                  <p className="text-sm font-medium">{m.nombre}</p>
                  <p className="text-xs text-ink-subtle">{m.grupo}</p>
                </div>

                <div className="hidden sm:block">
                  <div className="h-1.5 overflow-hidden rounded-full bg-canvas">
                    <div
                      className="h-full rounded-full bg-petrol transition-[width] duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <p className="hidden text-right text-sm text-ink-muted tabular-nums sm:block">
                  {formatARS(m.ventas)}
                </p>

                <p className="text-right text-sm font-medium tabular-nums text-forest">
                  {formatPct(pct)}
                </p>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
