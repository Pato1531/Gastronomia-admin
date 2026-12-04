"use client";

import { useMemo, useState } from "react";
import { BTN, CARD, INPUT } from "@/components/ui";
import { leerCsv, normalizarNombre, type CsvLeido } from "@/lib/csv";
import { parseDecimal } from "@/lib/numeros";
import { importarVentas } from "../actions";

type Marca = { id: string; nombre: string };
type Canal = { id: string; codigo: string; nombre: string };
type Producto = { id: string; nombre: string; marca_id: string };

type Props = {
  marcas: Marca[];
  canales: Canal[];
  productos: Producto[];
};

type FilaPreview = {
  original: string;
  cantidad: number | null;
  monto: number | null;
  productoId: string | null;
  estado: "lista" | "sin-producto" | "dato-invalido";
};

// Busca la columna por el nombre del encabezado. El usuario puede corregirla.
function adivinar(encabezados: string[], patron: RegExp): string {
  const i = encabezados.findIndex((h) => patron.test(normalizarNombre(h)));
  return i >= 0 ? String(i) : "";
}

export function ImportarVentasForm({ marcas, canales, productos }: Props) {
  const [marcaId, setMarcaId] = useState("");
  const [canalId, setCanalId] = useState("");
  const [mes, setMes] = useState("");
  const [nombreArchivo, setNombreArchivo] = useState("");
  const [csv, setCsv] = useState<CsvLeido | null>(null);
  const [colProducto, setColProducto] = useState("");
  const [colCantidad, setColCantidad] = useState("");
  const [colMonto, setColMonto] = useState("");
  const [errorArchivo, setErrorArchivo] = useState("");

  async function cargarArchivo(archivo: File | undefined) {
    setErrorArchivo("");
    setCsv(null);
    if (!archivo) return;
    const texto = await archivo.text();
    const leido = leerCsv(texto);
    if (leido.encabezados.length === 0 || leido.filas.length === 0) {
      setErrorArchivo("El archivo no tiene filas para leer.");
      return;
    }
    setNombreArchivo(archivo.name);
    setCsv(leido);
    setColProducto(adivinar(leido.encabezados, /producto|item|articulo|nombre|descripcion/));
    setColCantidad(adivinar(leido.encabezados, /cant|unid/));
    setColMonto(adivinar(leido.encabezados, /monto|total|importe|venta|bruto/));
  }

  // Productos de la marca elegida, por nombre normalizado.
  const productosDeMarca = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const p of productos) {
      if (p.marca_id === marcaId) mapa.set(normalizarNombre(p.nombre), p.id);
    }
    return mapa;
  }, [productos, marcaId]);

  const preview: FilaPreview[] = useMemo(() => {
    if (!csv || colProducto === "" || colCantidad === "" || colMonto === "") return [];
    const iP = Number(colProducto);
    const iC = Number(colCantidad);
    const iM = Number(colMonto);
    return csv.filas.map((fila) => {
      const original = fila[iP] ?? "";
      const cantidad = parseDecimal(fila[iC] ?? null, { min: 0, max: 100000 });
      const monto = parseDecimal(fila[iM] ?? null, { min: 0, max: 1_000_000_000 });
      const productoId = productosDeMarca.get(normalizarNombre(original)) ?? null;

      let estado: FilaPreview["estado"] = "lista";
      if (cantidad === null || !Number.isInteger(cantidad) || cantidad <= 0 || monto === null) {
        estado = "dato-invalido";
      } else if (!productoId) {
        estado = "sin-producto";
      }
      return { original, cantidad, monto, productoId, estado };
    });
  }, [csv, colProducto, colCantidad, colMonto, productosDeMarca]);

  const listas = preview.filter((f) => f.estado === "lista");
  const sinProducto = [...new Set(preview.filter((f) => f.estado === "sin-producto").map((f) => f.original))];
  const invalidas = preview.filter((f) => f.estado === "dato-invalido").length;

  const listo = marcaId && canalId && mes && listas.length > 0;
  const items = JSON.stringify(
    listas.map((f) => ({ producto_id: f.productoId, cantidad: f.cantidad, monto: f.monto }))
  );

  return (
    <div className="grid gap-6">
      <section className={`${CARD} p-6`}>
        <h2 className="text-sm font-semibold">1. Datos de la carga</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Marca</span>
            <select value={marcaId} onChange={(e) => setMarcaId(e.target.value)} className={`${INPUT} mt-1.5 w-full`}>
              <option value="">Elegir</option>
              {marcas.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Canal</span>
            <select value={canalId} onChange={(e) => setCanalId(e.target.value)} className={`${INPUT} mt-1.5 w-full`}>
              <option value="">Elegir</option>
              {canales.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Mes</span>
            <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} className={`${INPUT} mt-1.5 w-full`} />
          </label>
        </div>
        <p className="mt-3 text-xs text-ink-subtle">
          Si ya hay ventas cargadas para esta marca, canal y mes, se reemplazan por las del archivo.
        </p>
      </section>

      <section className={`${CARD} p-6`}>
        <h2 className="text-sm font-semibold">2. Archivo CSV</h2>
        <input
          type="file"
          accept=".csv,.txt,text/csv"
          onChange={(e) => cargarArchivo(e.target.files?.[0])}
          className="mt-4 block text-sm"
        />
        {nombreArchivo && <p className="mt-2 text-xs text-ink-subtle">Archivo: {nombreArchivo}</p>}
        {errorArchivo && <p className="mt-2 text-sm text-negative">{errorArchivo}</p>}

        {csv && (
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {[
              { label: "Columna de producto", valor: colProducto, set: setColProducto },
              { label: "Columna de cantidad", valor: colCantidad, set: setColCantidad },
              { label: "Columna de monto", valor: colMonto, set: setColMonto },
            ].map(({ label, valor, set }) => (
              <label key={label} className="block">
                <span className="text-xs font-medium text-ink-muted">{label}</span>
                <select value={valor} onChange={(e) => set(e.target.value)} className={`${INPUT} mt-1.5 w-full`}>
                  <option value="">Elegir</option>
                  {csv.encabezados.map((h, i) => <option key={i} value={String(i)}>{h || `Columna ${i + 1}`}</option>)}
                </select>
              </label>
            ))}
          </div>
        )}
      </section>

      {preview.length > 0 && (
        <section className={`${CARD} p-6`}>
          <h2 className="text-sm font-semibold">3. Vista previa</h2>
          <p className="mt-2 text-sm text-ink-muted">
            <span className="text-positive">{listas.length} filas listas</span>
            {" · "}
            <span className={sinProducto.length ? "text-negative" : ""}>{preview.filter((f) => f.estado === "sin-producto").length} sin producto</span>
            {" · "}
            <span className={invalidas ? "text-negative" : ""}>{invalidas} con cantidad o monto no válido</span>
          </p>

          {!marcaId && <p className="mt-2 text-xs text-negative">Elegí una marca para cruzar los productos.</p>}

          {sinProducto.length > 0 && (
            <div className="mt-4 rounded-card border border-line bg-canvas p-4">
              <p className="text-xs font-medium text-ink-muted">
                Estos nombres no coinciden con ningún producto de la marca. Se van a omitir:
              </p>
              <ul className="mt-2 list-disc pl-5 text-sm">
                {sinProducto.slice(0, 30).map((n) => <li key={n}>{n}</li>)}
              </ul>
              {sinProducto.length > 30 && <p className="mt-2 text-xs text-ink-subtle">y {sinProducto.length - 30} más</p>}
            </div>
          )}

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
                  <th className="py-2 font-medium">Producto en el archivo</th>
                  <th className="py-2 text-right font-medium">Cantidad</th>
                  <th className="py-2 text-right font-medium">Monto</th>
                  <th className="py-2 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {preview.slice(0, 15).map((f, n) => (
                  <tr key={n} className="border-b border-line last:border-0">
                    <td className="py-2">{f.original || "—"}</td>
                    <td className="py-2 text-right tabular-nums">{f.cantidad ?? "—"}</td>
                    <td className="py-2 text-right tabular-nums">{f.monto ?? "—"}</td>
                    <td className="py-2">
                      {f.estado === "lista" && <span className="text-positive">Lista</span>}
                      {f.estado === "sin-producto" && <span className="text-negative">Sin producto</span>}
                      {f.estado === "dato-invalido" && <span className="text-negative">Dato no válido</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {preview.length > 15 && (
              <p className="mt-2 text-xs text-ink-subtle">Mostrando 15 de {preview.length} filas.</p>
            )}
          </div>
        </section>
      )}

      <form action={importarVentas} className="flex items-center justify-end gap-3">
        <input type="hidden" name="marca_id" value={marcaId} />
        <input type="hidden" name="canal_id" value={canalId} />
        <input type="hidden" name="mes" value={mes} />
        <input type="hidden" name="items" value={items} />
        <p className="mr-auto text-xs text-ink-subtle">
          {listas.length > 0 ? `Se van a guardar ${listas.length} filas.` : "Todavía no hay filas para guardar."}
        </p>
        <button type="submit" disabled={!listo} className={`${BTN} disabled:cursor-not-allowed disabled:opacity-40`}>
          Guardar ventas
        </button>
      </form>
    </div>
  );
}
