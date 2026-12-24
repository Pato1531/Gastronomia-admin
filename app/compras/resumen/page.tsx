import Link from "next/link";
import { redirect } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { BTN, BTN_GHOST, CARD, INPUT } from "@/components/ui";
import { lunesDe } from "@/lib/caja";
import { gastoPorInsumo, leerFiltrosGasto } from "@/lib/gasto-insumos";
import { formatARS, formatPct } from "@/lib/format";
import { MESES } from "@/lib/gastos";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { rangoSemana } from "@/lib/semanas";
import { createClient } from "@/lib/supabase/server";

type Props = {
  searchParams: Promise<{ mes?: string; anio?: string; marca?: string; proveedor?: string }>;
};

type CompraResumen = {
  fecha: string;
  total: number | string;
  estado: string;
  proveedor_id: string | null;
  proveedores: { nombre: string } | null;
};

type Acumulado = { cantidad: number; total: number; pendiente: number };

const sumar = (acc: Acumulado, c: CompraResumen) => {
  const monto = Number(c.total);
  acc.cantidad += 1;
  acc.total += monto;
  if (c.estado === "pendiente" || c.estado === "parcial") acc.pendiente += monto;
  return acc;
};
const vacio = (): Acumulado => ({ cantidad: 0, total: 0, pendiente: 0 });

