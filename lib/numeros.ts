/**
 * Lee un número escrito como "1.650,50" (formato argentino) o "1650.5".
 * Devuelve null si no es un número válido dentro del rango.
 */
export function parseDecimal(
  raw: FormDataEntryValue | null,
  { min = 0, max = 1_000_000_000 }: { min?: number; max?: number } = {}
): number | null {
  const texto = String(raw ?? "").trim().replace(/\s/g, "");
  if (!texto) return null;

  const normal = texto.includes(",") ? texto.replace(/\./g, "").replace(",", ".") : texto;
  if (!/^\d+(\.\d+)?$/.test(normal)) return null;

  const n = Number(normal);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}
