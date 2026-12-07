import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, BTN_GHOST, CARD, INPUT } from "@/components/ui";
import { formatARS, formatNum, formatPct } from "@/lib/format";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import {
  editarProducto,
  actualizarLinea,
  agregarLinea,
  eliminarLinea,
  guardarPrecio,
} from "../actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
};

type Linea = {
  id: string;
  cantidad: number | string;
  merma_pct: number | string;
  insumo_id: string;
  insumos: { nombre: string; unidad: string; costo_unitario: number | string; grupo: string } | null;
};

type InsumoOpcion = { id: string; nombre: string; unidad: string; grupo: string };

type Margen = {
  canal: string;
  precio_final: number | string;
  ingreso_neto: number | string;
  regalia: number | string;
  comision: number | string;
  costo_insumos: number | string;
  ganancia: number | string;
  margen_pct: number | string | null;
  sin_costo: boolean;
};

export default async function ProductoPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { error, ok } = await searchParams;

  if (!UUID.test(id)) notFound();

  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");

  const supabase = await createClient();
  const [
    { data: producto },
    { data: lineasData },
    { data: costoData },
    { data: canalesData },
    { data: preciosData },
    { data: margenData },
    { data: insumosData },
  ] = await Promise.all([
    supabase
      .from("productos")
      .select("id, nombre, categoria, marca_id, marcas(nombre, grupo)")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("receta_items")
      .select("id, cantidad, merma_pct, insumo_id, insumos(nombre, unidad, costo_unitario, grupo)")
      .eq("producto_id", id),
    supabase.from("v_producto_costo").select("costo, lineas_receta").eq("producto_id", id).maybeSingle(),
    supabase.from("canales").select("id, codigo, nombre").eq("activo", true).order("codigo"),
    supabase.from("precios").select("canal_id, precio").eq("producto_id", id),
    supabase
      .from("v_margen_producto")
      .select("canal, precio_final, ingreso_neto, regalia, comision, costo_insumos, ganancia, margen_pct, sin_costo")
      .eq("producto_id", id),
    supabase.from("insumos").select("id, nombre, unidad, grupo, costo_unitario").eq("activo", true).order("nombre"),
  ]);

  if (!producto) notFound();

  const { data: marcasData } = await supabase.from("marcas").select("id, nombre").eq("activa", true).order("nombre");
  const marcasOpciones = (marcasData ?? []) as Array<{ id: string; nombre: string }>;
  const datos = producto as unknown as { nombre: string; categoria: string | null; marca_id: string; activo: boolean };

  const marca = producto.marcas as unknown as { nombre: string; grupo: string | null } | null;
  const lineas = (lineasData ?? []) as unknown as Linea[];
  const canales = (canalesData ?? []) as Array<{ id: string; codigo: string; nombre: string }>;
  const precios = (preciosData ?? []) as Array<{ canal_id: string; precio: number | string }>;
  const margenes = (margenData ?? []) as unknown as Margen[];

  // Las marcas Panino y Nino tienen grupo nulo en la base: usan el grupo Panino de los insumos.
  // Goat y La Rebozada no tienen grupo definido todavía: ven todos los insumos.
  const GRUPO_INSUMOS_POR_MARCA: Record<string, string> = { Panino: "Panino", Nino: "Panino" };
  // La Rebozada usa insumos de varios grupos (algunos compartidos con Panino): ve todos los activos.
  const VEN_TODOS_LOS_INSUMOS = ["La Rebozada"];
  const grupoInsumos = VEN_TODOS_LOS_INSUMOS.includes(marca?.nombre ?? "")
    ? null
    : marca?.grupo ?? GRUPO_INSUMOS_POR_MARCA[marca?.nombre ?? ""] ?? null;

  // Solo se ofrecen insumos del grupo de la marca que todavía no están en la receta.
  const enReceta = new Set(lineas.map((l) => l.insumo_id));
  const disponibles = ((insumosData ?? []) as InsumoOpcion[]).filter(
    (i) => !enReceta.has(i.id) && (!grupoInsumos || i.grupo === grupoInsumos)
  );

  const precioPorCanal = new Map(precios.map((p): [string, number | string] => [p.canal_id, p.precio]));
  const margenPorCanal = new Map(margenes.map((m): [string, Margen] => [m.canal, m]));

  // Costo vigente de cada insumo (última compra, o costo manual si nunca se compró).
  // Es el mismo que usan el costo de receta y el margen. El costo manual ya no se usa acá.
  const idsLineas = lineas.map((l) => l.insumo_id);
  const { data: vigentesData } = idsLineas.length > 0
    ? await supabase
        .from("v_insumo_costo_vigente")
        .select("insumo_id, costo_unitario, ultima_compra")
        .in("insumo_id", idsLineas)
    : { data: [] as Array<{ insumo_id: string; costo_unitario: number | string | null; ultima_compra: string | null }> };
  const vigentes = new Map(
    ((vigentesData ?? []) as Array<{ insumo_id: string; costo_unitario: number | string | null; ultima_compra: string | null }>)
      .map((v) => [v.insumo_id, v] as const),
  );
  const costoDeLinea = (l: Linea) => Number(vigentes.get(l.insumo_id)?.costo_unitario ?? 0);
  const origenDeLinea = (l: Linea) => {
    const fecha = vigentes.get(l.insumo_id)?.ultima_compra;
    if (!fecha) return "costo manual";
    const [anio, mes, dia] = fecha.split("-");
    return `compra ${dia}/${mes}/${anio}`;
  };

  const costo = Number(costoData?.costo ?? 0);
  const cantidadLineas = Number(costoData?.lineas_receta ?? 0);
  const insumosSinPrecio = lineas.filter((l) => costoDeLinea(l) === 0).length;

  return (
    <>
      <div className="mb-4">
        <Link href="/productos" className="text-sm text-ink-muted hover:text-ink">
          ← Productos y costos
        </Link>
      </div>

      <PageHeader
        title={producto.nombre}
        description={[marca?.nombre ?? "Sin marca", producto.categoria].filter(Boolean).join(" · ")}
        conPeriodo={false}
      />

      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}
      {ok === "linea" && <div className="mb-6"><Aviso tipo="ok">Insumo agregado a la receta.</Aviso></div>}
      {cantidadLineas === 0 && (
        <div className="mb-6">
          <Aviso>Este producto no tiene receta. Hasta cargarla, no se calcula su margen.</Aviso>
        </div>
      )}
      {insumosSinPrecio > 0 && (
        <div className="mb-6">
          <Aviso tipo="error">
            {insumosSinPrecio} insumo(s) sin costo cargado. El costo de este producto está subestimado.
          </Aviso>
        </div>
      )}

      <section className="mb-8 grid gap-4 sm:grid-cols-3">
        <KpiCard label="Costo de receta" value={formatARS(costo)} hint={`${cantidadLineas} línea(s)`} />
        <KpiCard label="Canales con precio" value={String(precios.length)} hint={`De ${canales.length} canal(es)`} />
        <KpiCard
          label="Insumos sin precio"
          value={String(insumosSinPrecio)}
          tone={insumosSinPrecio > 0 ? "negative" : "default"}
        />
      </section>

      {/* Datos del producto */}
      <section className={`${CARD} mb-8 p-6`}>
        <h2 className="text-sm font-semibold">Datos del producto</h2>
        <form action={editarProducto} className="mt-4 grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="id" value={id} />
          <label className="block sm:col-span-2">
            <span className="text-xs font-medium text-ink-muted">Nombre</span>
            <input name="nombre" required maxLength={120} defaultValue={datos.nombre} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Marca</span>
            <select name="marca_id" required defaultValue={datos.marca_id} className={`${INPUT} mt-1.5 w-full`}>
              {marcasOpciones.map((m) => (
                <option key={m.id} value={m.id}>{m.nombre}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Categoría (opcional)</span>
            <input name="categoria" maxLength={80} defaultValue={datos.categoria ?? ""} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="activo" defaultChecked={datos.activo} className="size-4 accent-forest" />
            Activo (si está apagado, no aparece en Productos y costos)
          </label>
          <div className="sm:col-span-2">
            <button type="submit" className={BTN}>Guardar datos</button>
          </div>
        </form>
      </section>

      {/* Receta */}
      <section className={`${CARD} mb-8 overflow-x-auto`}>
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold">Receta</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Cantidad en la unidad del insumo. La merma se suma al consumo.
          </p>
        </div>
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">Insumo</th>
              <th className="py-3 text-right font-medium">Cantidad</th>
              <th className="py-3 text-right font-medium">Merma %</th>
              <th className="py-3 text-right font-medium">Costo de línea</th>
              <th className="px-5 py-3 text-right font-medium">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {lineas.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-ink-muted">
                  Todavía no tiene insumos.
                </td>
              </tr>
            )}
            {lineas.map((l) => {
              const costoUnitario = costoDeLinea(l);
              const costoLinea = Number(l.cantidad) * (1 + Number(l.merma_pct) / 100) * costoUnitario;
              const formId = `linea-${l.id}`;
              return (
                <tr key={l.id} className="border-b border-line last:border-0">
                  <td className="px-5 py-3">
                    <span className="font-medium">{l.insumos?.nombre ?? "—"}</span>
                    <span className="ml-2 text-xs text-ink-subtle">{l.insumos?.unidad}</span>
                    {costoUnitario === 0 && <span className="ml-2 text-xs text-negative">sin precio</span>}
                  </td>
                  <td className="py-2 text-right">
                    <input
                      form={formId}
                      name="cantidad"
                      inputMode="decimal"
                      defaultValue={String(l.cantidad).replace(".", ",")}
                      aria-label={`Cantidad de ${l.insumos?.nombre}`}
                      className={`${INPUT} w-24 text-right tabular-nums`}
                    />
                  </td>
                  <td className="py-2 text-right">
                    <input
                      form={formId}
                      name="merma_pct"
                      inputMode="decimal"
                      defaultValue={String(l.merma_pct).replace(".", ",")}
                      aria-label={`Merma de ${l.insumos?.nombre}`}
                      className={`${INPUT} w-20 text-right tabular-nums`}
                    />
                  </td>
                  <td className="py-3 text-right tabular-nums">
                    {formatARS(costoLinea)}
                    <span className="block text-xs text-ink-subtle">{origenDeLinea(l)}</span>
                  </td>
                  <td className="px-5 py-2">
                    <div className="flex items-center justify-end gap-2">
                      <form id={formId} action={actualizarLinea}>
                        <input type="hidden" name="id" value={l.id} />
                        <input type="hidden" name="producto_id" value={id} />
                        <button type="submit" className={BTN_GHOST}>Guardar</button>
                      </form>
                      <form action={eliminarLinea}>
                        <input type="hidden" name="id" value={l.id} />
                        <input type="hidden" name="producto_id" value={id} />
                        <button type="submit" className={`${BTN_GHOST} text-negative`}>Quitar</button>
                      </form>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* Agregar insumo */}
      <section className={`${CARD} mb-8 p-6`}>
        <h2 className="text-sm font-semibold">Agregar insumo a la receta</h2>
        {disponibles.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">No hay insumos disponibles para esta marca.</p>
        ) : (
          <form action={agregarLinea} className="mt-4 grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
            <input type="hidden" name="producto_id" value={id} />
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Insumo</span>
              <select name="insumo_id" required defaultValue="" className={`${INPUT} mt-1.5 w-full`}>
                <option value="" disabled>Elegí un insumo</option>
                {disponibles.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.nombre} ({i.unidad})
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Cantidad</span>
              <input name="cantidad" inputMode="decimal" required placeholder="0,25" className={`${INPUT} mt-1.5 w-full text-right tabular-nums`} />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Merma %</span>
              <input name="merma_pct" inputMode="decimal" defaultValue="0" className={`${INPUT} mt-1.5 w-full text-right tabular-nums`} />
            </label>
            <button type="submit" className={BTN}>Agregar</button>
          </form>
        )}
      </section>

      {/* Precios por canal */}
      <section className={`${CARD} mb-8`}>
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold">Precios por canal</h2>
          <p className="mt-0.5 text-xs text-ink-muted">Precio de carta final, con IVA incluido. Ej: 17000 o 17000,50.</p>
        </div>
        <div className="divide-y divide-line">
          {canales.map((c) => (
            <form key={c.id} action={guardarPrecio} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <input type="hidden" name="producto_id" value={id} />
              <input type="hidden" name="canal_id" value={c.id} />
              <span className="text-sm font-medium">{c.nombre}</span>
              <div className="flex items-center gap-2">
                <input
                  name="precio"
                  inputMode="decimal"
                  defaultValue={precioPorCanal.has(c.id) ? String(precioPorCanal.get(c.id)).replace(".", ",") : ""}
                  placeholder="0"
                  aria-label={`Precio en ${c.nombre}`}
                  className={`${INPUT} w-36 text-right tabular-nums`}
                />
                <button type="submit" className={BTN_GHOST}>Guardar</button>
              </div>
            </form>
          ))}
        </div>
      </section>

      {/* Desglose de margen por canal */}
      <section className={`${CARD} overflow-x-auto`}>
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold">Margen por canal</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Margen bruto = ingreso − costo de insumos, sobre ingreso (mismo criterio que Resumen y Métricas). Contribución = margen bruto − regalía − comisión.
          </p>
        </div>
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">Canal</th>
              <th className="py-3 text-right font-medium">Precio</th>
              <th className="py-3 text-right font-medium">Ingreso neto</th>
              <th className="py-3 text-right font-medium">Regalía</th>
              <th className="py-3 text-right font-medium">Comisión</th>
              <th className="py-3 text-right font-medium">Costo</th>
              <th className="py-3 text-right font-medium">Margen bruto</th>
              <th className="py-3 text-right font-medium">Margen bruto %</th>
              <th className="px-5 py-3 text-right font-medium">Contribución</th>
            </tr>
          </thead>
          <tbody>
            {canales.map((c) => {
              const m = margenPorCanal.get(c.codigo);
              if (!m) {
                return (
                  <tr key={c.id} className="border-b border-line last:border-0">
                    <td className="px-5 py-3 font-medium">{c.nombre}</td>
                    <td colSpan={8} className="px-5 py-3 text-right text-ink-subtle">Sin precio cargado</td>
                  </tr>
                );
              }
              const sinDatos = m.sin_costo;
              const brutoPct = Number(m.ingreso_neto) > 0 ? ((Number(m.ingreso_neto) - Number(m.costo_insumos)) / Number(m.ingreso_neto)) * 100 : null;
              const tono = brutoPct === null ? "" : brutoPct >= 0 ? "text-positive" : "text-negative";
              return (
                <tr key={c.id} className="border-b border-line last:border-0">
                  <td className="px-5 py-3 font-medium">{c.nombre}</td>
                  <td className="py-3 text-right tabular-nums">{formatARS(m.precio_final)}</td>
                  <td className="py-3 text-right tabular-nums">{formatARS(m.ingreso_neto)}</td>
                  <td className="py-3 text-right tabular-nums">{formatARS(m.regalia)}</td>
                  <td className="py-3 text-right tabular-nums">{formatARS(m.comision)}</td>
                  <td className="py-3 text-right tabular-nums">{sinDatos ? "—" : formatARS(m.costo_insumos)}</td>
                  <td className="py-3 text-right tabular-nums">{sinDatos ? "—" : formatARS(Number(m.ingreso_neto) - Number(m.costo_insumos))}</td>
                  <td className={`py-3 text-right font-medium tabular-nums ${tono}`}>
                    {sinDatos ? "—" : formatPct(brutoPct)}
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums">{sinDatos ? "—" : formatARS(m.ganancia)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}
