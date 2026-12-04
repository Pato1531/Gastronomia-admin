import { redirect } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN_GHOST, CARD, INPUT } from "@/components/ui";
import { formatARS, formatNum, formatPct } from "@/lib/format";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";

type Props = {
  searchParams: Promise<{ anio?: string; marca?: string; canal?: string }>;
};

type Fila = {
  periodo: string;
  marca_id: string;
  marca: string;
  canal_id: string;
  canal: string;
  unidades: number | string;
  ventas_brutas: number | string;
  ingreso_neto: number | string;
  comision: number | string;
  regalia: number | string;
  costo_insumos: number | string;
  ganancia: number | string;
  productos_sin_costo_completo: number | string;
};

type Resumen = {
  clave: string;
  unidades: number;
  ventas: number;
  ingresoNeto: number;
  ganancia: number;
  margen: number | null;
  filasSinCosto: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resumir(filas: Fila[], claveDe: (f: Fila) => string): Resumen[] {
  const grupos = new Map<string, Resumen>();
  for (const f of filas) {
    const clave = claveDe(f);
    const g = grupos.get(clave) ?? {
      clave, unidades: 0, ventas: 0, ingresoNeto: 0, ganancia: 0, margen: null, filasSinCosto: 0,
    };
    g.unidades += Number(f.unidades);
    g.ventas += Number(f.ventas_brutas);
    g.ingresoNeto += Number(f.ingreso_neto);
    g.ganancia += Number(f.ganancia);
    g.filasSinCosto += Number(f.productos_sin_costo_completo);
    grupos.set(clave, g);
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, margen: g.ingresoNeto > 0 ? (g.ganancia / g.ingresoNeto) * 100 : null }))
    .sort((a, b) => a.clave.localeCompare(b.clave));
}

function etiquetaMes(iso: string) {
  const [anio, mes] = iso.split("-");
  const nombres = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
  return `${nombres[Number(mes) - 1]} ${anio}`;
}

