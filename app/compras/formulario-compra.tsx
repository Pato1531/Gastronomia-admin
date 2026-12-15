"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Aviso, BTN, CARD, INPUT } from "@/components/ui";
import { formatARS } from "@/lib/format";
import { parseDecimal } from "@/lib/numeros";
import { AJUSTES, LINEAS, leerMontoConSigno, totalesDe, type AjusteCompra, type Destino, type LineaCompra } from "./lineas";

type Opcion = { id: string; nombre: string };
type Insumo = { id: string; nombre: string; unidad: string };

export type ValoresCompra = {
  marca_id?: string;
  proveedor_id?: string;
  numero_factura?: string | null;
  notas?: string | null;
  fecha_pago_programada?: string | null;
  items?: Array<{ insumo_id: string; cantidad: number; neto: number; iva: number; destino?: Destino }>;
  ajustes?: Array<{ concepto: string; monto: number }>;
};

type Props = {
  marcas: Opcion[];
  proveedores: Opcion[];
  grupos: Array<[string, Insumo[]]>;
  fechaDefault: string;
  valores?: ValoresCompra;
  fecha?: string;
  accion: (formData: FormData) => void | Promise<void>;
  textoBoton: string;
  error?: string;
  idCompra?: string;
  cancelarHref?: string;
};

type LineaTexto = { insumo: string; cantidad: string; precio: string; iva: string; destino: Destino };
type AjusteTexto = { concepto: string; monto: string };

const enTexto = (n: number) => String(n).replace(".", ",");

function lineaInicial(v: { insumo_id: string; cantidad: number; neto: number; iva: number; destino?: Destino } | undefined): LineaTexto {
  return {
    insumo: v?.insumo_id ?? "",
    cantidad: v ? enTexto(v.cantidad) : "",
    precio: v ? enTexto(v.neto) : "",
    iva: v ? String(v.iva) : "21",
    destino: v?.destino ?? "cmv",
  };
}

