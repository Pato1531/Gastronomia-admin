"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirGestion } from "@/lib/perfil";
import { parseDecimal } from "@/lib/numeros";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function volverLista(mensaje: string): never {
  redirect(`/productos?error=${encodeURIComponent(mensaje)}`);
}

function volverProducto(productoId: string, mensaje: string): never {
  redirect(`/productos/${productoId}?error=${encodeURIComponent(mensaje)}`);
}

function refrescar() {
  revalidatePath("/productos", "layout");
  revalidatePath("/insumos");
}

/** Devuelve el valor si es un UUID válido; si no, cadena vacía. */
function uuidDe(formData: FormData, campo: string): string {
  const valor = String(formData.get(campo) ?? "");
  return UUID.test(valor) ? valor : "";
}

export async function crearProducto(formData: FormData) {
  await exigirGestion();

  const nombre = String(formData.get("nombre") ?? "").trim();
  const marcaId = uuidDe(formData, "marca_id");
  const categoria = String(formData.get("categoria") ?? "").trim().slice(0, 80);

  if (!nombre || nombre.length > 120) volverLista("Ingresá un nombre de hasta 120 caracteres.");
  if (!marcaId) volverLista("Elegí una marca.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("productos")
    .insert({ nombre, marca_id: marcaId, categoria: categoria || null })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") volverLista("Ya existe un producto con ese nombre en esa marca.");
    volverLista("No se pudo crear el producto.");
  }

  refrescar();
  redirect(`/productos/${data.id}`);
}

export async function guardarPrecio(formData: FormData) {
  await exigirGestion();

  const productoId = uuidDe(formData, "producto_id");
  const canalId = uuidDe(formData, "canal_id");
  if (!productoId || !canalId) volverLista("Datos no válidos.");

  const precio = parseDecimal(formData.get("precio"), { max: 100_000_000 });
  if (precio === null) volverProducto(productoId, "Precio no válido (ej: 17000 o 17000,50).");

  const supabase = await createClient();
  const { error } = await supabase.from("precios").upsert(
    { producto_id: productoId, canal_id: canalId, precio, updated_at: new Date().toISOString() },
    { onConflict: "producto_id,canal_id" }
  );

  if (error) volverProducto(productoId, "No se pudo guardar el precio.");
  refrescar();
}

export async function agregarLinea(formData: FormData) {
  await exigirGestion();

  const productoId = uuidDe(formData, "producto_id");
  const insumoId = uuidDe(formData, "insumo_id");
  if (!productoId) volverLista("Producto no válido.");
  if (!insumoId) volverProducto(productoId, "Elegí un insumo.");

  const cantidad = parseDecimal(formData.get("cantidad"), { min: 0.0001, max: 1_000_000 });
  if (cantidad === null) volverProducto(productoId, "Cantidad no válida (ej: 0,25).");

  const merma = parseDecimal(formData.get("merma_pct") || "0", { max: 99.99 });
  if (merma === null) volverProducto(productoId, "Merma no válida (de 0 a 99,99).");

  const supabase = await createClient();
  const { error } = await supabase.from("receta_items").insert({
    producto_id: productoId,
    insumo_id: insumoId,
    cantidad,
    merma_pct: merma,
  });

  if (error) {
    if (error.code === "23505") volverProducto(productoId, "Ese insumo ya está en la receta. Editá su cantidad.");
    volverProducto(productoId, "No se pudo agregar el insumo.");
  }

  refrescar();
  redirect(`/productos/${productoId}?ok=linea`);
}

export async function actualizarLinea(formData: FormData) {
  await exigirGestion();

  const id = uuidDe(formData, "id");
  const productoId = uuidDe(formData, "producto_id");
  if (!id || !productoId) volverLista("Datos no válidos.");

  const cantidad = parseDecimal(formData.get("cantidad"), { min: 0.0001, max: 1_000_000 });
  if (cantidad === null) volverProducto(productoId, "Cantidad no válida (ej: 0,25).");

  const merma = parseDecimal(formData.get("merma_pct") || "0", { max: 99.99 });
  if (merma === null) volverProducto(productoId, "Merma no válida (de 0 a 99,99).");

  const supabase = await createClient();
  const { error } = await supabase
    .from("receta_items")
    .update({ cantidad, merma_pct: merma })
    .eq("id", id)
    .eq("producto_id", productoId);

  if (error) volverProducto(productoId, "No se pudo actualizar la línea.");
  refrescar();
}

export async function eliminarLinea(formData: FormData) {
  await exigirGestion();

  const id = uuidDe(formData, "id");
  const productoId = uuidDe(formData, "producto_id");
  if (!id || !productoId) volverLista("Datos no válidos.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("receta_items")
    .delete()
    .eq("id", id)
    .eq("producto_id", productoId);

  if (error) volverProducto(productoId, "No se pudo quitar el insumo.");
  refrescar();
}

/** Solo el dueño cambia comisiones (la política RLS de marca_canales también lo exige). */
export async function guardarComision(formData: FormData) {
  const perfil = await exigirGestion();
  if (perfil.rol !== "dueno") volverLista("Solo el dueño puede cambiar las comisiones.");

  const marcaId = uuidDe(formData, "marca_id");
  const canalId = uuidDe(formData, "canal_id");
  if (!marcaId || !canalId) volverLista("Datos no válidos.");

  const pct = parseDecimal(formData.get("comision_total_pct"), { max: 100 });
  if (pct === null) volverLista("Comisión no válida (de 0 a 100).");

  const supabase = await createClient();
  const { error } = await supabase.from("marca_canales").upsert(
    { marca_id: marcaId, canal_id: canalId, comision_total_pct: pct },
    { onConflict: "marca_id,canal_id" }
  );

  if (error) volverLista("No se pudo guardar la comisión.");
  refrescar();
}

export async function editarProducto(formData: FormData) {
  await exigirGestion();

  const id = uuidDe(formData, "id");
  if (!id) volverLista("Producto no válido.");

  const nombre = String(formData.get("nombre") ?? "").trim();
  const marcaId = uuidDe(formData, "marca_id");
  const categoria = String(formData.get("categoria") ?? "").trim().slice(0, 80);
  const activo = formData.get("activo") === "on";

  if (!nombre || nombre.length > 120) volverProducto(id, "Ingresá un nombre de hasta 120 caracteres.");
  if (!marcaId) volverProducto(id, "Elegí una marca.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("productos")
    .update({ nombre, marca_id: marcaId, categoria: categoria || null, activo })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") volverProducto(id, "Ya existe un producto con ese nombre en esa marca.");
    volverProducto(id, "No se pudo guardar los cambios.");
  }

  refrescar();
  redirect(`/productos/${id}?ok=datos`);
}
