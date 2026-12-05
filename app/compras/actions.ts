"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirGestion, exigirPerfil } from "@/lib/perfil";
import { parseDecimal } from "@/lib/numeros";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const ESTADOS = ["pendiente", "parcial", "pagada"];
const LINEAS = 8;

function volver(mensaje: string): never {
  redirect(`/compras/nueva?error=${encodeURIComponent(mensaje)}`);
}

function uuidDe(formData: FormData, campo: string): string {
  const valor = String(formData.get(campo) ?? "");
  return UUID.test(valor) ? valor : "";
}

export async function crearCompra(formData: FormData) {
  await exigirPerfil();

  const marcaId = uuidDe(formData, "marca_id");
  const proveedorId = uuidDe(formData, "proveedor_id");
  const fecha = String(formData.get("fecha") ?? "");
  const factura = String(formData.get("numero_factura") ?? "").trim().slice(0, 40) || null;
  const notas = String(formData.get("notas") ?? "").trim().slice(0, 500) || null;

  if (!marcaId) volver("Elegí una marca.");
  if (!proveedorId) volver("Elegí un proveedor.");
  if (!FECHA.test(fecha)) volver("Revisá la fecha.");

  // Monotributo: el IVA de compras es costo. Se carga el neto y la alícuota;
  // el precio guardado es el final, con IVA.
  const ALICUOTAS = [0, 10.5, 21];
  const items: {
    insumo_id: string;
    cantidad: number;
    precio_unitario: number;
    precio_neto: number;
    iva_pct: number;
  }[] = [];
  for (let i = 0; i < LINEAS; i++) {
    const insumoId = uuidDe(formData, `insumo_${i}`);
    const cantidadRaw = formData.get(`cantidad_${i}`);
    const precioRaw = formData.get(`precio_${i}`);
    const vacia =
      !insumoId && !String(cantidadRaw ?? "").trim() && !String(precioRaw ?? "").trim();
    if (vacia) continue;

    const cantidad = parseDecimal(cantidadRaw, { min: 0.001, max: 1_000_000 });
    const neto = parseDecimal(precioRaw, { max: 1_000_000_000 });
    const iva = Number(formData.get(`iva_${i}`));
    if (!insumoId || cantidad === null || neto === null) {
      volver(`Revisá la línea ${i + 1}: insumo, cantidad y precio sin IVA son obligatorios.`);
    }
    if (!ALICUOTAS.includes(iva)) volver(`Elegí el IVA de la línea ${i + 1}.`);

    const conIva = Math.round(neto * (1 + iva / 100) * 10000) / 10000;
    items.push({
      insumo_id: insumoId,
      cantidad,
      precio_unitario: conIva,
      precio_neto: neto,
      iva_pct: iva,
    });
  }
  if (items.length === 0) volver("Cargá al menos un insumo.");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("crear_compra", {
    p_marca: marcaId,
    p_proveedor: proveedorId,
    p_fecha: fecha,
    p_factura: factura,
    p_notas: notas,
    p_items: items,
  });

  if (error || !data) volver("No se pudo guardar la compra.");

  revalidatePath("/compras");
  redirect(`/compras/${data}?ok=1`);
}

export async function cambiarEstadoCompra(formData: FormData) {
  await exigirGestion();

  const id = uuidDe(formData, "id");
  const estado = String(formData.get("estado") ?? "");
  if (!id || !ESTADOS.includes(estado)) redirect("/compras");

  const supabase = await createClient();
  const { error } = await supabase.from("compras").update({ estado }).eq("id", id);
  if (error) redirect(`/compras/${id}?error=${encodeURIComponent("No se pudo cambiar el estado.")}`);

  revalidatePath("/compras");
  redirect(`/compras/${id}?ok=1`);
}

export async function editarCompra(formData: FormData) {
  await exigirGestion();

  const id = uuidDe(formData, "id");
  const fecha = String(formData.get("fecha") ?? "");
  if (!id) redirect("/compras");
  if (!FECHA.test(fecha)) redirect(`/compras/${id}?error=${encodeURIComponent("Revisá la fecha.")}`);

  const factura = String(formData.get("numero_factura") ?? "").trim().slice(0, 40) || null;
  const notas = String(formData.get("notas") ?? "").trim().slice(0, 500) || null;

  const supabase = await createClient();
  const { error } = await supabase
    .from("compras")
    .update({ fecha, numero_factura: factura, notas })
    .eq("id", id);
  if (error) redirect(`/compras/${id}?error=${encodeURIComponent("No se pudo guardar los cambios.")}`);

  revalidatePath("/compras");
  redirect(`/compras/${id}?ok=1`);
}

/** Borra la compra y sus items (cascada). Solo gestión. */
export async function eliminarCompra(formData: FormData) {
  await exigirGestion();

  const id = uuidDe(formData, "id");
  if (!id) redirect("/compras");

  const supabase = await createClient();
  const { error } = await supabase.from("compras").delete().eq("id", id);
  if (error) redirect(`/compras/${id}?error=${encodeURIComponent("No se pudo eliminar la compra.")}`);

  revalidatePath("/compras");
  redirect("/compras");
}