export default async function ResumenComprasPage({ searchParams }: Props) {
  const sp = await searchParams;
  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");

  const filtros = leerFiltrosGasto(sp);
  const supabase = await createClient();

  let consulta = supabase
    .from("compras")
    .select("fecha, total, estado, proveedor_id, proveedores(nombre)")
    .gte("fecha", filtros.desde)
    .lt("fecha", filtros.hasta);
  if (filtros.marca) consulta = consulta.eq("marca_id", filtros.marca);
  if (filtros.proveedor) consulta = consulta.eq("proveedor_id", filtros.proveedor);

  const [{ data: comprasData }, insumos, { data: marcasData }, { data: proveedoresData }] = await Promise.all([
    consulta,
    gastoPorInsumo(filtros),
    supabase.from("marcas").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("proveedores").select("id, nombre").eq("activo", true).order("nombre"),
  ]);
  const compras = (comprasData ?? []) as unknown as CompraResumen[];
  const marcas = (marcasData ?? []) as Array<{ id: string; nombre: string }>;
  const proveedores = (proveedoresData ?? []) as Array<{ id: string; nombre: string }>;

  const total = compras.reduce((s, c) => s + Number(c.total), 0);
  const pendiente = compras
    .filter((c) => c.estado === "pendiente" || c.estado === "parcial")
    .reduce((s, c) => s + Number(c.total), 0);

  // Por semana: de lunes a domingo, la más reciente primero.
  const porSemana = new Map<string, Acumulado>();
  for (const c of compras) {
    const semana = lunesDe(c.fecha);
    porSemana.set(semana, sumar(porSemana.get(semana) ?? vacio(), c));
  }
  const semanas = [...porSemana.entries()].sort((a, b) => b[0].localeCompare(a[0]));

  // Por proveedor: el que más se compró, arriba.
  const porProveedor = new Map<string, { nombre: string } & Acumulado>();
  for (const c of compras) {
    const clave = c.proveedor_id ?? "sin";
    const previo = porProveedor.get(clave) ?? { nombre: c.proveedores?.nombre ?? "Sin proveedor", ...vacio() };
    porProveedor.set(clave, { nombre: previo.nombre, ...sumar(previo, c) });
  }
  const proveedoresOrdenados = [...porProveedor.values()].sort((a, b) => b.total - a.total);

  const topInsumos = [...insumos.filas].sort((a, b) => b.gasto - a.gasto).slice(0, 15);

  const qs = new URLSearchParams({
    mes: String(filtros.mes),
    anio: String(filtros.anio),
    ...(filtros.marca ? { marca: filtros.marca } : {}),
    ...(filtros.proveedor ? { proveedor: filtros.proveedor } : {}),
  }).toString();

  const anios = [filtros.anio - 1, filtros.anio, filtros.anio + 1];
  const periodo = filtros.mes === 0 ? `Año ${filtros.anio}` : `${MESES[filtros.mes - 1]} ${filtros.anio}`;

  return (
    <>
      <PageHeader
        title="Resumen de compras"
        description="Cuánto compraste por semana, por proveedor y por insumo, y cuánto sigue pendiente de pago."
        conPeriodo={false}
      />

      <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs text-ink-muted">
          Mes
          <select name="mes" defaultValue={String(filtros.mes)} className={INPUT}>
            <option value="0">Todo el año</option>
            {MESES.map((m, i) => (
              <option key={m} value={String(i + 1)}>{m}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-ink-muted">
          Año
          <select name="anio" defaultValue={String(filtros.anio)} className={INPUT}>
            {anios.map((a) => (
              <option key={a} value={String(a)}>{a}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-ink-muted">
          Marca
          <select name="marca" defaultValue={filtros.marca} className={INPUT}>
            <option value="">Todas las marcas</option>
            {marcas.map((m) => (
              <option key={m.id} value={m.id}>{m.nombre}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-ink-muted">
          Proveedor
          <select name="proveedor" defaultValue={filtros.proveedor} className={INPUT}>
            <option value="">Todos los proveedores</option>
            {proveedores.map((p) => (
              <option key={p.id} value={p.id}>{p.nombre}</option>
            ))}
          </select>
        </label>
        <button className={BTN}>Ver</button>
      </form>

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Compras del período" value={formatARS(total)} hint={`${compras.length} compra(s) · ${periodo}`} />
        <KpiCard
          label="Pendiente de pago"
          value={formatARS(pendiente)}
          hint="Compras sin pagar en este período"
          tone={pendiente > 0 ? "negative" : undefined}
        />
        <KpiCard
          label="Promedio por semana"
          value={formatARS(semanas.length > 0 ? total / semanas.length : 0)}
          hint={`Sobre ${semanas.length} semana(s) con compras`}
        />
      </div>

      <section className={`${CARD} mt-6 overflow-hidden`}>
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold">Por semana</h2>
          <p className="mt-1 text-xs text-ink-subtle">Semanas de lunes a domingo, según la fecha de cada compra.</p>
        </div>
        {semanas.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-muted">No hay compras en este período.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-subtle">
              <tr className="border-b border-line">
                <th className="px-5 py-3 font-medium">Semana</th>
                <th className="py-3 text-right font-medium">Compras</th>
                <th className="py-3 text-right font-medium">Total</th>
                <th className="py-3 text-right font-medium">Pendiente</th>
              </tr>
            </thead>
            <tbody>
              {semanas.map(([semana, a]) => (
                <tr key={semana} className="border-b border-line last:border-0">
                  <td className="px-5 py-3 font-medium">{rangoSemana(semana)}</td>
                  <td className="py-3 text-right tabular-nums">{a.cantidad}</td>
                  <td className="py-3 text-right tabular-nums">{formatARS(a.total)}</td>
                  <td className={`py-3 text-right tabular-nums ${a.pendiente > 0 ? "text-negative" : "text-ink-subtle"}`}>{a.pendiente > 0 ? formatARS(a.pendiente) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={`${CARD} mt-6 overflow-hidden`}>
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold">Por proveedor</h2>
          <p className="mt-1 text-xs text-ink-subtle">Ordenado de mayor a menor gasto del período.</p>
        </div>
        {proveedoresOrdenados.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-muted">No hay compras en este período.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-subtle">
              <tr className="border-b border-line">
                <th className="px-5 py-3 font-medium">Proveedor</th>
                <th className="py-3 text-right font-medium">Compras</th>
                <th className="py-3 text-right font-medium">Total</th>
                <th className="py-3 text-right font-medium">% del período</th>
                <th className="py-3 text-right font-medium">Pendiente</th>
              </tr>
            </thead>
            <tbody>
              {proveedoresOrdenados.map((p) => (
                <tr key={p.nombre} className="border-b border-line last:border-0">
                  <td className="px-5 py-3 font-medium">{p.nombre}</td>
                  <td className="py-3 text-right tabular-nums">{p.cantidad}</td>
                  <td className="py-3 text-right tabular-nums">{formatARS(p.total)}</td>
                  <td className="py-3 text-right tabular-nums">{formatPct(total > 0 ? p.total / total : 0)}</td>
                  <td className={`py-3 text-right tabular-nums ${p.pendiente > 0 ? "text-negative" : "text-ink-subtle"}`}>{p.pendiente > 0 ? formatARS(p.pendiente) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={`${CARD} mt-6 overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold">Por insumo</h2>
            <p className="mt-1 text-xs text-ink-subtle">Los 15 que más pesaron. Suma solo las líneas de insumo: envíos y ajustes no aparecen acá.</p>
          </div>
          <Link href={`/compras/por-insumo?${qs}`} className={BTN_GHOST}>Ver todos los insumos</Link>
        </div>
        {topInsumos.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-muted">No hay insumos comprados en este período.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-subtle">
              <tr className="border-b border-line">
                <th className="px-5 py-3 font-medium">Insumo</th>
                <th className="py-3 text-right font-medium">Cantidad</th>
                <th className="py-3 text-right font-medium">Gasto</th>
                <th className="py-3 text-right font-medium">% del período</th>
              </tr>
            </thead>
            <tbody>
              {topInsumos.map((f) => (
                <tr key={f.insumo} className="border-b border-line last:border-0">
                  <td className="px-5 py-3 font-medium">{f.insumo}</td>
                  <td className="py-3 text-right tabular-nums">{f.cantidad} {f.unidad}</td>
                  <td className="py-3 text-right tabular-nums">{formatARS(f.gasto)}</td>
                  <td className="py-3 text-right tabular-nums">{formatPct(f.porcentaje)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
