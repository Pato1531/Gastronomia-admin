"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirGestion, exigirPerfil } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { leerLineas } from "./lineas";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const ESTADOS = ["pendiente", "parcial", "pagada"];

function hoyBA(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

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
  const fechaPago = FECHA.test(String(formData.get("fecha_pago_programada") ?? "")) ? String(formData.get("fecha_pago_programada")) : null;

  if (!marcaId) volver("Elegí una marca.");
  if (!proveedorId) volver("Elegí un proveedor.");
  if (!FECHA.test(fecha)) volver("Revisá la fecha.");

  const leidas = leerLineas(formData);
  if ("error" in leidas) volver(leidas.error);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("crear_compra", {
    p_marca: marcaId,
    p_proveedor: proveedorId,
    p_fecha: fecha,
    p_factura: factura,
    p_notas: notas,
    p_items: leidas.items,
    p_ajustes: leidas.ajustes,
    p_fecha_pago: fechaPago,
  });

  if (error || !data) volver("No se pudo guardar la compra.");

  revalidatePath("/compras");
  redirect(`/compras/${data}?ok=1`);
}

/** Reemplaza los ítems y ajustes de una compra guardada. Solo gestión. */
export async function actualizarItemsCompra(formData: FormData) {
  await exigirGestion();

  const id = uuidDe(formData, "id");
  if (!id) redirect("/compras");
  const destino = `/compras/${id}/editar`;
  const volverEdicion = (mensaje: string): never => redirect(`${destino}?error=${encodeURIComponent(mensaje)}`);

  const marcaId = uuidDe(formData, "marca_id");
  const proveedorId = uuidDe(formData, "proveedor_id");
  const fecha = String(formData.get("fecha") ?? "");
  const factura = String(formData.get("numero_factura") ?? "").trim().slice(0, 40) || null;
  const notas = String(formData.get("notas") ?? "").trim().slice(0, 500) || null;
  const fechaPago = FECHA.test(String(formData.get("fecha_pago_programada") ?? "")) ? String(formData.get("fecha_pago_programada")) : null;
  if (!marcaId) volverEdicion("Elegí una marca.");
  if (!proveedorId) volverEdicion("Elegí un proveedor.");
  if (!FECHA.test(fecha)) volverEdicion("Revisá la fecha.");

  const leidas = leerLineas(formData);
  if ("error" in leidas) return volverEdicion(leidas.error);

  const supabase = await createClient();
  const { error: errorDatos } = await supabase
    .from("compras")
    .update({ marca_id: marcaId, proveedor_id: proveedorId, fecha, numero_factura: factura, notas, fecha_pago_programada: fechaPago })
    .eq("id", id);
  if (errorDatos) volverEdicion("No se pudieron guardar los datos de la compra.");

  const { error } = await supabase.rpc("actualizar_compra_items", {
    p_compra: id,
    p_items: leidas.items,
    p_ajustes: leidas.ajustes,
  });
  if (error) redirect(`${destino}?error=${encodeURIComponent("No se pudo guardar la compra. Revisá los datos e intentá de nuevo.")}`);

  revalidatePath("/compras");
  revalidatePath(`/compras/${id}`);
  redirect(`/compras/${id}?ok=2`);
}

export async function cambiarEstadoCompra(formData: FormData) {
  await exigirGestion();

  const id = uuidDe(formData, "id");
  const estado = String(formData.get("estado") ?? "");
  if (!id || !ESTADOS.includes(estado)) redirect("/compras");

  const supabase = await createClient();
  // Fecha en que salió la plata: Caja la usa para descontar del saldo de hoy. Si ya estaba pagada, se conserva.
  const { data: previa } = await supabase.from("compras").select("estado, pagado_fecha, pagado_at").eq("id", id).maybeSingle();
  const pagadoFecha = estado !== "pagada"
    ? null
    : previa?.estado === "pagada" && previa.pagado_fecha ? previa.pagado_fecha : hoyBA();
  const pagadoAt = estado !== "pagada"
    ? null
    : previa?.estado === "pagada" && previa.pagado_at ? previa.pagado_at : new Date().toISOString();
  const { error } = await supabase.from("compras").update({ estado, pagado_fecha: pagadoFecha, pagado_at: pagadoAt }).eq("id", id);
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
