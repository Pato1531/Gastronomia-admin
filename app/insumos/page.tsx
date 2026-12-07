import Link from "next/link";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, BTN_GHOST, CARD, INPUT } from "@/components/ui";
import { formatARS } from "@/lib/format";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { actualizarCosto, crearInsumo } from "./actions";
import { EncabezadoOrden } from "@/components/encabezado-orden";
import { leerOrden, ordenar } from "@/lib/orden";

const GRUPOS = ["Panino", "Boom", "La Rebozada"];
const UNIDADES = ["kg", "litro", "unidad"];

type Props = {
  searchParams: Promise<{ grupo?: string; q?: string; error?: string; ok?: string; orden?: string; dir?: string }>;
};

const CLAVES_ORDEN = ["insumo", "grupo", "unidad", "costo"] as const;

type Fila = {
  id: string;
  nombre: string;
  grupo: string;
  unidad: string;
  costo_unitario?: number | string;
};

export default async function InsumosPage({ searchParams }: Props) {
  const { grupo = "", q = "", error, ok, orden: ordenParam, dir: dirParam } = await searchParams;
  const orden = leerOrden({ orden: ordenParam, dir: dirParam }, CLAVES_ORDEN);
  const filtrosUrl = Object.fromEntries(Object.entries({ grupo, q }).filter(([, v]) => v));
  const perfil = await getPerfil();
  const gestion = puedeGestionar(perfil?.rol);

  // El empleado ve el catálogo pero no los costos: no se piden a la base.
  const columnas = gestion
    ? "id, nombre, grupo, unidad, costo_unitario"
    : "id, nombre, grupo, unidad";

  const supabase = await createClient();
  let consulta = supabase.from("insumos").select(columnas).order("grupo").order("nombre");
  if (GRUPOS.includes(grupo)) consulta = consulta.eq("grupo", grupo);
  const busqueda = q.trim().replace(/[%_,()]/g, "").slice(0, 60);
  if (busqueda) consulta = consulta.ilike("nombre", `%${busqueda}%`);

  const { data, error: errorLectura } = await consulta;
  const filas = (data ?? []) as unknown as Fila[];

  // Costo vigente: precio de la última compra. Si nunca se compró, el costo manual.
  const vigentes = new Map<string, { costo: number | string | null; ultimaCompra: string | null }>();
  if (gestion && filas.length > 0) {
    const { data: vig } = await supabase
      .from("v_insumo_costo_vigente")
      .select("insumo_id, costo_unitario, ultima_compra")
      .in("insumo_id", filas.map((f) => f.id));
    for (const v of (vig ?? []) as Array<{ insumo_id: string; costo_unitario: number | string | null; ultima_compra: string | null }>) {
      vigentes.set(v.insumo_id, { costo: v.costo_unitario, ultimaCompra: v.ultima_compra });
    }
  }

  const costoDe = (f: Fila) => Number(vigentes.get(f.id)?.costo ?? 0);
  const manualDe = (f: Fila) => Number(f.costo_unitario ?? 0);
  const origenDe = (f: Fila) => {
    const fecha = vigentes.get(f.id)?.ultimaCompra;
    if (!fecha) return "Costo manual";
    const [anio, mes, dia] = fecha.split("-");
    return `Compra ${dia}/${mes}/${anio}`;
  };
  const sinPrecio = filas.filter((f) => gestion && costoDe(f) === 0).length;

  const filasOrdenadas = ordenar(filas, orden, {
    insumo: (f) => f.nombre,
    grupo: (f) => f.grupo,
    unidad: (f) => f.unidad,
    costo: (f) => (gestion ? costoDe(f) : null),
  });
  const encabezado = (etiqueta: string, clave: (typeof CLAVES_ORDEN)[number], alinear: "left" | "right" = "left") => (
    <EncabezadoOrden
      etiqueta={etiqueta}
      clave={clave}
      activa={orden?.clave ?? null}
      dir={orden?.dir ?? "asc"}
      base="/insumos"
      filtros={filtrosUrl}
      alinear={alinear}
    />
  );
  const colSpan = gestion ? 5 : 3;

  return (
    <>
      <PageHeader
        title="Insumos"
        description="El costo vigente es el de la última compra. Si el insumo nunca se compró, se usa el costo manual. Los cambios se reflejan en los productos que lo usan."
        conPeriodo={false}
      />

      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}
      {ok === "1" && <div className="mb-6"><Aviso tipo="ok">Insumo guardado.</Aviso></div>}
      {errorLectura && <div className="mb-6"><Aviso tipo="error">No se pudieron cargar los insumos.</Aviso></div>}

      {gestion && (
        <section className="mb-6 grid gap-4 sm:grid-cols-2">
          <KpiCard label="Insumos en la lista" value={String(filas.length)} hint="Con los filtros aplicados" />
          <KpiCard
            label="Sin costo cargado"
            value={String(sinPrecio)}
            hint="Los productos que los usan muestran un margen sobreestimado."
            tone={sinPrecio > 0 ? "negative" : "default"}
          />
        </section>
      )}

      <form className="mb-4 flex flex-wrap items-center gap-2">
        {orden && <input type="hidden" name="orden" value={orden.clave} />}
        {orden && <input type="hidden" name="dir" value={orden.dir} />}
        <select name="grupo" defaultValue={grupo} aria-label="Grupo" className={INPUT}>
          <option value="">Todos los grupos</option>
          {GRUPOS.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
        <input name="q" defaultValue={q} placeholder="Buscar insumo" className={`${INPUT} w-56`} />
        <button type="submit" className={BTN_GHOST}>Filtrar</button>
      </form>

      <div className={`${CARD} overflow-x-auto`}>
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">{encabezado("Insumo", "insumo")}</th>
              <th className="py-3 font-medium">{encabezado("Grupo", "grupo")}</th>
              <th className="py-3 font-medium">{encabezado("Unidad", "unidad")}</th>
              {gestion && <th className="py-3 text-right font-medium">{encabezado("Costo vigente", "costo", "right")}</th>}
              {gestion && <th className="px-5 py-3 text-right font-medium">Actualizar</th>}
            </tr>
          </thead>
          <tbody>
            {filas.length === 0 && (
              <tr>
                <td colSpan={colSpan} className="px-5 py-10 text-center text-ink-muted">
                  No hay insumos para este filtro.
                </td>
              </tr>
            )}
            {filasOrdenadas.map((f) => (
              <tr key={f.id} className="border-b border-line last:border-0">
                <td className="px-5 py-3 font-medium">
                  {gestion ? (
                    <Link href={`/insumos/${f.id}`} className="hover:text-petrol">{f.nombre}</Link>
                  ) : (
                    f.nombre
                  )}
                </td>
                <td className="py-3 text-ink-muted">{f.grupo}</td>
                <td className="py-3 text-ink-muted">{f.unidad}</td>
                {gestion && (
                  <td className="py-3 text-right tabular-nums">
                    {costoDe(f) === 0 ? (
                      <span className="text-negative">Sin precio</span>
                    ) : (
                      formatARS(costoDe(f))
                    )}
                    <div className="text-xs text-ink-subtle">{origenDe(f)}</div>
                  </td>
                )}
                {gestion && (
                  <td className="px-5 py-2">
                    {vigentes.get(f.id)?.ultimaCompra ? (
                      <p className="text-right text-xs text-ink-subtle">Toma el precio de la compra</p>
                    ) : (
                      <form action={actualizarCosto} className="flex items-center justify-end gap-2">
                        <input type="hidden" name="id" value={f.id} />
                        <input
                          name="costo"
                          inputMode="decimal"
                          placeholder="0,00"
                          defaultValue={String(manualDe(f)).replace(".", ",")}
                          aria-label={`Costo manual de ${f.nombre}`}
                          className={`${INPUT} w-28 text-right tabular-nums`}
                        />
                        <button type="submit" className={BTN_GHOST}>Guardar</button>
                      </form>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {gestion && (
        <section className={`${CARD} mt-8 p-6`}>
          <h2 className="text-sm font-semibold">Nuevo insumo</h2>
          <form
            action={crearInsumo}
            className="mt-4 grid gap-3 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end"
          >
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Nombre</span>
              <input name="nombre" required maxLength={120} className={`${INPUT} mt-1.5 w-full`} />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Grupo</span>
              <select name="grupo" required defaultValue="Panino" className={`${INPUT} mt-1.5 w-full`}>
                {GRUPOS.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Unidad</span>
              <select name="unidad" required defaultValue="kg" className={`${INPUT} mt-1.5 w-full`}>
                {UNIDADES.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Costo unitario</span>
              <input name="costo" inputMode="decimal" placeholder="1650,50" className={`${INPUT} mt-1.5 w-full text-right tabular-nums`} />
            </label>
            <button type="submit" className={BTN}>Agregar</button>
          </form>
        </section>
      )}
    </>
  );
}
