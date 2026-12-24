import Link from "next/link";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, BTN_GHOST, CARD, INPUT } from "@/components/ui";
import { esVencidaCompra } from "@/lib/caja";
import { formatARS } from "@/lib/format";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { EncabezadoOrden } from "@/components/encabezado-orden";
import { leerOrden, ordenar } from "@/lib/orden";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ESTADOS: Record<string, string> = { pendiente: "Pendiente", parcial: "Pago parcial", pagada: "Pagada" };
const TONO: Record<string, string> = {
  pendiente: "bg-canvas text-ink-muted",
  parcial: "bg-petrol-soft text-forest",
  pagada: "bg-positive/10 text-positive",
};

type Props = {
  searchParams: Promise<{ mes?: string; anio?: string; marca?: string; estado?: string; ok?: string; error?: string; orden?: string; dir?: string; vencidas?: string }>;
};

type Compra = {
  id: string;
  fecha: string;
  numero_factura: string | null;
  total?: number | string;
  estado?: string;
  marcas: { nombre: string } | null;
  proveedores: { nombre: string; forma_pago?: string | null; plazo_dias?: number | string | null } | null;
  fecha_pago_programada?: string | null;
};

function hoyBA(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

function fechaCorta(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

const CLAVES_ORDEN = ["fecha", "proveedor", "marca", "factura", "total", "estado"] as const;

export default async function ComprasPage({ searchParams }: Props) {
  const sp = await searchParams;
  const orden = leerOrden({ orden: sp.orden, dir: sp.dir }, CLAVES_ORDEN);
  const filtrosUrl = Object.fromEntries(Object.entries({ mes: sp.mes ?? "", anio: sp.anio ?? "", marca: sp.marca ?? "", estado: sp.estado ?? "", vencidas: sp.vencidas ?? "" }).filter(([, v]) => v));
  const perfil = await getPerfil();
  const gestion = puedeGestionar(perfil?.rol);

  const hoy = hoyBA();
  const mes = /^(1[0-2]|[1-9])$/.test(sp.mes ?? "") ? Number(sp.mes) : Number(hoy.slice(5, 7));
  const anio = /^\d{4}$/.test(sp.anio ?? "") ? Number(sp.anio) : Number(hoy.slice(0, 4));
  const desde = `${anio}-${String(mes).padStart(2, "0")}-01`;
  const hasta = mes === 12 ? `${anio + 1}-01-01` : `${anio}-${String(mes + 1).padStart(2, "0")}-01`;
  const marca = UUID.test(sp.marca ?? "") ? (sp.marca as string) : "";
  const estado = gestion && sp.estado && ESTADOS[sp.estado] ? sp.estado : "";
  // Vencidas: pendientes con plazo ya cumplido, de cualquier mes. Es el mismo criterio que caja.
  const vencidas = gestion && sp.vencidas === "1";

  // El empleado ve la lista sin montos ni estado de pago.
  const columnas = gestion
    ? "id, fecha, numero_factura, total, estado, fecha_pago_programada, marcas(nombre), proveedores(nombre, forma_pago, plazo_dias)"
    : "id, fecha, numero_factura, marcas(nombre), proveedores(nombre)";

  const supabase = await createClient();
  let consulta = supabase.from("compras").select(columnas).order("fecha", { ascending: false });
  if (vencidas) consulta = consulta.in("estado", ["pendiente", "parcial"]);
  else consulta = consulta.gte("fecha", desde).lt("fecha", hasta);
  if (marca) consulta = consulta.eq("marca_id", marca);
  if (estado) consulta = consulta.eq("estado", estado);

  const [{ data: comprasData, error: errorLectura }, { data: marcasData }, { data: pendientesData }] = await Promise.all([
    consulta,
    supabase.from("marcas").select("id, nombre").eq("activa", true).order("nombre"),
    gestion
      ? supabase.from("compras").select("total").in("estado", ["pendiente", "parcial"])
      : Promise.resolve({ data: [] as Array<{ total: number | string }> }),
  ]);

  const todas = (comprasData ?? []) as unknown as Compra[];
  const lista = vencidas
    ? todas.filter((c) =>
        esVencidaCompra(
          { fecha: c.fecha, forma_pago: c.proveedores?.forma_pago ?? null, plazo_dias: c.proveedores?.plazo_dias ?? null, fecha_pago_programada: c.fecha_pago_programada ?? null },
          hoy,
        ),
      )
    : todas;
  const listaOrdenada = ordenar(lista, orden, {
    fecha: (c) => c.fecha,
    proveedor: (c) => c.proveedores?.nombre ?? null,
    marca: (c) => c.marcas?.nombre ?? null,
    factura: (c) => c.numero_factura,
    total: (c) => (gestion ? Number(c.total) : null),
    estado: (c) => (gestion ? c.estado ?? null : null),
  });
  const encabezado = (etiqueta: string, clave: (typeof CLAVES_ORDEN)[number], alinear: "left" | "right" = "left") => (
    <EncabezadoOrden
      etiqueta={etiqueta}
      clave={clave}
      activa={orden?.clave ?? null}
      dir={orden?.dir ?? "asc"}
      base="/compras"
      filtros={filtrosUrl}
      alinear={alinear}
    />
  );
  const marcas = (marcasData ?? []) as Array<{ id: string; nombre: string }>;
  const pendientes = (pendientesData ?? []) as Array<{ total: number | string }>;
  const totalPeriodo = lista.reduce((s, c) => s + Number(c.total ?? 0), 0);
  const montoPendiente = pendientes.reduce((s, c) => s + Number(c.total ?? 0), 0);
  const colSpan = gestion ? 6 : 4;

  return (
    <>
      <PageHeader
        title="Compras"
        description="Compras a proveedores por marca. Cargar una compra no cambia el costo de los insumos."
      />
      {vencidas && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Aviso tipo="error">
            Compras vencidas y pendientes de pago: {lista.length} por {formatARS(lista.reduce((s, c) => s + Number(c.total ?? 0), 0))}. Es el mismo monto que descuenta caja proyectada.
          </Aviso>
          <Link href="/compras" className={BTN_GHOST}>Ver todas</Link>
        </div>
      )}

      {sp.error && <div className="mb-6"><Aviso tipo="error">{sp.error}</Aviso></div>}
      {sp.ok === "1" && <div className="mb-6"><Aviso tipo="ok">Compra guardada.</Aviso></div>}
      {errorLectura && <div className="mb-6"><Aviso tipo="error">No se pudieron cargar las compras.</Aviso></div>}

      {gestion && (
        <section className="mb-6 grid gap-4 sm:grid-cols-2">
          <KpiCard label="Compras del período" value={formatARS(totalPeriodo)} hint={`${lista.length} compra(s)`} />
          <KpiCard
            label="Pendientes de pago"
            value={formatARS(montoPendiente)}
            hint={`${pendientes.length} compra(s), todos los períodos`}
            tone={pendientes.length > 0 ? "negative" : "default"}
          />
        </section>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <form className="flex flex-wrap items-center gap-2">
        {orden && <input type="hidden" name="orden" value={orden.clave} />}
        {orden && <input type="hidden" name="dir" value={orden.dir} />}
          <input type="hidden" name="mes" value={String(mes)} />
          <input type="hidden" name="anio" value={String(anio)} />
          <select name="marca" defaultValue={marca} aria-label="Marca" className={INPUT}>
            <option value="">Todas las marcas</option>
            {marcas.map((m) => (
              <option key={m.id} value={m.id}>{m.nombre}</option>
            ))}
          </select>
          {gestion && (
            <select name="estado" defaultValue={estado} aria-label="Estado de pago" className={INPUT}>
              <option value="">Todos los estados</option>
              {Object.entries(ESTADOS).map(([v, n]) => (
                <option key={v} value={v}>{n}</option>
              ))}
            </select>
          )}
          <button type="submit" className={BTN_GHOST}>Filtrar</button>
        </form>
        <Link href="/compras/nueva" className={BTN}>Nueva compra</Link>
        <Link href="/compras/resumen" className={BTN_GHOST}>Resumen</Link>
        <Link href="/compras/por-insumo" className={BTN_GHOST}>Gasto por insumo</Link>
      </div>

      <div className={`${CARD} overflow-x-auto`}>
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">{encabezado("Fecha", "fecha")}</th>
              <th className="py-3 font-medium">{encabezado("Proveedor", "proveedor")}</th>
              <th className="py-3 font-medium">{encabezado("Marca", "marca")}</th>
              <th className="py-3 font-medium">{encabezado("Factura", "factura")}</th>
              {gestion && <th className="py-3 text-right font-medium">{encabezado("Total", "total", "right")}</th>}
              {gestion && <th className="py-3 font-medium">{encabezado("Pago", "estado")}</th>}
              <th className="px-5 py-3 text-right font-medium">Ver</th>
            </tr>
          </thead>
          <tbody>
            {lista.length === 0 && (
              <tr>
                <td colSpan={colSpan} className="px-5 py-10 text-center text-ink-muted">
                  No hay compras para este período.
                </td>
              </tr>
            )}
            {listaOrdenada.map((c) => (
              <tr key={c.id} className="border-b border-line last:border-0">
                <td className="px-5 py-3 tabular-nums">{fechaCorta(c.fecha)}</td>
                <td className="py-3 font-medium">{c.proveedores?.nombre ?? "—"}</td>
                <td className="py-3 text-ink-muted">{c.marcas?.nombre ?? "—"}</td>
                <td className="py-3 text-ink-muted">{c.numero_factura ?? "Sin factura"}</td>
                {gestion && <td className="py-3 text-right font-medium tabular-nums">{formatARS(c.total)}</td>}
                {gestion && (
                  <td className="py-3">
                    <span className={`rounded px-2 py-0.5 text-xs font-medium ${TONO[c.estado ?? ""] ?? ""}`}>
                      {ESTADOS[c.estado ?? ""] ?? c.estado}
                    </span>
                  </td>
                )}
                <td className="px-5 py-3 text-right">
                  <Link href={`/compras/${c.id}`} className="text-sm font-medium text-petrol hover:underline">Abrir</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
