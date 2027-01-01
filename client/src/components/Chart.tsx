import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMonth } from "../format";
import { Panel } from "./Display";

export type Series = { id: string; label: string; color: string };

export type Point = { month: string; [series: string]: string | number | null };

type Format = (value: number) => string;

const tick = { fill: "var(--soft)", fontSize: 12.5 };

function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="legend">
      {series.map(({ id, label, color }) => (
        <li key={id}>
          <i style={{ background: color }} />
          {label}
        </li>
      ))}
    </ul>
  );
}

function Readout({ point, series, format }: { point: Point; series: Series[]; format: Format }) {
  return (
    <div className="readout">
      <strong>{formatMonth(point.month)}</strong>
      <dl>
        {series.map(({ id, label, color }) => {
          const value = point[id];
          return (
            <div key={id}>
              <dt>
                <i style={{ background: color }} />
                {label}
              </dt>
              <dd>{typeof value === "number" ? format(value) : "–"}</dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export function MonthChart({
  title,
  foot,
  points,
  series,
  shape,
  chosen,
  axis,
  format,
  domain,
}: {
  title: string;
  foot?: string;
  points: Point[];
  series: Series[];
  shape: "area" | "bars" | "stack";
  chosen: string;
  axis: Format;
  format: Format;
  domain?: [number, number];
}) {
  const values = points.flatMap((point) => series.map(({ id }) => Number(point[id] ?? 0)));
  const belowZero = Math.min(...values) < 0 && Math.max(...values) <= 0;
  return (
    <Panel title={title} foot={foot}>
      {series.length > 1 && <Legend series={series} />}
      <div
        className="chart"
        role="img"
        aria-label={`${title}, by month. The table has the same figures.`}
        onMouseDown={(event) => event.preventDefault()}
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={points}
            margin={{ top: 12, right: 40, bottom: 4, left: 4 }}
            barGap={2}
            accessibilityLayer={false}
          >
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis
              dataKey="month"
              tickFormatter={formatMonth}
              tick={tick}
              tickLine={false}
              stroke="var(--light)"
              minTickGap={18}
            />
            <YAxis
              tickFormatter={axis}
              tick={tick}
              tickLine={false}
              axisLine={false}
              width={68}
              domain={domain ?? (belowZero ? ["auto", 0] : [0, "auto"])}
              allowDataOverflow={domain !== undefined}
            />
            <ReferenceLine y={0} stroke="var(--light)" />
            <ReferenceLine x={chosen} stroke="var(--amber)" strokeDasharray="3 3" />
            <Tooltip
              isAnimationActive={false}
              cursor={{ stroke: "var(--soft)", fill: "none" }}
              content={({ active, label }) => {
                const point = points.find((candidate) => candidate.month === label);
                return active && point ? (
                  <Readout point={point} series={series} format={format} />
                ) : null;
              }}
            />
            {series.map(({ id, label, color }) =>
              shape === "area" ? (
                <Area
                  key={id}
                  name={label}
                  dataKey={id}
                  type="linear"
                  stroke={color}
                  strokeWidth={2}
                  fill={color}
                  fillOpacity={0.16}
                  dot={points.length <= 24 && { r: 3, fill: color, fillOpacity: 1, stroke: "none" }}
                  isAnimationActive={false}
                />
              ) : (
                <Bar
                  key={id}
                  name={label}
                  dataKey={id}
                  stackId={shape === "stack" ? "all" : undefined}
                  fill={color}
                  stroke={shape === "stack" ? "var(--field)" : undefined}
                  maxBarSize={28}
                  isAnimationActive={false}
                />
              ),
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}
