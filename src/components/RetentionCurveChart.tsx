import React, { useMemo, useState } from 'react';
import type { VideoRetentionPoint } from '../types/studio';

interface RetentionCurveChartProps {
  title: string;
  points: VideoRetentionPoint[];
  watchRatioLabel: string;
  relativeLabel: string;
  elapsedAxisLabel: string;
  emptyLabel: string;
}

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Zero-dependency responsive SVG retention curve chart plotting official YouTube Analytics v2
 * `audienceWatchRatio` (%) and `relativeRetentionPerformance` over `elapsedVideoTimeRatio` (0–100%).
 * Always renders left-to-right (`dir="ltr"`) even inside RTL Arabic workspaces.
 */
export const RetentionCurveChart: React.FC<RetentionCurveChartProps> = ({
  title,
  points,
  watchRatioLabel,
  relativeLabel,
  elapsedAxisLabel,
  emptyLabel,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 760;
  const height = 260;
  const padTop = 20;
  const padRight = 24;
  const padBottom = 38;
  const padLeft = 52;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { hasWatchData, hasRelativeData, maxY, yTicks } = useMemo(() => {
    const watchVals = points
      .map((p) => p.audienceWatchPct)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const relVals = points
      .map((p) =>
        p.relativeRetentionPerformance !== null ? p.relativeRetentionPerformance * 100 : null,
      )
      .filter((v): v is number => v !== null && Number.isFinite(v));

    if (watchVals.length === 0 && relVals.length === 0) {
      return { hasWatchData: false, hasRelativeData: false, maxY: 100, yTicks: [0, 50, 100] };
    }

    const observedMax = Math.max(100, ...watchVals, ...relVals);
    const roundedMax = observedMax <= 100 ? 100 : Math.ceil(observedMax / 20) * 20;
    const ticks =
      roundedMax === 100
        ? [0, 25, 50, 75, 100]
        : [0, Math.round(roundedMax * 0.25), Math.round(roundedMax * 0.5), Math.round(roundedMax * 0.75), roundedMax];

    return {
      hasWatchData: watchVals.length > 0,
      hasRelativeData: relVals.length > 0,
      maxY: roundedMax,
      yTicks: ticks,
    };
  }, [points]);

  const xForRatio = (ratio: number) => padLeft + Math.max(0, Math.min(1, ratio)) * plotW;
  const yForPct = (pct: number) =>
    padTop + plotH - (Math.max(0, Math.min(pct, maxY)) / maxY) * plotH;

  const { watchLine, watchArea, relativeLine } = useMemo(() => {
    const wSegs: string[] = [];
    let firstX: number | null = null;
    let lastX: number | null = null;

    const rSegs: string[] = [];

    for (const pt of points) {
      const x = xForRatio(pt.elapsedVideoTimeRatio);
      if (pt.audienceWatchPct !== null) {
        const y = yForPct(pt.audienceWatchPct);
        if (firstX === null) firstX = x;
        lastX = x;
        wSegs.push(`${wSegs.length === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
      }
      if (pt.relativeRetentionPerformance !== null) {
        const ry = yForPct(pt.relativeRetentionPerformance * 100);
        rSegs.push(`${rSegs.length === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${ry.toFixed(1)}`);
      }
    }

    const baseLineY = (padTop + plotH).toFixed(1);
    const wLine = wSegs.join(' ');
    const wArea =
      wLine && firstX !== null && lastX !== null
        ? `${wLine} L ${lastX.toFixed(1)} ${baseLineY} L ${firstX.toFixed(1)} ${baseLineY} Z`
        : '';

    return {
      watchLine: wLine,
      watchArea: wArea,
      relativeLine: rSegs.join(' '),
    };
  }, [points, maxY]);

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;
  const xTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
          {hasWatchData && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#2563EB] inline-block" />
              <span>{watchRatioLabel}</span>
            </span>
          )}
          {hasRelativeData && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#10B981] border-t border-dashed border-[#10B981] inline-block" />
              <span>{relativeLabel}</span>
            </span>
          )}
          {hovered && (
            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded">
              {hovered.elapsedPercent.toFixed(0)}%
              {hovered.estimatedElapsedSec !== null
                ? ` (${formatSeconds(hovered.estimatedElapsedSec)})`
                : ''}
              {' · '}
              {hovered.audienceWatchPct !== null ? `${hovered.audienceWatchPct.toFixed(1)}%` : '—'}
              {hovered.relativeRetentionPerformance !== null
                ? ` · Rel ${(hovered.relativeRetentionPerformance * 100).toFixed(0)}%`
                : ''}
            </span>
          )}
        </div>
      </div>

      {!hasWatchData && !hasRelativeData ? (
        <div className="h-[220px] flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
          {emptyLabel}
        </div>
      ) : (
        <div className="w-full overflow-hidden" dir="ltr">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto block select-none"
            role="img"
            aria-label={title}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {/* Y-axis gridlines */}
            {yTicks.map((tick) => {
              const y = yForPct(tick);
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
                    {tick}%
                  </text>
                </g>
              );
            })}

            {/* Area & line for audienceWatchRatio */}
            {watchArea && <path d={watchArea} fill="#2563EB" fillOpacity={0.12} />}
            {watchLine && (
              <path
                d={watchLine}
                fill="none"
                stroke="#2563EB"
                strokeWidth={2.4}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}

            {/* Dashed line for relativeRetentionPerformance */}
            {relativeLine && (
              <path
                d={relativeLine}
                fill="none"
                stroke="#10B981"
                strokeWidth={1.8}
                strokeDasharray="5 4"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}

            {/* Hovered crosshair */}
            {hovered && (
              <g>
                <line
                  x1={xForRatio(hovered.elapsedVideoTimeRatio)}
                  x2={xForRatio(hovered.elapsedVideoTimeRatio)}
                  y1={padTop}
                  y2={padTop + plotH}
                  className="stroke-slate-400 dark:stroke-slate-500"
                  strokeWidth={1}
                  strokeDasharray="2 2"
                />
                {hovered.audienceWatchPct !== null && (
                  <circle
                    cx={xForRatio(hovered.elapsedVideoTimeRatio)}
                    cy={yForPct(hovered.audienceWatchPct)}
                    r={4.5}
                    fill="#2563EB"
                  />
                )}
                {hovered.relativeRetentionPerformance !== null && (
                  <circle
                    cx={xForRatio(hovered.elapsedVideoTimeRatio)}
                    cy={yForPct(hovered.relativeRetentionPerformance * 100)}
                    r={3.5}
                    fill="#10B981"
                  />
                )}
              </g>
            )}

            {/* Interactive hit bands */}
            {points.map((pt, idx) => {
              const x = xForRatio(pt.elapsedVideoTimeRatio);
              const sliceW = Math.max(4, plotW / Math.max(points.length, 1));
              return (
                <rect
                  key={`${pt.elapsedVideoTimeRatio}-${idx}`}
                  x={Math.max(padLeft, x - sliceW / 2)}
                  y={padTop}
                  width={sliceW}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoveredIdx(idx)}
                />
              );
            })}

            {/* X-axis percentage ticks */}
            {xTicks.map((ratio) => (
              <text
                key={ratio}
                x={xForRatio(ratio)}
                y={height - 16}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
              >
                {Math.round(ratio * 100)}%
              </text>
            ))}

            <text
              x={padLeft + plotW / 2}
              y={height - 2}
              textAnchor="middle"
              className="fill-slate-400 dark:fill-slate-500 text-[10px]"
            >
              {elapsedAxisLabel}
            </text>
          </svg>
        </div>
      )}
    </section>
  );
};
