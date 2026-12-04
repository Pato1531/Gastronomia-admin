"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirGestion } from "@/lib/perfil";
import { parseDecimal } from "@/lib/numeros";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const ESTADOS_MANUALES = ["entregado", "cobrado", "rechazado", "anulado"];

function volver(mensaje: string): never {
  redirect(`/cheques?error=${encodeURIComponent(mensaje)}`);
}

function uuidDe(formData: FormData, campo: string): string {
  const valor = String(formData.get(campo) ?? "");
  return UUID.test(valor) ? valor : "";
}

function refrescar() {
  revalidatePath("/cheques");
}

export async function crearCheque(formData: FormData) {
  await exigirGestion();

  const marcaId = uuidDe(formData, "marca_id");
  const proveedorId = uuidDe(formData, "proveedor_id") || null;
  const tipo = String(formData.get("tipo") ?? "");
  const formato = String(formData.get("formato") ?? "");
  const banco = String(formData.get("banco") ?? "").trim();
  const numero = String(formData.get("numero") ?? "").trim().slice(0, 30) || null;
  const cuit = String(formData.get("cuit_beneficiario") ?? "").replace(/\D/g, "");
  const monto = parseDecimal(formData.get("monto"), { min: 0.01, max: 1_000_000_000_000 });
  const emision = String(formData.get("fecha_emision") ?? "");
  const pago = String(formData.get("fecha_pago") ?? "");
  const concepto = String(formData.get("concepto") ?? "").trim().slice(0, 120) || null;

  if (!marcaId) volver("Elegí una marca.");
  if (!["pago", "cobro"].includes(tipo) || !["echeq", "papel"].includes(formato)) {
    volver("Tipo o formato no válido.");
  }
  if (!banco || banco.length > 60) volver("Ingresá el banco (hasta 60 caracteres).");
  if (cuit && cuit.length !== 11) volver("El CUIT del beneficiario tiene que tener 11 dígitos.");
  if (monto === null) volver("Monto no válido (ej: 150000 o 150000,50).");
  if (!FECHA.test(emision) || !FECHA.test(pago)) volver("Revisá las fechas.");
  if (pago < emision) volver("La fecha de pago no puede ser anterior a la de emisión.");

  const supabase = await createClient();
  const { error } = await supabase.from("cheques").insert({
    marca_id: marcaId,
    proveedor_id: proveedorId,
    tipo,
    formato,
    banco,
    numero,
    cuit_beneficiario: cuit || null,
    monto,
    fecha_emision: emision,
    fecha_pago: pago,
    concepto,
  });

  if (error) volver("No se pudo guardar el cheque.");

  refrescar();
  redirect("/cheques?ok=1");
}

/** Solo el dueño aprueba: pasa de pendiente a emitido. El trigger de la base lo vuelve a verificar. */
export async function aprobarCheque(formData: FormData) {
  const perfil = await exigirGestion();
  if (perfil.rol !== "dueno") volver("Solo el dueño aprueba cheques.");

  const id = uuidDe(formData, "id");
  if (!id) volver("Cheque no válido.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cheques")
    .update({ estado: "emitido" })
    .eq("id", id)
    .eq("estado", "pendiente_aprobacion")
    .select("id");

  if (error) volver("No se pudo aprobar el cheque.");
  if (!data || data.length === 0) volver("Ese cheque ya no está pendiente.");

  refrescar();
}

export async function cambiarEstado(formData: FormData) {
  await exigirGestion();

  const id = uuidDe(formData, "id");
  const estado = String(formData.get("estado") ?? "");
  if (!id) volver("Cheque no válido.");
  if (!ESTADOS_MANUALES.includes(estado)) volver("Estado no válido.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("cheques")
    .update({ estado })
    .eq("id", id)
    .neq("estado", "pendiente_aprobacion");

  if (error) volver("No se pudo cambiar el estado.");

  refrescar();
}

/** Solo el dueño borra, y solo cheques que todavía no fueron aprobados. */
export async function borrarCheque(formData: FormData) {
  const perfil = await exigirGestion();
  if (perfil.rol !== "dueno") volver("Solo el dueño puede eliminar cheques.");

  const id = uuidDe(formData, "id");
  if (!id) volver("Cheque no válido.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("cheques")
    .delete()
    .eq("id", id)
    .eq("estado", "pendiente_aprobacion");

  if (error) volver("No se pudo eliminar el cheque.");

  refrescar();
}
