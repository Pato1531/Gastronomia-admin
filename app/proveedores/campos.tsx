import { INPUT } from "@/components/ui";

type Valores = {
  nombre?: string;
  cuit?: string | null;
  contacto?: string | null;
  condicion_pago?: string | null;
  forma_pago?: string | null;
  plazo_dias?: number | null;
  notas?: string | null;
};

const FORMAS: Array<[string, string]> = [
  ["cuenta_corriente", "Cuenta corriente"],
  ["contado", "Contado"],
  ["transferencia", "Transferencia"],
  ["echeq", "ECHEQ (se paga con cheques)"],
];

/** Campos compartidos entre el alta y la edición de proveedores. */
export function ProveedorCampos({ valores = {} }: { valores?: Valores }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block sm:col-span-2">
        <span className="text-xs font-medium text-ink-muted">Nombre</span>
        <input name="nombre" required maxLength={120} defaultValue={valores.nombre ?? ""} className={`${INPUT} mt-1.5 w-full`} />
      </label>
      <label className="block">
        <span className="text-xs font-medium text-ink-muted">CUIT (opcional)</span>
        <input name="cuit" inputMode="numeric" placeholder="11 dígitos" defaultValue={valores.cuit ?? ""} className={`${INPUT} mt-1.5 w-full`} />
      </label>
      <label className="block">
        <span className="text-xs font-medium text-ink-muted">Contacto (opcional)</span>
        <input name="contacto" maxLength={120} defaultValue={valores.contacto ?? ""} className={`${INPUT} mt-1.5 w-full`} />
      </label>
      <label className="block sm:col-span-2">
        <span className="text-xs font-medium text-ink-muted">Condición de pago (opcional)</span>
        <input name="condicion_pago" maxLength={120} placeholder="Ej: 30 días fecha factura" defaultValue={valores.condicion_pago ?? ""} className={`${INPUT} mt-1.5 w-full`} />
      </label>
      <label className="block">
        <span className="text-xs font-medium text-ink-muted">Forma de pago</span>
        <select name="forma_pago" required defaultValue={valores.forma_pago ?? ""} className={`${INPUT} mt-1.5 w-full`}>
          <option value="" disabled>Elegí una</option>
          {FORMAS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="text-xs font-medium text-ink-muted">Plazo en días (solo cuenta corriente)</span>
        <input name="plazo_dias" inputMode="numeric" maxLength={3} placeholder="Ej: 7" defaultValue={valores.plazo_dias ?? ""} className={`${INPUT} mt-1.5 w-full`} />
      </label>
      <label className="block sm:col-span-2">
        <span className="text-xs font-medium text-ink-muted">Notas (opcional)</span>
        <textarea name="notas" rows={3} maxLength={500} defaultValue={valores.notas ?? ""} className="mt-1.5 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition focus:border-petrol focus:ring-2 focus:ring-petrol/15" />
      </label>
    </div>
  );
}
