import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { actualizarItemsCompra } from "../../actions";
import { FormularioCompra, type ValoresCompra } from "../../formulario-compra";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
};

type Item = {
  insumo_id: string;
  destino?: string | null;
  cantidad: number | string;
  precio_unitario: number | string;
  precio_neto: number | string | null;
  iva_pct: number | string | null;
};

export default async function EditarCompraPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { error } = await searchParams;
  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect(`/compras/${id}`);

  const supabase = await createClient();
  const [{ data: compraData }, { data: itemsData }, { data: ajustesData }, { data: marcas }, { data: proveedores }, { data: insumos }] =
    await Promise.all([
      supabase.from("compras").select("id, marca_id, proveedor_id, fecha, numero_factura, notas, fecha_pago_programada").eq("id", id).maybeSingle(),
      supabase.from("compra_items").select("insumo_id, cantidad, precio_unitario, precio_neto, iva_pct, destino").eq("compra_id", id),
      supabase.from("compra_ajustes").select("concepto, monto").eq("compra_id", id).order("created_at"),
      supabase.from("marcas").select("id, nombre").eq("activa", true).order("nombre"),
      supabase.from("proveedores").select("id, nombre").eq("activo", true).order("nombre"),
      supabase.from("insumos").select("id, nombre, unidad, grupo").eq("activo", true).order("grupo").order("nombre"),
    ]);

  if (!compraData) notFound();
  const compra = compraData as { id: string; marca_id: string; proveedor_id: string; fecha: string; numero_factura: string | null; notas: string | null; fecha_pago_programada: string | null };

  // Ítems anteriores al IVA por ítem: se cargaron sin IVA, así que el neto es el precio guardado.
  const items = ((itemsData ?? []) as Item[]).map((it) => ({
    insumo_id: it.insumo_id,
    cantidad: Number(it.cantidad),
    neto: Number(it.precio_neto ?? it.precio_unitario),
    iva: it.iva_pct == null ? 21 : Number(it.iva_pct),
    destino: it.destino === "operativo" ? ("operativo" as const) : ("cmv" as const),
  }));
  const ajustes = ((ajustesData ?? []) as Array<{ concepto: string; monto: number | string }>).map((a) => ({
    concepto: a.concepto,
    monto: Number(a.monto),
  }));

  const valores: ValoresCompra = {
    marca_id: compra.marca_id,
    proveedor_id: compra.proveedor_id,
    numero_factura: compra.numero_factura,
    notas: compra.notas,
    fecha_pago_programada: compra.fecha_pago_programada,
    items,
    ajustes,
  };

  // Insumos desactivados después de esta compra: si no aparecen en la lista, al guardar la línea se perdería.
  // Se muestran igual, marcados como inactivos.
  type InsumoOpcion = { id: string; nombre: string; unidad: string; grupo: string };
  const activos = (insumos ?? []) as InsumoOpcion[];
  const activosIds = new Set(activos.map((i) => i.id));
  const faltantes = [...new Set(items.map((i) => i.insumo_id))].filter((iid) => !activosIds.has(iid));
  const { data: inactivosData } = faltantes.length > 0
    ? await supabase.from("insumos").select("id, nombre, unidad, grupo").in("id", faltantes)
    : { data: [] as InsumoOpcion[] };
  const inactivos = ((inactivosData ?? []) as InsumoOpcion[]).map((i) => ({ ...i, nombre: `${i.nombre} (inactivo)` }));

  const grupos = new Map<string, Array<{ id: string; nombre: string; unidad: string }>>();
  for (const i of [...activos, ...inactivos]) {
    grupos.set(i.grupo, [...(grupos.get(i.grupo) ?? []), i]);
  }

  return (
    <>
      <div className="mb-4">
        <Link href={`/compras/${id}`} className="text-sm text-ink-muted hover:text-ink">← Volver a la compra</Link>
      </div>
      <PageHeader
        title="Editar compra"
        description="Al guardar, se reemplazan los insumos y ajustes de esta compra. Los costos de los insumos se actualizan solos."
        conPeriodo={false}
      />

      <FormularioCompra
        marcas={(marcas ?? []) as Array<{ id: string; nombre: string }>}
        proveedores={(proveedores ?? []) as Array<{ id: string; nombre: string }>}
        grupos={[...grupos.entries()]}
        fechaDefault={compra.fecha}
        fecha={compra.fecha}
        valores={valores}
        accion={actualizarItemsCompra}
        textoBoton="Guardar cambios"
        error={error}
        idCompra={compra.id}
        cancelarHref={`/compras/${id}`}
      />
    </>
  );
}
