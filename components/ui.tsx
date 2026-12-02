export const INPUT =
  "h-9 rounded-md border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-subtle outline-none transition focus:border-petrol focus:ring-2 focus:ring-petrol/15";

export const BTN =
  "inline-flex h-9 items-center justify-center rounded-md bg-forest px-4 text-sm font-medium text-white transition hover:bg-forest/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40";

export const BTN_GHOST =
  "inline-flex h-9 items-center justify-center rounded-md border border-line bg-surface px-4 text-sm font-medium text-ink-muted transition hover:bg-canvas hover:text-ink";

export const CARD = "rounded-card border border-line bg-surface shadow-card";

export function Aviso({
  tipo = "info",
  children,
}: {
  tipo?: "info" | "error" | "ok";
  children: React.ReactNode;
}) {
  const estilo = {
    info: "border-line bg-canvas text-ink-muted",
    error: "border-negative/30 bg-negative/5 text-negative",
    ok: "border-positive/30 bg-positive/5 text-positive",
  }[tipo];

  return (
    <div role={tipo === "error" ? "alert" : undefined} className={`rounded-md border px-4 py-3 text-sm ${estilo}`}>
      {children}
    </div>
  );
}
