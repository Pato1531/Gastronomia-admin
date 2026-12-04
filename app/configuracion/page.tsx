import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, CARD, INPUT } from "@/components/ui";
import { getPerfil } from "@/lib/perfil";
import { clienteAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { crearUsuario, editarUsuario } from "./actions";

const ROLES: Record<string, string> = { dueno: "Dueño", administrativa: "Administrativa", empleado: "Empleado" };

type Props = { searchParams: Promise<{ error?: string; ok?: string }> };

type Perfil = { id: string; nombre: string; rol: string; activo: boolean };

export default async function ConfiguracionPage({ searchParams }: Props) {
  const { error, ok } = await searchParams;

  const perfil = await getPerfil();
  if (perfil?.rol !== "dueno") redirect("/insumos");

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const miId = user?.id ?? "";

  let perfiles: Perfil[] = [];
  const emails = new Map<string, string>();
  let errorConfig = "";

  try {
    const admin = clienteAdmin();
    const [{ data: perfilesData }, { data: listado }] = await Promise.all([
      admin.from("perfiles").select("id, nombre, rol, activo").order("nombre"),
      admin.auth.admin.listUsers({ perPage: 200 }),
    ]);
    perfiles = (perfilesData ?? []) as Perfil[];
    for (const u of listado?.users ?? []) emails.set(u.id, u.email ?? "");
  } catch (e) {
    errorConfig = e instanceof Error ? e.message : "No se pudo leer los usuarios.";
  }

  return (
    <>
      <PageHeader
        title="Configuración"
        description="Usuarios y roles. Solo el dueño puede crear, editar o desactivar usuarios."
        conPeriodo={false}
      />

      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}
      {ok === "creado" && <div className="mb-6"><Aviso tipo="ok">Usuario creado.</Aviso></div>}
      {ok === "guardado" && <div className="mb-6"><Aviso tipo="ok">Cambios guardados.</Aviso></div>}
      {errorConfig && <div className="mb-6"><Aviso tipo="error">{errorConfig}</Aviso></div>}

      <section className="space-y-4">
        {perfiles.map((p) => (
          <form key={p.id} action={editarUsuario} className={`${CARD} grid gap-3 p-5 lg:grid-cols-[1.4fr_1.4fr_1fr_1.2fr_auto_auto] lg:items-end`}>
            <input type="hidden" name="id" value={p.id} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {emails.get(p.id) ?? "Sin email"} {p.id === miId && <span className="text-xs text-ink-subtle">(vos)</span>}
              </p>
            </div>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Nombre</span>
              <input name="nombre" required maxLength={80} defaultValue={p.nombre} className={`${INPUT} mt-1.5 w-full`} />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Rol</span>
              <select name="rol" defaultValue={p.rol} className={`${INPUT} mt-1.5 w-full`}>
                {Object.entries(ROLES).map(([v, n]) => (
                  <option key={v} value={v}>{n}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Nueva contraseña</span>
              <input name="password" type="password" autoComplete="new-password" placeholder="Dejar vacío" className={`${INPUT} mt-1.5 w-full`} />
            </label>
            <label className="flex items-center gap-2 pb-2 text-sm">
              <input type="checkbox" name="activo" defaultChecked={p.activo} className="size-4 accent-forest" />
              Activo
            </label>
            <button type="submit" className={BTN}>Guardar</button>
          </form>
        ))}
      </section>

      <section className={`${CARD} mt-8 p-6`}>
        <h2 className="text-sm font-semibold">Nuevo usuario</h2>
        <p className="mt-0.5 text-xs text-ink-muted">Se crea con la contraseña que le pongas. Pasásela a la persona por un canal privado.</p>
        <form action={crearUsuario} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Nombre</span>
            <input name="nombre" required maxLength={80} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Email</span>
            <input name="email" type="email" required autoComplete="off" className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Rol</span>
            <select name="rol" required defaultValue="empleado" className={`${INPUT} mt-1.5 w-full`}>
              {Object.entries(ROLES).map(([v, n]) => (
                <option key={v} value={v}>{n}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Contraseña (mín. 8)</span>
            <input name="password" type="password" required minLength={8} autoComplete="new-password" className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <button type="submit" className={BTN}>Crear usuario</button>
        </form>
      </section>

    </>
  );
}
