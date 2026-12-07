"use server";

import { revalidatePath } from "next/cache";
import { exigirGestion } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Marca un cheque como armado desde el aviso de la app. Revalida todo el layout para que el aviso se actualice. */
export async function marcarArmadoAviso(formData: FormData) {
  await exigirGestion();

  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) throw new Error("Cheque no válido.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("cheques")
    .update({ armado: true })
    .eq("id", id)
    .neq("estado", "pendiente_aprobacion");
  if (error) throw new Error("No se pudo marcar el cheque como armado.");

  revalidatePath("/", "layout");
}
