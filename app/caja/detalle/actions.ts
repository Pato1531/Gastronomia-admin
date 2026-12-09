"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirGestion } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const CONCEPTOS_CHEQUE = ["cheques_cobro", "cheques_pago"];

function hoyBA(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

/** Marca o desmarca un cheque como pagado (o cobrado) por transferencia. No cambia su estado. */
export async function marcarChequeRealizado(formData: FormData) {
  await exigirGestion();

  const id = String(formData.get("id") ?? "");
  const semana = String(formData.get("semana") ?? "");
  const concepto = String(formData.get("concepto") ?? "");
  const marcar = formData.get("marcar") === "1";
  if (!UUID.test(id) || !FECHA.test(semana) || !CONCEPTOS_CHEQUE.includes(concepto)) redirect("/caja");

  const destino = `/caja/detalle?semana=${semana}&concepto=${concepto}`;
  const supabase = await createClient();
  const { error } = await supabase
    .from("cheques")
    .update({ realizado_fecha: marcar ? hoyBA() : null, realizado_at: marcar ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) redirect(`${destino}&error=${encodeURIComponent("No se pudo actualizar el cheque.")}`);

  revalidatePath("/caja");
  redirect(destino);
}
