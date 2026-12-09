// Graphiques (Recharts) : courbe de capital, performance, drawdown, répartitions.
import { useMemo } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { useReducedMotion } from 'framer-motion';
import { useApp } from '../lib/store';
import { fmtDate, fmtDateAxe, fmtMoney, fmtMoneyCompact, fmtPct } from '../lib/format';

export function useChartColors() {
  const { prefs } = useApp();
  return useMemo(
    () =>
      prefs.theme === 'clair'
        ? { line: '#6246e4', pos: '#159144', neg: '#d4213e', grid: 'rgba(60,72,110,0.14)', axis: '#5a6480', tip: '#ffffff', tipBorder: '#c4cde4', text: '#11182d' }
        : { line: '#8a6dff', pos: '#22c55e', neg: '#f84b69', grid: 'rgba(150,162,194,0.12)', axis: '#96a2c2', tip: '#0f152c', tipBorder: '#3a466e', text: '#e7ebf6' },
    [prefs.theme],
  );
}

function TipBox({ title, lines }: { title: string; lines: { label: string; value: string; color?: string }[] }) {
  const c = useChartColors();
  return (
    <div className="rounded-lg border px-3 py-2 text-xs shadow-xl" style={{ background: c.tip, borderColor: c.tipBorder, color: c.text }}>
      <div className="mb-1 font-medium">{title}</div>
      {lines.map((l) => (
        <div key={l.label} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 opacity-75">
            {l.color && <span className="h-2 w-2 rounded-full" style={{ background: l.color }} />}
            {l.label}
          </span>
          <span className="chiffres font-semibold">{l.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Bornes et graduations « rondes » pour un axe vertical. */
export function niceAxis(values: number[], minSpan: number, opts: { includeZero?: boolean; maxZero?: boolean } = {}) {
  let lo = values.length ? Math.min(...values) : 0;
  let hi = values.length ? Math.max(...values) : 0;
  if (opts.includeZero) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  if (opts.maxZero) hi = 0;
  const span = Math.max(hi - lo, minSpan);
  const raw = span / 4;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / pow;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
  let a = Math.floor(lo / step) * step;
  let b = Math.ceil(hi / step) * step;
  if (a === b) {
    a -= step;
    if (!opts.maxZero) b += step;
  }
  const ticks: number[] = [];
  for (let v = a; v <= b + step / 2; v += step) ticks.push(+v.toFixed(10));
  return { domain: [a, b] as [number, number], ticks };
}

const axisProps = (color: string) => ({
  tick: { fill: color, fontSize: 11 },
  tickLine: false,
  axisLine: false,
});

export interface CurvePoint {
  date: string;
  balanceCents: number;
  perf: number;
  drawdown: number;
}

/** Courbe de capital (solde en fin de journée). */
export function EquityChart({ points, currency }: { points: CurvePoint[]; currency: string }) {
  const c = useChartColors();
  const { prefs } = useApp();
  const reduce = useReducedMotion();
  const masked = prefs.maskAmounts;
  const axis = useMemo(() => niceAxis(points.map((p) => p.balanceCents), 2000), [points]);
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="gEquity" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c.line} stopOpacity={0.35} />
            <stop offset="100%" stopColor={c.line} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="date" tickFormatter={fmtDateAxe} minTickGap={40} {...axisProps(c.axis)} />
        <YAxis
          width={64}
          domain={axis.domain}
          ticks={axis.ticks} tickFormatter={(v) => fmtMoneyCompact(v, currency, masked)} {...axisProps(c.axis)} />
        <Tooltip
          cursor={{ stroke: c.axis, strokeDasharray: '3 3' }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TipBox title={fmtDate(String(payload[0].payload.date))} lines={[{ label: 'Solde', value: fmtMoney(Number(payload[0].value), currency, { masked }), color: c.line }]} />
            ) : null
          }
        />
        <Area type="monotone" dataKey="balanceCents" stroke={c.line} strokeWidth={2} fill="url(#gEquity)" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: c.tip }} isAnimationActive={!reduce} animationDuration={400} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Performance cumulée (TWR) depuis le début de la période. */
export function PerfChart({ points }: { points: CurvePoint[] }) {
  const c = useChartColors();
  const reduce = useReducedMotion();
  const last = points.length ? points[points.length - 1].perf : 0;
  const color = last >= 0 ? c.pos : c.neg;
  const axis = useMemo(() => niceAxis(points.map((p) => p.perf), 0.01, { includeZero: true }), [points]);
  return (
    <ResponsiveContainer width="100%" height={200}>
      <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="gPerf" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.3} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="date" tickFormatter={fmtDateAxe} minTickGap={40} {...axisProps(c.axis)} />
        <YAxis width={56} domain={axis.domain} ticks={axis.ticks} tickFormatter={(v) => fmtPct(v, { decimals: axis.ticks.length > 1 && axis.ticks[1] - axis.ticks[0] < 0.01 ? 2 : 1 })} {...axisProps(c.axis)} />
        <ReferenceLine y={0} stroke={c.axis} strokeOpacity={0.5} />
        <Tooltip
          cursor={{ stroke: c.axis, strokeDasharray: '3 3' }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TipBox title={fmtDate(String(payload[0].payload.date))} lines={[{ label: 'Performance', value: fmtPct(Number(payload[0].value), { sign: true }), color }]} />
            ) : null
          }
        />
        <Area type="monotone" dataKey="perf" stroke={color} strokeWidth={2} fill="url(#gPerf)" dot={false} activeDot={{ r: 4 }} isAnimationActive={!reduce} animationDuration={400} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Drawdown (baisse depuis le plus haut de la courbe de performance). */
export function DrawdownChart({ points }: { points: CurvePoint[] }) {
  const c = useChartColors();
  const reduce = useReducedMotion();
  const axis = useMemo(() => niceAxis(points.map((p) => p.drawdown), 0.01, { maxZero: true }), [points]);
  return (
    <ResponsiveContainer width="100%" height={160}>
      <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="gDd" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c.neg} stopOpacity={0.05} />
            <stop offset="100%" stopColor={c.neg} stopOpacity={0.35} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="date" tickFormatter={fmtDateAxe} minTickGap={40} {...axisProps(c.axis)} />
        <YAxis width={56} domain={axis.domain} ticks={axis.ticks} tickFormatter={(v) => fmtPct(v, { decimals: axis.ticks.length > 1 && axis.ticks[1] - axis.ticks[0] < 0.01 ? 2 : 1 })} {...axisProps(c.axis)} />
        <Tooltip
          cursor={{ stroke: c.axis, strokeDasharray: '3 3' }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TipBox title={fmtDate(String(payload[0].payload.date))} lines={[{ label: 'Drawdown', value: fmtPct(Number(payload[0].value), { sign: true }), color: c.neg }]} />
            ) : null
          }
        />
        <Area type="monotone" dataKey="drawdown" stroke={c.neg} strokeWidth={2} fill="url(#gDd)" dot={false} activeDot={{ r: 4 }} isAnimationActive={!reduce} animationDuration={400} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export interface BarDatum {
  label: string;
  value: number; // centimes
  count: number;
}

/** Barres horizontales positives/négatives (répartitions). */
export function BreakdownBars({ rows, currency, unit }: { rows: BarDatum[]; currency: string; unit: string }) {
  const c = useChartColors();
  const { prefs } = useApp();
  const reduce = useReducedMotion();
  const masked = prefs.maskAmounts;
  const height = Math.max(120, rows.length * 30 + 30);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 0 }} barCategoryGap={6}>
        <CartesianGrid stroke={c.grid} horizontal={false} />
        <XAxis type="number" tickFormatter={(v) => fmtMoneyCompact(v, currency, masked)} {...axisProps(c.axis)} />
        <YAxis type="category" dataKey="label" width={118} {...axisProps(c.axis)} tick={{ fill: c.axis, fontSize: 11, width: 112 }} interval={0} />
        <ReferenceLine x={0} stroke={c.axis} strokeOpacity={0.6} />
        <Tooltip
          cursor={{ fill: c.grid }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const d = payload[0].payload as BarDatum;
            return (
              <TipBox
                title={d.label}
                lines={[
                  { label: 'Résultat net', value: fmtMoney(d.value, currency, { sign: true, masked }), color: d.value >= 0 ? c.pos : c.neg },
                  { label: 'Échantillon', value: `${d.count} ${unit}` },
                ]}
              />
            );
          }}
        />
        <Bar dataKey="value" radius={[4, 4, 4, 4]} maxBarSize={18} isAnimationActive={!reduce} animationDuration={400}>
          {rows.map((r) => (
            <Cell key={r.label} fill={r.value >= 0 ? c.pos : c.neg} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Histogramme des résultats mensuels (calendrier, année). */
export function MonthBars({ rows, currency }: { rows: { label: string; value: number; key: string }[]; currency: string }) {
  const c = useChartColors();
  const { prefs } = useApp();
  const reduce = useReducedMotion();
  const masked = prefs.maskAmounts;
  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="label" {...axisProps(c.axis)} interval={0} />
        <YAxis width={60} tickFormatter={(v) => fmtMoneyCompact(v, currency, masked)} {...axisProps(c.axis)} />
        <ReferenceLine y={0} stroke={c.axis} strokeOpacity={0.6} />
        <Tooltip
          cursor={{ fill: c.grid }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const d = payload[0].payload as { label: string; value: number };
            return <TipBox title={d.label} lines={[{ label: 'Résultat net', value: fmtMoney(d.value, currency, { sign: true, masked }), color: d.value >= 0 ? c.pos : c.neg }]} />;
          }}
        />
        <Bar dataKey="value" radius={[3, 3, 3, 3]} maxBarSize={28} isAnimationActive={!reduce} animationDuration={400}>
          {rows.map((r) => (
            <Cell key={r.key} fill={r.value >= 0 ? c.pos : c.neg} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
