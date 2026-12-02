type Props = {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "positive" | "negative";
};

const TONE = {
  default: "text-ink",
  positive: "text-positive",
  negative: "text-negative",
} as const;

export function KpiCard({ label, value, hint, tone = "default" }: Props) {
  return (
    <div className="rounded-card border border-line bg-surface p-5 shadow-card transition-colors duration-150 hover:border-ink-subtle/50">
      <p className="text-xs font-medium tracking-wide text-ink-subtle uppercase">
        {label}
      </p>
      <p
        className={`mt-3 text-2xl font-semibold tracking-tight tabular-nums ${TONE[tone]}`}
      >
        {value}
      </p>
      {hint && <p className="mt-1.5 text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}
