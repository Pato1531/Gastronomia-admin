// Lectura de CSV sin dependencias. Sirve en cliente y en servidor.

export type CsvLeido = {
  separador: "," | ";" | "\t";
  encabezados: string[];
  filas: string[][];
};

/** Elige el separador que más aparece en la primera línea. */
export function detectarSeparador(primeraLinea: string): "," | ";" | "\t" {
  const candidatos = [";", ",", "\t"] as const;
  let mejor: (typeof candidatos)[number] = ";";
  let maximo = -1;
  for (const s of candidatos) {
    const cantidad = primeraLinea.split(s).length - 1;
    if (cantidad > maximo) {
      maximo = cantidad;
      mejor = s;
    }
  }
  return mejor;
}

/** Parser que respeta campos entre comillas, saltos de línea dentro de comillas y BOM. */
export function leerCsv(texto: string): CsvLeido {
  const limpio = texto.replace(/^﻿/, "");
  const primeraLinea = limpio.split(/\r?\n/, 1)[0] ?? "";
  const separador = detectarSeparador(primeraLinea);

  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = "";
  let entreComillas = false;

  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i];

    if (entreComillas) {
      if (c === '"') {
        if (limpio[i + 1] === '"') {
          campo += '"';
          i++;
        } else {
          entreComillas = false;
        }
      } else {
        campo += c;
      }
      continue;
    }

    if (c === '"') {
      entreComillas = true;
    } else if (c === separador) {
      fila.push(campo.trim());
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && limpio[i + 1] === "\n") i++;
      fila.push(campo.trim());
      filas.push(fila);
      fila = [];
      campo = "";
    } else {
      campo += c;
    }
  }

  if (campo.length > 0 || fila.length > 0) {
    fila.push(campo.trim());
    filas.push(fila);
  }

  const filasNoVacias = filas.filter((f) => f.some((celda) => celda !== ""));
  const [encabezados = [], ...resto] = filasNoVacias;
  return { separador, encabezados, filas: resto };
}

/** Compara nombres ignorando mayúsculas, acentos y espacios repetidos. */
export function normalizarNombre(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
