import { redirect } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN_GHOST, CARD, INPUT } from "@/components/ui";
import { formatARS, formatPct } from "@/lib/format";
import { CATEGORIAS, MESES, mesActualBA, rangoMes } from "@/lib/gastos";
import { getPerfil, puedeVerFinanzas } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";

type Props = { searchParams: Promise<{ anio?: string; mes?: string }> };

const COMPARTIDO = "Compartido";
const SIN_EMPRESA = "Sin empresa";

/** Suma un monto en una columna (empresa) de una línea. */
function sumar(mapa: Map<string, number>, columna: string, monto: number) {
  mapa.set(columna, (mapa.get(columna) ?? 0) + monto);
}

/** Primer día del mes anterior a una fecha ISO (YYYY-MM-DD). */
function mesAnteriorIso(iso: string): string {
  const d = new Date(`${iso.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 10);
}

type Fila = {
  etiqueta: string;
  valores: Map<string, number | null>;
  total: number | null;
  destacada?: boolean;
  negativa?: boolean;
  esPorcentaje?: boolean;
  /** Porcentaje sobre el ingreso de cada columna, mostrado entre paréntesis (ej. CMV). */
  pctIngreso?: Map<string, number | null>;
  pctIngresoTotal?: number | null;
};

export default async function ResultadoPage({ searchParams }: Props) {
  const sp = await searchParams;
  const perfil = await getPerfil();
  // Finanzas: solo dueño. La administrativa no las ve.
  if (!puedeVerFinanzas(perfil?.rol)) redirect("/insumos");

  const actual = mesActualBA();
  const anio = /^\d{4}$/.test(sp.anio ?? "") ? Number(sp.anio) : actual.anio;
  const mes = /^(1[0-2]|[1-9])$/.test(sp.mes ?? "") ? Number(sp.mes) : actual.mes;
  const { desde, hasta } = rangoMes(anio, mes);

  const supabase = await createClient();
  // La regalía se paga al mes siguiente: la de este mes sale de las ventas del mes anterior.
  const desdeRegalia = mesAnteriorIso(desde);
  const [{ data: margenData }, { data: regaliaData }, { data: comprasData }, { data: gastosData }, { data: operativosData }] = await Promise.all([
    supabase
      .from("v_margen_canal_mensual")
      .select("empresa, ventas_brutas, ingreso_neto, comision")
      .eq("periodo", desde),
    supabase
      .from("v_margen_canal_mensual")
      .select("empresa, regalia")
      .eq("periodo", desdeRegalia),
    supabase.from("compras").select("total, marcas(grupo)").gte("fecha", desde).lt("fecha", hasta),
    supabase.from("gastos").select("categoria, monto, marcas(grupo)").gte("fecha", desde).lt("fecha", hasta),
    // Líneas de compra que no son de ningún producto: salen del CMV y van a gastos operativos.
    supabase
      .from("compra_items")
      .select("subtotal, compras!inner(fecha, marcas(grupo))")
      .eq("destino", "operativo")
      .gte("compras.fecha", desde)
      .lt("compras.fecha", hasta),
  ]);
  const sinVentasMesAnterior = (regaliaData ?? []).length === 0;

  // Acumuladores por línea. Cada mapa: columna (empresa) -> monto.
  const ventas = new Map<string, number>();
  const ingreso = new Map<string, number>();
  const regalia = new Map<string, number>();
  const comision = new Map<string, number>();
  const cmv = new Map<string, number>();
  const gastosCat = new Map<string, Map<string, number>>();

  for (const f of (margenData ?? []) as Array<{ empresa: string; ventas_brutas: number | string; ingreso_neto: number | string; comision: number | string }>) {
    sumar(ventas, f.empresa, Number(f.ventas_brutas));
    sumar(ingreso, f.empresa, Number(f.ingreso_neto));
    sumar(comision, f.empresa, Number(f.comision));
  }

  for (const f of (regaliaData ?? []) as Array<{ empresa: string; regalia: number | string }>) {
    sumar(regalia, f.empresa, Number(f.regalia));
  }

  for (const c of (comprasData ?? []) as unknown as Array<{ total: number | string; marcas: { grupo: string | null } | null }>) {
    sumar(cmv, c.marcas?.grupo ?? SIN_EMPRESA, Number(c.total));
  }

  // Gasto operativo de compras: se resta del CMV de la empresa y se muestra como gasto aparte.
  const ROTULO_OPERATIVO = "Insumos operativos (compras)";
  const operativos = new Map<string, number>();
  for (const o of (operativosData ?? []) as unknown as Array<{ subtotal: number | string; compras: { marcas: { grupo: string | null } | null } }>) {
    const columna = o.compras.marcas?.grupo ?? SIN_EMPRESA;
    sumar(cmv, columna, -Number(o.subtotal));
    sumar(operativos, columna, Number(o.subtotal));
  }
  if (operativos.size > 0) gastosCat.set(ROTULO_OPERATIVO, operativos);

  for (const g of (gastosData ?? []) as unknown as Array<{ categoria: string | null; monto: number | string; marcas: { grupo: string | null } | null }>) {
    // Gasto sin marca = compartido. No se reparte entre marcas.
    const columna = g.marcas ? (g.marcas.grupo ?? SIN_EMPRESA) : COMPARTIDO;
    const cat = g.categoria ?? "Otros";
    const porColumna = gastosCat.get(cat) ?? new Map<string, number>();
    sumar(porColumna, columna, Number(g.monto));
    gastosCat.set(cat, porColumna);
  }

  // Columnas: empresas con movimiento, y "Compartido" al final.
  const empresas = [...new Set([...ventas.keys(), ...cmv.keys()])]
    .filter((e) => e !== COMPARTIDO)
    .sort();
  const columnas = [...empresas, COMPARTIDO];

  const totalDe = (m: Map<string, number>) => [...m.values()].reduce((s, v) => s + v, 0);
  const valorDe = (m: Map<string, number>, col: string) => m.get(col) ?? 0;

  // Resultado por columna: lo que queda después de cada línea.
  const margenBruto = new Map<string, number>();
  const contribucion = new Map<string, number>();
  const gastosTotal = new Map<string, number>();
  const resultado = new Map<string, number>();
  for (const col of columnas) {
    const ing = valorDe(ingreso, col);
    const mb = ing - valorDe(cmv, col);
    margenBruto.set(col, mb);
    contribucion.set(col, mb - valorDe(comision, col) - valorDe(regalia, col));
    let gt = 0;
    for (const porColumna of gastosCat.values()) gt += valorDe(porColumna, col);
    gastosTotal.set(col, gt);
    resultado.set(col, contribucion.get(col)! - gt);
  }

  const valoresDe = (m: Map<string, number>) =>
    new Map(columnas.map((c) => [c, valorDe(m, c)] as const));
  const porcentajes = new Map(
    columnas.map((c) => {
      const ing = valorDe(ingreso, c);
      return [c, ing > 0 ? (resultado.get(c)! / ing) * 100 : null] as const;
    }),
  );

  const filas: Fila[] = [
    { etiqueta: "Venta bruta (informativo)", valores: valoresDe(ventas), total: totalDe(ventas) },
    { etiqueta: "Ingreso (venta bruta)", valores: valoresDe(ingreso), total: totalDe(ingreso), destacada: true },
    {
      etiqueta: "(−) Costo de mercadería: compras del mes",
      valores: valoresDe(cmv),
      total: totalDe(cmv),
      negativa: true,
      pctIngreso: new Map(
        columnas.map((c) => {
          const ing = valorDe(ingreso, c);
          return [c, ing > 0 ? (valorDe(cmv, c) / ing) * 100 : null] as const;
        }),
      ),
      pctIngresoTotal: totalDe(ingreso) > 0 ? (totalDe(cmv) / totalDe(ingreso)) * 100 : null,
    },
    {
      etiqueta: "Margen bruto",
      valores: new Map(columnas.map((c) => [c, margenBruto.get(c)!] as const)),
      total: [...margenBruto.values()].reduce((s, v) => s + v, 0),
      destacada: true,
    },
    { etiqueta: "(−) Comisiones de plataformas", valores: valoresDe(comision), total: totalDe(comision), negativa: true },
    { etiqueta: "(−) Regalías (de la venta del mes anterior)", valores: valoresDe(regalia), total: totalDe(regalia), negativa: true },
    {
      etiqueta: "Contribución",
      valores: new Map(columnas.map((c) => [c, contribucion.get(c)!] as const)),
      total: [...contribucion.values()].reduce((s, v) => s + v, 0),
      destacada: true,
    },
  ];

  for (const cat of CATEGORIAS) {
    const porColumna = gastosCat.get(cat) ?? new Map<string, number>();
    filas.push({
      etiqueta: `(−) ${cat}`,
      valores: valoresDe(porColumna),
      total: totalDe(porColumna),
      negativa: true,
    });
  }

  const totalGastos = [...gastosTotal.values()].reduce((s, v) => s + v, 0);
  const totalResultado = [...resultado.values()].reduce((s, v) => s + v, 0);
  const totalIngreso = totalDe(ingreso);

  filas.push(
    {
      etiqueta: "(−) Total de gastos",
      valores: new Map(columnas.map((c) => [c, gastosTotal.get(c)!] as const)),
      total: totalGastos,
      negativa: true,
    },
    {
      etiqueta: "Resultado del mes",
      valores: new Map(columnas.map((c) => [c, resultado.get(c)!] as const)),
      total: totalResultado,
      destacada: true,
    },
    {
      etiqueta: "Resultado sobre ingreso neto",
      valores: new Map(columnas.map((c) => [c, porcentajes.get(c) ?? null] as const)),
      total: totalIngreso > 0 ? (totalResultado / totalIngreso) * 100 : null,
      esPorcentaje: true,
    },
  );

  const anios = [actual.anio - 1, actual.anio, actual.anio + 1];

  return (
    <>
      <PageHeader
        title="Estado de resultado"
        description="Resultado del mes: ventas, costos y gastos. Lo automático viene de Ventas, Compras y Proveedores; los gastos se cargan a mano."
      />

      {sinVentasMesAnterior && (
        <div className="mb-6">
          <Aviso tipo="error">
            No hay ventas cargadas del mes anterior. La regalía de este mes figura en cero hasta que las cargues.
          </Aviso>
        </div>
      )}

      <form className="mb-6 flex flex-wrap items-center gap-2">
        <select name="mes" defaultValue={String(mes)} aria-label="Mes" className={INPUT}>
          {MESES.map((nombre, i) => <option key={nombre} value={i + 1}>{nombre}</option>)}
        </select>
        <select name="anio" defaultValue={String(anio)} aria-label="Año" className={INPUT}>
          {anios.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <button type="submit" className={BTN_GHOST}>Ver mes</button>
      </form>

      <section className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Ingreso" value={formatARS(totalIngreso)} hint="Venta bruta del mes" />
        <KpiCard
          label="Resultado del mes"
          value={formatARS(totalResultado)}
          tone={totalResultado < 0 ? "negative" : "positive"}
          hint="Después de costos, comisiones, regalías y gastos"
        />
        <KpiCard
          label="Resultado sobre ingreso"
          value={formatPct(totalIngreso > 0 ? (totalResultado / totalIngreso) * 100 : null)}
          hint="Porcentaje del ingreso neto"
        />
      </section>

      <section className={`${CARD} mt-6 overflow-x-auto`}>
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">Concepto</th>
              {columnas.map((c) => <th key={c} className="py-3 text-right font-medium">{c}</th>)}
              <th className="px-5 py-3 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr
                key={f.etiqueta}
                className={`border-b border-line last:border-0 ${f.destacada ? "bg-canvas font-semibold" : ""}`}
              >
                <td className="px-5 py-2.5">{f.etiqueta}</td>
                {columnas.map((c) => {
                  const v = f.valores.get(c) ?? null;
                  const texto = f.esPorcentaje ? formatPct(v) : v === null || v === 0 ? "—" : formatARS(v);
                  const neg = !f.esPorcentaje && v !== null && v < 0;
                  const pct = f.pctIngreso?.get(c) ?? null;
                  return (
                    <td key={c} className={`py-2.5 text-right tabular-nums ${neg ? "text-negative" : ""}`}>
                      {texto}
                      {pct !== null && v !== null && v !== 0 && (
                        <span className="ml-2 text-xs font-normal text-ink-subtle">({formatPct(pct)})</span>
                      )}
                    </td>
                  );
                })}
                <td className={`px-5 py-2.5 text-right font-semibold tabular-nums ${f.total !== null && f.total < 0 ? "text-negative" : ""}`}>
                  {f.esPorcentaje ? formatPct(f.total) : f.total === null || f.total === 0 ? "—" : formatARS(f.total)}
                  {f.pctIngresoTotal !== undefined && f.pctIngresoTotal !== null && f.total !== null && f.total !== 0 && (
                    <span className="ml-2 text-xs font-normal text-ink-subtle">({formatPct(f.pctIngresoTotal)})</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={`${CARD} mt-6 p-5`}>
        <h2 className="text-sm font-semibold">Cómo se calcula</h2>
        <ul className="mt-3 space-y-1.5 text-sm text-ink-muted">
          <li>Ingreso: venta bruta, igual que en Métricas. Como monotributistas no discriminamos IVA en ventas.</li>
          <li>Costo de mercadería: las compras cargadas en el mes, menos las líneas marcadas como “Gasto operativo” (limpieza, insumos generales), que aparecen aparte en Gastos como “Insumos operativos (compras)”. Una compra cargada tarde mueve el resultado de ese mes. El porcentaje entre paréntesis es el CMV sobre el ingreso de cada columna.</li>
          <li>Comisiones: se calculan sobre la venta bruta del mismo mes. Regalías: se pagan a mes vencido, así que la línea de cada mes muestra la regalía sobre la venta del mes anterior. Es el mismo monto que sale de caja.</li>
          <li>Gastos compartidos: van en la columna Compartido y no se reparten entre marcas.</li>
          <li>Cheques no se cuentan como gasto: el gasto ya está en la compra o en el gasto que se pagó con ese cheque.</li>
          <li>No incluye amortizaciones ni intereses bancarios, porque no están cargados.</li>
        </ul>
      </section>
    </>
  );
}
