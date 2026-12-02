const ars = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

const num = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 4 });

export function formatARS(n: number | string | null | undefined) {
  return n == null || n === "" ? "—" : ars.format(Number(n));
}

export function formatPct(n: number | string | null | undefined) {
  return n == null || n === ""
    ? "—"
    : `${Number(n).toFixed(1).replace(".", ",")}%`;
}

export function formatNum(n: number | string | null | undefined) {
  return n == null || n === "" ? "—" : num.format(Number(n));
}
