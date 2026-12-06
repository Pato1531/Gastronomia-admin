"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirGestion } from "@/lib/perfil";
import { parseDecimal } from "@/lib/numeros";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const ESTADOS_MANUALES = ["entregado", "cobrado", "rechazado", "anulado"];

function volver(mensaje: string, id?: string): never {
  const destino = id ? `/cheques/${id}` : "/cheques";
  redirect(`${destino}?error=${encodeURIComponent(mensaje)}`);
}

function uuidDe(formData: FormData, campo: string): string {
  const valor = String(formData.get(campo) ?? "");
  return UUID.test(valor) ? valor : "";
}

type Datos = {
  marca_id: string;
  proveedor_id: string | null;
  tipo: string;
  formato: string;
  banco: string;
  numero: string | null;
  cuit_beneficiario: string | null;
  monto: number;
  fecha_emision: string;
  fecha_pago: string;
  concepto: string | null;
};

/** Lee y valida los datos del formulario. Devuelve el mensaje de error o los datos listos para la base. */
function leerDatos(formData: FormData): Datos | string {
  const marcaId = uuidDe(formData, "marca_id");
  const tipo = String(formData.get("tipo") ?? "");
  const formato = String(formData.get("formato") ?? "");
  const banco = String(formData.get("banco") ?? "").trim();
  const cuit = String(formData.get("cuit_beneficiario") ?? "").replace(/\D/g, "");
  const monto = parseDecimal(formData.get("monto"), { min: 0.01, max: 1_000_000_000_000 });
  const emision = String(formData.get("fecha_emision") ?? "");
  const pago = String(formData.get("fecha_pago") ?? "");

  if (!marcaId) return "Elegí una marca.";
  if (!["pago", "cobro"].includes(tipo) || !["echeq", "papel"].includes(formato)) {
    return "Tipo o formato no válido.";
  }
  if (!banco || banco.length > 60) return "Ingresá el banco (hasta 60 caracteres).";
  if (cuit && cuit.length !== 11) return "El CUIT del beneficiario tiene que tener 11 dígitos.";
  if (monto === null) return "Monto no válido (ej: 150000 o 150000,50).";
  if (!FECHA.test(emision) || !FECHA.test(pago)) return "Revisá las fechas.";
  if (pago < emision) return "La fecha de pago no puede ser anterior a la de emisión.";

  return {
    marca_id: marcaId,
    proveedor_id: uuidDe(formData, "proveedor_id") || null,
    tipo,
    formato,
    banco,
    numero: String(formData.get("numero") ?? "").trim().slice(0, 30) || null,
    cuit_beneficiario: cuit || null,
    monto,
    fecha_emision: emision,
    fecha_pago: pago,
    concepto: String(formData.get("concepto") ?? "").trim().slice(0, 120) || null,
  };
}

export async function crearCheque(formData: FormData) {
  await exigirGestion();

  const datos = leerDatos(formData);
  if (typeof datos === "string") volver(datos);

  const supabase = await createClient();
  const { error } = await supabase.from("cheques").insert(datos);
  if (error) volver("No se pudo guardar el cheque.");

  revalidatePath("/cheques");
  redirect("/cheques?ok=1");
}

/**
 * Edita un cheque. Gestión puede editar solo los pendientes; el dueño, también los aprobados.
 * El trigger cheques_proteger de la base lo vuelve a verificar.
 */
export async function editarCheque(formData: FormData) {
  const perfil = await exigirGestion();

  const id = uuidDe(formData, "id");
  if (!id) volver("Cheque no válido.");

  const datos = leerDatos(formData);
  if (typeof datos === "string") volver(datos, id);

  const supabase = await createClient();
  let consulta = supabase.from("cheques").update(datos).eq("id", id);
  if (perfil.rol !== "dueno") consulta = consulta.eq("estado", "pendiente_aprobacion");

  const { data, error } = await consulta.select("id");
  if (error) volver("No se pudo guardar los cambios.", id);
  if (!data || data.length === 0) volver("Ese cheque ya no se puede editar.", id);

  revalidatePath("/cheques");
  redirect(`/cheques/${id}?ok=1`);
}

/** Solo el dueño aprueba: pasa de pendiente a emitido. */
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

  revalidatePath("/cheques");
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
  revalidatePath("/cheques");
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
  revalidatePath("/cheques");
}

/** Marca o desmarca un cheque como armado. Lo puede hacer cualquiera de la gestión. */
export async function marcarArmado(formData: FormData) {
  await exigirGestion();

  const id = uuidDe(formData, "id");
  if (!id) volver("Cheque no válido.");
  const armado = formData.get("armado") === "true";

  const supabase = await createClient();
  const { error } = await supabase
    .from("cheques")
    .update({ armado })
    .eq("id", id)
    .neq("estado", "pendiente_aprobacion");

  if (error) volver("No se pudo actualizar el armado.");
  revalidatePath("/cheques");
}
