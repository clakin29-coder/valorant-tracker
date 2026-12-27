import { useState } from 'react';
import { TrendingUp } from 'lucide-react';
import type { MmrHistoryPoint } from '@valtracker/shared';

interface RrHistoryChartProps {
  points: MmrHistoryPoint[];
  onSelectMatch?: (matchId: string) => void;
}

function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso));
}

export function RrHistoryChart({ points, onSelectMatch }: RrHistoryChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <TrendingUp size={18} color="var(--accent-teal)" />
            RR Progression
          </h2>
        </div>
        <div className="empty-state" style={{ padding: '24px 16px' }}>
          <h3>No Competitive RR history in this filter</h3>
          <p>
            Play ranked matches or broaden the Timeframe / Act filter to see rank rating changes
            over time.
          </p>
        </div>
      </section>
    );
  }

  const width = 760;
  const height = 220;
  const padLeft = 52;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const elos = points.map((p) => p.elo);
  const rawMin = Math.min(...elos);
  const rawMax = Math.max(...elos);
  const minElo = rawMin - 20;
  const maxElo = rawMax === rawMin ? rawMax + 40 : rawMax + 20;
  const span = Math.max(1, maxElo - minElo);

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (points.length - 1)) * plotW;
    const y = padTop + plotH - ((p.elo - minElo) / span) * plotH;
    return { x, y, point: p, index: idx };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1]!.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0]!.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const activePoint =
    hoveredIndex !== null ? points[hoveredIndex] : points[points.length - 1];
  const netChange =
    points.length > 1
      ? points[points.length - 1]!.elo - points[0]!.elo
      : points[0]!.lastChange;

  const yTicks = [0, 0.5, 1].map((t) => ({
    y: padTop + plotH - t * plotH,
    value: Math.round(minElo + t * span),
  }));

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">
          <TrendingUp size={18} color="var(--accent-teal)" />
          RR Progression ({points.length} ranked {points.length === 1 ? 'match' : 'matches'})
        </h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className={`badge ${netChange >= 0 ? 'badge-teal' : 'badge-crimson'}`}>
            Net {netChange >= 0 ? `+${netChange}` : netChange} RR
          </span>
          {activePoint && (
            <span className="mono" style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              {activePoint.tierName} · {activePoint.rr} RR (
              <span
                style={{
                  color:
                    activePoint.lastChange >= 0
                      ? 'var(--accent-teal)'
                      : 'var(--accent-crimson)',
                  fontWeight: 700,
                }}
              >
                {activePoint.lastChange >= 0
                  ? `+${activePoint.lastChange}`
                  : activePoint.lastChange}
              </span>
              ) · {activePoint.mapName} · {formatShortDate(activePoint.recordedAt)}
            </span>
          )}
        </div>
      </div>

      <div className="chart-wrap">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="rr-chart-svg"
          role="img"
          aria-label="Rank rating progression chart"
        >
          <defs>
            <linearGradient id="rrAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {yTicks.map((tick) => (
            <g key={tick.value}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={tick.y}
                y2={tick.y}
                stroke="#233042"
                strokeDasharray="3 4"
              />
              <text
                x={padLeft - 8}
                y={tick.y + 4}
                textAnchor="end"
                fill="#687a92"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {tick.value}
              </text>
            </g>
          ))}

          {areaPath && <path d={areaPath} fill="url(#rrAreaGrad)" />}
          {coords.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke="#2dd4bf"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {coords.map((c) => {
            const isWin = c.point.lastChange >= 0;
            const isActive = hoveredIndex === c.index;
            return (
              <g
                key={c.point.matchId}
                style={{ cursor: onSelectMatch ? 'pointer' : 'default' }}
                onMouseEnter={() => setHoveredIndex(c.index)}
                onMouseLeave={() => setHoveredIndex(null)}
                onClick={() => onSelectMatch?.(c.point.matchId)}
              >
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isActive ? 7 : 4.5}
                  fill={isWin ? '#2dd4bf' : '#ff4655'}
                  stroke="#090d13"
                  strokeWidth="2"
                />
                {(c.index === 0 ||
                  c.index === coords.length - 1 ||
                  c.index === Math.floor(coords.length / 2)) && (
                  <text
                    x={c.x}
                    y={height - 10}
                    textAnchor="middle"
                    fill="#687a92"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {formatShortDate(c.point.recordedAt)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
