import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Aviso, BTN, CARD, INPUT } from "@/components/ui";
import { getPerfil } from "@/lib/perfil";
import { createClient } from "@/lib/supabase/server";
import { crearCompra } from "../actions";

const LINEAS = 8;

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
      <PageHeader title="Nueva compra" description="Cargá la factura o el remito con sus insumos. Hasta 8 líneas por compra." conPeriodo={false} />

      {error && <div className="mb-6"><Aviso tipo="error">{error}</Aviso></div>}

      <form action={crearCompra} className="space-y-6">
        <section className={`${CARD} grid gap-3 p-6 sm:grid-cols-2`}>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Marca</span>
            <select name="marca_id" required defaultValue="" className={`${INPUT} mt-1.5 w-full`}>
              <option value="" disabled>Elegí una marca</option>
              {(marcas ?? []).map((m: { id: string; nombre: string }) => (
                <option key={m.id} value={m.id}>{m.nombre}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Proveedor</span>
            <select name="proveedor_id" required defaultValue="" className={`${INPUT} mt-1.5 w-full`}>
              <option value="" disabled>Elegí un proveedor</option>
              {(proveedores ?? []).map((p: { id: string; nombre: string }) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Fecha</span>
            <input name="fecha" type="date" required defaultValue={hoyBA()} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Número de factura (opcional)</span>
            <input name="numero_factura" maxLength={40} className={`${INPUT} mt-1.5 w-full`} />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-medium text-ink-muted">Notas (opcional)</span>
            <input name="notas" maxLength={500} className={`${INPUT} mt-1.5 w-full`} />
          </label>
        </section>

        <section className={`${CARD} overflow-x-auto`}>
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold">Insumos</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Precio unitario SIN IVA, en la unidad del insumo. El IVA se suma y el costo queda con IVA (monotributo). Dejá vacías las líneas que no uses.
            </p>
          </div>
          <div className="grid min-w-[680px] gap-2 p-5">
            <div className="grid grid-cols-[2fr_1fr_1fr_1fr] gap-2 text-xs font-medium text-ink-subtle">
              <span>Insumo</span>
              <span>Cantidad</span>
              <span>Precio sin IVA</span>
              <span>IVA</span>
            </div>
            {Array.from({ length: LINEAS }, (_, i) => (
              <div key={i} className="grid grid-cols-[2fr_1fr_1fr_1fr] gap-2">
                <select name={`insumo_${i}`} defaultValue="" aria-label={`Insumo línea ${i + 1}`} className={INPUT}>
                  <option value="">—</option>
                  {[...grupos.entries()].map(([grupo, lista]) => (
                    <optgroup key={grupo} label={grupo}>
                      {lista.map((ins) => (
                        <option key={ins.id} value={ins.id}>{ins.nombre} ({ins.unidad})</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <input name={`cantidad_${i}`} inputMode="decimal" placeholder="Cantidad" aria-label={`Cantidad línea ${i + 1}`} className={`${INPUT} text-right tabular-nums`} />
                <input name={`precio_${i}`} inputMode="decimal" placeholder="Precio sin IVA" aria-label={`Precio sin IVA línea ${i + 1}`} className={`${INPUT} text-right tabular-nums`} />
                <select name={`iva_${i}`} defaultValue="21" aria-label={`IVA línea ${i + 1}`} className={INPUT}>
                  <option value="21">21%</option>
                  <option value="10.5">10,5%</option>
                  <option value="0">0% / exento</option>
                </select>
              </div>
            ))}
          </div>
        </section>

        <button type="submit" className={BTN}>Guardar compra</button>
      </form>
    </>
  );
}
