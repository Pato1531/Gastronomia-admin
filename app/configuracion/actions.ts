"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getPerfil } from "@/lib/perfil";
import { clienteAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = ["dueno", "administrativa", "empleado"];

function volver(mensaje: string): never {
  redirect(`/configuracion?error=${encodeURIComponent(mensaje)}`);
}

/** Solo el dueño administra usuarios. Devuelve el id del dueño que hace el cambio. */
async function exigirDueno(): Promise<string> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const perfil = await getPerfil();
  if (!user || perfil?.rol !== "dueno") throw new Error("No autorizado");
  return user.id;
}

export async function crearUsuario(formData: FormData) {
  await exigirDueno();

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const nombre = String(formData.get("nombre") ?? "").trim();
  const rol = String(formData.get("rol") ?? "");
  const password = String(formData.get("password") ?? "");

  if (!EMAIL.test(email) || email.length > 254) volver("Email no válido.");
  if (!nombre || nombre.length > 80) volver("Ingresá el nombre (hasta 80 caracteres).");
  if (!ROLES.includes(rol)) volver("Rol no válido.");
  if (password.length < 8 || password.length > 72) volver("La contraseña tiene que tener entre 8 y 72 caracteres.");

  const admin = clienteAdmin();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) volver("No se pudo crear el usuario. Revisá que el email no esté ya cargado.");

  const { error: errorPerfil } = await admin
    .from("perfiles")
    .insert({ id: data.user.id, nombre, rol, activo: true });

  // Sin perfil el usuario no puede usar la app: se deshace el alta para no dejar cuentas huérfanas.
  if (errorPerfil) {
    console.error("crearUsuario: error al insertar perfil", errorPerfil);
    const { error: errorBorrado } = await admin.auth.admin.deleteUser(data.user.id);
    const motivo = errorPerfil.message ?? "sin detalle";
    if (errorBorrado) {
      volver(`No se pudo crear el perfil (${motivo}) y no se pudo revertir el alta. Revisá en Authentication el usuario ${email}.`);
    }
    volver(`No se pudo crear el perfil: ${motivo}. Se revirtió el alta.`);
  }

  revalidatePath("/configuracion");
  redirect("/configuracion?ok=creado");
}

export async function editarUsuario(formData: FormData) {
  const miId = await exigirDueno();

  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) volver("Usuario no válido.");

  const nombre = String(formData.get("nombre") ?? "").trim();
  const rol = String(formData.get("rol") ?? "");
  const activo = formData.get("activo") === "on";
  const password = String(formData.get("password") ?? "");

  if (!nombre || nombre.length > 80) volver("Ingresá el nombre (hasta 80 caracteres).");
  if (!ROLES.includes(rol)) volver("Rol no válido.");
  if (password && (password.length < 8 || password.length > 72)) {
    volver("La nueva contraseña tiene que tener entre 8 y 72 caracteres.");
  }
  if (id === miId && (!activo || rol !== "dueno")) {
    volver("No podés desactivarte ni quitarte el rol de dueño.");
  }

  const admin = clienteAdmin();
  const { error } = await admin.from("perfiles").update({ nombre, rol, activo }).eq("id", id);
  if (error) volver("No se pudo guardar los cambios.");

  // Desactivar también bloquea el acceso: el usuario no puede volver a iniciar sesión.
  const { error: errorAuth } = await admin.auth.admin.updateUserById(id, {
    ban_duration: activo ? "none" : "876000h",
    ...(password ? { password } : {}),
  });
  if (errorAuth) volver("Se guardó el perfil, pero no se pudo actualizar el acceso.");

  revalidatePath("/configuracion");
  redirect("/configuracion?ok=guardado");
}
