import { createClient } from "@supabase/supabase-js";

/**
 * Cliente con la clave service_role. Solo para acciones del servidor de Configuración.
 * La clave NO tiene el prefijo NEXT_PUBLIC_, así que nunca llega al navegador.
 */
export function clienteAdmin() {
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!clave) throw new Error("Falta la variable SUPABASE_SERVICE_ROLE_KEY en el servidor.");

  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, clave, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
