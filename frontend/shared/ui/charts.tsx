"use client";

import { compactPeso, num, percent, plainNumber } from "@/shared/lib/format";
import { cn } from "@/shared/lib/cn";

export const CHART_COLORS = [
  "#15803d",
  "#f59e0b",
  "#64748b",
  "#2563eb",
  "#7c3aed",
  "#dc2626",
  "#0d9488",
  "#d97706",
  "#9333ea",
  "#0891b2",
];

export interface ChartDatum {
  label: string;
  value: number;
  color?: string;
}

export function DonutChart({
  data,
  size = 176,
  thickness = 20,
  centerLabel,
  centerValue,
  className,
}: {
  data: ChartDatum[];
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerValue?: string;
  className?: string;
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className={cn("flex flex-col items-center gap-5 sm:flex-row sm:items-center", className)}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#f5f5f4"
            strokeWidth={thickness}
          />
          {total > 0
            ? data.map((item, index) => {
                const length = (item.value / total) * circumference;
                const dashOffset = -offset;
                offset += length;
                return (
                  <circle
                    key={`${item.label}-${index}`}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={item.color ?? CHART_COLORS[index % CHART_COLORS.length]}
                    strokeWidth={thickness}
                    strokeDasharray={`${length} ${circumference - length}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                  />
                );
              })
            : null}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xl font-bold tracking-tight text-stone-900">
            {centerValue ?? plainNumber(total, 0)}
          </span>
          {centerLabel ? (
            <span className="mt-0.5 max-w-[90px] text-[10px] font-semibold uppercase tracking-wider text-stone-400">
              {centerLabel}
            </span>
          ) : null}
        </div>
      </div>
      <div className="w-full space-y-2.5">
        {data.length === 0 ? (
          <p className="text-sm text-stone-500">No data yet.</p>
        ) : (
          data.map((item, index) => (
            <div key={`${item.label}-legend-${index}`} className="flex items-center gap-2 text-sm">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: item.color ?? CHART_COLORS[index % CHART_COLORS.length] }}
              />
              <span className="min-w-0 flex-1 truncate text-stone-600">{item.label}</span>
              <span className="font-semibold text-stone-900">{plainNumber(item.value, 0)}</span>
              <span className="w-10 text-right text-xs text-stone-400">
                {total > 0 ? percent((item.value / total) * 100, 0) : "0%"}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function BarChart({
  data,
  height = 180,
  formatter = compactPeso,
  className,
}: {
  data: ChartDatum[];
  height?: number;
  formatter?: (value: number) => string;
  className?: string;
}) {
  const max = Math.max(...data.map((item) => item.value), 1);
  return (
    <div className={cn("w-full", className)}>
      <div className="flex items-end gap-2 sm:gap-3" style={{ height }}>
        {data.map((item, index) => {
          const barHeight = Math.max(4, (item.value / max) * (height - 34));
          return (
            <div key={`${item.label}-${index}`} className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <span className="text-[10px] font-semibold text-stone-500 opacity-0 transition group-hover:opacity-100">
                {formatter(item.value)}
              </span>
              <div
                className="w-full max-w-12 rounded-t-lg transition-all duration-500 group-hover:opacity-90"
                style={{
                  height: barHeight,
                  backgroundColor: item.color ?? CHART_COLORS[index % CHART_COLORS.length],
                }}
                title={`${item.label}: ${formatter(item.value)}`}
              />
              <span className="w-full truncate text-center text-[10px] font-medium text-stone-500">
                {item.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function HorizontalBars({
  data,
  formatter = compactPeso,
  className,
}: {
  data: ChartDatum[];
  formatter?: (value: number) => string;
  className?: string;
}) {
  const max = Math.max(...data.map((item) => item.value), 1);
  return (
    <div className={cn("space-y-3", className)}>
      {data.length === 0 ? <p className="text-sm text-stone-500">No data yet.</p> : null}
      {data.map((item, index) => (
        <div key={`${item.label}-${index}`}>
          <div className="mb-1 flex items-center justify-between gap-3 text-xs">
            <span className="min-w-0 truncate font-medium text-stone-600">{item.label}</span>
            <span className="shrink-0 font-semibold text-stone-900">{formatter(item.value)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-stone-100">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.max(2, (item.value / max) * 100)}%`,
                backgroundColor: item.color ?? CHART_COLORS[index % CHART_COLORS.length],
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function LineChart({
  data,
  height = 220,
  color = "#15803d",
  formatter = compactPeso,
  className,
}: {
  data: ChartDatum[];
  height?: number;
  color?: string;
  formatter?: (value: number) => string;
  className?: string;
}) {
  const width = 600;
  const padding = { top: 18, right: 16, bottom: 30, left: 52 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const values = data.map((item) => item.value);
  const min = Math.min(0, ...values);
  const max = Math.max(...values, 1);
  const range = max - min || 1;

  const points = data.map((item, index) => {
    const x = padding.left + (data.length === 1 ? chartWidth / 2 : (index / (data.length - 1)) * chartWidth);
    const y = padding.top + (1 - (item.value - min) / range) * chartHeight;
    return { ...item, x, y };
  });

  const linePath = points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${padding.top + chartHeight} L ${points[0].x} ${
          padding.top + chartHeight
        } Z`
      : "";

  const gridLines = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className={cn("w-full", className)}>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Trend chart">
        {gridLines.map((ratio) => {
          const y = padding.top + ratio * chartHeight;
          const value = max - ratio * range;
          return (
            <g key={ratio}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={y}
                y2={y}
                stroke="#e7e5e4"
                strokeWidth={1}
                strokeDasharray="4 4"
              />
              <text x={padding.left - 8} y={y + 3} textAnchor="end" fontSize={9} fill="#a8a29e">
                {formatter(value)}
              </text>
            </g>
          );
        })}

        {areaPath ? <path d={areaPath} fill={color} opacity={0.1} /> : null}
        {linePath ? (
          <path d={linePath} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        ) : null}

        {points.map((point, index) => (
          <g key={`${point.label}-${index}`}>
            <circle cx={point.x} cy={point.y} r={3.5} fill="white" stroke={color} strokeWidth={2} />
            <text x={point.x} y={height - 10} textAnchor="middle" fontSize={9} fill="#78716c">
              {point.label}
            </text>
          </g>
        ))}

        {points.length === 0 ? (
          <text x={width / 2} y={height / 2} textAnchor="middle" fontSize={12} fill="#a8a29e">
            No data yet
          </text>
        ) : null}
      </svg>
    </div>
  );
}

export function MiniStatBars({ data }: { data: ChartDatum[] }) {
  const max = Math.max(...data.map((item) => item.value), 1);
  return (
    <div className="flex h-12 items-end gap-1">
      {data.map((item, index) => (
        <div
          key={`${item.label}-${index}`}
          className="flex-1 rounded-sm"
          style={{
            height: `${Math.max(6, (num(item.value) / max) * 100)}%`,
            backgroundColor: item.color ?? CHART_COLORS[index % CHART_COLORS.length],
          }}
          title={`${item.label}: ${formatterPlain(item.value)}`}
        />
      ))}
    </div>
  );
}

function formatterPlain(value: number): string {
  return plainNumber(value, 0);
}
