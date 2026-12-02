"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirGestion } from "@/lib/perfil";
import { parseDecimal } from "@/lib/numeros";
import { createClient } from "@/lib/supabase/server";

const GRUPOS = ["Panino", "Boom"];
const UNIDADES = ["kg", "litro", "unidad"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function volver(mensaje: string): never {
  redirect(`/insumos?error=${encodeURIComponent(mensaje)}`);
}

export async function crearInsumo(formData: FormData) {
  await exigirGestion();

  const nombre = String(formData.get("nombre") ?? "").trim();
  const grupo = String(formData.get("grupo") ?? "");
  const unidad = String(formData.get("unidad") ?? "");
  const costo = parseDecimal(formData.get("costo"));

  if (!nombre || nombre.length > 120) volver("Ingresá un nombre de hasta 120 caracteres.");
  if (!GRUPOS.includes(grupo) || !UNIDADES.includes(unidad)) volver("Grupo o unidad no válidos.");
  if (costo === null) volver("El costo debe ser un número igual o mayor a 0 (ej: 1650,50).");

  const supabase = await createClient();
  const { error } = await supabase
    .from("insumos")
    .insert({ nombre, grupo, unidad, costo_unitario: costo });

  if (error) {
    if (error.code === "23505") volver("Ya existe un insumo con ese nombre en este grupo.");
    volver("No se pudo guardar el insumo.");
  }

  revalidatePath("/insumos");
  revalidatePath("/productos", "layout");
  redirect("/insumos?ok=1");
}

export async function actualizarCosto(formData: FormData) {
  await exigirGestion();

  const id = String(formData.get("id") ?? "");
  const costo = parseDecimal(formData.get("costo"));

  if (!UUID.test(id)) volver("Insumo no válido.");
  if (costo === null) volver("Costo no válido (ej: 1650,50).");

  const supabase = await createClient();
  const { error } = await supabase
    .from("insumos")
    .update({ costo_unitario: costo, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) volver("No se pudo actualizar el costo.");

  revalidatePath("/insumos");
  revalidatePath("/productos", "layout");
}
