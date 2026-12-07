import Link from "next/link";
import { redirect } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { EncabezadoOrden } from "@/components/encabezado-orden";
import { leerOrden, ordenar } from "@/lib/orden";
import { Aviso, BTN, BTN_GHOST, CARD, INPUT } from "@/components/ui";
import { formatARS, formatPct } from "@/lib/format";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { crearProducto, guardarComision } from "./actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = {
  searchParams: Promise<{ marca?: string; canal?: string; error?: string; orden?: string; dir?: string }>;
};

const CLAVES_ORDEN = ["producto", "marca", "canal", "precio", "costo", "ingreso", "ganancia", "margen"] as const;

type Margen = {
  producto_id: string;
  producto: string;
  marca_id: string;
  marca: string;
  canal: string;
  precio_final: number | string;
  sin_costo: boolean;
  ingreso_neto: number | string;
  costo_insumos: number | string;
  ganancia: number | string | null;
  margen_pct: number | string | null;
  margen_bruto_pct: number | null;
};

type Comision = {
  marca_id: string;
  canal_id: string;
  comision_total_pct: number | string | null;
  marcas: { nombre: string } | null;
  canales: { codigo: string } | null;
};

function Etiqueta({ children, alerta = false }: { children: React.ReactNode; alerta?: boolean }) {
  return (
    <span
      className={`ml-2 rounded px-1.5 py-0.5 text-[11px] font-medium ${
        alerta ? "bg-negative/10 text-negative" : "bg-canvas text-ink-muted"
      }`}
    >
      {children}
    </span>
  );
}

