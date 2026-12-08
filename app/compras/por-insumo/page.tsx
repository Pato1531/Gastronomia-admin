import Link from "next/link";
import { redirect } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { EncabezadoOrden } from "@/components/encabezado-orden";
import { Aviso, BTN, BTN_GHOST, CARD, INPUT } from "@/components/ui";
import { formatARS, formatNum, formatPct } from "@/lib/format";
import { gastoPorInsumo, leerFiltrosGasto } from "@/lib/gasto-insumos";
import { MESES } from "@/lib/gastos";
import { leerOrden, ordenar } from "@/lib/orden";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";

type Props = {
  searchParams: Promise<{ mes?: string; anio?: string; marca?: string; proveedor?: string; orden?: string; dir?: string }>;
};

const BASE = "/compras/por-insumo";
const CLAVES_ORDEN = ["insumo", "grupo", "unidad", "cantidad", "gasto", "precio", "porcentaje"] as const;

export default async function GastoPorInsumoPage({ searchParams }: Props) {
  const sp = await searchParams;
  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");

  const filtros = leerFiltrosGasto(sp);
  const orden = leerOrden({ orden: sp.orden, dir: sp.dir }, CLAVES_ORDEN, { clave: "gasto", dir: "desc" });

  const supabase = await createClient();
  const [{ filas, total, truncado, error }, { data: marcasData }, { data: proveedoresData }] = await Promise.all([
    gastoPorInsumo(filtros),
    supabase.from("marcas").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("proveedores").select("id, nombre").eq("activo", true).order("nombre"),
  ]);
  const marcas = (marcasData ?? []) as Array<{ id: string; nombre: string }>;
  const proveedores = (proveedoresData ?? []) as Array<{ id: string; nombre: string }>;

  const filasOrdenadas = ordenar(filas, orden, {
    insumo: (f) => f.insumo,
    grupo: (f) => f.grupo,
    unidad: (f) => f.unidad,
    cantidad: (f) => f.cantidad,
    gasto: (f) => f.gasto,
    precio: (f) => f.precio,
    porcentaje: (f) => f.porcentaje,
  });

  const filtrosUrl: Record<string, string> = {
    mes: String(filtros.mes),
    anio: String(filtros.anio),
    ...(filtros.marca ? { marca: filtros.marca } : {}),
    ...(filtros.proveedor ? { proveedor: filtros.proveedor } : {}),
  };
  const qsExport = new URLSearchParams(filtrosUrl).toString();
  const periodo = filtros.mes === 0 ? `Año ${filtros.anio}` : `${MESES[filtros.mes - 1]} ${filtros.anio}`;

  const encabezado = (etiqueta: string, clave: (typeof CLAVES_ORDEN)[number], alinear: "left" | "right" = "left") => (
    <EncabezadoOrden
      etiqueta={etiqueta}
      clave={clave}
      activa={orden?.clave ?? null}
      dir={orden?.dir ?? "asc"}
      base={BASE}
      filtros={filtrosUrl}
      alinear={alinear}
    />
  );

  const anios = [filtros.anio - 1, filtros.anio, filtros.anio + 1];

  return (
    <>
      <PageHeader
        title="Gasto por insumo"
        description="Cuánto se gastó en cada insumo según las líneas de compra, con IVA. No incluye envíos, descuentos ni redondeos de cada factura."
        conPeriodo={false}
      />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Link href="/compras" className={BTN_GHOST}>Volver a compras</Link>
      </div>

      <form className="mb-6 flex flex-wrap items-end gap-2">
        <select name="mes" defaultValue={String(filtros.mes)} aria-label="Mes" className={INPUT}>
          <option value="0">Año completo</option>
          {MESES.map((nombre, i) => <option key={nombre} value={i + 1}>{nombre}</option>)}
        </select>
        <select name="anio" defaultValue={String(filtros.anio)} aria-label="Año" className={INPUT}>
          {anios.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select name="marca" defaultValue={filtros.marca} aria-label="Marca" className={INPUT}>
          <option value="">Todas las marcas</option>
          {marcas.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
        </select>
        <select name="proveedor" defaultValue={filtros.proveedor} aria-label="Proveedor" className={INPUT}>
          <option value="">Todos los proveedores</option>
          {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
        <button type="submit" className={BTN_GHOST}>Filtrar</button>
        <a href={`${BASE}/csv?${qsExport}`} className={BTN}>Exportar CSV</a>
      </form>

      {error && <div className="mb-6"><Aviso tipo="error">No se pudo leer el gasto: {error}</Aviso></div>}
      {truncado && (
        <div className="mb-6">
          <Aviso tipo="error">Hay más líneas de compra de las que se pueden sumar en una vista. Achicá el período.</Aviso>
        </div>
      )}

      <section className="mb-6 grid gap-4 sm:grid-cols-3">
        <KpiCard label="Gasto con IVA" value={formatARS(total)} hint={periodo} />
        <KpiCard label="Insumos comprados" value={formatNum(filas.length)} hint="Con al menos una compra en el período" />
        <KpiCard
          label="Insumo que más pesa"
          value={filasOrdenadas.length ? formatPct(Math.max(...filas.map((f) => f.porcentaje ?? 0))) : "—"}
          hint={filas.length ? [...filas].sort((a, b) => b.gasto - a.gasto)[0].insumo : "Sin compras en el período"}
        />
      </section>

      <section className={`${CARD} overflow-x-auto`}>
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">{encabezado("Insumo", "insumo")}</th>
              <th className="py-3 font-medium">{encabezado("Grupo", "grupo")}</th>
              <th className="py-3 font-medium">{encabezado("Unidad", "unidad")}</th>
              <th className="py-3 text-right font-medium">{encabezado("Cantidad", "cantidad", "right")}</th>
              <th className="py-3 text-right font-medium">{encabezado("Gasto con IVA", "gasto", "right")}</th>
              <th className="py-3 text-right font-medium">{encabezado("Precio promedio", "precio", "right")}</th>
              <th className="px-5 py-3 text-right font-medium">{encabezado("% del gasto", "porcentaje", "right")}</th>
            </tr>
          </thead>
          <tbody>
            {filasOrdenadas.length === 0 && (
              <tr><td colSpan={7} className="px-5 py-10 text-center text-ink-muted">No hay compras con insumos en este período.</td></tr>
            )}
            {filasOrdenadas.map((f) => (
              <tr key={f.insumo_id} className="border-b border-line last:border-0">
                <td className="px-5 py-3 font-medium">{f.insumo}</td>
                <td className="py-3 text-ink-muted">{f.grupo ?? "—"}</td>
                <td className="py-3 text-ink-muted">{f.unidad}</td>
                <td className="py-3 text-right tabular-nums">{formatNum(f.cantidad)}</td>
                <td className="py-3 text-right font-medium tabular-nums">{formatARS(f.gasto)}</td>
                <td className="py-3 text-right tabular-nums">{f.precio === null ? "—" : formatARS(f.precio)}</td>
                <td className="px-5 py-3 text-right tabular-nums">{formatPct(f.porcentaje)}</td>
              </tr>
            ))}
          </tbody>
          {filas.length > 0 && (
            <tfoot>
              <tr className="bg-canvas font-semibold">
                <td colSpan={4} className="px-5 py-3">Total</td>
                <td className="py-3 text-right tabular-nums">{formatARS(total)}</td>
                <td />
                <td className="px-5 py-3 text-right tabular-nums">{formatPct(filas.length ? 100 : null)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </section>

      <p className="mt-4 text-xs text-ink-subtle">
        El precio promedio es gasto dividido cantidad comprada, en la unidad del insumo. Si una factura vieja no tiene el IVA por línea, su gasto puede estar mal hasta que se reedite.
      </p>
    </>
  );
}
