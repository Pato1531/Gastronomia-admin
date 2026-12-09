import Link from "next/link";
import { redirect } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, BTN_GHOST, CARD, INPUT } from "@/components/ui";
import { formatARS } from "@/lib/format";
import { CATEGORIAS, MESES, mesActualBA, rangoMes } from "@/lib/gastos";
import { getPerfil, puedeVerFinanzas } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { actualizarGasto, borrarGasto, crearGasto, desmarcarGastoPagado, marcarGastoPagado } from "./actions";
import { EncabezadoOrden } from "@/components/encabezado-orden";
import { leerOrden, ordenar } from "@/lib/orden";

type Props = {
  searchParams: Promise<{ anio?: string; mes?: string; ok?: string; error?: string; orden?: string; dir?: string; editar?: string }>;
};

type Gasto = {
  id: string;
  fecha: string;
  concepto: string;
  categoria: string | null;
  monto: number | string;
  notas: string | null;
  marca_id: string | null;
  pagado_fecha: string | null;
  marcas: { nombre: string } | null;
};

function fechaCorta(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

const CLAVES_ORDEN = ["fecha", "concepto", "categoria", "marca", "monto"] as const;

export default async function GastosPage({ searchParams }: Props) {
  const sp = await searchParams;
  const perfil = await getPerfil();
  // Finanzas: solo dueño. La administrativa no las ve.
  if (!puedeVerFinanzas(perfil?.rol)) redirect("/insumos");

  const actual = mesActualBA();
  const anio = /^\d{4}$/.test(sp.anio ?? "") ? Number(sp.anio) : actual.anio;
  const mes = /^(1[0-2]|[1-9])$/.test(sp.mes ?? "") ? Number(sp.mes) : actual.mes;
  const { desde, hasta } = rangoMes(anio, mes);
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());

  const supabase = await createClient();
  const [{ data: gastosData, error: errorLectura }, { data: marcasData }] = await Promise.all([
    supabase
      .from("gastos")
      .select("id, fecha, concepto, categoria, monto, notas, marca_id, pagado_fecha, marcas(nombre)")
      .gte("fecha", desde)
      .lt("fecha", hasta)
      .order("fecha", { ascending: false }),
    supabase.from("marcas").select("id, nombre").eq("activa", true).order("nombre"),
  ]);

  const gastos = (gastosData ?? []) as unknown as Gasto[];
  const editando = sp.editar ? gastos.find((g) => g.id === sp.editar) : undefined;
  const orden = leerOrden({ orden: sp.orden, dir: sp.dir }, CLAVES_ORDEN);
  const filtrosUrl = { anio: String(anio), mes: String(mes) };
  const gastosOrdenados = ordenar(gastos, orden, {
    fecha: (g) => g.fecha,
    concepto: (g) => g.concepto,
    categoria: (g) => g.categoria,
    marca: (g) => g.marcas?.nombre ?? "Compartido",
    monto: (g) => Number(g.monto),
  });
  const encabezado = (etiqueta: string, clave: (typeof CLAVES_ORDEN)[number], alinear: "left" | "right" = "left") => (
    <EncabezadoOrden
      etiqueta={etiqueta}
      clave={clave}
      activa={orden?.clave ?? null}
      dir={orden?.dir ?? "asc"}
      base="/gastos"
      filtros={filtrosUrl}
      alinear={alinear}
    />
  );
  const marcas = (marcasData ?? []) as Array<{ id: string; nombre: string }>;
  const total = gastos.reduce((s, g) => s + Number(g.monto), 0);
  const compartidos = gastos.filter((g) => !g.marcas).reduce((s, g) => s + Number(g.monto), 0);

  const anios = [actual.anio - 1, actual.anio, actual.anio + 1];

  return (
    <>
      <PageHeader
        title="Gastos"
        description="Gastos del mes que no salen de compras ni de ventas: sueldos, alquiler, servicios, etc."
      />

      <form className="mb-6 flex flex-wrap items-center gap-2">
        {orden && <input type="hidden" name="orden" value={orden.clave} />}
        {orden && <input type="hidden" name="dir" value={orden.dir} />}
        <select name="mes" defaultValue={String(mes)} aria-label="Mes" className={INPUT}>
          {MESES.map((nombre, i) => <option key={nombre} value={i + 1}>{nombre}</option>)}
        </select>
        <select name="anio" defaultValue={String(anio)} aria-label="Año" className={INPUT}>
          {anios.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <button type="submit" className={BTN_GHOST}>Ver mes</button>
      </form>

      {sp.ok === "1" && <div className="mb-6"><Aviso tipo="ok">Gasto cargado.</Aviso></div>}
      {sp.ok === "2" && <div className="mb-6"><Aviso tipo="ok">Gasto borrado.</Aviso></div>}
      {sp.ok === "3" && <div className="mb-6"><Aviso tipo="ok">Gasto actualizado.</Aviso></div>}
      {sp.ok === "4" && <div className="mb-6"><Aviso tipo="ok">Estado de pago actualizado.</Aviso></div>}
      {sp.error && <div className="mb-6"><Aviso tipo="error">{sp.error}</Aviso></div>}
      {errorLectura && <div className="mb-6"><Aviso tipo="error">No se pudieron cargar los gastos.</Aviso></div>}

      <section className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Gastos del mes" value={formatARS(total)} hint={`${gastos.length} cargado(s)`} />
        <KpiCard label="Compartidos" value={formatARS(compartidos)} hint="Sin marca: no se reparten" />
        <KpiCard label="Por marca" value={formatARS(total - compartidos)} hint="Cargados con marca" />
      </section>

      <div className={`${CARD} mt-6 overflow-x-auto`}>
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">{encabezado("Fecha", "fecha")}</th>
              <th className="py-3 font-medium">{encabezado("Concepto", "concepto")}</th>
              <th className="py-3 font-medium">{encabezado("Categoría", "categoria")}</th>
              <th className="py-3 font-medium">{encabezado("Marca", "marca")}</th>
              <th className="py-3 text-right font-medium">{encabezado("Monto", "monto", "right")}</th>
              <th className="px-5 py-3 text-right font-medium">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {gastos.length === 0 && (
              <tr><td colSpan={6} className="px-5 py-10 text-center text-ink-muted">No hay gastos cargados este mes.</td></tr>
            )}
            {gastosOrdenados.map((g) => (
              <tr key={g.id} className="border-b border-line last:border-0">
                <td className="px-5 py-3 tabular-nums">{fechaCorta(g.fecha)}</td>
                <td className="py-3">
                  {g.concepto}
                  {g.notas && <p className="text-xs text-ink-subtle">{g.notas}</p>}
                </td>
                <td className="py-3 text-ink-muted">{g.categoria ?? "—"}</td>
                <td className="py-3 text-ink-muted">{g.marcas?.nombre ?? "Compartido"}</td>
                <td className="py-3 text-right tabular-nums">{formatARS(g.monto)}</td>
                <td className="px-5 py-3 text-right">
                  <Link
                    href={`/gastos?anio=${anio}&mes=${mes}&editar=${g.id}#cargar`}
                    className="mr-3 text-xs font-medium text-petrol hover:underline"
                  >
                    Editar
                  </Link>
                  {g.pagado_fecha ? (
                    <form action={desmarcarGastoPagado} className="mr-3 inline">
                      <input type="hidden" name="id" value={g.id} />
                      <input type="hidden" name="anio" value={String(anio)} />
                      <input type="hidden" name="mes" value={String(mes)} />
                      <span className="mr-2 text-xs text-positive">Pagado</span>
                      <button type="submit" className="text-xs text-ink-muted hover:underline">Desmarcar</button>
                    </form>
                  ) : (
                    <form action={marcarGastoPagado} className="mr-3 inline">
                      <input type="hidden" name="id" value={g.id} />
                      <input type="hidden" name="anio" value={String(anio)} />
                      <input type="hidden" name="mes" value={String(mes)} />
                      <button type="submit" className="text-xs font-medium text-petrol hover:underline">Marcar pagado</button>
                    </form>
                  )}
                  <form action={borrarGasto} className="inline">
                    <input type="hidden" name="id" value={g.id} />
                    <input type="hidden" name="anio" value={String(anio)} />
                    <input type="hidden" name="mes" value={String(mes)} />
                    <button type="submit" className="text-xs text-negative hover:underline">Borrar</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section id="cargar" className={`${CARD} mt-6 p-5`}>
        <h2 className="text-sm font-semibold">{editando ? "Editar gasto" : "Cargar gasto"}</h2>
        <p className="mt-1 text-xs text-ink-subtle">Dejá la marca vacía si el gasto es compartido entre marcas.</p>
        <form key={editando?.id ?? "nuevo"} action={editando ? actualizarGasto : crearGasto} className="mt-4 grid gap-3 sm:grid-cols-2">
          {editando && <input type="hidden" name="id" value={editando.id} />}
          <input type="hidden" name="anio" value={String(anio)} />
          <input type="hidden" name="mes" value={String(mes)} />
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Fecha</span>
            <input name="fecha" type="date" required defaultValue={editando ? editando.fecha : hoy >= desde && hoy < hasta ? hoy : desde} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Monto</span>
            <input name="monto" required inputMode="decimal" placeholder="Ej: 350000,00" defaultValue={editando ? String(Number(editando.monto)).replace(".", ",") : undefined} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Concepto</span>
            <input name="concepto" required maxLength={120} placeholder="Ej: Alquiler local Lomas" defaultValue={editando?.concepto ?? ""} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Categoría</span>
            <select name="categoria" required defaultValue={editando?.categoria ?? ""} className={`${INPUT} mt-1.5 w-full`}>
              <option value="" disabled>Elegí una</option>
              {CATEGORIAS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Marca (opcional)</span>
            <select name="marca" defaultValue={editando?.marca_id ?? ""} className={`${INPUT} mt-1.5 w-full`}>
              <option value="">Compartido</option>
              {marcas.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Notas (opcional)</span>
            <input name="notas" maxLength={500} defaultValue={editando?.notas ?? ""} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <div className="sm:col-span-2">
            <button type="submit" className={BTN}>{editando ? "Guardar cambios" : "Guardar gasto"}</button>
            {editando && (
              <Link href={`/gastos?anio=${anio}&mes=${mes}`} className="ml-4 text-sm text-ink-muted hover:underline">Cancelar</Link>
            )}
          </div>
        </form>
      </section>
    </>
  );
}
