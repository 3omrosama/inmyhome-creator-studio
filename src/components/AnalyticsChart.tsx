import React, { useMemo, useState } from 'react';

export interface ChartPoint {
  label: string;
  value: number | null;
  secondaryValue?: number | null;
}

interface AnalyticsChartProps {
  title: string;
  data: ChartPoint[];
  variant?: 'area' | 'dual-bar';
  color?: string;
  secondaryColor?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  emptyLabel: string;
  formatValue?: (val: number) => string;
}

/**
 * Zero-dependency responsive SVG chart supporting Dark/Light themes, RTL containers,
 * tabular numerals, hover tooltips, and honest null-gap handling.
 */
export const AnalyticsChart: React.FC<AnalyticsChartProps> = ({
  title,
  data,
  variant = 'area',
  color = '#2563EB',
  secondaryColor = '#EF4444',
  primaryLabel,
  secondaryLabel,
  emptyLabel,
  formatValue = (v) => v.toLocaleString(),
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const width = 640;
  const height = 210;
  const padTop = 18;
  const padRight = 16;
  const padBottom = 30;
  const padLeft = 52;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { hasAnyNumeric, maxValue, yTicks } = useMemo(() => {
    const nums: number[] = [];
    for (const pt of data) {
      if (pt.value !== null && Number.isFinite(pt.value)) nums.push(Math.max(0, pt.value));
      if (
        variant === 'dual-bar' &&
        pt.secondaryValue !== null &&
        pt.secondaryValue !== undefined &&
        Number.isFinite(pt.secondaryValue)
      ) {
        nums.push(Math.max(0, pt.secondaryValue));
      }
    }
    if (nums.length === 0) {
      return { hasAnyNumeric: false, maxValue: 1, yTicks: [0, 1] };
    }
    const rawMax = Math.max(...nums, 1);
    const niceMax = rawMax <= 10 ? Math.ceil(rawMax) : Math.ceil(rawMax * 1.15);
    return {
      hasAnyNumeric: true,
      maxValue: niceMax,
      yTicks: [0, Math.round(niceMax / 2), niceMax],
    };
  }, [data, variant]);

  const xForIndex = (idx: number) => {
    if (data.length <= 1) return padLeft + plotW / 2;
    return padLeft + (idx / (data.length - 1)) * plotW;
  };

  const yForValue = (val: number) => {
    const clamped = Math.max(0, Math.min(val, maxValue));
    return padTop + plotH - (clamped / maxValue) * plotH;
  };

  const areaPaths = useMemo(() => {
    if (variant !== 'area' || !hasAnyNumeric) return { linePath: '', fillPath: '' };
    const segments: string[] = [];
    let firstX: number | null = null;
    let lastX: number | null = null;

    for (let idx = 0; idx < data.length; idx += 1) {
      const pt = data[idx];
      if (pt.value === null) continue;
      const x = xForIndex(idx);
      const y = yForValue(pt.value);
      if (firstX === null) firstX = x;
      lastX = x;
      segments.push(`${segments.length === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }

    const linePath = segments.join(' ');
    const baselineY = (padTop + plotH).toFixed(1);
    const fillPath =
      linePath && firstX !== null && lastX !== null
        ? `${linePath} L ${lastX.toFixed(1)} ${baselineY} L ${firstX.toFixed(1)} ${baselineY} Z`
        : '';

    return { linePath, fillPath };
  }, [data, variant, hasAnyNumeric, maxValue]);

  const hovered = hoveredIndex !== null ? data[hoveredIndex] : null;
  const xLabelStep = Math.max(1, Math.ceil(data.length / 6));

  return (
    <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          {primaryLabel && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: color }} />
              <span>{primaryLabel}</span>
            </span>
          )}
          {variant === 'dual-bar' && secondaryLabel && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: secondaryColor }} />
              <span>{secondaryLabel}</span>
            </span>
          )}
          {hovered && (
            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
              {hovered.label}:{' '}
              {hovered.value !== null ? formatValue(hovered.value) : '—'}
              {variant === 'dual-bar' && hovered.secondaryValue !== undefined
                ? ` / ${hovered.secondaryValue !== null ? formatValue(hovered.secondaryValue) : '—'}`
                : ''}
            </span>
          )}
        </div>
      </div>

      {!hasAnyNumeric || data.length === 0 ? (
        <div className="h-[180px] flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
          {emptyLabel}
        </div>
      ) : (
        <div className="w-full overflow-hidden" dir="ltr">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto block select-none"
            role="img"
            aria-label={title}
            onMouseLeave={() => setHoveredIndex(null)}
          >
            {/* Horizontal grid lines + Y-axis labels */}
            {yTicks.map((tick) => {
              const y = yForValue(tick);
              return (
                <g key={tick}>
                  <line
                    x1={padLeft}
                    x2={width - padRight}
                    y1={y}
                    y2={y}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeDasharray="3 3"
                    strokeWidth={1}
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                  >
                    {tick >= 1000 ? `${(tick / 1000).toFixed(tick >= 10000 ? 0 : 1)}k` : tick}
                  </text>
                </g>
              );
            })}

            {variant === 'area' ? (
              <>
                {areaPaths.fillPath && (
                  <path d={areaPaths.fillPath} fill={color} fillOpacity={0.14} />
                )}
                {areaPaths.linePath && (
                  <path
                    d={areaPaths.linePath}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}
                {data.map((pt, idx) => {
                  if (pt.value === null) return null;
                  const x = xForIndex(idx);
                  const y = yForValue(pt.value);
                  const isActive = hoveredIndex === idx;
                  return (
                    <g key={pt.label}>
                      <circle
                        cx={x}
                        cy={y}
                        r={isActive ? 4.5 : data.length <= 14 ? 2.5 : 1.5}
                        fill={color}
                      />
                      <rect
                        x={Math.max(padLeft, x - plotW / Math.max(data.length * 2, 2))}
                        y={padTop}
                        width={plotW / Math.max(data.length, 1)}
                        height={plotH}
                        fill="transparent"
                        onMouseEnter={() => setHoveredIndex(idx)}
                      />
                    </g>
                  );
                })}
              </>
            ) : (
              data.map((pt, idx) => {
                const slotW = plotW / Math.max(data.length, 1);
                const barW = Math.max(3, Math.min(12, slotW * 0.36));
                const centerX = padLeft + idx * slotW + slotW / 2;
                const baseY = padTop + plotH;
                const h1 =
                  pt.value !== null ? Math.max(0, baseY - yForValue(pt.value)) : 0;
                const h2 =
                  pt.secondaryValue !== null && pt.secondaryValue !== undefined
                    ? Math.max(0, baseY - yForValue(pt.secondaryValue))
                    : 0;
                return (
                  <g key={pt.label} onMouseEnter={() => setHoveredIndex(idx)}>
                    <rect
                      x={centerX - barW - 1}
                      y={baseY - h1}
                      width={barW}
                      height={h1}
                      rx={1.5}
                      fill={color}
                      fillOpacity={hoveredIndex === idx ? 1 : 0.85}
                    />
                    <rect
                      x={centerX + 1}
                      y={baseY - h2}
                      width={barW}
                      height={h2}
                      rx={1.5}
                      fill={secondaryColor}
                      fillOpacity={hoveredIndex === idx ? 1 : 0.85}
                    />
                    <rect
                      x={padLeft + idx * slotW}
                      y={padTop}
                      width={slotW}
                      height={plotH}
                      fill="transparent"
                    />
                  </g>
                );
              })
            )}

            {/* X-axis labels */}
            {data.map((pt, idx) => {
              if (idx % xLabelStep !== 0 && idx !== data.length - 1) return null;
              const x =
                variant === 'dual-bar'
                  ? padLeft + (idx + 0.5) * (plotW / Math.max(data.length, 1))
                  : xForIndex(idx);
              return (
                <text
                  key={`x-${pt.label}`}
                  x={x}
                  y={height - 8}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                >
                  {pt.label.slice(5)}
                </text>
              );
            })}
          </svg>
        </div>
      )}
    </section>
  );
};
