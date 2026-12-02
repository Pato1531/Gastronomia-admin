// Datos de ejemplo para la UI. Se reemplazan cuando conectemos Supabase.
export type Marca = {
  nombre: string;
  grupo: string;
  ventas: number;
  costoInsumos: number;
};

export const marcas: Marca[] = [
  { nombre: "Panino", grupo: "Panino", ventas: 6_800_000, costoInsumos: 4_420_000 },
  { nombre: "Green Boom", grupo: "Boom", ventas: 4_200_000, costoInsumos: 2_900_000 },
  { nombre: "Wrap Boom", grupo: "Boom", ventas: 3_100_000, costoInsumos: 2_250_000 },
  { nombre: "Nino", grupo: "Panino", ventas: 2_400_000, costoInsumos: 1_800_000 },
  { nombre: "Goat", grupo: "Panino", ventas: 1_900_000, costoInsumos: 1_245_000 },
  { nombre: "La Rebozada", grupo: "Panino", ventas: 1_100_000, costoInsumos: 790_000 },
];

export function margenBrutoPct(m: Pick<Marca, "ventas" | "costoInsumos">) {
  return ((m.ventas - m.costoInsumos) / m.ventas) * 100;
}

export function consolidado() {
  const ventas = marcas.reduce((s, m) => s + m.ventas, 0);
  const costo = marcas.reduce((s, m) => s + m.costoInsumos, 0);
  return {
    ventas,
    margenBruto: ventas - costo,
    margenPct: ((ventas - costo) / ventas) * 100,
  };
}

const ars = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

export function formatARS(n: number) {
  return ars.format(n);
}

export function formatPct(n: number) {
  return `${n.toFixed(1).replace(".", ",")}%`;
}
