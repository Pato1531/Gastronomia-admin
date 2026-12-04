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
  empresa: string;
  canal_id: string;
  canal: string;
  ventas_brutas: number | string;
  ingreso_neto: number | string;
  costo_asignado: number | string | null;
  ganancia: number | string | null;
};

type Resumen = {
  clave: string;
  ventas: number;
  ingresoConCosto: number;
  ganancia: number;
  costo: number;
  margen: number | null;
  filasSinCosto: number;
  meses: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function etiquetaMes(iso: string) {
  const [anio, mes] = iso.split("-");
  return `${MESES[Number(mes) - 1]} ${anio}`;
}

/** Suma por grupo. El margen solo usa filas con costo: las demás se cuentan aparte. */
function resumir(filas: Fila[], claveDe: (f: Fila) => string): Resumen[] {
  const grupos = new Map<string, Resumen & { periodos: Set<string> }>();
  for (const f of filas) {
    const clave = claveDe(f);
    const g = grupos.get(clave) ?? {
      clave, ventas: 0, ingresoConCosto: 0, ganancia: 0, costo: 0,
      margen: null, filasSinCosto: 0, meses: 0, periodos: new Set<string>(),
    };
    g.ventas += Number(f.ventas_brutas);
    g.periodos.add(f.periodo);
    if (f.costo_asignado === null || f.ganancia === null) {
      g.filasSinCosto += 1;
    } else {
      g.ingresoConCosto += Number(f.ingreso_neto);
      g.ganancia += Number(f.ganancia);
      g.costo += Number(f.costo_asignado);
    }
    grupos.set(clave, g);
  }
  return [...grupos.values()]
    .map(({ periodos, ...g }) => ({
      ...g,
      meses: periodos.size,
      margen: g.ingresoConCosto > 0 ? (g.ganancia / g.ingresoConCosto) * 100 : null,
    }))
    .sort((a, b) => a.clave.localeCompare(b.clave));
}

function Tabla({ titulo, columna, filas, consolidado, etiqueta }: {
  titulo: string;
  columna: string;
  filas: Resumen[];
  consolidado: Resumen | null;
  etiqueta?: (clave: string) => string;
}) {
  const mostrar = etiqueta ?? ((c: string) => c);
  return (
    <section className={`${CARD} mt-6 overflow-x-auto`}>
      <h2 className="px-5 pt-5 text-sm font-semibold">{titulo}</h2>
      <table className="mt-3 w-full min-w-[760px] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
            <th className="px-5 py-3 font-medium">{columna}</th>
            <th className="py-3 text-right font-medium">Meses</th>
            <th className="py-3 text-right font-medium">Venta facturada</th>
            <th className="py-3 text-right font-medium">Costo</th>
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
              <td className="px-5 py-3 font-medium">{mostrar(f.clave)}</td>
              <td className="py-3 text-right tabular-nums">{formatNum(f.meses)}</td>
              <td className="py-3 text-right tabular-nums">{formatARS(f.ventas)}</td>
              <td className="py-3 text-right tabular-nums">{f.filasSinCosto ? "—" : formatARS(f.costo)}</td>
              <td className={`py-3 text-right tabular-nums ${f.ganancia < 0 ? "text-negative" : ""}`}>
                {f.filasSinCosto ? "—" : formatARS(f.ganancia)}
              </td>
              <td className="px-5 py-3 text-right tabular-nums">
                {formatPct(f.margen)}
                {f.filasSinCosto > 0 && (
                  <span className="ml-2 text-xs text-negative">{f.filasSinCosto} sin compras</span>
                )}
              </td>
            </tr>
          ))}
          {consolidado && filas.length > 0 && (
            <tr className="bg-canvas font-semibold">
              <td className="px-5 py-3">Consolidado</td>
              <td className="py-3 text-right tabular-nums">{formatNum(consolidado.meses)}</td>
              <td className="py-3 text-right tabular-nums">{formatARS(consolidado.ventas)}</td>
              <td className="py-3 text-right tabular-nums">{formatARS(consolidado.costo)}</td>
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
    .from("v_margen_canal_mensual")
    .select("periodo, marca_id, marca, empresa, canal_id, canal, ventas_brutas, ingreso_neto, costo_asignado, ganancia")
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
  const porEmpresa = resumir(filas, (f) => f.empresa);
  const porMarca = resumir(filas, (f) => f.marca);
  const porCanal = resumir(filas, (f) => f.canal);
  const porMes = resumir(filas, (f) => f.periodo);
  const filasSinCosto = filas.filter((f) => f.costo_asignado === null).length;

  const anios = [anioActual - 1, anioActual, anioActual + 1];

  return (
    <>
      <PageHeader
        title="Métricas"
        description="Margen por empresa, marca y canal, a partir de las ventas facturadas y las compras de insumos de cada mes."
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
      {filasSinCosto > 0 && (
        <div className="mb-6">
          <Aviso tipo="error">
            {filasSinCosto} filas no tienen compras de insumos cargadas en su mes. Su costo y margen no se calculan hasta que cargues esas compras.
          </Aviso>
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Venta facturada" value={formatARS(total?.ventas ?? 0)} hint={`Año ${anioElegido}`} />
        <KpiCard
          label="Ganancia"
          value={total?.filasSinCosto ? "—" : formatARS(total?.ganancia ?? 0)}
          tone={(total?.ganancia ?? 0) < 0 ? "negative" : "positive"}
          hint="Después de costo, comisión y regalía"
        />
        <KpiCard label="Margen" value={formatPct(total?.margen ?? null)} hint="Sobre ingreso neto, sin IVA" />
        <KpiCard label="Meses con datos" value={formatNum(total?.meses ?? 0)} hint="Algunas marcas empezaron a mitad de año" />
      </section>

      <Tabla titulo="Margen por empresa" columna="Empresa" filas={porEmpresa} consolidado={total ?? null} />
      <Tabla titulo="Margen por marca" columna="Marca" filas={porMarca} consolidado={total ?? null} />
      <Tabla titulo="Margen por canal" columna="Canal" filas={porCanal} consolidado={total ?? null} />
      <Tabla titulo="Evolución por mes" columna="Mes" filas={porMes} consolidado={total ?? null} etiqueta={etiquetaMes} />
    </>
  );
}
