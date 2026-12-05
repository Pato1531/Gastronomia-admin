import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, CARD } from "@/components/ui";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { formatARS } from "@/lib/format";
import { resumenPorProveedor, type ChequeResumen, type CompraResumen } from "@/lib/proveedores-resumen";
import { editarProveedor } from "../actions";
import { ProveedorCampos } from "../campos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
};

export default async function ProveedorPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { error, ok } = await searchParams;
  if (!UUID.test(id)) notFound();

  const perfil = await getPerfil();
  const gestion = puedeGestionar(perfil?.rol);

  const supabase = await createClient();
  const { data } = await supabase
    .from("proveedores")
    .select("id, nombre, cuit, contacto, condicion_pago, forma_pago, plazo_dias, notas, activo")
    .eq("id", id)
    .maybeSingle();

  if (!data) notFound();

  const [{ data: comprasData }, { data: chequesData }] = await Promise.all([
    gestion
      ? supabase.from("compras").select("proveedor_id, total, estado").eq("proveedor_id", id)
      : Promise.resolve({ data: [] as CompraResumen[] }),
    gestion
      ? supabase.from("cheques").select("proveedor_id, monto, tipo, estado").eq("proveedor_id", id)
      : Promise.resolve({ data: [] as ChequeResumen[] }),
  ]);
  const resumen = resumenPorProveedor(
    (comprasData ?? []) as CompraResumen[],
    (chequesData ?? []) as ChequeResumen[],
  ).get(id);

  const p = data as {
    id: string; nombre: string; cuit: string | null; contacto: string | null;
    condicion_pago: string | null; forma_pago: string | null; plazo_dias: number | null;
    notas: string | null; activo: boolean;
  };

  return (
    <>
      <div className="mb-4">
        <Link href="/proveedores" className="text-sm text-ink-muted hover:text-ink">← Proveedores</Link>
      </div>
      <PageHeader title={p.nombre} description={p.activo ? "Activo" : "Inactivo"} conPeriodo={false} />

      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}
      {ok === "1" && <div className="mb-6"><Aviso tipo="ok">Cambios guardados.</Aviso></div>}

      {gestion && (
        <section className={`${CARD} mb-6 p-6`}>
          <h2 className="text-sm font-semibold">Total histórico con este proveedor</h2>
          <p className="mt-0.5 text-xs text-ink-muted">Sin filtro de período. Las compras y los cheques no están vinculados entre sí, así que no conviene sumar ambas columnas como un solo gasto.</p>
          <dl className="mt-4 grid gap-4 sm:grid-cols-3 text-sm">
            <div>
              <dt className="text-xs text-ink-subtle">Compras cargadas ({resumen?.cantCompras ?? 0})</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">{formatARS(resumen?.compras ?? 0)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-subtle">Pendiente de pago</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">{formatARS(resumen?.pendiente ?? 0)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-subtle">Cheques emitidos</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">{formatARS(resumen?.chequesEmitidos ?? 0)}</dd>
            </div>
          </dl>
        </section>
      )}

      {gestion ? (
        <section className={`${CARD} p-6`}>
          <form action={editarProveedor} className="space-y-4">
            <input type="hidden" name="id" value={p.id} />
            <ProveedorCampos valores={p} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="activo" defaultChecked={p.activo} className="size-4 accent-forest" />
              Proveedor activo (si está apagado, no aparece al cargar cheques nuevos)
            </label>
            <button type="submit" className={BTN}>Guardar cambios</button>
          </form>
        </section>
      ) : (
        <section className={`${CARD} p-6 text-sm`}>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div><dt className="text-xs text-ink-subtle">CUIT</dt><dd>{p.cuit ?? "—"}</dd></div>
            <div><dt className="text-xs text-ink-subtle">Contacto</dt><dd>{p.contacto ?? "—"}</dd></div>
            <div className="sm:col-span-2"><dt className="text-xs text-ink-subtle">Condición de pago</dt><dd>{p.condicion_pago ?? "—"}</dd></div>
          </dl>
        </section>
      )}
    </>
  );
}
