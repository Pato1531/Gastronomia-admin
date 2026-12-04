import { createClient } from "@/lib/supabase/server";

export default async function Debug() {
  const supabase = await createClient();
  const { data: { user }, error: uErr } = await supabase.auth.getUser();
  const { data: perfil, error: pErr } = await supabase.from("perfiles").select("*");

  return (
    <pre>
      {JSON.stringify(
        {
          userId: user?.id ?? null,
          email: user?.email ?? null,
          errorUsuario: uErr?.message ?? null,
          perfilesVisibles: perfil,
          errorPerfiles: pErr?.message ?? null,
          urlSupabase: process.env.NEXT_PUBLIC_SUPABASE_URL?.slice(0, 40) ?? null,
        },
        null,
        2
      )}
    </pre>
  );
}
