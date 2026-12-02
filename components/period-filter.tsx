"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const SELECT_CLASS =
  "h-9 rounded-md border border-line bg-surface px-3 text-sm text-ink outline-none transition focus:border-petrol focus:ring-2 focus:ring-petrol/15";

export function PeriodFilter() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const now = new Date();
  const mes = params.get("mes") ?? String(now.getMonth() + 1);
  const anio = params.get("anio") ?? String(now.getFullYear());
  const years = [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];

  function update(key: "mes" | "anio", value: string) {
    const next = new URLSearchParams(params.toString());
    next.set(key, value);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }

  return (
    <div className="flex items-center gap-2">
      <select
        aria-label="Mes"
        value={mes}
        onChange={(e) => update("mes", e.target.value)}
        className={SELECT_CLASS}
      >
        {MESES.map((nombre, i) => (
          <option key={nombre} value={i + 1}>
            {nombre}
          </option>
        ))}
      </select>
      <select
        aria-label="Año"
        value={anio}
        onChange={(e) => update("anio", e.target.value)}
        className={SELECT_CLASS}
      >
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
}
