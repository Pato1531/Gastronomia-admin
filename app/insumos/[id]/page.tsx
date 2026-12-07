import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, CARD, INPUT } from "@/components/ui";
import { formatARS } from "@/lib/format";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { editarInsumo } from "../actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
};

export default async function EditarInsumoPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { error, ok } = await searchParams;
  if (!UUID.test(id)) notFound();

  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");

  const supabase = await createClient();
  const { data } = await supabase
    .from("insumos")
    .select("id, nombre, grupo, unidad, costo_unitario, activo")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();

  const i = data as { id: string; nombre: string; grupo: string; unidad: string; costo_unitario: number | string; activo: boolean };

  const [{ data: comprasData }, { data: manualData }] = await Promise.all([
    supabase
      .from("compra_items")
      .select("cantidad, precio_unitario, compras!inner(fecha, numero_factura, proveedores(nombre))")
      .eq("insumo_id", id)
      .order("fecha", { referencedTable: "compras", ascending: false }),
    supabase
      .from("insumo_costos_manual")
      .select("costo_unitario, vigente_desde")
      .eq("insumo_id", id)
      .order("vigente_desde", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);

  type CompraHist = {
    cantidad: number | string;
    precio_unitario: number | string;
    compras: { fecha: string; numero_factura: string | null; proveedores: { nombre: string } | null } | null;
  };
  const compras = (comprasData ?? []) as unknown as CompraHist[];
  const manuales = (manualData ?? []) as Array<{ costo_unitario: number | string; vigente_desde: string }>;
  const hayCompras = compras.length > 0;

  const fecha = (iso: string) => {
    const [anio, mes, dia] = iso.split("-");
    return `${dia}/${mes}/${anio}`;
  };

  return (
    <>
      <div className="mb-4">
        <Link href="/insumos" className="text-sm text-ink-muted hover:text-ink">← Insumos</Link>
      </div>
      <PageHeader title={i.nombre} description={`${i.grupo} · ${i.unidad}`} conPeriodo={false} />

      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}
      {ok === "1" && <div className="mb-6"><Aviso tipo="ok">Cambios guardados.</Aviso></div>}

      <section className={`${CARD} p-6`}>
        <form action={editarInsumo} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="id" value={i.id} />
          <label className="block sm:col-span-2">
            <span className="text-xs font-medium text-ink-muted">Nombre</span>
            <input name="nombre" required maxLength={120} defaultValue={i.nombre} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Grupo</span>
            <select name="grupo" defaultValue={i.grupo} className={`${INPUT} mt-1.5 w-full`}>
              <option value="Panino">Panino</option>
              <option value="Boom">Boom</option>
              <option value="La Rebozada">La Rebozada</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Unidad</span>
            <select name="unidad" defaultValue={i.unidad} className={`${INPUT} mt-1.5 w-full`}>
              <option value="kg">kg</option>
              <option value="litro">litro</option>
              <option value="unidad">unidad</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Costo manual (se usa solo si no hay compras)</span>
            <input name="costo" inputMode="decimal" required defaultValue={String(i.costo_unitario).replace(".", ",")} className={`${INPUT} mt-1.5 w-full text-right tabular-nums`} />
          </label>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" name="activo" defaultChecked={i.activo} className="size-4 accent-forest" />
            Activo (si está apagado, no aparece al armar recetas ni compras)
          </label>
          <div className="sm:col-span-2">
            <button type="submit" className={BTN}>Guardar cambios</button>
          </div>
        </form>
      </section>

      <section className={`${CARD} mt-6 overflow-x-auto p-6`}>
        <h2 className="text-sm font-semibold">Historial de compras</h2>
        <p className="mt-1 text-xs text-ink-subtle">
          {hayCompras
            ? "El costo vigente es el precio de la compra más reciente."
            : "Todavía no hay compras de este insumo. Se usa el costo manual."}
        </p>
        <table className="mt-4 w-full min-w-[480px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="py-2 font-medium">Fecha</th>
              <th className="py-2 font-medium">Proveedor</th>
              <th className="py-2 font-medium">Factura</th>
              <th className="py-2 text-right font-medium">Cantidad</th>
              <th className="py-2 text-right font-medium">Precio unitario</th>
            </tr>
          </thead>
          <tbody>
            {compras.map((c, n) => (
              <tr key={n} className="border-b border-line last:border-0">
                <td className="py-2">{c.compras ? fecha(c.compras.fecha) : "—"}</td>
                <td className="py-2 text-ink-muted">{c.compras?.proveedores?.nombre ?? "—"}</td>
                <td className="py-2 text-ink-muted">{c.compras?.numero_factura ?? "—"}</td>
                <td className="py-2 text-right tabular-nums">{String(c.cantidad)}</td>
                <td className="py-2 text-right tabular-nums">{formatARS(Number(c.precio_unitario))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={`${CARD} mt-6 overflow-x-auto p-6`}>
        <h2 className="text-sm font-semibold">Cambios de costo manual</h2>
        <table className="mt-4 w-full min-w-[320px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="py-2 font-medium">Vigente desde</th>
              <th className="py-2 text-right font-medium">Costo</th>
            </tr>
          </thead>
          <tbody>
            {manuales.map((m, n) => (
              <tr key={n} className="border-b border-line last:border-0">
                <td className="py-2">{fecha(m.vigente_desde)}</td>
                <td className="py-2 text-right tabular-nums">{formatARS(Number(m.costo_unitario))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
