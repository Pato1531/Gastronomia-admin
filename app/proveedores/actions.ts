"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirGestion } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Datos = {
  nombre: string;
  cuit: string | null;
  contacto: string | null;
  condicion_pago: string | null;
  notas: string | null;
};

/** Valida el formulario. Devuelve el mensaje de error o los datos listos para la base. */
function leerDatos(formData: FormData): Datos | string {
  const nombre = String(formData.get("nombre") ?? "").trim();
  if (!nombre || nombre.length > 120) return "Ingresá un nombre de hasta 120 caracteres.";

  const cuit = String(formData.get("cuit") ?? "").replace(/\D/g, "");
  if (cuit && cuit.length !== 11) return "El CUIT tiene que tener 11 dígitos.";

  const campo = (clave: string, max: number) =>
    String(formData.get(clave) ?? "").trim().slice(0, max) || null;

  return {
    nombre,
    cuit: cuit || null,
    contacto: campo("contacto", 120),
    condicion_pago: campo("condicion_pago", 120),
    notas: campo("notas", 500),
  };
}

export async function crearProveedor(formData: FormData) {
  await exigirGestion();

  const datos = leerDatos(formData);
  if (typeof datos === "string") redirect(`/proveedores?error=${encodeURIComponent(datos)}`);

  const supabase = await createClient();
  const { error } = await supabase.from("proveedores").insert(datos);
  if (error) redirect(`/proveedores?error=${encodeURIComponent("No se pudo guardar el proveedor.")}`);

  revalidatePath("/proveedores");
  redirect("/proveedores?ok=1");
}

export async function editarProveedor(formData: FormData) {
  await exigirGestion();

  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) redirect("/proveedores");

  const destino = `/proveedores/${id}`;
  const datos = leerDatos(formData);
  if (typeof datos === "string") redirect(`${destino}?error=${encodeURIComponent(datos)}`);

  const supabase = await createClient();
  const { error } = await supabase
    .from("proveedores")
    .update({ ...datos, activo: formData.get("activo") === "on" })
    .eq("id", id);
  if (error) redirect(`${destino}?error=${encodeURIComponent("No se pudo guardar los cambios.")}`);

  revalidatePath("/proveedores");
  redirect(`${destino}?ok=1`);
}
