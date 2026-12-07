import { createClient } from "@/lib/supabase/server";

export type Rol = "dueno" | "administrativa" | "empleado";

export async function getPerfil() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("perfiles")
    .select("nombre, rol")
    .eq("id", user.id)
    .eq("activo", true)
    .maybeSingle();

  return (data as { nombre: string; rol: Rol } | null) ?? null;
}

/** Email de la sesión y perfil. El perfil puede ser null si el usuario no tiene fila en perfiles. */
export async function getSesion() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  return { email: user.email ?? "", perfil: await getPerfil() };
}

export function puedeGestionar(rol: Rol | null | undefined) {
  return rol === "dueno" || rol === "administrativa";
}

/** Caja proyectada, Gastos, Estado de resultado y Métricas: solo dueño. */
export function puedeVerFinanzas(rol: Rol | null | undefined) {
  return rol === "dueno";
}

/** Para acciones del servidor: corta si el usuario no tiene perfil. */
export async function exigirPerfil() {
  const perfil = await getPerfil();
  if (!perfil) throw new Error("No autorizado");
  return perfil;
}

/** Para acciones del servidor: corta si el usuario no es dueño ni administrativa. */
export async function exigirGestion() {
  const perfil = await exigirPerfil();
  if (!puedeGestionar(perfil.rol)) throw new Error("No autorizado");
  return perfil;
}
