import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, CARD, INPUT } from "@/components/ui";
import { getPerfil, puedeGestionar } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { editarCheque } from "../actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
};

type Cheque = {
  id: string;
  marca_id: string;
  proveedor_id: string | null;
  tipo: string;
  formato: string;
  banco: string;
  numero: string | null;
  cuit_beneficiario: string | null;
  monto: number | string;
  fecha_emision: string;
  fecha_pago: string;
  estado: string;
  concepto: string | null;
};

export default async function EditarChequePage({ params, searchParams }: Props) {
  const { id } = await params;
  const { error, ok } = await searchParams;
  if (!UUID.test(id)) notFound();

  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) redirect("/insumos");
  const esDueno = perfil?.rol === "dueno";

  const supabase = await createClient();
  const [{ data: chequeData }, { data: marcas }, { data: proveedores }] = await Promise.all([
    supabase.from("cheques").select("*").eq("id", id).maybeSingle(),
    supabase.from("marcas").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("proveedores").select("id, nombre").eq("activo", true).order("nombre"),
  ]);

  if (!chequeData) notFound();
  const c = chequeData as Cheque;
  const editable = c.estado === "pendiente_aprobacion" || esDueno;
  const monto = String(c.monto).replace(".", ",");

  return (
    <>
      <div className="mb-4">
        <Link href="/cheques" className="text-sm text-ink-muted hover:text-ink">← Cheques</Link>
      </div>
      <PageHeader
        title={`Cheque ${c.banco}${c.numero ? ` Nº ${c.numero}` : ""}`}
        description={`Estado: ${c.estado.replaceAll("_", " ")}`}
        conPeriodo={false}
      />

      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}
      {ok === "1" && <div className="mb-6"><Aviso tipo="ok">Cambios guardados.</Aviso></div>}
      {!editable && (
        <div className="mb-6">
          <Aviso>Este cheque ya fue aprobado. Solo el dueño puede modificarlo.</Aviso>
        </div>
      )}

      {editable && (
        <section className={`${CARD} p-6`}>
          <form action={editarCheque} className="grid gap-3 sm:grid-cols-3">
            <input type="hidden" name="id" value={c.id} />
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Marca</span>
              <select name="marca_id" required defaultValue={c.marca_id} className={`${INPUT} mt-1.5 w-full`}>
                {(marcas ?? []).map((m: { id: string; nombre: string }) => (
                  <option key={m.id} value={m.id}>{m.nombre}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Proveedor (opcional)</span>
              <select name="proveedor_id" defaultValue={c.proveedor_id ?? ""} className={`${INPUT} mt-1.5 w-full`}>
                <option value="">Sin proveedor</option>
                {(proveedores ?? []).map((p: { id: string; nombre: string }) => (
                  <option key={p.id} value={p.id}>{p.nombre}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Concepto (opcional)</span>
              <input name="concepto" defaultValue={c.concepto ?? ""} maxLength={120} className={`${INPUT} mt-1.5 w-full`} />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Tipo</span>
              <select name="tipo" defaultValue={c.tipo} className={`${INPUT} mt-1.5 w-full`}>
                <option value="pago">Pago</option>
                <option value="cobro">Cobro</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Formato</span>
              <select name="formato" defaultValue={c.formato} className={`${INPUT} mt-1.5 w-full`}>
                <option value="echeq">ECHEQ</option>
                <option value="papel">Papel</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Banco</span>
              <input name="banco" required defaultValue={c.banco} maxLength={60} className={`${INPUT} mt-1.5 w-full`} />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Número (opcional)</span>
              <input name="numero" defaultValue={c.numero ?? ""} maxLength={30} className={`${INPUT} mt-1.5 w-full`} />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">CUIT beneficiario (opcional)</span>
              <input name="cuit_beneficiario" inputMode="numeric" defaultValue={c.cuit_beneficiario ?? ""} className={`${INPUT} mt-1.5 w-full`} />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Monto</span>
              <input name="monto" inputMode="decimal" required defaultValue={monto} className={`${INPUT} mt-1.5 w-full text-right tabular-nums`} />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Fecha de emisión</span>
              <input name="fecha_emision" type="date" required defaultValue={c.fecha_emision} className={`${INPUT} mt-1.5 w-full`} />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Fecha de pago</span>
              <input name="fecha_pago" type="date" required defaultValue={c.fecha_pago} className={`${INPUT} mt-1.5 w-full`} />
            </label>
            <div className="flex items-end sm:col-span-3">
              <button type="submit" className={BTN}>Guardar cambios</button>
            </div>
          </form>
        </section>
      )}
    </>
  );
}
