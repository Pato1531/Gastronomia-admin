import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, CARD } from "@/components/ui";
import { formatARS } from "@/lib/format";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";

type Props = {
  searchParams: Promise<{ ok?: string; error?: string }>;
};

type Fila = {
  periodo: string;
  monto_bruto: number | string;
  marcas: { nombre: string } | null;
  canales: { codigo: string } | null;
};

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function mesDe(iso: string) {
  const [anio, mes] = iso.split("-");
  return `${MESES[Number(mes) - 1]} ${anio}`;
}

export default async function VentasPage({ searchParams }: Props) {
  const { ok, error } = await searchParams;
  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");

  const supabase = await createClient();
  const { data, error: errorLectura } = await supabase
    .from("ventas_mensuales")
    .select("periodo, monto_bruto, marcas(nombre), canales(codigo)")
    .order("periodo", { ascending: false })
    .limit(1000);
  const filas = (data ?? []) as unknown as Fila[];

  // Orden: mes más reciente primero, luego marca y canal.
  filas.sort((a, b) =>
    b.periodo.localeCompare(a.periodo) ||
    (a.marcas?.nombre ?? "").localeCompare(b.marcas?.nombre ?? "") ||
    (a.canales?.codigo ?? "").localeCompare(b.canales?.codigo ?? "")
  );

  return (
    <>
      <PageHeader
        title="Ventas"
        description="Total facturado por mes, marca y canal. Es la base de las métricas por empresa."
        conPeriodo={false}
      />

      {ok && <div className="mb-6"><Aviso tipo="ok">Ventas guardadas: {ok} filas.</Aviso></div>}
      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}
      {errorLectura && <div className="mb-6"><Aviso tipo="error">No se pudieron cargar las ventas.</Aviso></div>}

      <div className="mb-6 flex justify-end">
        <Link href="/ventas/importar" className={BTN}>Importar ventas</Link>
      </div>

      <div className={`${CARD} overflow-x-auto`}>
        <table className="w-full min-w-[480px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">Mes</th>
              <th className="py-3 font-medium">Marca</th>
              <th className="py-3 font-medium">Canal</th>
              <th className="px-5 py-3 text-right font-medium">Venta facturada</th>
            </tr>
          </thead>
          <tbody>
            {filas.length === 0 && (
              <tr>
                <td colSpan={4} className="px-5 py-10 text-center text-ink-muted">
                  Todavía no hay ventas cargadas.
                </td>
              </tr>
            )}
            {filas.map((f, n) => (
              <tr key={n} className="border-b border-line last:border-0">
                <td className="px-5 py-3 font-medium">{mesDe(f.periodo)}</td>
                <td className="py-3 text-ink-muted">{f.marcas?.nombre ?? "—"}</td>
                <td className="py-3 text-ink-muted">{f.canales?.codigo ?? "—"}</td>
                <td className="px-5 py-3 text-right tabular-nums">{formatARS(f.monto_bruto)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
