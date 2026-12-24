import { useEffect, useRef, useState, type ReactNode } from 'react';
import { diffDays } from '../../../shared/dates.ts';
import type { Period } from '../../../shared/types.ts';
import { dayFull, dayShort, mins } from '../lib/format.ts';

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const o = new ResizeObserver(([e]) => setW(Math.floor(e!.contentRect.width)));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Clean tick values: 1, 2 or 5 times a power of ten. */
function ticks(lo: number, hi: number, n = 4): number[] {
  const raw = (hi - lo || 1) / n;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; ; v += step) { out.push(Number(v.toFixed(6))); if (v >= hi) break; }
  return out;
}

function Frame({ title, chart, head, rows }: { title: string; chart: ReactNode; head: string[]; rows: ReactNode[][] }) {
  return (
    <>
      {chart}
      <details className="chart-table"><summary>Show as table</summary>
        <div className="scroll-x"><table><caption className="sr">{title}</caption><thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => (j ? <td key={j}>{c}</td> : <th key={j} scope="row">{c}</th>))}</tr>)}</tbody></table></div>
      </details>
    </>
  );
}
function Tip({ x, w, children }: { x: number; w: number; children: ReactNode }) {
  return <div className="tip" style={{ left: Math.max(78, Math.min(w - 78, x)) }}>{children}</div>;
}

