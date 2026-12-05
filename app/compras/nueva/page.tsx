import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Aviso } from "@/components/ui";
import { getPerfil } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { crearCompra } from "../actions";
import { FormularioCompra } from "../formulario-compra";

type Props = { searchParams: Promise<{ error?: string }> };

function hoyBA(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

export default async function NuevaCompraPage({ searchParams }: Props) {
  const { error } = await searchParams;
  const perfil = await getPerfil();
  if (!perfil) {
    return <Aviso>Tu usuario no tiene perfil asignado. Avisá al dueño.</Aviso>;
  }

  const supabase = await createClient();
  const [{ data: marcas }, { data: proveedores }, { data: insumos }] = await Promise.all([
    supabase.from("marcas").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("proveedores").select("id, nombre").eq("activo", true).order("nombre"),
    supabase.from("insumos").select("id, nombre, unidad, grupo").eq("activo", true).order("grupo").order("nombre"),
  ]);

  const grupos = new Map<string, Array<{ id: string; nombre: string; unidad: string }>>();
  for (const i of (insumos ?? []) as Array<{ id: string; nombre: string; unidad: string; grupo: string }>) {
    grupos.set(i.grupo, [...(grupos.get(i.grupo) ?? []), i]);
  }

  return (
    <>
      <div className="mb-4">
        <Link href="/compras" className="text-sm text-ink-muted hover:text-ink">← Compras</Link>
      </div>
      <PageHeader title="Nueva compra" description="Cargá la factura o el remito con sus insumos y ajustes. Hasta 8 insumos y 3 ajustes." conPeriodo={false} />

      <FormularioCompra
        marcas={(marcas ?? []) as Array<{ id: string; nombre: string }>}
        proveedores={(proveedores ?? []) as Array<{ id: string; nombre: string }>}
        grupos={[...grupos.entries()]}
        fechaDefault={hoyBA()}
        accion={crearCompra}
        textoBoton="Guardar compra"
        error={error}
      />
    </>
  );
}
