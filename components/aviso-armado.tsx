import { BTN } from "@/components/ui";
import { formatARS } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { marcarArmadoAviso } from "@/app/armado/actions";

// Cheques que vencen en estos días (o ya vencieron) y todavía no están armados.
const DIAS_AVISO = 7;

type Pendiente = {
  id: string;
  banco: string;
  numero: string;
  monto: number | string;
  fecha_pago: string;
  marcas: { nombre: string } | null;
};

function hoyBA(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

function sumarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/**
 * Aviso bloqueante para el rol administrativa: no deja usar la app hasta marcar
 * como armados los cheques pendientes. Es un control de flujo, no de seguridad.
 */
export async function AvisoArmado() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cheques")
    .select("id, banco, numero, monto, fecha_pago, marcas(nombre)")
    .in("estado", ["emitido", "entregado"])
    .eq("armado", false)
    .lte("fecha_pago", sumarDias(hoyBA(), DIAS_AVISO))
    .order("fecha_pago")
    .limit(50);

  const lista = (data ?? []) as unknown as Pendiente[];
  if (error || lista.length === 0) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="aviso-armado-titulo"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0, 0, 0, 0.45)" }}
    >
      <div className="w-full max-w-2xl rounded-card border border-line bg-surface p-6 shadow-card">
        <h2 id="aviso-armado-titulo" className="text-base font-semibold">
          Cheques pendientes de armado
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          Hay {lista.length} {lista.length === 1 ? "cheque" : "cheques"} que vencen en los próximos {DIAS_AVISO} días
          o ya vencieron y todavía no están armados. Marcá cada uno cuando esté armado para seguir usando la app.
        </p>

        <ul className="mt-4 divide-y divide-line rounded-card border border-line">
          {lista.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="text-sm font-medium">
                  {c.banco} · N° {c.numero}
                </p>
                <p className="text-xs text-ink-subtle">
                  {c.marcas?.nombre ?? "Sin marca"} · vence {c.fecha_pago}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold tabular-nums">{formatARS(c.monto)}</span>
                <form action={marcarArmadoAviso}>
                  <input type="hidden" name="id" value={c.id} />
                  <button type="submit" className={BTN}>Marcar armado</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
