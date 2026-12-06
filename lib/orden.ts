// Orden de tablas por columna. El orden viaja en la URL: ?orden=clave&dir=asc|desc.
// Cada página define sus claves y cómo leer el valor de cada fila.

export type Dir = "asc" | "desc";
export type Orden = { clave: string; dir: Dir };

type ParamsOrden = { orden?: string; dir?: string };

/** Lee el orden de la URL. Si la clave no está permitida o no viene, usa el defecto. */
export function leerOrden<C extends string>(
  sp: ParamsOrden,
  claves: readonly C[],
  defecto: { clave: C; dir: Dir } | null = null,
): Orden | null {
  const clave = claves.find((c) => c === sp.orden);
  if (!clave) return defecto;
  return { clave, dir: sp.dir === "desc" ? "desc" : "asc" };
}

type Valor = string | number | null | undefined;

const collator = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

function comparar(a: Valor, b: Valor): number {
  // Vacíos siempre al final, sin importar la dirección.
  const aVacio = a === null || a === undefined || a === "";
  const bVacio = b === null || b === undefined || b === "";
  if (aVacio && bVacio) return 0;
  if (aVacio) return 1;
  if (bVacio) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return collator.compare(String(a), String(b));
}

/** Devuelve una copia ordenada. valores[clave](fila) da el dato a comparar. */
export function ordenar<T, C extends string>(
  filas: T[],
  orden: Orden | null,
  valores: Record<C, (f: T) => Valor>,
): T[] {
  if (!orden) return filas;
  const leer = valores[orden.clave as C];
  const signo = orden.dir === "desc" ? -1 : 1;
  return [...filas].sort((x, y) => {
    const a = leer(x);
    const b = leer(y);
    // Con dirección descendente, los vacíos siguen al final.
    if ((a === null || a === undefined || a === "") || (b === null || b === undefined || b === "")) {
      return comparar(a, b);
    }
    return signo * comparar(a, b);
  });
}
