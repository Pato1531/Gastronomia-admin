import { Suspense } from "react";
import { PeriodFilter } from "@/components/period-filter";

type Props = {
  title: string;
  description?: string;
  // Costos y precios no tienen historial: en esas pantallas no aplica el filtro de período.
  conPeriodo?: boolean;
};

export function PageHeader({ title, description, conPeriodo = true }: Props) {
  return (
    <header className="mb-8 flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && (
          <p className="mt-1 max-w-2xl text-sm text-ink-muted">{description}</p>
        )}
      </div>
      {conPeriodo && (
        <Suspense fallback={null}>
          <PeriodFilter />
        </Suspense>
      )}
    </header>
  );
}