export default async function ProductosPage({ searchParams }: Props) {
  const { marca = "", canal = "", error, orden: ordenParam, dir: dirParam } = await searchParams;
  const orden = leerOrden({ orden: ordenParam, dir: dirParam }, CLAVES_ORDEN);
  const filtrosUrl = Object.fromEntries(Object.entries({ marca, canal }).filter(([, v]) => v));

  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");
  const esDueno = perfil?.rol === "dueno";

  const supabase = await createClient();

  let consultaMargen = supabase.from("v_margen_producto").select("*").order("producto");
  if (UUID.test(marca)) consultaMargen = consultaMargen.eq("marca_id", marca);
  if (/^[a-z_]+$/.test(canal)) consultaMargen = consultaMargen.eq("canal", canal);

  const [
    { data: marcasData },
    { data: canalesData },
    { data: margenData },
    { data: comisionesData },
    { data: sinPrecioData },
  ] = await Promise.all([
    supabase.from("marcas").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("canales").select("id, codigo, nombre").eq("activo", true).order("codigo"),
    consultaMargen,
    supabase.from("marca_canales").select("marca_id, canal_id, comision_total_pct, marcas(nombre), canales(codigo)"),
    // Productos con insumos sin costo vigente (ni compra ni costo manual): margen sobreestimado.
    supabase.from("v_producto_costo").select("producto_id").gt("lineas_sin_costo", 0),
  ]);

  const marcas = (marcasData ?? []) as Array<{ id: string; nombre: string }>;
  const canales = (canalesData ?? []) as Array<{ id: string; codigo: string; nombre: string }>;
  const { data: activosData } = await supabase.from("productos").select("id").eq("activo", true);
  const activos = new Set((activosData ?? []).map((p: { id: string }) => p.id));
  // Margen bruto = (ingreso − costo de insumos) ÷ ingreso. Es el mismo que en Resumen y Métricas.
  const filas = ((margenData ?? []) as unknown as Margen[])
    .filter((f) => activos.has(f.producto_id))
    .map((f) => {
      const ingreso = Number(f.ingreso_neto);
      const bruto = ingreso - Number(f.costo_insumos);
      return {
        ...f,
        margen_bruto_pct: f.sin_costo || ingreso <= 0 ? null : (bruto / ingreso) * 100,
      };
      });
  // Se muestran todas las combinaciones de marca y canal activas. Las que no tienen fila
  // todavía aparecen como "Sin cargar": guardarComision las crea al guardar.
  const comisionPorClave = new Map(
    ((comisionesData ?? []) as unknown as Comision[]).map((c) => [`${c.marca_id}|${c.canal_id}`, c] as const),
  );
  const combinaciones: Comision[] = [
    ...((comisionesData ?? []) as unknown as Comision[]),
    ...((marcasData ?? []) as Array<{ id: string; nombre: string }>).flatMap((m) =>
      ((canalesData ?? []) as Array<{ id: string; codigo: string }>)
        .filter((c) => !comisionPorClave.has(`${m.id}|${c.id}`))
        .map((c) => ({
          marca_id: m.id,
          canal_id: c.id,
          comision_total_pct: null,
          marcas: { nombre: m.nombre },
          canales: { codigo: c.codigo },
        })),
    ),
  ];
  const comisiones = combinaciones.sort((a, b) =>
    (a.marcas?.nombre ?? "").localeCompare(b.marcas?.nombre ?? "") ||
    (a.canales?.codigo ?? "").localeCompare(b.canales?.codigo ?? "")
  );
  const incompletos = new Set(
    (sinPrecioData ?? []).map((r: { producto_id: string }) => r.producto_id)
  );

  const conMargen = filas.filter((f) => !f.sin_costo && f.margen_bruto_pct !== null);
  const promedio = conMargen.length
    ? conMargen.reduce((s, f) => s + Number(f.margen_bruto_pct), 0) / conMargen.length
    : null;
  const costoIncompleto = filas.filter((f) => f.sin_costo || incompletos.has(f.producto_id)).length;

  const filasOrdenadas = ordenar(filas, orden, {
    producto: (f) => f.producto,
    marca: (f) => f.marca,
    canal: (f) => f.canal,
    precio: (f) => Number(f.precio_final),
    costo: (f) => (f.sin_costo ? null : Number(f.costo_insumos)),
    ingreso: (f) => Number(f.ingreso_neto),
    ganancia: (f) => (f.sin_costo || f.ganancia === null ? null : Number(f.ganancia)),
    margen: (f) => (f.sin_costo || f.margen_bruto_pct === null ? null : Number(f.margen_bruto_pct)),
  });
  const encabezado = (etiqueta: string, clave: (typeof CLAVES_ORDEN)[number], alinear: "left" | "right" = "left") => (
    <EncabezadoOrden
      etiqueta={etiqueta}
      clave={clave}
      activa={orden?.clave ?? null}
      dir={orden?.dir ?? "asc"}
      base="/productos"
      filtros={filtrosUrl}
      alinear={alinear}
    />
  );

  return (
    <>
      <PageHeader
        title="Productos y costos"
        description="Costo de cada receta, precio por canal y margen. El margen bruto se calcula sobre el precio de venta."
        conPeriodo={false}
      />

      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}

      <section className="mb-6 grid gap-4 sm:grid-cols-3">
        <KpiCard label="Productos con precio" value={String(filas.length)} hint="Por canal, con los filtros aplicados" />
        <KpiCard
          label="Margen bruto promedio"
          value={promedio === null ? "—" : formatPct(promedio)}
          hint="Promedio simple por producto. No pondera por ventas."
        />
        <KpiCard
          label="Costo incompleto"
          value={String(costoIncompleto)}
          hint="Sin receta o con insumos sin precio."
          tone={costoIncompleto > 0 ? "negative" : "default"}
        />
      </section>

      <form className="mb-4 flex flex-wrap items-center gap-2">
        {orden && <input type="hidden" name="orden" value={orden.clave} />}
        {orden && <input type="hidden" name="dir" value={orden.dir} />}
        <select name="marca" defaultValue={marca} aria-label="Marca" className={INPUT}>
          <option value="">Todas las marcas</option>
          {marcas.map((m) => (
            <option key={m.id} value={m.id}>{m.nombre}</option>
          ))}
        </select>
        <select name="canal" defaultValue={canal} aria-label="Canal" className={INPUT}>
          <option value="">Todos los canales</option>
          {canales.map((c) => (
            <option key={c.id} value={c.codigo}>{c.nombre}</option>
          ))}
        </select>
        <button type="submit" className={BTN_GHOST}>Filtrar</button>
      </form>

      <div className={`${CARD} overflow-x-auto`}>
        <table className="w-full min-w-[800px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">{encabezado("Producto", "producto")}</th>
              <th className="py-3 font-medium">{encabezado("Marca", "marca")}</th>
              <th className="py-3 font-medium">{encabezado("Canal", "canal")}</th>
              <th className="py-3 text-right font-medium">{encabezado("Precio", "precio", "right")}</th>
              <th className="py-3 text-right font-medium">{encabezado("Costo", "costo", "right")}</th>
              <th className="py-3 text-right font-medium">{encabezado("Ingreso neto", "ingreso", "right")}</th>
              <th className="py-3 text-right font-medium">{encabezado("Contribución", "ganancia", "right")}</th>
              <th className="px-5 py-3 text-right font-medium">{encabezado("Margen bruto", "margen", "right")}</th>
            </tr>
          </thead>
          <tbody>
            {filas.length === 0 && (
              <tr>
                <td colSpan={8} className="px-5 py-10 text-center text-ink-muted">
                  No hay productos con precio para este filtro.
                </td>
              </tr>
            )}
            {filasOrdenadas.map((f) => {
              const sinDatos = f.sin_costo;
              const margenTono =
                f.margen_bruto_pct === null ? "" : f.margen_bruto_pct >= 0 ? "text-positive" : "text-negative";
              return (
                <tr key={`${f.producto_id}-${f.canal}`} className="border-b border-line last:border-0">
                  <td className="px-5 py-3">
                    <Link href={`/productos/${f.producto_id}`} className="font-medium hover:text-petrol">
                      {f.producto}
                    </Link>
                    {sinDatos && <Etiqueta alerta>Sin receta</Etiqueta>}
                    {!sinDatos && incompletos.has(f.producto_id) && <Etiqueta alerta>Insumo sin precio</Etiqueta>}
                  </td>
                  <td className="py-3 text-ink-muted">{f.marca}</td>
                  <td className="py-3 text-ink-muted">{f.canal}</td>
                  <td className="py-3 text-right tabular-nums">{formatARS(f.precio_final)}</td>
                  <td className="py-3 text-right tabular-nums">{sinDatos ? "—" : formatARS(f.costo_insumos)}</td>
                  <td className="py-3 text-right tabular-nums">{formatARS(f.ingreso_neto)}</td>
                  <td className="py-3 text-right tabular-nums">{sinDatos ? "—" : formatARS(f.ganancia)}</td>
                  <td className={`px-5 py-3 text-right font-medium tabular-nums ${margenTono}`}>
                    {sinDatos ? "—" : formatPct(f.margen_bruto_pct)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section className={`${CARD} mt-8`}>
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold">Comisiones por marca y canal</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Porcentaje todo incluido: comisión, IVA, fee y ads. {esDueno ? "Editable por el dueño." : "Solo el dueño puede modificarlo."}
          </p>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">Marca</th>
              <th className="py-3 font-medium">Canal</th>
              <th className="px-5 py-3 text-right font-medium">Comisión total</th>
            </tr>
          </thead>
          <tbody>
            {comisiones.map((c) => (
              <tr key={`${c.marca_id}-${c.canal_id}`} className="border-b border-line last:border-0">
                <td className="px-5 py-3 font-medium">{c.marcas?.nombre}</td>
                <td className="py-3 text-ink-muted">{c.canales?.codigo}</td>
                <td className="px-5 py-2">
                  {esDueno ? (
                    <form action={guardarComision} className="flex items-center justify-end gap-2">
                      <input type="hidden" name="marca_id" value={c.marca_id} />
                      <input type="hidden" name="canal_id" value={c.canal_id} />
                      <input
                        name="comision_total_pct"
                        inputMode="decimal"
                        placeholder="Sin cargar"
                        defaultValue={c.comision_total_pct === null ? "" : String(c.comision_total_pct).replace(".", ",")}
                        aria-label={`Comisión de ${c.marcas?.nombre} en ${c.canales?.codigo}`}
                        className={`${INPUT} w-24 text-right tabular-nums`}
                      />
                      <span className="text-ink-muted">%</span>
                      <button type="submit" className={BTN_GHOST}>Guardar</button>
                    </form>
                  ) : (
                    <p className="text-right tabular-nums">{c.comision_total_pct === null ? "Sin cargar" : formatPct(c.comision_total_pct)}</p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={`${CARD} mt-8 p-6`}>
        <h2 className="text-sm font-semibold">Nuevo producto</h2>
        <p className="mt-0.5 text-xs text-ink-muted">Después de crearlo, cargás su receta y sus precios.</p>
        <form action={crearProducto} className="mt-4 grid gap-3 sm:grid-cols-[2fr_1.5fr_1.5fr_auto] sm:items-end">
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Nombre</span>
            <input name="nombre" required maxLength={120} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Marca</span>
            <select name="marca_id" required defaultValue="" className={`${INPUT} mt-1.5 w-full`}>
              <option value="" disabled>Elegí una marca</option>
              {marcas.map((m) => (
                <option key={m.id} value={m.id}>{m.nombre}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Categoría (opcional)</span>
            <input name="categoria" maxLength={80} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <button type="submit" className={BTN}>Crear</button>
        </form>
      </section>

      <p className="mt-8 text-xs text-ink-subtle">
        Ingreso = precio de venta (las marcas son monotributo, sin IVA discriminado). Margen bruto = (ingreso − costo de insumos) ÷ ingreso. Contribución = lo que queda después de regalía y comisión.
      </p>
    </>
  );
}
