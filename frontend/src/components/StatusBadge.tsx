import { statusBadge, freshnessLabel, type BadgeTone } from "../logic/format.js";

export function StatusBadge({ status, source, freshness }: { status: string; source: string; freshness: string }) {
  const b = statusBadge(status, source);
  return (
    <span className="badge-row">
      <span className={`badge ${b.tone as BadgeTone}`} title={b.hint} data-testid="status-badge">
        {b.label}
      </span>
      <span className="badge plain" data-testid="freshness-badge">
        {freshnessLabel(freshness)}
      </span>
    </span>
  );
}
