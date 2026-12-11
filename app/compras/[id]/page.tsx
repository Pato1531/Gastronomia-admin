import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, BTN_GHOST, CARD, INPUT } from "@/components/ui";
import { formatARS, formatNum } from "@/lib/format";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { cambiarEstadoCompra, editarCompra, eliminarCompra } from "../actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ESTADOS: Record<string, string> = { pendiente: "Pendiente", parcial: "Pago parcial", pagada: "Pagada" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
};

type Compra = {
  id: string;
  fecha: string;
  numero_factura: string | null;
  notas: string | null;
  total?: number | string;
  estado?: string;
  marcas: { nombre: string } | null;
  proveedores: { nombre: string } | null;
};

type Linea = {
  id: string;
  cantidad: number | string;
  precio_unitario?: number | string;
  subtotal?: number | string;
  precio_neto?: number | string | null;
  iva_pct?: number | string | null;
  destino?: string | null;
  insumos: { nombre: string; unidad: string } | null;
};

type Ajuste = {
  id: string;
  concepto: string;
  monto: number | string;
};

export default async function CompraPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  if (!UUID.test(id)) notFound();

  const perfil = await getPerfil();
  const gestion = puedeGestionar(perfil?.rol);

  const supabase = await createClient();
  const [{ data: compraData }, { data: itemsData }, { data: ajustesData }] = await Promise.all([
    supabase
      .from("compras")
      .select(gestion
        ? "id, fecha, numero_factura, notas, total, estado, marcas(nombre), proveedores(nombre)"
        : "id, fecha, numero_factura, notas, marcas(nombre), proveedores(nombre)")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("compra_items")
      .select(gestion
        ? "id, cantidad, precio_unitario, subtotal, precio_neto, iva_pct, destino, insumos(nombre, unidad)"
        : "id, cantidad, destino, insumos(nombre, unidad)")
      .eq("compra_id", id),
    gestion
      ? supabase.from("compra_ajustes").select("id, concepto, monto").eq("compra_id", id).order("created_at")
      : Promise.resolve({ data: [] as Ajuste[] }),
  ]);

  if (!compraData) notFound();
  const c = compraData as unknown as Compra;
  const lineas = (itemsData ?? []) as unknown as Linea[];
  const ajustes = (ajustesData ?? []) as unknown as Ajuste[];

  return (
    <>
      <div className="mb-4">
        <Link href="/compras" className="text-sm text-ink-muted hover:text-ink">← Compras</Link>
      </div>
      <PageHeader
        title={c.proveedores?.nombre ?? "Compra"}
        description={`${c.marcas?.nombre ?? "Sin marca"} · ${c.fecha.split("-").reverse().join("/")}`}
        conPeriodo={false}
      />

      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}
      {ok === "1" && <div className="mb-6"><Aviso tipo="ok">Cambios guardados.</Aviso></div>}
      {ok === "2" && <div className="mb-6"><Aviso tipo="ok">Compra actualizada.</Aviso></div>}
      {gestion && (
        <div className="mb-4 text-right">
          <Link href={`/compras/${id}/editar`} className={BTN_GHOST}>Editar compra</Link>
        </div>
      )}

      <section className={`${CARD} mb-8 overflow-x-auto`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="text-sm">
            <p>Factura: <span className="font-medium">{c.numero_factura ?? "Sin factura"}</span></p>
            {c.notas && <p className="mt-1 text-ink-muted">{c.notas}</p>}
          </div>
          {gestion && c.total !== undefined && (
            <div className="text-right">
              <p className="text-xs text-ink-subtle">Total</p>
              <p className="text-xl font-semibold tabular-nums">{formatARS(c.total)}</p>
              <p className="text-xs text-ink-muted">{ESTADOS[c.estado ?? ""] ?? c.estado}</p>
            </div>
          )}
        </div>
        {gestion && lineas.some((l) => l.iva_pct == null) && (
          <div className="px-5 pt-4">
            <Aviso tipo="error">
              Hay ítems cargados antes de discriminar el IVA. Su precio está sin IVA y el costo sale más bajo de lo real. Corregilos con Editar compra.
            </Aviso>
          </div>
        )}
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">Insumo</th>
              <th className="py-3 text-right font-medium">Cantidad</th>
              {gestion && <th className="py-3 text-right font-medium">Neto</th>}
              {gestion && <th className="py-3 text-right font-medium">IVA</th>}
              {gestion && <th className="py-3 text-right font-medium">Precio c/IVA</th>}
              {gestion && <th className="px-5 py-3 text-right font-medium">Subtotal c/IVA</th>}
            </tr>
          </thead>
          <tbody>
            {lineas.map((l) => (
              <tr key={l.id} className="border-b border-line last:border-0">
                <td className="px-5 py-3">
                  <span className="font-medium">{l.insumos?.nombre ?? "—"}</span>
                  <span className="ml-2 text-xs text-ink-subtle">{l.insumos?.unidad}</span>
                  {l.destino === "operativo" && <span className="ml-2 rounded-full bg-line px-2 py-0.5 text-xs text-ink-muted">Gasto operativo</span>}
                </td>
                <td className="py-3 text-right tabular-nums">{formatNum(l.cantidad)}</td>
                {gestion && (
                  <td className="py-3 text-right tabular-nums">
                    {l.precio_neto == null ? <span className="text-ink-subtle">Sin dato</span> : formatARS(l.precio_neto)}
                  </td>
                )}
                {gestion && (
                  <td className="py-3 text-right tabular-nums">
                    {l.iva_pct == null ? <span className="text-ink-subtle">Sin dato</span> : `${formatNum(l.iva_pct)}%`}
                  </td>
                )}
                {gestion && <td className="py-3 text-right tabular-nums">{formatARS(l.precio_unitario)}</td>}
                {gestion && <td className="px-5 py-3 text-right tabular-nums">{formatARS(l.subtotal)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {gestion && ajustes.length > 0 && (
        <section className={`${CARD} mb-8 p-6`}>
          <h2 className="text-sm font-semibold">Ajustes</h2>
          <p className="mt-0.5 text-xs text-ink-muted">Envío, descuentos o redondeos que forman parte del total.</p>
          <ul className="mt-4 divide-y divide-line text-sm">
            {ajustes.map((a) => (
              <li key={a.id} className="flex items-center justify-between py-2">
                <span>{a.concepto}</span>
                <span className="tabular-nums">{formatARS(a.monto)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {gestion && (
        <section className={`${CARD} p-6`}>
          <h2 className="text-sm font-semibold">Estado de pago</h2>
          <form action={cambiarEstadoCompra} className="mt-4 flex flex-wrap items-center gap-2">
            <input type="hidden" name="id" value={c.id} />
            <select name="estado" defaultValue={c.estado} aria-label="Estado de pago" className={INPUT}>
              {Object.entries(ESTADOS).map(([v, n]) => (
                <option key={v} value={v}>{n}</option>
              ))}
            </select>
            <button type="submit" className={BTN}>Guardar estado</button>
          </form>
        </section>
      )}

      {gestion && (
        <section className={`${CARD} mt-8 p-6`}>
          <h2 className="text-sm font-semibold">Datos de la compra</h2>
          <form action={editarCompra} className="mt-4 grid gap-3 sm:grid-cols-3">
            <input type="hidden" name="id" value={c.id} />
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Fecha</span>
              <input name="fecha" type="date" required defaultValue={c.fecha} className={`${INPUT} mt-1.5 w-full`} />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Factura</span>
              <input name="numero_factura" maxLength={40} defaultValue={c.numero_factura ?? ""} className={`${INPUT} mt-1.5 w-full`} />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Notas</span>
              <input name="notas" maxLength={500} defaultValue={c.notas ?? ""} className={`${INPUT} mt-1.5 w-full`} />
            </label>
            <div className="flex items-end gap-2 sm:col-span-3">
              <button type="submit" className={BTN}>Guardar datos</button>
            </div>
          </form>
        </section>
      )}

      {gestion && (
        <section className={`${CARD} mt-8 p-6`}>
          <h2 className="text-sm font-semibold">Eliminar compra</h2>
          <p className="mt-0.5 text-xs text-ink-muted">Borra la compra y sus insumos. No cambia el costo de los insumos.</p>
          <form action={eliminarCompra} className="mt-4">
            <input type="hidden" name="id" value={c.id} />
            <button type="submit" className={`${BTN_GHOST} text-negative`}>Eliminar compra</button>
          </form>
        </section>
      )}
    </>
  );
}
