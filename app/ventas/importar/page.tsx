import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Aviso } from "@/components/ui";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { ImportarVentasForm } from "./importar-form";

type Props = {
  searchParams: Promise<{ error?: string }>;
};

export default async function ImportarVentasPage({ searchParams }: Props) {
  const { error } = await searchParams;
  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");

  const supabase = await createClient();
  const [{ data: marcas }, { data: canales }, { data: productos }] = await Promise.all([
    supabase.from("marcas").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("canales").select("id, codigo, nombre").eq("activo", true).order("codigo"),
    supabase.from("productos").select("id, nombre, marca_id").eq("activo", true).order("nombre"),
  ]);

  return (
    <>
      <div className="mb-4">
        <Link href="/ventas" className="text-sm text-ink-muted hover:text-ink">← Ventas</Link>
      </div>
      <PageHeader
        title="Importar ventas"
        description="Subí un CSV con las ventas de un mes. Vos elegís qué columna es cada dato y revisás la vista previa antes de guardar."
        conPeriodo={false}
      />

      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}

      <ImportarVentasForm
        marcas={(marcas ?? []) as Array<{ id: string; nombre: string }>}
        canales={(canales ?? []) as Array<{ id: string; codigo: string; nombre: string }>}
        productos={(productos ?? []) as Array<{ id: string; nombre: string; marca_id: string }>}
      />
    </>
  );
}
