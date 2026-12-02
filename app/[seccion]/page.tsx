import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";

const SECCIONES = {
  cheques: "Cheques",
  proveedores: "Proveedores",
  compras: "Compras",
  insumos: "Insumos",
  productos: "Productos y costos",
  configuracion: "Configuración",
} as const;

export function generateStaticParams() {
  return Object.keys(SECCIONES).map((seccion) => ({ seccion }));
}

export default async function SeccionPage({
  params,
}: {
  params: Promise<{ seccion: string }>;
}) {
  const { seccion } = await params;
  const titulo = SECCIONES[seccion as keyof typeof SECCIONES];

  if (!titulo) notFound();

  return (
    <>
      <PageHeader
        title={titulo}
        description="Módulo en construcción. Se completa en la siguiente etapa."
      />
      <div className="rounded-card border border-dashed border-line bg-surface p-10 text-center text-sm text-ink-muted">
        Pendiente
      </div>
    </>
  );
}
