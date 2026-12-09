import Link from "next/link";
import { redirect } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, BTN_GHOST, CARD, INPUT } from "@/components/ui";
import { formatARS, formatNum } from "@/lib/format";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { diasDelMes, esLunes, estimarMes, mesActualAR, mesDeSemana, rangoSemana, type SemanaMes } from "@/lib/semanas";
import { desmarcarCobroRecibido, eliminarSemana, guardarSemana, marcarCobroRecibido } from "./actions";

type Props = {
  searchParams: Promise<{ tipo?: string; ok?: string; error?: string; editar?: string }>;
};

type Fila = {
  semana_inicio: string;
  segmento: "panino" | "resto";
  monto: number | string;
  canales: { codigo: string } | null;
};

type Semana = {
  lunes: string;
  pedidosyaPanino: number;
  pedidosyaResto: number;
  rappiPanino: number;
  rappiResto: number;
  total: number;
};

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function etiquetaMes(mes: string) {
  const [anio, m] = mes.split("-");
  return `${MESES[Number(m) - 1]} ${anio}`;
}

export default async function CobrosPage({ searchParams }: Props) {
  const { tipo: tipoParam, ok, error, editar: editarParam } = await searchParams;
  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");

  const tipo = tipoParam === "venta" ? "venta" : "cobro";

  const supabase = await createClient();
  const { data, error: errorLectura } = await supabase
    .from("semanas_plataforma")
    .select("semana_inicio, segmento, monto, canales(codigo)")
    .eq("tipo", tipo)
    .order("semana_inicio", { ascending: false })
    .limit(2000);
  const filas = (data ?? []) as unknown as Fila[];

  // Si viene ?editar=lunes, el formulario de arriba carga esa semana para corregirla.
  const editar = /^\d{4}-\d{2}-\d{2}$/.test(editarParam ?? "") && esLunes(editarParam ?? "") ? (editarParam as string) : "";
  const valoresEdicion: Record<string, string> = {};
  if (editar) {
    const { data: filaEdicion } = await supabase
      .from("semanas_plataforma")
      .select("segmento, monto, canales(codigo)")
      .eq("tipo", tipo)
      .eq("semana_inicio", editar);
    for (const f of (filaEdicion ?? []) as unknown as Array<{ segmento: string; monto: number | string; canales: { codigo: string } | null }>) {
      valoresEdicion[`${f.canales?.codigo}_${f.segmento}`] = String(Number(f.monto));
    }
  }

  // Agrupa por semana.
  const porSemana = new Map<string, Semana>();
  for (const f of filas) {
    const s = porSemana.get(f.semana_inicio) ?? {
      lunes: f.semana_inicio, pedidosyaPanino: 0, pedidosyaResto: 0, rappiPanino: 0, rappiResto: 0, total: 0,
    };
    const monto = Number(f.monto);
    const canal = f.canales?.codigo;
    if (canal === "pedidosya" && f.segmento === "panino") s.pedidosyaPanino += monto;
    if (canal === "pedidosya" && f.segmento === "resto") s.pedidosyaResto += monto;
    if (canal === "rappi" && f.segmento === "panino") s.rappiPanino += monto;
    if (canal === "rappi" && f.segmento === "resto") s.rappiResto += monto;
    s.total += monto;
    porSemana.set(f.semana_inicio, s);
  }
  const { data: recibidosData } = await supabase.from("cobros_recibidos").select("semana_inicio, plataforma, fecha");
  const recibidoPor = new Map(
    ((recibidosData ?? []) as Array<{ semana_inicio: string; plataforma: string; fecha: string }>).map(
      (r) => [`${r.semana_inicio}|${r.plataforma}`, r] as const,
    ),
  );
  const semanas = [...porSemana.values()].sort((a, b) => b.lunes.localeCompare(a.lunes));

  // Semanas por mes (cada semana cae en el mes donde está su jueves).
  const semanasPorMes = new Map<string, SemanaMes[]>();
  for (const s of semanas) {
    const mes = mesDeSemana(s.lunes);
    const lista = semanasPorMes.get(mes) ?? [];
    lista.push({ lunes: s.lunes, total: s.total });
    semanasPorMes.set(mes, lista);
  }
  const meses = [...semanasPorMes.entries()]
    .map(([mes, lista]) => ({ mes, semanas: lista.length, total: lista.reduce((t, w) => t + w.total, 0) }))
    .sort((a, b) => b.mes.localeCompare(a.mes));

  const mesActual = mesActualAR();
  const est = estimarMes(semanasPorMes, mesActual);
  const textoMetodo =
    est.metodo === "perfil"
      ? `Perfil de ${est.mesesHistoricos} meses cerrados: en la semana ${est.semanasCargadas} se suele llevar el ${est.porcentajeHistorico?.toFixed(0)}% del mes.`
      : est.metodo === "ritmo"
        ? "Historial insuficiente (hacen falta al menos 2 meses cerrados con semanas completas). Se proyecta el ritmo de las semanas cargadas."
        : "Todavía no hay semanas cargadas para este mes.";

  return (
    <>
      <PageHeader
        title="Cobros semanales"
        description="Cargá cada semana (lunes a domingo) por plataforma y segmento. Con el historial se estima cómo cierra el mes."
        conPeriodo={false}
      />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Link href="/cobros?tipo=cobro" className={tipo === "cobro" ? BTN : BTN_GHOST}>Cobros</Link>
        <Link href="/cobros?tipo=venta" className={tipo === "venta" ? BTN : BTN_GHOST}>Ventas</Link>
        <span className="ml-2 text-xs text-ink-subtle">
          Cobro: lo que llega de la plataforma. Venta: lo facturado. Son series separadas.
        </span>
      </div>

      {ok && (
        <div className="mb-6">
          <Aviso tipo="ok">
            {ok === "eliminada" ? "Semana eliminada." : ok === "editada" ? "Semana actualizada." : `Semana guardada (${ok} montos).`}
          </Aviso>
        </div>
      )}
      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}
      {errorLectura && <div className="mb-6"><Aviso tipo="error">No se pudieron cargar las semanas.</Aviso></div>}

      <section id="cargar" className={`${CARD} scroll-mt-6 p-6`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">{editar ? `Editar semana ${rangoSemana(editar)}` : "Cargar semana"}</h2>
          {editar && <Link href={`/cobros?tipo=${tipo}`} className={BTN_GHOST}>Cancelar</Link>}
        </div>
        <p className="mt-1 text-xs text-ink-subtle">
          {editar
            ? "Al guardar, la semana queda tal como la ves acá: un campo vacío pasa a cero."
            : "Poné el lunes de la semana. Si un campo queda vacío no se toca lo que ya estaba cargado."}
        </p>
        <form key={editar || "nueva"} action={guardarSemana} className="mt-4 grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="tipo" value={tipo} />
          <input type="hidden" name="modo" value={editar ? "editar" : "nueva"} />
          <input type="hidden" name="semana_original" value={editar} />
          <label className="block sm:col-span-3 sm:max-w-xs">
            <span className="text-xs font-medium text-ink-muted">Lunes de la semana</span>
            <input type="date" name="semana" required defaultValue={editar} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          {[
            { name: "pedidosya_panino", label: "PedidosYa · Panino" },
            { name: "pedidosya_resto", label: "PedidosYa · Resto" },
            { name: "rappi_panino", label: "Rappi · Panino" },
            { name: "rappi_resto", label: "Rappi · Resto" },
          ].map((c) => (
            <label key={c.name} className="block">
              <span className="text-xs font-medium text-ink-muted">{c.label}</span>
              <input
                name={c.name}
                inputMode="decimal"
                placeholder="0"
                defaultValue={valoresEdicion[c.name]}
                className={`${INPUT} mt-1.5 w-full text-right tabular-nums`}
              />
            </label>
          ))}
          <div className="sm:col-span-3 flex justify-end">
            <button type="submit" className={BTN}>{editar ? "Guardar cambios" : "Guardar semana"}</button>
          </div>
        </form>
      </section>

      <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label={`Estimado ${etiquetaMes(mesActual)}`}
          value={est.estimado === null ? "—" : formatARS(est.estimado)}
          hint={textoMetodo}
        />
        <KpiCard label="Acumulado del mes" value={formatARS(est.acumulado)} hint={`${est.semanasCargadas} semanas cargadas`} />
        <KpiCard label="Días del mes" value={formatNum(diasDelMes(mesActual))} hint="Usado en el ritmo cuando no hay historial" />
        <KpiCard label="Meses cerrados" value={formatNum(est.mesesHistoricos)} hint="Con al menos 4 semanas cargadas" />
      </section>

      <section className={`${CARD} mt-6 overflow-x-auto`}>
        <h2 className="px-5 pt-5 text-sm font-semibold">Por mes</h2>
        <table className="mt-3 w-full min-w-[420px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">Mes</th>
              <th className="py-3 text-right font-medium">Semanas</th>
              <th className="px-5 py-3 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {meses.length === 0 && (
              <tr><td colSpan={3} className="px-5 py-8 text-center text-ink-muted">Todavía no hay semanas cargadas.</td></tr>
            )}
            {meses.map((m) => (
              <tr key={m.mes} className="border-b border-line last:border-0">
                <td className="px-5 py-3 font-medium">
                  {etiquetaMes(m.mes)}
                  {m.mes === mesActual && <span className="ml-2 text-xs text-ink-subtle">en curso</span>}
                </td>
                <td className="py-3 text-right tabular-nums">{formatNum(m.semanas)}</td>
                <td className="px-5 py-3 text-right tabular-nums">{formatARS(m.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={`${CARD} mt-6 overflow-x-auto`}>
        <h2 className="px-5 pt-5 text-sm font-semibold">Semanas</h2>
        <table className="mt-3 w-full min-w-[900px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">Semana</th>
              <th className="py-3 text-right font-medium">PedidosYa · Panino</th>
              <th className="py-3 text-right font-medium">PedidosYa · Resto</th>
              <th className="py-3 text-right font-medium">Rappi · Panino</th>
              <th className="py-3 text-right font-medium">Rappi · Resto</th>
              <th className="px-5 py-3 text-right font-medium">Total</th>
              <th className="px-5 py-3 text-right font-medium">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {semanas.length === 0 && (
              <tr><td colSpan={7} className="px-5 py-8 text-center text-ink-muted">Sin semanas.</td></tr>
            )}
            {semanas.map((s) => (
              <tr key={s.lunes} className="border-b border-line last:border-0">
                <td className="px-5 py-3">
                  <span className="font-medium">{rangoSemana(s.lunes)}</span>
                  <span className="ml-2 text-xs text-ink-subtle">{etiquetaMes(mesDeSemana(s.lunes))}</span>
                </td>
                <td className="py-3 text-right tabular-nums">{formatARS(s.pedidosyaPanino)}</td>
                <td className="py-3 text-right tabular-nums">{formatARS(s.pedidosyaResto)}</td>
                <td className="py-3 text-right tabular-nums">{formatARS(s.rappiPanino)}</td>
                <td className="py-3 text-right tabular-nums">{formatARS(s.rappiResto)}</td>
                <td className="px-5 py-3 text-right font-semibold tabular-nums">{formatARS(s.total)}</td>
                <td className="px-5 py-3 text-right">
                  <div className="flex flex-col items-end gap-2">
                    {tipo === "cobro" &&
                      [
                        { codigo: "pedidosya", nombre: "PedidosYa", monto: s.pedidosyaPanino + s.pedidosyaResto },
                        { codigo: "rappi", nombre: "Rappi", monto: s.rappiPanino + s.rappiResto },
                      ]
                        .filter((p) => p.monto > 0)
                        .map((p) => {
                          const marca = recibidoPor.get(`${s.lunes}|${p.codigo}`);
                          return marca ? (
                            <form key={p.codigo} action={desmarcarCobroRecibido} className="flex items-center gap-2">
                              <input type="hidden" name="semana" value={s.lunes} />
                              <input type="hidden" name="plataforma" value={p.codigo} />
                              <span className="text-xs text-positive">
                                {p.nombre} recibido el {marca.fecha.split("-").reverse().join("/")}
                              </span>
                              <button type="submit" className="text-xs text-ink-muted hover:underline">Desmarcar</button>
                            </form>
                          ) : (
                            <form key={p.codigo} action={marcarCobroRecibido}>
                              <input type="hidden" name="semana" value={s.lunes} />
                              <input type="hidden" name="plataforma" value={p.codigo} />
                              <button type="submit" className="text-xs font-medium text-petrol hover:underline">
                                Marcar {p.nombre} recibido
                              </button>
                            </form>
                          );
                        })}
                    <div className="flex items-center gap-3">
                      <Link href={`/cobros?tipo=${tipo}&editar=${s.lunes}#cargar`} className="text-xs font-medium text-petrol hover:underline">
                        Editar
                      </Link>
                      <details>
                        <summary className="cursor-pointer list-none text-xs font-medium text-negative hover:underline">Eliminar</summary>
                        <form action={eliminarSemana} className="mt-2 flex items-center gap-3">
                          <input type="hidden" name="tipo" value={tipo} />
                          <input type="hidden" name="semana" value={s.lunes} />
                          <span className="text-xs text-ink-muted">¿Borrar esta semana?</span>
                          <button type="submit" className="text-xs font-semibold text-negative hover:underline">Sí, eliminar</button>
                        </form>
                      </details>
                    </div>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