export function FormularioCompra({
  marcas, proveedores, grupos, fechaDefault, valores, fecha, accion, textoBoton, error, idCompra, cancelarHref,
}: Props) {
  const [lineas, setLineas] = useState<LineaTexto[]>(() =>
    Array.from({ length: LINEAS }, (_, i) => lineaInicial(valores?.items?.[i])),
  );
  const [ajustes, setAjustes] = useState<AjusteTexto[]>(() =>
    Array.from({ length: AJUSTES }, (_, i) => {
      const a = valores?.ajustes?.[i];
      return { concepto: a?.concepto ?? "", monto: a ? enTexto(a.monto) : "" };
    }),
  );
  const [factura, setFactura] = useState("");

  // Líneas, ajustes y factura son campos controlados: se guardan acá para no perderlos si la carga falla.
  const clave = `borrador:compra:${idCompra ?? "nueva"}`;
  const guardarBorrador = (l: LineaTexto[], a: AjusteTexto[], f: string) => {
    try {
      sessionStorage.setItem(clave, JSON.stringify({ lineas: l, ajustes: a, factura: f }));
    } catch {
      // Sin espacio en la sesión: sigue funcionando sin borrador.
    }
  };
  useEffect(() => {
    if (!error) return;
    const guardado = sessionStorage.getItem(clave);
    if (!guardado) return;
    try {
      const d = JSON.parse(guardado) as { lineas: LineaTexto[]; ajustes: AjusteTexto[]; factura: string };
      setLineas(d.lineas.map((l) => ({ ...l, destino: l.destino ?? "cmv" })));
      setAjustes(d.ajustes);
      setFactura(d.factura);
    } catch {
      // Borrador dañado: se ignora.
    }
  }, [error, clave]);

  const cambiarLinea = (i: number, patch: Partial<LineaTexto>) => {
    const nuevas = lineas.map((l, k) => (k === i ? { ...l, ...patch } : l));
    setLineas(nuevas);
    guardarBorrador(nuevas, ajustes, factura);
  };
  const cambiarAjuste = (i: number, patch: Partial<AjusteTexto>) => {
    const nuevos = ajustes.map((a, k) => (k === i ? { ...a, ...patch } : a));
    setAjustes(nuevos);
    guardarBorrador(lineas, nuevos, factura);
  };

  // Solo cuentan las líneas completas y válidas, igual que en la acción.
  const items: LineaCompra[] = [];
  for (const l of lineas) {
    const cantidad = parseDecimal(l.cantidad, { min: 0.001, max: 1_000_000 });
    const neto = parseDecimal(l.precio, { max: 1_000_000_000 });
    if (!l.insumo || cantidad === null || neto === null) continue;
    const iva = Number(l.iva);
    items.push({
      insumo_id: l.insumo,
      cantidad,
      precio_unitario: Math.round(neto * (1 + iva / 100) * 10000) / 10000,
      precio_neto: neto,
      iva_pct: iva,
      destino: l.destino,
    });
  }

  const ajustesValidos: AjusteCompra[] = [];
  for (const a of ajustes) {
    const monto = leerMontoConSigno(a.monto);
    if (a.concepto.trim() && monto !== null && monto !== 0) {
      ajustesValidos.push({ concepto: a.concepto.trim(), monto });
    }
  }

  const t = totalesDe(items, ajustesValidos);
  const totalFactura = parseDecimal(factura, { min: 0, max: 1_000_000_000 });
  const diferencia = totalFactura === null ? null : t.total - totalFactura;
  const cuadra = diferencia !== null && Math.abs(diferencia) < 0.5;

  return (
    <form action={accion} className="space-y-6">
      {idCompra && <input type="hidden" name="id" value={idCompra} />}
      {error && <Aviso tipo="error">{error}</Aviso>}

      <section className={`${CARD} grid gap-3 p-6 sm:grid-cols-2`}>
        <label className="block">
          <span className="text-xs font-medium text-ink-muted">Marca</span>
          <select name="marca_id" required defaultValue={valores?.marca_id ?? ""} className={`${INPUT} mt-1.5 w-full`}>
            <option value="" disabled>Elegí una marca</option>
            {marcas.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-xs font-medium text-ink-muted">Proveedor</span>
          <select name="proveedor_id" required defaultValue={valores?.proveedor_id ?? ""} className={`${INPUT} mt-1.5 w-full`}>
            <option value="" disabled>Elegí un proveedor</option>
            {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-xs font-medium text-ink-muted">Fecha</span>
          <input name="fecha" type="date" required defaultValue={fecha ?? fechaDefault} className={`${INPUT} mt-1.5 w-full`} />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-ink-muted">Número de factura (opcional)</span>
          <input name="numero_factura" maxLength={40} defaultValue={valores?.numero_factura ?? ""} className={`${INPUT} mt-1.5 w-full`} />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-ink-muted">Fecha de débito o pago (opcional)</span>
          <input name="fecha_pago_programada" type="date" defaultValue={valores?.fecha_pago_programada ?? ""} className={`${INPUT} mt-1.5 w-full`} />
          <span className="mt-1 block text-xs text-ink-subtle">Si pagás con tarjeta o débito, el día que te lo cobran. Caja lo usa en lugar del plazo del proveedor.</span>
        </label>
        <label className="block">
          <span className="text-xs font-medium text-ink-muted">Notas (opcional)</span>
          <input name="notas" maxLength={500} defaultValue={valores?.notas ?? ""} className={`${INPUT} mt-1.5 w-full`} />
        </label>
      </section>

      <section className={CARD}>
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold">Insumos</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Precio unitario SIN IVA, en la unidad del insumo. El IVA se suma y el costo queda con IVA (monotributo). “Va a”: CMV si el insumo es de un producto; Gasto operativo si es de limpieza o insumo general (lavandina, detergente, vinagre). Dejá vacías las líneas que no uses.
          </p>
        </div>
        <div data-borrador-omitir className="grid gap-2 p-5">
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)] gap-2 text-xs font-medium text-ink-subtle">
            <span>Insumo</span><span>Cantidad</span><span>Precio sin IVA</span><span>IVA</span><span>Va a</span>
          </div>
          {lineas.map((l, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)] gap-2">
              <select name={`insumo_${i}`} value={l.insumo} onChange={(e) => cambiarLinea(i, { insumo: e.target.value })} aria-label={`Insumo línea ${i + 1}`} className={INPUT}>
                <option value="">—</option>
                {grupos.map(([grupo, lista]) => (
                  <optgroup key={grupo} label={grupo}>
                    {lista.map((ins) => <option key={ins.id} value={ins.id}>{ins.nombre} ({ins.unidad})</option>)}
                  </optgroup>
                ))}
              </select>
              <input name={`cantidad_${i}`} value={l.cantidad} onChange={(e) => cambiarLinea(i, { cantidad: e.target.value })} inputMode="decimal" placeholder="Cantidad" aria-label={`Cantidad línea ${i + 1}`} className={`${INPUT} text-right tabular-nums`} />
              <input name={`precio_${i}`} value={l.precio} onChange={(e) => cambiarLinea(i, { precio: e.target.value })} inputMode="decimal" placeholder="Precio sin IVA" aria-label={`Precio sin IVA línea ${i + 1}`} className={`${INPUT} text-right tabular-nums`} />
              <select name={`iva_${i}`} value={l.iva} onChange={(e) => cambiarLinea(i, { iva: e.target.value })} aria-label={`IVA línea ${i + 1}`} className={INPUT}>
                <option value="21">21%</option>
                <option value="10.5">10,5%</option>
                <option value="0">0% / exento</option>
              </select>
              <select name={`destino_${i}`} value={l.destino} onChange={(e) => cambiarLinea(i, { destino: e.target.value as Destino })} aria-label={`Va a línea ${i + 1}`} className={INPUT}>
                <option value="cmv">CMV (producto)</option>
                <option value="operativo">Gasto operativo</option>
              </select>
            </div>
          ))}
        </div>
      </section>

      <section className={CARD}>
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold">Ajustes</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Envío, descuento, redondeo, recargo. Monto CON IVA; poné signo menos para un descuento. No cambia el costo de los insumos.
          </p>
        </div>
        <div data-borrador-omitir className="grid min-w-[560px] gap-2 p-5">
          {ajustes.map((a, i) => (
            <div key={i} className="grid grid-cols-[2fr_1fr] gap-2">
              <input name={`ajuste_concepto_${i}`} value={a.concepto} onChange={(e) => cambiarAjuste(i, { concepto: e.target.value })} maxLength={120} placeholder="Concepto (ej: Envío)" aria-label={`Concepto ajuste ${i + 1}`} className={INPUT} />
              <input name={`ajuste_monto_${i}`} value={a.monto} onChange={(e) => cambiarAjuste(i, { monto: e.target.value })} inputMode="decimal" placeholder="Monto con IVA" aria-label={`Monto ajuste ${i + 1}`} className={`${INPUT} text-right tabular-nums`} />
            </div>
          ))}
        </div>
      </section>

      <section className={`${CARD} p-6`}>
        <h2 className="text-sm font-semibold">Total de la compra</h2>
        <dl className="mt-4 grid max-w-md gap-2 text-sm">
          <div className="flex justify-between"><dt className="text-ink-muted">Subtotal sin IVA</dt><dd className="tabular-nums">{formatARS(t.neto)}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-muted">IVA</dt><dd className="tabular-nums">{formatARS(t.iva)}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-muted">Insumos con IVA</dt><dd className="tabular-nums">{formatARS(t.itemsConIva)}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-muted">Ajustes</dt><dd className={`tabular-nums ${t.ajustes < 0 ? "text-negative" : ""}`}>{formatARS(t.ajustes)}</dd></div>
          <div className="mt-1 flex justify-between border-t border-line pt-3 text-base font-semibold"><dt>Total de la compra</dt><dd className="tabular-nums">{formatARS(t.total)}</dd></div>
        </dl>

        <div data-borrador-omitir className="mt-6 grid max-w-md gap-2">
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Total de la factura (para comparar)</span>
            <input name="total_factura" value={factura} onChange={(e) => { setFactura(e.target.value); guardarBorrador(lineas, ajustes, e.target.value); }} inputMode="decimal" placeholder="Ej: 1.234.567,89" className={`${INPUT} mt-1.5 w-full text-right tabular-nums`} />
          </label>
          {diferencia === null && <p className="text-xs text-ink-subtle">Ingresá el total de la factura para ver si cuadra.</p>}
          {diferencia !== null && (
            <p className={`text-sm ${cuadra ? "text-positive" : "text-negative"}`}>
              {cuadra ? "Cuadra con la factura." : `Diferencia de ${formatARS(diferencia)} con la factura.`}
            </p>
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={BTN}>{textoBoton}</button>
        {cancelarHref && <Link href={cancelarHref} className="text-sm text-ink-muted hover:text-ink">Cancelar</Link>}
      </div>
    </form>
  );
}
