// Lectura y cálculo de las líneas de una compra. Sin código de servidor: lo usan
// la acción (servidor) y el formulario (navegador) para mostrar los mismos totales.
import { parseDecimal } from "@/lib/numeros";

export const LINEAS = 8;
export const AJUSTES = 3;
export const ALICUOTAS = [0, 10.5, 21];

export type Destino = "cmv" | "operativo";

export type LineaCompra = {
  insumo_id: string;
  destino: Destino;        // cmv: va al costo de mercadería. operativo: gasto que no es de ningún producto
  cantidad: number;
  precio_unitario: number; // con IVA
  precio_neto: number;     // sin IVA, como se carga
  iva_pct: number;
};

export type AjusteCompra = { concepto: string; monto: number }; // con IVA, puede ser negativo

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Monto que puede ser negativo (descuento). parseDecimal no lee el signo, así que se toma aparte. */
export function leerMontoConSigno(raw: FormDataEntryValue | null): number | null {
  const crudo = String(raw ?? "").trim();
  const negativo = crudo.startsWith("-");
  const abs = parseDecimal(negativo ? crudo.slice(1) : crudo, { min: 0, max: 1_000_000_000 });
  if (abs === null) return null;
  return negativo ? -abs : abs;
}

/** Lee las líneas de insumos y los ajustes. Devuelve error legible o los datos. */
export function leerLineas(
  formData: FormData,
): { items: LineaCompra[]; ajustes: AjusteCompra[] } | { error: string } {
  const items: LineaCompra[] = [];
  for (let i = 0; i < LINEAS; i++) {
    const insumoRaw = String(formData.get(`insumo_${i}`) ?? "");
    const insumoId = UUID.test(insumoRaw) ? insumoRaw : "";
    const cantidadRaw = formData.get(`cantidad_${i}`);
    const precioRaw = formData.get(`precio_${i}`);
    const vacia =
      !insumoId && !String(cantidadRaw ?? "").trim() && !String(precioRaw ?? "").trim();
    if (vacia) continue;

    const cantidad = parseDecimal(cantidadRaw, { min: 0.001, max: 1_000_000 });
    const neto = parseDecimal(precioRaw, { max: 1_000_000_000 });
    const iva = Number(formData.get(`iva_${i}`));
    if (!insumoId || cantidad === null || neto === null) {
      return { error: `Revisá la línea ${i + 1}: insumo, cantidad y precio sin IVA son obligatorios.` };
    }
    if (!ALICUOTAS.includes(iva)) return { error: `Elegí el IVA de la línea ${i + 1}.` };

    const destino: Destino = String(formData.get(`destino_${i}`)) === "operativo" ? "operativo" : "cmv";
    items.push({
      insumo_id: insumoId,
      destino,
      cantidad,
      precio_unitario: Math.round(neto * (1 + iva / 100) * 10000) / 10000,
      precio_neto: neto,
      iva_pct: iva,
    });
  }
  if (items.length === 0) return { error: "Cargá al menos un insumo." };

  const ajustes: AjusteCompra[] = [];
  for (let i = 0; i < AJUSTES; i++) {
    const concepto = String(formData.get(`ajuste_concepto_${i}`) ?? "").trim().slice(0, 120);
    const montoRaw = formData.get(`ajuste_monto_${i}`);
    const hayMonto = String(montoRaw ?? "").trim() !== "";
    if (!concepto && !hayMonto) continue;
    if (!concepto) return { error: `Ponele un concepto al ajuste ${i + 1}.` };
    const monto = leerMontoConSigno(montoRaw);
    if (monto === null || monto === 0) return { error: `El monto del ajuste "${concepto}" no es válido.` };
    ajustes.push({ concepto, monto });
  }

  return { items, ajustes };
}

/** Totales que se muestran mientras se carga. Los mismos números que guarda la base. */
export function totalesDe(items: LineaCompra[], ajustes: AjusteCompra[]) {
  const neto = items.reduce((s, l) => s + l.cantidad * l.precio_neto, 0);
  const iva = items.reduce((s, l) => s + l.cantidad * l.precio_neto * (l.iva_pct / 100), 0);
  const ajustesTotal = ajustes.reduce((s, a) => s + a.monto, 0);
  return {
    neto,
    iva,
    itemsConIva: neto + iva,
    ajustes: ajustesTotal,
    total: neto + iva + ajustesTotal,
  };
}
