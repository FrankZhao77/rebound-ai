import type { WeekSummary } from "@/lib/progress";

const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const label = (start: string) => monthDay.format(new Date(`${start}T00:00:00Z`));

// Days active per week against the weekly plan. Short sessions count the same as long ones.
export function ConsistencyChart({ weeks, target }: { weeks: WeekSummary[]; target: number }) {
  const width = 320;
  const height = 150;
  const top = 12;
  const bottom = 24;
  const maxValue = Math.max(7, target);
  const barWidth = width / weeks.length;
  const y = (value: number) => top + (height - top - bottom) * (1 - value / maxValue);
  const targetY = y(target);

  return (
    <figure>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Days active per week for the last ${weeks.length} weeks, against a plan of ${target} days`} className="w-full">
        <line x1={0} x2={width} y1={targetY} y2={targetY} stroke="var(--color-caution)" strokeDasharray="4 3" />
        <text x={width - 2} y={targetY - 4} textAnchor="end" fontSize="10" fill="var(--color-caution)">Plan: {target} days</text>
        {weeks.map((week, index) => {
          const x = index * barWidth + barWidth * 0.2;
          const barTop = y(week.activeDays);
          return (
            <g key={week.start}>
              <rect x={x} y={barTop} width={barWidth * 0.6} height={Math.max(height - bottom - barTop, 0)} rx={3} fill="var(--color-brand)" />
              {week.activeDays > 0 && <text x={x + barWidth * 0.3} y={barTop - 3} textAnchor="middle" fontSize="10" fill="var(--color-ink)">{week.activeDays}</text>}
              {index % 2 === weeks.length % 2 && <text x={x + barWidth * 0.3} y={height - 8} textAnchor="middle" fontSize="9" fill="var(--color-muted)">{label(week.start)}</text>}
            </g>
          );
        })}
      </svg>
      <figcaption className="text-xs text-muted">Days with a completed session, by week starting Monday.</figcaption>
    </figure>
  );
}

// Average logged pain per week. Weeks with no pain scores leave a gap rather than a zero.
export function PainChart({ weeks }: { weeks: WeekSummary[] }) {
  const width = 320;
  const height = 140;
  const top = 10;
  const bottom = 24;
  const step = width / weeks.length;
  const x = (index: number) => index * step + step / 2;
  const y = (value: number) => top + (height - top - bottom) * (1 - value / 10);
  const points = weeks.map((week, index) => (week.averagePain === null ? null : { x: x(index), y: y(week.averagePain), value: week.averagePain }));
  const path = points.reduce((line, point, index) => {
    if (!point) return line;
    return `${line}${points[index - 1] ? " L" : " M"}${point.x.toFixed(1)},${point.y.toFixed(1)}`;
  }, "");

  return (
    <figure>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Average logged pain per week, from 0 to 10" className="w-full">
        {[0, 5, 10].map((tick) => (
          <g key={tick}>
            <line x1={0} x2={width} y1={y(tick)} y2={y(tick)} stroke="var(--color-line)" />
            <text x={2} y={y(tick) - 2} fontSize="9" fill="var(--color-muted)">{tick}</text>
          </g>
        ))}
        <path d={path} fill="none" stroke="var(--color-danger)" strokeWidth={2} />
        {points.map((point, index) => point && (
          <g key={weeks[index]!.start}>
            <circle cx={point.x} cy={point.y} r={3.5} fill="var(--color-danger)" />
            <text x={point.x} y={point.y - 6} textAnchor="middle" fontSize="9" fill="var(--color-ink)">{point.value}</text>
          </g>
        ))}
        {weeks.map((week, index) => index % 2 === weeks.length % 2 && (
          <text key={week.start} x={x(index)} y={height - 8} textAnchor="middle" fontSize="9" fill="var(--color-muted)">{label(week.start)}</text>
        ))}
      </svg>
      <figcaption className="text-xs text-muted">Average of the pain scores you logged each week, out of 10.</figcaption>
    </figure>
  );
}
