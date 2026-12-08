import { createClient } from "@/lib/supabase/server";

// Gasto por insumo: suma las líneas de compra (subtotal = cantidad × precio con IVA).
// No reparte los ajustes de cada factura (envío, descuento, redondeo).

export type FiltrosGasto = {
  desde: string;
  hasta: string;
  mes: number; // 0 = año completo
  anio: number;
  marca: string;
  proveedor: string;
  etiqueta: string;
};

export type FilaInsumo = {
  insumo_id: string;
  insumo: string;
  grupo: string | null;
  unidad: string;
  cantidad: number;
  gasto: number;
  precio: number | null;
  porcentaje: number | null;
};

type Item = {
  insumo_id: string;
  cantidad: number | string;
  subtotal: number | string | null;
  compras: { fecha: string } | null;
  insumos: { nombre: string; unidad: string; grupo: string | null } | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGINA = 1000;
const MAX_ITEMS = 50_000;

const hoyBA = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());

/** Lee mes, año, marca y proveedor de la URL. Mes "0" o vacío = año completo. */
export function leerFiltrosGasto(sp: { mes?: string; anio?: string; marca?: string; proveedor?: string }): FiltrosGasto {
  const hoy = hoyBA();
  const anio = /^\d{4}$/.test(sp.anio ?? "") ? Number(sp.anio) : Number(hoy.slice(0, 4));
  const mes = /^(1[0-2]|[1-9])$/.test(sp.mes ?? "") ? Number(sp.mes) : sp.mes === "0" ? 0 : Number(hoy.slice(5, 7));
  const desde = mes === 0 ? `${anio}-01-01` : `${anio}-${String(mes).padStart(2, "0")}-01`;
  const hasta =
    mes === 0 ? `${anio + 1}-01-01` : mes === 12 ? `${anio + 1}-01-01` : `${anio}-${String(mes + 1).padStart(2, "0")}-01`;
  const etiqueta = mes === 0 ? `${anio}` : `${anio}-${String(mes).padStart(2, "0")}`;
  return {
    desde, hasta, mes, anio, etiqueta,
    marca: UUID.test(sp.marca ?? "") ? (sp.marca as string) : "",
    proveedor: UUID.test(sp.proveedor ?? "") ? (sp.proveedor as string) : "",
  };
}

export async function gastoPorInsumo(f: FiltrosGasto): Promise<{ filas: FilaInsumo[]; total: number; truncado: boolean; error: string | null }> {
  const supabase = await createClient();
  const items: Item[] = [];

  for (let inicio = 0; ; inicio += PAGINA) {
    let consulta = supabase
      .from("compra_items")
      .select("insumo_id, cantidad, subtotal, compras!inner(fecha, marca_id, proveedor_id), insumos(nombre, unidad, grupo)")
      .gte("compras.fecha", f.desde)
      .lt("compras.fecha", f.hasta)
      .order("id")
      .range(inicio, inicio + PAGINA - 1);
    if (f.marca) consulta = consulta.eq("compras.marca_id", f.marca);
    if (f.proveedor) consulta = consulta.eq("compras.proveedor_id", f.proveedor);

    const { data, error } = await consulta;
    if (error) return { filas: [], total: 0, truncado: false, error: error.message };
    const lote = (data ?? []) as unknown as Item[];
    items.push(...lote);
    if (lote.length < PAGINA) break;
    if (items.length >= MAX_ITEMS) return agrupar(items, true);
  }
  return agrupar(items, false);
}

function agrupar(items: Item[], truncado: boolean) {
  const porInsumo = new Map<string, Omit<FilaInsumo, "precio" | "porcentaje" | "insumo_id">>();
  for (const it of items) {
    if (!it.insumos) continue;
    const acum = porInsumo.get(it.insumo_id) ?? {
      insumo: it.insumos.nombre,
      grupo: it.insumos.grupo,
      unidad: it.insumos.unidad,
      cantidad: 0,
      gasto: 0,
    };
    acum.cantidad += Number(it.cantidad);
    acum.gasto += Number(it.subtotal ?? 0);
    porInsumo.set(it.insumo_id, acum);
  }

  const total = [...porInsumo.values()].reduce((s, a) => s + a.gasto, 0);
  const filas: FilaInsumo[] = [...porInsumo.entries()].map(([insumo_id, a]) => ({
    insumo_id,
    ...a,
    precio: a.cantidad > 0 ? a.gasto / a.cantidad : null,
    porcentaje: total > 0 ? (a.gasto / total) * 100 : null,
  }));
  return { filas, total, truncado, error: null };
}
