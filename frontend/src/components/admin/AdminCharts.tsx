import type { TrendPoint } from '@/types/admin';

interface MiniBarChartProps {
  data: TrendPoint[];
  accent?: 'electric' | 'gold';
  label: string;
}

export function TrendBarChart({ data, accent = 'electric', label }: MiniBarChartProps) {
  const maxValue = Math.max(1, ...data.map((d) => d.count));
  const stroke = accent === 'gold' ? '#e2b779' : '#ffd75e';
  const fill = accent === 'gold' ? 'rgba(232,189,122,0.35)' : 'rgba(255,201,51,0.35)';

  if (data.length === 0) {
    return <p className="py-10 text-center text-xs text-[#93a596]">No data in range.</p>;
  }

  return (
    <div className="space-y-2">
      <svg
        role="img"
        aria-label={label}
        viewBox="0 0 600 180"
        className="h-44 w-full"
        preserveAspectRatio="none"
      >
        <line x1="0" y1="150" x2="600" y2="150" stroke="rgba(233,223,199,0.18)" strokeWidth="1" />
        <line x1="0" y1="80" x2="600" y2="80" stroke="rgba(233,223,199,0.08)" strokeWidth="1" />
        {data.map((point, index) => {
          const slot = 600 / data.length;
          const barWidth = Math.max(4, slot * 0.62);
          const x = index * slot + (slot - barWidth) / 2;
          const height = Math.max(point.count > 0 ? 6 : 2, (point.count / maxValue) * 130);
          const y = 150 - height;
          return (
            <g key={point.date}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={height}
                rx="3"
                fill={fill}
                stroke={stroke}
                strokeWidth="1"
              >
                <title>{`${point.date}: ${point.count}`}</title>
              </rect>
            </g>
          );
        })}
      </svg>
      <div className="flex items-center justify-between text-[11px] text-[#93a596]">
        <span>{data[0]?.date}</span>
        <span>Peak: {Math.max(...data.map((d) => d.count))}</span>
        <span>{data[data.length - 1]?.date}</span>
      </div>
    </div>
  );
}

interface DistributionSegment {
  label: string;
  value: number;
  color: string;
}

export function StatusDistributionBar({ segments }: { segments: DistributionSegment[] }) {
  const total = Math.max(
    1,
    segments.reduce((sum, s) => sum + s.value, 0),
  );
  return (
    <div className="space-y-3">
      <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-[#153023]">
        {segments.map((seg) =>
          seg.value > 0 ? (
            <div
              key={seg.label}
              title={`${seg.label}: ${seg.value}`}
              style={{
                width: `${(seg.value / total) * 100}%`,
                backgroundColor: seg.color,
              }}
              className="h-full transition-all"
            />
          ) : null,
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {segments.map((seg) => (
          <div
            key={seg.label}
            className="flex items-center justify-between rounded-lg border border-[#e9dfc7]/10 bg-[#10241b]/70 px-2.5 py-1.5 text-xs"
          >
            <span className="inline-flex items-center gap-1.5 text-[#d9d5c3]">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: seg.color }}
              />
              {seg.label}
            </span>
            <span className="kb-tabular font-bold text-white">{seg.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
