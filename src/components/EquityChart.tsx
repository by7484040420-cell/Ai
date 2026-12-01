import { useState } from 'react';
import type { EquityPoint } from '../types/trading.ts';

interface EquityChartProps {
  points: EquityPoint[];
  startingCapital: number;
  targetAmount: number;
}

export function EquityChart({ points, startingCapital, targetAmount }: EquityChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const width = 760;
  const height = 250;
  const padLeft = 56;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 34;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allValues = [
    startingCapital,
    targetAmount,
    ...points.map((p) => p.equity),
  ];
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const span = Math.max(2, rawMax - rawMin);
  const yMin = rawMin - span * 0.15;
  const yMax = rawMax + span * 0.15;
  const yRange = Math.max(0.5, yMax - yMin);

  const getX = (index: number) => {
    if (points.length <= 1) return padLeft;
    return padLeft + (index / (points.length - 1)) * plotW;
  };

  const getY = (val: number) => {
    return padTop + plotH - ((val - yMin) / yRange) * plotH;
  };

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p.equity).toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 0
      ? `${linePath} L ${getX(points.length - 1).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${getX(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const baselineY = getY(startingCapital);
  const targetY = getY(targetAmount);
  const latestEquity = points[points.length - 1]?.equity ?? startingCapital;
  const isPositive = latestEquity >= startingCapital;

  const activePoint = hoverIndex !== null ? points[hoverIndex] : points[points.length - 1];
  const activeX = hoverIndex !== null ? getX(hoverIndex) : getX(points.length - 1);
  const activeY = activePoint ? getY(activePoint.equity) : baselineY;

  const yTicks = [yMin, yMin + yRange * 0.5, yMax];

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-baseline justify-between gap-4 mb-3">
        <div className="flex items-baseline gap-3">
          <span className="text-2xl font-semibold tracking-tight text-slate-900 font-mono-tabular">
            ₹{latestEquity.toFixed(2)}
          </span>
          <span
            className={`text-sm font-medium font-mono-tabular ${
              isPositive ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {isPositive ? '+' : ''}
            ₹{(latestEquity - startingCapital).toFixed(2)} (
            {isPositive ? '+' : ''}
            {(((latestEquity - startingCapital) / startingCapital) * 100).toFixed(2)}%)
          </span>
        </div>
        {activePoint && (
          <div className="text-xs text-slate-500 font-mono-tabular">
            {activePoint.timeLabel} · Baseline ₹{startingCapital.toFixed(2)} · Target ₹
            {targetAmount.toFixed(2)}
          </div>
        )}
      </div>

      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto select-none"
          role="img"
          aria-label="Intraday portfolio equity curve"
          onMouseLeave={() => setHoverIndex(null)}
        >
          <defs>
            <linearGradient id="equityFill" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={isPositive ? '#16a34a' : '#dc2626'}
                stopOpacity="0.16"
              />
              <stop
                offset="100%"
                stopColor={isPositive ? '#16a34a' : '#dc2626'}
                stopOpacity="0.0"
              />
            </linearGradient>
          </defs>

          {yTicks.map((tick, idx) => {
            const y = getY(tick);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px]"
                  style={{ fontFamily: 'JetBrains Mono, monospace' }}
                >
                  ₹{tick.toFixed(1)}
                </text>
              </g>
            );
          })}

          <line
            x1={padLeft}
            y1={baselineY}
            x2={width - padRight}
            y2={baselineY}
            stroke="#94a3b8"
            strokeWidth="1"
            strokeDasharray="4 4"
          />

          <line
            x1={padLeft}
            y1={targetY}
            x2={width - padRight}
            y2={targetY}
            stroke="#0f766e"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <text
            x={width - padRight - 4}
            y={Math.max(padTop + 10, targetY - 5)}
            textAnchor="end"
            className="fill-teal-700 text-[10px]"
            style={{ fontFamily: 'JetBrains Mono, monospace' }}
          >
            Target ₹{targetAmount.toFixed(0)}
          </text>

          {points.length > 1 && (
            <>
              <path d={areaPath} fill="url(#equityFill)" />
              <path
                d={linePath}
                fill="none"
                stroke={isPositive ? '#16a34a' : '#dc2626'}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {activePoint && points.length > 0 && (
            <g>
              <line
                x1={activeX}
                y1={padTop}
                x2={activeX}
                y2={padTop + plotH}
                stroke="#cbd5e1"
                strokeWidth="1"
              />
              <circle
                cx={activeX}
                cy={activeY}
                r="4"
                fill={isPositive ? '#16a34a' : '#dc2626'}
                stroke="#ffffff"
                strokeWidth="2"
              />
            </g>
          )}

          {points.map((p, idx) => {
            const sliceW = points.length > 1 ? plotW / (points.length - 1) : plotW;
            return (
              <rect
                key={`${p.timeLabel}-${idx}`}
                x={getX(idx) - sliceW / 2}
                y={padTop}
                width={Math.max(8, sliceW)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIndex(idx)}
              />
            );
          })}

          {points.length > 0 && (
            <>
              <text
                x={padLeft}
                y={height - 10}
                textAnchor="start"
                className="fill-slate-400 text-[10px]"
                style={{ fontFamily: 'JetBrains Mono, monospace' }}
              >
                {points[0].timeLabel}
              </text>
              {points.length > 2 && (
                <text
                  x={padLeft + plotW / 2}
                  y={height - 10}
                  textAnchor="middle"
                  className="fill-slate-400 text-[10px]"
                  style={{ fontFamily: 'JetBrains Mono, monospace' }}
                >
                  {points[Math.floor(points.length / 2)].timeLabel}
                </text>
              )}
              <text
                x={width - padRight}
                y={height - 10}
                textAnchor="end"
                className="fill-slate-400 text-[10px]"
                style={{ fontFamily: 'JetBrains Mono, monospace' }}
              >
                {points[points.length - 1].timeLabel}
              </text>
            </>
          )}
        </svg>
      </div>
    </div>
  );
}
