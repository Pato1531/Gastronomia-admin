import Link from "next/link";
import { redirect } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, BTN_GHOST, CARD, INPUT } from "@/components/ui";
import { formatARS } from "@/lib/format";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { aprobarCheque, borrarCheque, cambiarEstado, crearCheque, marcarArmado } from "./actions";
import { EncabezadoOrden } from "@/components/encabezado-orden";
import { leerOrden, ordenar } from "@/lib/orden";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ESTADOS: Record<string, string> = {
  pendiente_aprobacion: "Pendiente de aprobación",
  emitido: "Emitido",
  entregado: "Entregado",
  cobrado: "Cobrado",
  rechazado: "Rechazado",
  anulado: "Anulado",
};
const ESTADOS_MANUALES = ["entregado", "cobrado", "rechazado", "anulado"];

const TONO_ESTADO: Record<string, string> = {
  pendiente_aprobacion: "bg-canvas text-ink-muted",
  emitido: "bg-petrol-soft text-forest",
  entregado: "bg-petrol-soft text-forest",
  cobrado: "bg-positive/10 text-positive",
  rechazado: "bg-negative/10 text-negative",
  anulado: "bg-negative/10 text-negative",
};

type Props = {
  searchParams: Promise<{
    mes?: string;
    anio?: string;
    marca?: string;
    estado?: string;
    error?: string;
    ok?: string;
    orden?: string;
    dir?: string;
  }>;
};

type Cheque = {
  id: string;
  banco: string;
  numero: string | null;
  monto: number | string;
  fecha_pago: string;
  estado: string;
  tipo: string;
  formato: string;
  armado: boolean;
  marcas: { nombre: string } | null;
  proveedores: { nombre: string } | null;
};