function TablaResumen({ titulo, filas, consolidado, etiqueta }: {
  titulo: string;
  filas: Resumen[];
  consolidado: Resumen | null;
  etiqueta: (clave: string) => string;
}) {
  return (
    <section className={`${CARD} mt-6 overflow-x-auto`}>
      <h2 className="px-5 pt-5 text-sm font-semibold">{titulo}</h2>
      <table className="mt-3 w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
            <th className="px-5 py-3 font-medium">{titulo.split(" ").pop()}</th>
            <th className="py-3 text-right font-medium">Unidades</th>
            <th className="py-3 text-right font-medium">Ventas brutas</th>
            <th className="py-3 text-right font-medium">Ingreso neto</th>
            <th className="py-3 text-right font-medium">Ganancia</th>
            <th className="px-5 py-3 text-right font-medium">Margen</th>
          </tr>
        </thead>
        <tbody>
          {filas.length === 0 && (
            <tr>
              <td colSpan={6} className="px-5 py-8 text-center text-ink-muted">Sin ventas para este filtro.</td>
            </tr>
          )}
          {filas.map((f) => (
            <tr key={f.clave} className="border-b border-line">
              <td className="px-5 py-3 font-medium">{etiqueta(f.clave)}</td>
              <td className="py-3 text-right tabular-nums">{formatNum(f.unidades)}</td>
              <td className="py-3 text-right tabular-nums">{formatARS(f.ventas)}</td>
              <td className="py-3 text-right tabular-nums">{formatARS(f.ingresoNeto)}</td>
              <td className={`py-3 text-right tabular-nums ${f.ganancia < 0 ? "text-negative" : ""}`}>{formatARS(f.ganancia)}</td>
              <td className="px-5 py-3 text-right tabular-nums">
                {formatPct(f.margen)}
                {f.filasSinCosto > 0 && <span className="ml-2 text-xs text-negative">costo incompleto</span>}
              </td>
            </tr>
          ))}
          {consolidado && filas.length > 0 && (
            <tr className="bg-canvas font-semibold">
              <td className="px-5 py-3">Consolidado</td>
              <td className="py-3 text-right tabular-nums">{formatNum(consolidado.unidades)}</td>
              <td className="py-3 text-right tabular-nums">{formatARS(consolidado.ventas)}</td>
              <td className="py-3 text-right tabular-nums">{formatARS(consolidado.ingresoNeto)}</td>
              <td className="py-3 text-right tabular-nums">{formatARS(consolidado.ganancia)}</td>
              <td className="px-5 py-3 text-right tabular-nums">{formatPct(consolidado.margen)}</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

export default async function MetricasPage({ searchParams }: Props) {
  const { anio, marca = "", canal = "" } = await searchParams;
  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");

  const anioActual = new Date().getFullYear();
  const anioElegido = /^\d{4}$/.test(anio ?? "") ? Number(anio) : anioActual;

  const supabase = await createClient();
  let consulta = supabase
    .from("v_metricas_mensual")
    .select("periodo, marca_id, marca, canal_id, canal, unidades, ventas_brutas, ingreso_neto, comision, regalia, costo_insumos, ganancia, productos_sin_costo_completo")
    .gte("periodo", `${anioElegido}-01-01`)
    .lt("periodo", `${anioElegido + 1}-01-01`);
  if (UUID.test(marca)) consulta = consulta.eq("marca_id", marca);
  if (UUID.test(canal)) consulta = consulta.eq("canal_id", canal);

  const [{ data: filasData, error }, { data: marcasData }, { data: canalesData }] = await Promise.all([
    consulta,
    supabase.from("marcas").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("canales").select("id, nombre").eq("activo", true).order("codigo"),
  ]);

  const filas = (filasData ?? []) as unknown as Fila[];
  const marcas = (marcasData ?? []) as Array<{ id: string; nombre: string }>;
  const canales = (canalesData ?? []) as Array<{ id: string; nombre: string }>;

  const [total] = resumir(filas, () => "total");
  const porMarca = resumir(filas, (f) => f.marca);
  const porCanal = resumir(filas, (f) => f.canal);
  const porMes = resumir(filas, (f) => f.periodo);
  const hayCostoIncompleto = filas.some((f) => Number(f.productos_sin_costo_completo) > 0);

  const anios = [anioActual - 1, anioActual, anioActual + 1];

  return (
    <>
      <PageHeader
        title="Métricas"
        description="Margen real por marca, canal y mes, con las ventas importadas y el costo vigente de cada mes."
        conPeriodo={false}
      />

      <form className="mb-6 flex flex-wrap items-center gap-2">
        <select name="anio" defaultValue={String(anioElegido)} aria-label="Año" className={INPUT}>
          {anios.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select name="marca" defaultValue={UUID.test(marca) ? marca : ""} aria-label="Marca" className={INPUT}>
          <option value="">Todas las marcas</option>
          {marcas.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
        </select>
        <select name="canal" defaultValue={UUID.test(canal) ? canal : ""} aria-label="Canal" className={INPUT}>
          <option value="">Todos los canales</option>
          {canales.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        <button type="submit" className={BTN_GHOST}>Filtrar</button>
      </form>

      {error && <div className="mb-6"><Aviso tipo="error">No se pudieron cargar las métricas.</Aviso></div>}
      {hayCostoIncompleto && (
        <div className="mb-6">
          <Aviso tipo="error">
            Algunos productos tienen insumos sin costo en ese mes. Su margen está sobreestimado.
          </Aviso>
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Ventas brutas" value={formatARS(total?.ventas ?? 0)} hint={`Año ${anioElegido}`} />
        <KpiCard label="Unidades" value={formatNum(total?.unidades ?? 0)} />
        <KpiCard
          label="Ganancia"
          value={formatARS(total?.ganancia ?? 0)}
          tone={(total?.ganancia ?? 0) < 0 ? "negative" : "positive"}
          hint="Después de costo, comisión y regalía"
        />
        <KpiCard label="Margen" value={formatPct(total?.margen ?? null)} hint="Sobre ingreso neto, sin IVA" />
      </section>

      <TablaResumen
        titulo="Margen por marca"
        filas={porMarca}
        consolidado={total ?? null}
        etiqueta={(c) => c}
      />
      <TablaResumen
        titulo="Margen por canal"
        filas={porCanal}
        consolidado={total ?? null}
        etiqueta={(c) => c}
      />
      <TablaResumen
        titulo="Evolución por mes"
        filas={porMes}
        consolidado={total ?? null}
        etiqueta={etiquetaMes}
      />
    </>
  );
}
