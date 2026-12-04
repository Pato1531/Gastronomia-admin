"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirGestion } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_FILAS = 3000;

type ItemVenta = { producto_id: string; cantidad: number; monto: number };

function volver(mensaje: string, params: Record<string, string> = {}): never {
  const q = new URLSearchParams({ error: mensaje, ...params }).toString();
  redirect(`/ventas/importar?${q}`);
}

export async function importarVentas(formData: FormData) {
  await exigirGestion();

  const marcaId = String(formData.get("marca_id") ?? "");
  const canalId = String(formData.get("canal_id") ?? "");
  const mes = String(formData.get("mes") ?? "");

  if (!UUID.test(marcaId)) volver("Elegí una marca.");
  if (!UUID.test(canalId)) volver("Elegí un canal.");
  if (!MES.test(mes)) volver("Elegí el mes de las ventas.");

  let crudos: unknown;
  try {
    crudos = JSON.parse(String(formData.get("items") ?? "[]"));
  } catch {
    volver("No se pudo leer el archivo. Probá de nuevo.");
  }
  if (!Array.isArray(crudos) || crudos.length === 0) volver("No hay filas para importar.");
  if (crudos.length > MAX_FILAS) volver(`Máximo ${MAX_FILAS} filas por importación.`);

  // Se valida cada fila de nuevo: el navegador no es de confianza.
  const porProducto = new Map<string, ItemVenta>();
  for (const fila of crudos as Array<Record<string, unknown>>) {
    const productoId = String(fila.producto_id ?? "");
    const cantidad = Number(fila.cantidad);
    const monto = Number(fila.monto);
    if (!UUID.test(productoId)) volver("Hay filas sin producto válido.");
    if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > 100000) volver("Hay cantidades no válidas.");
    if (!Number.isFinite(monto) || monto < 0 || monto > 1_000_000_000) volver("Hay montos no válidos.");

    // Si un producto aparece varias veces en el archivo, se suma.
    const previo = porProducto.get(productoId);
    porProducto.set(productoId, {
      producto_id: productoId,
      cantidad: (previo?.cantidad ?? 0) + cantidad,
      monto: (previo?.monto ?? 0) + monto,
    });
  }

  const supabase = await createClient();

  // Los productos tienen que ser de la marca elegida.
  const ids = [...porProducto.keys()];
  const { data: deLaMarca, error: errorProductos } = await supabase
    .from("productos")
    .select("id")
    .eq("marca_id", marcaId)
    .in("id", ids);
  if (errorProductos) volver("No se pudieron verificar los productos.");
  if ((deLaMarca ?? []).length !== ids.length) volver("Algún producto no pertenece a la marca elegida.");

  const { error } = await supabase.rpc("importar_ventas", {
    p_marca: marcaId,
    p_canal: canalId,
    p_periodo: `${mes}-01`,
    p_items: [...porProducto.values()],
  });
  if (error) volver("No se pudieron guardar las ventas.");

  revalidatePath("/ventas");
  revalidatePath("/metricas");
  redirect(`/ventas?ok=${porProducto.size}`);
}