const top4 = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`;

export function MinutesChart({ data, unit }: { data: Period[]; unit: 'week' | 'month' }) {
  const [ref, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const H = 190, T = 12, B = 24, L = 34;
  const max = Math.max(30, ...data.map((d) => d.workoutMinutes + d.cardioMinutes));
  const ys = ticks(0, max);
  const hi = ys.at(-1)!;
  const y = (v: number) => T + (H - T - B) * (1 - v / hi);
  const band = (w - L) / data.length;
  const bw = Math.min(24, band * 0.62);
  const every = Math.ceil(44 / Math.max(1, band));
  const cur = at == null ? null : data[at]!;
  return (
    <Frame title={`Active minutes per ${unit}`} head={[unit === 'week' ? 'Week of' : 'Month', 'Workouts', 'Workout min', 'Walk / cycle', 'Walk / cycle min']}
      rows={[...data].reverse().map((d) => [d.label, d.workouts, d.workoutMinutes, d.cardio, d.cardioMinutes])}
      chart={<>
        <div className="legend"><span><i className="s1" />Workouts</span><span><i className="s2" />Walking and cycling</span></div>
        <div className="chart" ref={ref} onPointerLeave={() => setAt(null)}>
          {w > 0 && <svg width={w} height={H} role="img" aria-label={`Active minutes per ${unit}. Latest: ${data.at(-1)!.workoutMinutes + data.at(-1)!.cardioMinutes} minutes.`}>
            {ys.map((t) => <g key={t}><line x1={L} x2={w} y1={y(t)} y2={y(t)} className="grid" /><text x={L - 8} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
            {data.map((d, i) => {
              const x = L + band * i + (band - bw) / 2;
              const a = d.workoutMinutes, b = d.cardioMinutes;
              const ya = y(a), yb = y(a + b);
              const gap = a > 0 && b > 0 ? 2 : 0;
              const ha = y(0) - ya, hb = ya - gap - yb;
              return (
                <g key={d.start} opacity={at == null || at === i ? 1 : 0.45}>
                  {a > 0 && <path className="s1" d={b > 0 ? `M${x} ${ya}h${bw}v${ha}h${-bw}Z` : top4(x, ya, bw, ha, Math.min(4, ha))} />}
                  {b > 0 && hb > 0 && <path className="s2" d={top4(x, yb, bw, hb, Math.min(4, hb))} />}
                  {(data.length - 1 - i) % every === 0 && <text x={i === data.length - 1 && band < 44 ? w - 1 : x + bw / 2} y={H - 6} textAnchor={i === data.length - 1 && band < 44 ? 'end' : 'middle'}>{d.label}</text>}
                  <rect x={L + band * i} y={0} width={band} height={H} fill="transparent" onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)} />
                </g>
              );
            })}
          </svg>}
          {cur && <Tip x={L + band * (at! + 0.5)} w={w}><b>{unit === 'week' ? `Week of ${cur.label}` : cur.label}</b><span><i className="s1" />{mins(cur.workoutMinutes)} · {cur.workouts} workouts</span><span><i className="s2" />{mins(cur.cardioMinutes)} · {cur.cardio} walks / rides</span></Tip>}
        </div>
      </>} />
  );
}

export interface Point { date: string; value: number; note?: string; sample?: boolean }
export function LineChart({ points, unit, label, goal }: { points: Point[]; unit: string; label: string; goal?: { value: number; label: string } }) {
  const [ref, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const H = 190, T = 16, B = 24, L = 40, R = 14;
  const vals = [...points.map((p) => p.value), ...(goal ? [goal.value] : [])];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.15, hi * 0.03, 1);
  lo = Math.max(0, lo - pad); hi += pad;
  const ys = ticks(lo, hi);
  lo = ys[0]!; hi = ys.at(-1)!;
  const span = Math.max(1, diffDays(points.at(-1)!.date, points[0]!.date));
  const x = (d: string) => (points.length === 1 ? (L + w - R) / 2 : L + 6 + ((w - L - R - 6) * diffDays(d, points[0]!.date)) / span);
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const last = points.at(-1)!;
  const cur = at == null ? null : points[at]!;
  const show = (v: number) => `${Number(v.toFixed(1))} ${unit}`;
  const move = (px: number) => setAt(points.reduce((b, p, i) => (Math.abs(x(p.date) - px) < Math.abs(x(points[b]!.date) - px) ? i : b), 0));
  return (
    <Frame title={label} head={['Date', label, '']} rows={[...points].reverse().map((p) => [dayFull(p.date), show(p.value), [p.note, p.sample && 'Sample'].filter(Boolean).join(' · ')])}
      chart={
        <div className="chart" ref={ref} onPointerLeave={() => setAt(null)} onPointerMove={(e) => move(e.clientX - e.currentTarget.getBoundingClientRect().left)} onPointerDown={(e) => move(e.clientX - e.currentTarget.getBoundingClientRect().left)}>
          {w > 0 && <svg width={w} height={H} role="img" aria-label={`${label}, latest ${show(last.value)}`}>
            {ys.map((t) => <g key={t}><line x1={L} x2={w} y1={y(t)} y2={y(t)} className="grid" /><text x={L - 8} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
            {goal && <g><line x1={L} x2={w} y1={y(goal.value)} y2={y(goal.value)} className="ref" /><text x={w - 2} y={y(goal.value) - 6} textAnchor="end" className="strong">{goal.label}</text></g>}
            {cur && <line x1={x(cur.date)} x2={x(cur.date)} y1={T} y2={H - B} className="cross" />}
            {points.length > 1 && <path d={points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)} ${y(p.value)}`).join('')} className="line" />}
            {points.length <= 16 && points.map((p) => <circle key={p.date + p.value} cx={x(p.date)} cy={y(p.value)} r="4" className="dot" />)}
            <circle cx={x((cur ?? last).date)} cy={y((cur ?? last).value)} r="5.5" className="dot" />
            {!cur && <text x={Math.min(x(last.date), w - 4)} y={y(last.value) - 12} textAnchor={points.length > 1 ? 'end' : 'middle'} className="strong">{show(last.value)}</text>}
            <text x={L} y={H - 6}>{dayShort(points[0]!.date)}</text>
            {points.length > 1 && <text x={w - 2} y={H - 6} textAnchor="end">{dayShort(last.date)}</text>}
          </svg>}
          {cur && <Tip x={x(cur.date)} w={w}><b>{show(cur.value)}</b><span>{dayFull(cur.date)}</span>{cur.note && <span>{cur.note}</span>}{cur.sample && <span>Sample data</span>}</Tip>}
        </div>} />
  );
}

export function Ring({ value, max, label, sub }: { value: number; max: number; label: string; sub: string }) {
  const c = 2 * Math.PI * 42;
  const k = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="ring" role="img" aria-label={`${label} ${sub}`}>
      <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" className="track" />{k > 0 && <circle cx="50" cy="50" r="42" className="fill" strokeDasharray={`${c * k} ${c}`} />}</svg>
      <div><strong>{label}</strong><span>{sub}</span></div>
    </div>
  );
}
