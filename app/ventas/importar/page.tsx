import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, CARD } from "@/components/ui";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { importarVentas } from "../actions";

type Props = {
  searchParams: Promise<{ error?: string }>;
};

const EJEMPLO = `Mes\tMarca\tCanal\tMonto
2026-03\tPanino\tpedidosya\t5.527.366,00
2026-03\tPanino\trappi\t1.200.000,00`;

export default async function ImportarVentasPage({ searchParams }: Props) {
  const { error } = await searchParams;
  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");

  return (
    <>
      <div className="mb-4">
        <Link href="/ventas" className="text-sm text-ink-muted hover:text-ink">← Ventas</Link>
      </div>
      <PageHeader
        title="Importar ventas"
        description="Pegá la tabla de la planilla con el encabezado. Cada fila es un mes, una marca, un canal y el total facturado."
        conPeriodo={false}
      />

      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}

      <section className={`${CARD} p-6`}>
        <h2 className="text-sm font-semibold">Formato</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-muted">
          <li><strong className="text-ink">Mes:</strong> 2026-03, 03/2026 o marzo 2026.</li>
          <li><strong className="text-ink">Marca:</strong> Panino, Nino, Goat, La Rebozada, Green Boom o Wrap Boom.</li>
          <li><strong className="text-ink">Canal:</strong> el código del canal (pedidosya, rappi, etc.) o su nombre.</li>
          <li><strong className="text-ink">Monto:</strong> total facturado del mes. Se acepta 5.527.366,00 o 5527366.</li>
        </ul>
        <p className="mt-4 text-xs text-ink-subtle">
          Si una línea no se reconoce, no se guarda nada y se indica cuál es. Si cargás de nuevo un mes, marca y canal ya cargados, se reemplaza el monto.
        </p>
        <pre className="mt-4 overflow-x-auto rounded-card border border-line bg-canvas p-4 text-xs text-ink-muted">{EJEMPLO}</pre>
      </section>

      <form action={importarVentas} className={`${CARD} mt-6 grid gap-4 p-6`}>
        <label className="block">
          <span className="text-xs font-medium text-ink-muted">Tabla</span>
          <textarea
            name="texto"
            required
            rows={14}
            placeholder="Pegá aquí la tabla con el encabezado"
            className="mt-1.5 w-full rounded-card border border-line bg-surface p-3 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-petrol-soft"
          />
        </label>
        <div className="flex justify-end">
          <button type="submit" className={BTN}>Guardar ventas</button>
        </div>
      </form>
    </>
  );
}
