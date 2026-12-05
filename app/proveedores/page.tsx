import Link from "next/link";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, BTN_GHOST, CARD, INPUT } from "@/components/ui";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { formatARS } from "@/lib/format";
import { resumenPorProveedor, type ChequeResumen, type CompraResumen } from "@/lib/proveedores-resumen";
import { crearProveedor } from "./actions";
import { ProveedorCampos } from "./campos";

type Props = { searchParams: Promise<{ q?: string; error?: string; ok?: string }> };

type Proveedor = {
  id: string;
  nombre: string;
  cuit: string | null;
  contacto: string | null;
  condicion_pago: string | null;
  activo: boolean;
};

function formatearCuit(cuit: string | null): string {
  if (!cuit || cuit.length !== 11) return "—";
  return `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}`;
}

export default async function ProveedoresPage({ searchParams }: Props) {
  const { q = "", error, ok } = await searchParams;
  const perfil = await getPerfil();
  const gestion = puedeGestionar(perfil?.rol);

  const busqueda = q.trim().replace(/[%_,()]/g, "").slice(0, 60);
  const supabase = await createClient();
  let consulta = supabase
    .from("proveedores")
    .select("id, nombre, cuit, contacto, condicion_pago, activo")
    .order("nombre");
  if (busqueda) consulta = consulta.ilike("nombre", `%${busqueda}%`);

  const [{ data, error: errorLectura }, { data: comprasData }, { data: chequesData }] = await Promise.all([
    consulta,
    gestion
      ? supabase.from("compras").select("proveedor_id, total, estado")
      : Promise.resolve({ data: [] as CompraResumen[] }),
    gestion
      ? supabase.from("cheques").select("proveedor_id, monto, tipo, estado")
      : Promise.resolve({ data: [] as ChequeResumen[] }),
  ]);
  const proveedores = (data ?? []) as Proveedor[];
  const activos = proveedores.filter((p) => p.activo).length;
  const resumen = resumenPorProveedor(
    (comprasData ?? []) as CompraResumen[],
    (chequesData ?? []) as ChequeResumen[],
  );
  const colSpan = gestion ? 8 : 4;

  return (
    <>
      <PageHeader
        title="Proveedores"
        description="Datos de cada proveedor y su condición de pago. Se usan en cheques y compras."
        conPeriodo={false}
      />

      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}
      {ok === "1" && <div className="mb-6"><Aviso tipo="ok">Proveedor guardado.</Aviso></div>}
      {errorLectura && <div className="mb-6"><Aviso tipo="error">No se pudieron cargar los proveedores.</Aviso></div>}

      <section className="mb-6 grid gap-4 sm:grid-cols-2">
        <KpiCard label="Proveedores activos" value={String(activos)} />
        <KpiCard label="Inactivos" value={String(proveedores.length - activos)} hint="No aparecen al cargar cheques nuevos" />
      </section>

      <form className="mb-4 flex flex-wrap items-center gap-2">
        <input name="q" defaultValue={q} placeholder="Buscar proveedor" className={`${INPUT} w-64`} />
        <button type="submit" className={BTN_GHOST}>Buscar</button>
      </form>

      <div className={`${CARD} overflow-x-auto`}>
        <table className={`w-full text-sm ${gestion ? "min-w-[960px]" : "min-w-[640px]"}`}>
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">Proveedor</th>
              <th className="py-3 font-medium">CUIT</th>
              <th className="py-3 font-medium">Contacto</th>
              <th className="py-3 font-medium">Condición de pago</th>
              {gestion && <th className="py-3 text-right font-medium">Compras</th>}
              {gestion && <th className="py-3 text-right font-medium">Pendiente</th>}
              {gestion && <th className="py-3 text-right font-medium">Cheques emitidos</th>}
              {gestion && <th className="px-5 py-3 text-right font-medium">Ficha</th>}
            </tr>
          </thead>
          <tbody>
            {proveedores.length === 0 && (
              <tr>
                <td colSpan={colSpan} className="px-5 py-10 text-center text-ink-muted">
                  No hay proveedores para esta búsqueda.
                </td>
              </tr>
            )}
            {proveedores.map((p) => (
              <tr key={p.id} className="border-b border-line last:border-0">
                <td className="px-5 py-3">
                  <span className="font-medium">{p.nombre}</span>
                  {!p.activo && <span className="ml-2 text-xs text-ink-subtle">inactivo</span>}
                </td>
                <td className="py-3 tabular-nums text-ink-muted">{formatearCuit(p.cuit)}</td>
                <td className="py-3 text-ink-muted">{p.contacto ?? "—"}</td>
                <td className="py-3 text-ink-muted">{p.condicion_pago ?? "—"}</td>
                {gestion && (
                  <td className="py-3 text-right tabular-nums">
                    {resumen.get(p.id)?.compras ? formatARS(resumen.get(p.id)!.compras) : <span className="text-ink-subtle">—</span>}
                    {resumen.get(p.id)?.cantCompras ? <span className="ml-1.5 text-xs text-ink-subtle">({resumen.get(p.id)!.cantCompras})</span> : null}
                  </td>
                )}
                {gestion && (
                  <td className="py-3 text-right tabular-nums">
                    {resumen.get(p.id)?.pendiente ? formatARS(resumen.get(p.id)!.pendiente) : <span className="text-ink-subtle">—</span>}
                  </td>
                )}
                {gestion && (
                  <td className="py-3 text-right tabular-nums">
                    {resumen.get(p.id)?.chequesEmitidos ? formatARS(resumen.get(p.id)!.chequesEmitidos) : <span className="text-ink-subtle">—</span>}
                  </td>
                )}
                {gestion && (
                  <td className="px-5 py-3 text-right">
                    <Link href={`/proveedores/${p.id}`} className="text-sm font-medium text-petrol hover:underline">
                      Editar
                    </Link>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {gestion && (
        <section className={`${CARD} mt-8 p-6`}>
          <h2 className="text-sm font-semibold">Nuevo proveedor</h2>
          <form action={crearProveedor} className="mt-4 space-y-4">
            <ProveedorCampos />
            <button type="submit" className={BTN}>Guardar proveedor</button>
          </form>
        </section>
      )}
    </>
  );
}
