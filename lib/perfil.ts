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
    .maybeSingle();

  return (data as { nombre: string; rol: Rol } | null) ?? null;
}

export function puedeGestionar(rol: Rol | null | undefined) {
  return rol === "dueno" || rol === "administrativa";
}

/** Para acciones del servidor: corta si el usuario no es dueño ni administrativa. */
export async function exigirGestion() {
  const perfil = await getPerfil();
  if (!perfil || !puedeGestionar(perfil.rol)) throw new Error("No autorizado");
  return perfil;
}
