"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseDecimal } from "@/lib/numeros";
import { exigirGestion } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function volver(mensaje: string): never {
  redirect(`/caja?error=${encodeURIComponent(mensaje)}`);
}

/** Guarda el saldo de un banco en una fecha. Si ya existe ese banco en esa fecha, lo corrige. */
export async function guardarSaldo(formData: FormData) {
  await exigirGestion();

  const banco = String(formData.get("banco") ?? "").trim();
  const fecha = String(formData.get("fecha") ?? "");
  if (!banco || banco.length > 60) volver("Ingresá el banco (hasta 60 caracteres).");
  if (!FECHA.test(fecha)) volver("La fecha del saldo no es válida.");

  // El saldo puede ser negativo (descubierto). parseDecimal no lee el signo: lo tomamos aparte.
  const crudo = String(formData.get("monto") ?? "").trim();
  const negativo = crudo.startsWith("-");
  const absoluto = parseDecimal(negativo ? crudo.slice(1) : crudo, { min: 0, max: 1_000_000_000 });
  if (absoluto === null) volver("El saldo no es válido.");
  const monto = negativo ? -absoluto : absoluto;

  const supabase = await createClient();
  const { error } = await supabase
    .from("saldos_bancarios")
    .upsert({ banco, fecha, monto }, { onConflict: "banco,fecha" });
  if (error) volver("No se pudo guardar el saldo.");

  revalidatePath("/caja");
  redirect("/caja?ok=1");
}
