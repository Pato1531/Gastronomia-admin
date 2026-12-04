import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, CARD, INPUT } from "@/components/ui";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { editarInsumo } from "../actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
};

export default async function EditarInsumoPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { error, ok } = await searchParams;
  if (!UUID.test(id)) notFound();

  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");

  const supabase = await createClient();
  const { data } = await supabase
    .from("insumos")
    .select("id, nombre, grupo, unidad, costo_unitario, activo")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();

  const i = data as { id: string; nombre: string; grupo: string; unidad: string; costo_unitario: number | string; activo: boolean };

  return (
    <>
      <div className="mb-4">
        <Link href="/insumos" className="text-sm text-ink-muted hover:text-ink">← Insumos</Link>
      </div>
      <PageHeader title={i.nombre} description={`${i.grupo} · ${i.unidad}`} conPeriodo={false} />

      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}
      {ok === "1" && <div className="mb-6"><Aviso tipo="ok">Cambios guardados.</Aviso></div>}

      <section className={`${CARD} p-6`}>
        <form action={editarInsumo} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="id" value={i.id} />
          <label className="block sm:col-span-2">
            <span className="text-xs font-medium text-ink-muted">Nombre</span>
            <input name="nombre" required maxLength={120} defaultValue={i.nombre} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Grupo</span>
            <select name="grupo" defaultValue={i.grupo} className={`${INPUT} mt-1.5 w-full`}>
              <option value="Panino">Panino</option>
              <option value="Boom">Boom</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Unidad</span>
            <select name="unidad" defaultValue={i.unidad} className={`${INPUT} mt-1.5 w-full`}>
              <option value="kg">kg</option>
              <option value="litro">litro</option>
              <option value="unidad">unidad</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Costo unitario</span>
            <input name="costo" inputMode="decimal" required defaultValue={String(i.costo_unitario).replace(".", ",")} className={`${INPUT} mt-1.5 w-full text-right tabular-nums`} />
          </label>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" name="activo" defaultChecked={i.activo} className="size-4 accent-forest" />
            Activo (si está apagado, no aparece al armar recetas ni compras)
          </label>
          <div className="sm:col-span-2">
            <button type="submit" className={BTN}>Guardar cambios</button>
          </div>
        </form>
      </section>
    </>
  );
}
