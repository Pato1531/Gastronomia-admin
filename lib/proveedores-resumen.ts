// Resumen de gasto por proveedor.
// - compras: total de las compras cargadas (con IVA y ajustes), sin filtrar por período.
// - pendiente: total de compras en estado pendiente o parcial. Parcial cuenta el total completo (no se descuenta lo pagado).
// - chequesEmitidos: cheques de pago emitidos, entregados o cobrados. No se cruza con las compras:
//   un cheque no está vinculado a una factura, así que compras y cheques pueden contar la misma plata dos veces si se cargan en ambos lados.

export type CompraResumen = { proveedor_id: string; total: number | string | null; estado: string };
export type ChequeResumen = { proveedor_id: string | null; monto: number | string; tipo: string; estado: string };

export type ResumenProveedor = {
  cantCompras: number;
  compras: number;
  pendiente: number;
  chequesEmitidos: number;
};

const ESTADOS_CHEQUE_EMITIDO = new Set(["emitido", "entregado", "cobrado"]);
const ESTADOS_COMPRA_PENDIENTE = new Set(["pendiente", "parcial"]);

export function resumenPorProveedor(
  compras: CompraResumen[],
  cheques: ChequeResumen[],
): Map<string, ResumenProveedor> {
  const mapa = new Map<string, ResumenProveedor>();
  const de = (id: string) => {
    let r = mapa.get(id);
    if (!r) {
      r = { cantCompras: 0, compras: 0, pendiente: 0, chequesEmitidos: 0 };
      mapa.set(id, r);
    }
    return r;
  };

  for (const c of compras) {
    const r = de(c.proveedor_id);
    const total = Number(c.total ?? 0);
    r.cantCompras += 1;
    r.compras += total;
    if (ESTADOS_COMPRA_PENDIENTE.has(c.estado)) r.pendiente += total;
  }

  for (const ch of cheques) {
    if (!ch.proveedor_id || ch.tipo !== "pago" || !ESTADOS_CHEQUE_EMITIDO.has(ch.estado)) continue;
    de(ch.proveedor_id).chequesEmitidos += Number(ch.monto);
  }

  return mapa;
}
