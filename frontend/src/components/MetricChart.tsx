import type { ChartDatum } from "../types/api";

const TONE_COLORS: Record<string, string> = {
  indigo: "#6E5FF2",
  teal: "#269E8B",
  amber: "#E6B64C",
  coral: "#F07868",
  muted: "#A0A2B2",
};

function colorFor(tone?: string): string {
  return (tone && TONE_COLORS[tone]) || TONE_COLORS.indigo;
}

export function BarChartCard({
  title,
  subtitle,
  data,
  unit = "",
}: {
  title: string;
  subtitle?: string;
  data: ChartDatum[];
  unit?: string;
}) {
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="card">
      <h3 className="card-title" style={{ marginBottom: 4 }}>
        {title}
      </h3>
      {subtitle && (
        <p style={{ margin: "0 0 14px", fontSize: 12, color: "var(--text-muted)" }}>{subtitle}</p>
      )}
      {data.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: "var(--text-subtle)" }}>No data recorded yet.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {data.map((d) => {
            const pct = Math.round((d.value / maxVal) * 100);
            return (
              <div key={d.label}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 12,
                    marginBottom: 4,
                    gap: 8,
                  }}
                >
                  <span style={{ color: "var(--neutral-ink)", fontWeight: 500, textTransform: "capitalize" }}>
                    {d.label}
                  </span>
                  <span className="tabular-nums" style={{ fontWeight: 700, color: "var(--neutral-ink)" }}>
                    {d.value}
                    {unit}
                  </span>
                </div>
                <div
                  style={{
                    height: 9,
                    borderRadius: 999,
                    background: "var(--surface-subtle)",
                    border: "1px solid var(--border-warm)",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: "100%",
                      borderRadius: 999,
                      background: colorFor(d.tone),
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function VerticalColumnChartCard({
  title,
  subtitle,
  data,
}: {
  title: string;
  subtitle?: string;
  data: ChartDatum[];
}) {
  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const chartHeight = 120;

  return (
    <div className="card">
      <h3 className="card-title" style={{ marginBottom: 4 }}>
        {title}
      </h3>
      {subtitle && (
        <p style={{ margin: "0 0 14px", fontSize: 12, color: "var(--text-muted)" }}>{subtitle}</p>
      )}
      {data.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: "var(--text-subtle)" }}>No data recorded yet.</p>
      ) : (
        <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: chartHeight + 36, paddingTop: 12 }}>
          {data.map((d) => {
            const barH = Math.max(4, Math.round((d.value / maxVal) * chartHeight));
            return (
              <div
                key={d.label}
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <span className="tabular-nums" style={{ fontSize: 11, fontWeight: 700, color: "var(--neutral-ink)" }}>
                  {d.value}
                </span>
                <div
                  style={{
                    width: "100%",
                    maxWidth: 38,
                    height: barH,
                    borderRadius: "8px 8px 4px 4px",
                    background: colorFor(d.tone),
                  }}
                />
                <span
                  style={{
                    fontSize: 11,
                    color: "var(--text-muted)",
                    textAlign: "center",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    maxWidth: "100%",
                  }}
                >
                  {d.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function DonutChartCard({
  title,
  subtitle,
  data,
}: {
  title: string;
  subtitle?: string;
  data: ChartDatum[];
}) {
  const total = data.reduce((acc, d) => acc + d.value, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="card">
      <h3 className="card-title" style={{ marginBottom: 4 }}>
        {title}
      </h3>
      {subtitle && (
        <p style={{ margin: "0 0 14px", fontSize: 12, color: "var(--text-muted)" }}>{subtitle}</p>
      )}
      {total === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: "var(--text-subtle)" }}>No data recorded yet.</p>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
          <svg width="112" height="112" viewBox="0 0 112 112" aria-label={title}>
            <circle cx="56" cy="56" r={radius} fill="none" stroke="#EFEFF6" strokeWidth="14" />
            {data.map((d) => {
              if (d.value <= 0) return null;
              const segLen = (d.value / total) * circumference;
              const dashOffset = -offset;
              offset += segLen;
              return (
                <circle
                  key={d.label}
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  stroke={colorFor(d.tone)}
                  strokeWidth="14"
                  strokeDasharray={`${segLen} ${circumference - segLen}`}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90 56 56)"
                />
              );
            })}
            <text
              x="56"
              y="60"
              textAnchor="middle"
              fontSize="16"
              fontWeight="700"
              fill="#25263A"
            >
              {total}
            </text>
          </svg>

          <div style={{ flex: 1, minWidth: 130, display: "flex", flexDirection: "column", gap: 6 }}>
            {data.map((d) => (
              <div
                key={d.label}
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12 }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, textTransform: "capitalize" }}>
                  <span
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: "50%",
                      background: colorFor(d.tone),
                      display: "inline-block",
                    }}
                  />
                  {d.label}
                </span>
                <span className="tabular-nums" style={{ fontWeight: 700 }}>
                  {d.value} ({Math.round((d.value / total) * 100)}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function LineTrendCard({
  title,
  subtitle,
  data,
  unit = " ms",
}: {
  title: string;
  subtitle?: string;
  data: ChartDatum[];
  unit?: string;
}) {
  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const width = 280;
  const height = 110;
  const padX = 14;
  const padY = 14;

  const points = data.map((d, idx) => {
    const x =
      data.length === 1
        ? width / 2
        : padX + (idx / (data.length - 1)) * (width - padX * 2);
    const y = height - padY - (d.value / maxVal) * (height - padY * 2);
    return { x, y, ...d };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <div className="card">
      <h3 className="card-title" style={{ marginBottom: 4 }}>
        {title}
      </h3>
      {subtitle && (
        <p style={{ margin: "0 0 12px", fontSize: 12, color: "var(--text-muted)" }}>{subtitle}</p>
      )}
      {data.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: "var(--text-subtle)" }}>
          Send chat questions to observe live latency trend.
        </p>
      ) : (
        <>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            style={{ width: "100%", height: 120, display: "block" }}
            aria-label={title}
          >
            <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="#E6E5EF" />
            {points.length > 1 && (
              <polyline
                fill="none"
                stroke="#6E5FF2"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={polyline}
              />
            )}
            {points.map((p) => (
              <circle key={p.label} cx={p.x} cy={p.y} r="3.5" fill="#6E5FF2" />
            ))}
          </svg>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)" }}>
            <span>Latest: {data[data.length - 1].value}{unit}</span>
            <span>Peak: {maxVal}{unit}</span>
          </div>
        </>
      )}
    </div>
  );
}
