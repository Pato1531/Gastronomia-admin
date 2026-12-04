import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, CARD } from "@/components/ui";
import { formatARS, formatNum } from "@/lib/format";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";

type Props = {
  searchParams: Promise<{ ok?: string; error?: string }>;
};

type Carga = {
  periodo: string;
  marca: string;
  canal: string;
  unidades: number | string;
  ventas_brutas: number | string;
};

function mesDe(iso: string) {
  const [anio, mes] = iso.split("-");
  const nombres = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  return `${nombres[Number(mes) - 1]} ${anio}`;
}

export default async function VentasPage({ searchParams }: Props) {
  const { ok, error } = await searchParams;
  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");

  const supabase = await createClient();
  const { data, error: errorLectura } = await supabase
    .from("v_metricas_mensual")
    .select("periodo, marca, canal, unidades, ventas_brutas")
    .order("periodo", { ascending: false })
    .order("marca")
    .order("canal")
    .limit(1000);
  const cargas = (data ?? []) as unknown as Carga[];

  return (
    <>
      <PageHeader
        title="Ventas"
        description="Ventas importadas por mes, marca y canal. Cada carga reemplaza la anterior del mismo mes."
        conPeriodo={false}
      />

      {ok && <div className="mb-6"><Aviso tipo="ok">Ventas guardadas: {ok} productos.</Aviso></div>}
      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}
      {errorLectura && <div className="mb-6"><Aviso tipo="error">No se pudieron cargar las ventas.</Aviso></div>}

      <div className="mb-6 flex justify-end">
        <Link href="/ventas/importar" className={BTN}>Importar ventas</Link>
      </div>

      <div className={`${CARD} overflow-x-auto`}>
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">Mes</th>
              <th className="py-3 font-medium">Marca</th>
              <th className="py-3 font-medium">Canal</th>
              <th className="py-3 text-right font-medium">Unidades</th>
              <th className="px-5 py-3 text-right font-medium">Ventas brutas</th>
            </tr>
          </thead>
          <tbody>
            {cargas.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-ink-muted">
                  Todavía no hay ventas cargadas.
                </td>
              </tr>
            )}
            {cargas.map((c, n) => (
              <tr key={n} className="border-b border-line last:border-0">
                <td className="px-5 py-3 font-medium capitalize">{mesDe(c.periodo)}</td>
                <td className="py-3 text-ink-muted">{c.marca}</td>
                <td className="py-3 text-ink-muted">{c.canal}</td>
                <td className="py-3 text-right tabular-nums">{formatNum(c.unidades)}</td>
                <td className="px-5 py-3 text-right tabular-nums">{formatARS(c.ventas_brutas)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