/** Fecha de hoy en Buenos Aires, formato AAAA-MM-DD. */
function hoyBA(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function fechaCorta(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

const CLAVES_ORDEN = ["pago", "banco", "marca", "monto", "estado"] as const;

export default async function ChequesPage({ searchParams }: Props) {
  const sp = await searchParams;
  const orden = leerOrden({ orden: sp.orden, dir: sp.dir }, CLAVES_ORDEN);
  const filtrosUrl = Object.fromEntries(Object.entries({ mes: sp.mes ?? "", anio: sp.anio ?? "", marca: sp.marca ?? "", estado: sp.estado ?? "" }).filter(([, v]) => v));

  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");
  const esDueno = perfil?.rol === "dueno";

  // Filtros: el período (mes/año) lo maneja el selector de la cabecera, sobre la fecha de pago.
  const hoy = hoyBA();
  const mes = /^(1[0-2]|[1-9])$/.test(sp.mes ?? "") ? Number(sp.mes) : Number(hoy.slice(5, 7));
  const anio = /^\d{4}$/.test(sp.anio ?? "") ? Number(sp.anio) : Number(hoy.slice(0, 4));
  const desde = `${anio}-${String(mes).padStart(2, "0")}-01`;
  const hasta = mes === 12 ? `${anio + 1}-01-01` : `${anio}-${String(mes + 1).padStart(2, "0")}-01`;
  const marca = UUID.test(sp.marca ?? "") ? (sp.marca as string) : "";
  const estado = sp.estado && ESTADOS[sp.estado] ? sp.estado : "";

  const supabase = await createClient();

  let consulta = supabase
    .from("cheques")
    .select("id, banco, numero, monto, fecha_pago, estado, tipo, formato, armado, marcas(nombre), proveedores(nombre)")
    .order("fecha_pago")
    .order("created_at");
  if (marca) consulta = consulta.eq("marca_id", marca);
  // Los pendientes de aprobación se ven siempre, sin importar el mes: si no, se pierden.
  if (estado) {
    consulta = consulta.eq("estado", estado);
    if (estado !== "pendiente_aprobacion") consulta = consulta.gte("fecha_pago", desde).lt("fecha_pago", hasta);
  } else {
    consulta = consulta.or(`and(fecha_pago.gte.${desde},fecha_pago.lt.${hasta}),estado.eq.pendiente_aprobacion`);
  }

  const [
    { data: chequesData, error: errorLectura },
    { data: marcasData },
    { data: proveedoresData },
    { data: pendientesData },
    { data: proximosData },
  ] = await Promise.all([
    consulta,
    supabase.from("marcas").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("proveedores").select("id, nombre").eq("activo", true).order("nombre"),
    supabase.from("cheques").select("monto").eq("estado", "pendiente_aprobacion"),
    supabase
      .from("cheques")
      .select("monto, armado")
      .in("estado", ["emitido", "entregado"])
      .gte("fecha_pago", hoy)
      .lte("fecha_pago", sumarDias(hoy, 7)),
  ]);

  const lista = (chequesData ?? []) as unknown as Cheque[];
  const listaOrdenada = ordenar(lista, orden, {
    pago: (c) => c.fecha_pago,
    banco: (c) => c.banco,
    marca: (c) => c.marcas?.nombre ?? null,
    monto: (c) => Number(c.monto),
    estado: (c) => c.estado,
  });
  const encabezado = (etiqueta: string, clave: (typeof CLAVES_ORDEN)[number], alinear: "left" | "right" = "left") => (
    <EncabezadoOrden
      etiqueta={etiqueta}
      clave={clave}
      activa={orden?.clave ?? null}
      dir={orden?.dir ?? "asc"}
      base="/cheques"
      filtros={filtrosUrl}
      alinear={alinear}
    />
  );
  const marcas = (marcasData ?? []) as Array<{ id: string; nombre: string }>;
  const proveedores = (proveedoresData ?? []) as Array<{ id: string; nombre: string }>;

  const delPeriodo = (c: Cheque) => c.fecha_pago >= desde && c.fecha_pago < hasta;
  const vigentes = lista.filter(
    (c) => delPeriodo(c) && c.estado !== "rechazado" && c.estado !== "anulado",
  );
  const totalPeriodo = vigentes.reduce((s, c) => s + Number(c.monto), 0);

  const pendientes = (pendientesData ?? []) as Array<{ monto: number | string }>;
  const montoPendiente = pendientes.reduce((s, c) => s + Number(c.monto), 0);

  const proximos = (proximosData ?? []) as Array<{ monto: number | string; armado: boolean }>;
  const montoProximos = proximos.reduce((s, c) => s + Number(c.monto), 0);
  const proximosSinArmar = proximos.filter((c) => !c.armado).length;

  return (
    <>
      <PageHeader
        title="Cheques"
        description="Pagos con ECHEQ y papel. Un cheque nuevo queda pendiente hasta que el dueño lo apruebe."
      />

      {sp.error && <div className="mb-6"><Aviso tipo="error">{sp.error}</Aviso></div>}
      {sp.ok === "1" && <div className="mb-6"><Aviso tipo="ok">Cheque cargado. Queda pendiente de aprobación.</Aviso></div>}
      {errorLectura && <div className="mb-6"><Aviso tipo="error">No se pudieron cargar los cheques.</Aviso></div>}

      <section className="mb-6 grid gap-4 sm:grid-cols-3">
        <KpiCard
          label="Del período"
          value={formatARS(totalPeriodo)}
          hint={`${vigentes.length} cheque(s), sin rechazados ni anulados`}
        />
        <KpiCard
          label="Esperando aprobación"
          value={formatARS(montoPendiente)}
          hint={`${pendientes.length} cheque(s) pendiente(s), todos los períodos`}
          tone={pendientes.length > 0 ? "negative" : "default"}
        />
        <KpiCard
          label="Vencen en 7 días"
          value={formatARS(montoProximos)}
          hint={`${proximos.length} cheque(s) emitidos o entregados · ${proximosSinArmar} sin armar`}
        />
      </section>

      <form className="mb-4 flex flex-wrap items-center gap-2">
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
        <select name="estado" defaultValue={estado} aria-label="Estado" className={INPUT}>
          <option value="">Todos los estados</option>
          {Object.entries(ESTADOS).map(([valor, nombre]) => (
            <option key={valor} value={valor}>{nombre}</option>
          ))}
        </select>
        <button type="submit" className={BTN_GHOST}>Filtrar</button>
      </form>

      <div className={`${CARD} overflow-x-auto`}>
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th className="px-5 py-3 font-medium">{encabezado("Pago", "pago")}</th>
              <th className="py-3 font-medium">{encabezado("Banco y número", "banco")}</th>
              <th className="py-3 font-medium">{encabezado("Marca y proveedor", "marca")}</th>
              <th className="py-3 text-right font-medium">{encabezado("Monto", "monto", "right")}</th>
              <th className="py-3 font-medium">{encabezado("Estado", "estado")}</th>
              <th className="px-5 py-3 text-right font-medium">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {lista.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-ink-muted">
                  No hay cheques para este período.
                </td>
              </tr>
            )}
            {listaOrdenada.map((c) => {
              const pendiente = c.estado === "pendiente_aprobacion";
              const cerrado = c.estado === "anulado" || c.estado === "rechazado";
              const opciones = ESTADOS_MANUALES.filter((e) => e !== c.estado);
              return (
                <tr key={c.id} className="border-b border-line last:border-0">
                  <td className="px-5 py-3 tabular-nums">
                    {fechaCorta(c.fecha_pago)}
                    {!delPeriodo(c) && <p className="text-xs text-ink-subtle">Otro período</p>}
                  </td>
                  <td className="py-3">
                    <span className="font-medium">{c.banco}</span>
                    {c.numero && <span className="ml-2 text-ink-subtle">Nº {c.numero}</span>}
                    <p className="text-xs text-ink-subtle">
                      {c.tipo === "pago" ? "Pago" : "Cobro"} · {c.formato === "echeq" ? "ECHEQ" : "Papel"}
                    </p>
                  </td>
                  <td className="py-3 text-ink-muted">
                    {c.marcas?.nombre ?? "—"}
                    {c.proveedores?.nombre && <span className="block text-xs">{c.proveedores.nombre}</span>}
                  </td>
                  <td className="py-3 text-right font-medium tabular-nums">{formatARS(c.monto)}</td>
                  <td className="py-3">
                    <span className={`rounded px-2 py-0.5 text-xs font-medium ${TONO_ESTADO[c.estado] ?? ""}`}>
                      {ESTADOS[c.estado] ?? c.estado}
                    </span>
                    {!pendiente && !cerrado && (
                      <span className={`ml-2 text-xs ${c.armado ? "text-positive" : "font-medium text-negative"}`}>
                        {c.armado ? "Armado" : "Pendiente de armado"}
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-2">
                    <div className="flex items-center justify-end gap-2">
                      {!cerrado && (pendiente || esDueno) && (
                        <Link href={`/cheques/${c.id}`} className="text-sm font-medium text-petrol hover:underline">
                          Editar
                        </Link>
                      )}
                      {pendiente && esDueno && (
                        <>
                          <form action={aprobarCheque}>
                            <input type="hidden" name="id" value={c.id} />
                            <button type="submit" className={BTN}>Aprobar</button>
                          </form>
                          <form action={borrarCheque}>
                            <input type="hidden" name="id" value={c.id} />
                            <button type="submit" className={`${BTN_GHOST} text-negative`}>Eliminar</button>
                          </form>
                        </>
                      )}
                      {pendiente && !esDueno && (
                        <span className="text-xs text-ink-subtle">Espera aprobación del dueño</span>
                      )}
                      {!pendiente && !cerrado && (
                        <form action={marcarArmado}>
                          <input type="hidden" name="id" value={c.id} />
                          <input type="hidden" name="armado" value={c.armado ? "false" : "true"} />
                          <button type="submit" className={BTN_GHOST}>{c.armado ? "Desmarcar armado" : "Marcar armado"}</button>
                        </form>
                      )}
                      {!pendiente && !cerrado && (
                        <form action={cambiarEstado} className="flex items-center gap-2">
                          <input type="hidden" name="id" value={c.id} />
                          <select name="estado" aria-label={`Nuevo estado de ${c.banco}`} className={INPUT}>
                            {opciones.map((e) => (
                              <option key={e} value={e}>{ESTADOS[e]}</option>
                            ))}
                          </select>
                          <button type="submit" className={BTN_GHOST}>Cambiar</button>
                        </form>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section className={`${CARD} mt-8 p-6`}>
        <h2 className="text-sm font-semibold">Nuevo cheque</h2>
        <p className="mt-0.5 text-xs text-ink-muted">
          {esDueno
            ? "Como dueño, lo podés aprobar desde la tabla."
            : "Queda pendiente hasta que el dueño lo apruebe."}
        </p>
        <form action={crearCheque} className="mt-4 grid gap-3 sm:grid-cols-3">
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
            <span className="text-xs font-medium text-ink-muted">Proveedor (opcional)</span>
            <select name="proveedor_id" defaultValue="" className={`${INPUT} mt-1.5 w-full`}>
              <option value="">Sin proveedor</option>
              {proveedores.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Concepto (opcional)</span>
            <input name="concepto" maxLength={120} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Tipo</span>
            <select name="tipo" required defaultValue="pago" className={`${INPUT} mt-1.5 w-full`}>
              <option value="pago">Pago</option>
              <option value="cobro">Cobro</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Formato</span>
            <select name="formato" required defaultValue="echeq" className={`${INPUT} mt-1.5 w-full`}>
              <option value="echeq">ECHEQ</option>
              <option value="papel">Papel</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Banco</span>
            <input name="banco" required maxLength={60} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Número (opcional)</span>
            <input name="numero" maxLength={30} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">CUIT beneficiario (opcional)</span>
            <input name="cuit_beneficiario" inputMode="numeric" placeholder="11 dígitos" className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Monto</span>
            <input name="monto" inputMode="decimal" required placeholder="150000,50" className={`${INPUT} mt-1.5 w-full text-right tabular-nums`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Fecha de emisión</span>
            <input name="fecha_emision" type="date" required defaultValue={hoy} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Fecha de pago</span>
            <input name="fecha_pago" type="date" required className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <div className="flex items-end sm:col-span-3">
            <button type="submit" className={BTN}>Cargar cheque</button>
          </div>
        </form>
      </section>
    </>
  );
}
