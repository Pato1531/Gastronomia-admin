import Link from "next/link";
import type { Dir } from "@/lib/orden";

type Props = {
  etiqueta: string;
  clave: string;
  /** Clave de orden activa y su dirección. */
  activa: string | null;
  dir: Dir;
  /** Ruta de la página, por ejemplo "/productos". */
  base: string;
  /** Filtros actuales (marca, canal, etc.) para no perderlos al ordenar. */
  filtros?: Record<string, string>;
  alinear?: "left" | "right";
  className?: string;
};

/** Encabezado de columna que ordena al tocarlo. Primer toque: ascendente. Segundo: descendente. */
export function EncabezadoOrden({ etiqueta, clave, activa, dir, base, filtros = {}, alinear = "left", className = "" }: Props) {
  const esActiva = activa === clave;
  const siguiente: Dir = esActiva && dir === "asc" ? "desc" : "asc";
  const qs = new URLSearchParams({ ...filtros, orden: clave, dir: siguiente });
  const flecha = esActiva ? (dir === "asc" ? " ↑" : " ↓") : "";
  return (
    <Link
      href={`${base}?${qs.toString()}`}
      className={`inline-flex items-center gap-0.5 whitespace-nowrap hover:text-ink ${esActiva ? "text-ink" : ""} ${alinear === "right" ? "justify-end" : ""} ${className}`}
    >
      {etiqueta}
      {flecha && <span aria-hidden="true">{flecha}</span>}
    </Link>
  );
}
