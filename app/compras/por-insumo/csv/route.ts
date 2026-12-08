import { NextResponse } from "next/server";
import { gastoPorInsumo, leerFiltrosGasto } from "@/lib/gasto-insumos";
import { getPerfil, puedeGestionar } from "@/lib/perfil";

function celda(texto: string): string {
  return `"${texto.replace(/"/g, '""')}"`;
}

function numero(n: number | null, decimales = 2): string {
  return n === null ? "" : n.toFixed(decimales).replace(".", ",");
}

export async function GET(request: Request) {
  const perfil = await getPerfil();
  if (!puedeGestionar(perfil?.rol)) return new NextResponse("No autorizado", { status: 403 });

  const url = new URL(request.url);
  const filtros = leerFiltrosGasto({
    mes: url.searchParams.get("mes") ?? undefined,
    anio: url.searchParams.get("anio") ?? undefined,
    marca: url.searchParams.get("marca") ?? undefined,
    proveedor: url.searchParams.get("proveedor") ?? undefined,
  });

  const { filas, total, error } = await gastoPorInsumo(filtros);
  if (error) return new NextResponse("No se pudo generar el informe", { status: 500 });

  const ordenadas = [...filas].sort((a, b) => b.gasto - a.gasto);
  const lineas = [
    ["Insumo", "Grupo", "Unidad", "Cantidad", "Gasto con IVA", "Precio promedio", "% del gasto"].join(";"),
    ...ordenadas.map((f) =>
      [
        celda(f.insumo),
        celda(f.grupo ?? ""),
        celda(f.unidad),
        numero(f.cantidad, 3),
        numero(f.gasto),
        numero(f.precio),
        numero(f.porcentaje),
      ].join(";"),
    ),
    ["Total", "", "", "", numero(total), "", numero(ordenadas.length ? 100 : null)].join(";"),
  ];

  return new NextResponse("﻿" + lineas.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="gasto-por-insumo-${filtros.etiqueta}.csv"`,
    },
  });
}
