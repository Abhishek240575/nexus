import { useEffect, useMemo, useRef, useState } from 'react';
import { featureLabel, featureVar, fmtUsd, FEATURES } from './features';

interface Row { day: string; feature: string; cost_usd: number }

const niceMax = (v: number) => {
  if (v <= 0) return 0.01;
  const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
};
const fmtDay = (s: string) => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** Daily AI spend, stacked by feature. Plain SVG, hover/tap tooltip per day. */
export default function StackedBars({ rows }: { rows: Row[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const set = () => setW(Math.max(280, Math.round(el.clientWidth)));
    set(); const ro = new ResizeObserver(set); ro.observe(el); return () => ro.disconnect();
  }, []);

  // Features in fixed slot order so stacks never reshuffle; only features with spend in range.
  const { days, feats } = useMemo(() => {
    const spent = new Set(rows.filter((r) => r.cost_usd > 0).map((r) => r.feature));
    const feats = Object.keys(FEATURES).filter((f) => spent.has(f)).concat([...spent].filter((f) => !FEATURES[f]));
    const byDay = new Map<string, Record<string, number>>();
    for (const r of rows) { const d = byDay.get(r.day) ?? {}; d[r.feature] = (d[r.feature] ?? 0) + r.cost_usd; byDay.set(r.day, d); }
    const days = [...byDay.keys()].sort().map((day) => ({ day, v: byDay.get(day)!, total: Object.values(byDay.get(day)!).reduce((a, b) => a + b, 0) }));
    return { days, feats };
  }, [rows]);

  const H = W < 480 ? 220 : 260, P = { l: 52, r: 8, t: 10, b: 26 };
  const max = niceMax(Math.max(0, ...days.map((d) => d.total)));
  const ticks = [0, max / 2, max];
  const plotW = W - P.l - P.r, slot = plotW / Math.max(1, days.length);
  const bw = Math.max(2, Math.min(28, slot * 0.7));
  const y = (v: number) => P.t + (1 - v / max) * (H - P.t - P.b);
  const every = Math.max(1, Math.ceil(days.length / Math.max(3, Math.floor(plotW / 70))));
  const pick = (e: React.PointerEvent) => {
    const r = box.current?.getBoundingClientRect(); if (!r || !days.length) return;
    const rel = ((e.clientX - r.left) / r.width) * W - P.l;
    setHover(Math.min(days.length - 1, Math.max(0, Math.floor(rel / slot))));
  };
  const h = hover != null ? days[hover] : null;

  if (!feats.length) return <p className="text-sm text-gray-500 py-10 text-center">No AI spend recorded in this period yet.</p>;

  return (
    <div>
      {feats.length > 1 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 mb-3 text-xs text-gray-700 dark:text-gray-300" aria-label="Legend">
          {feats.map((f) => <li key={f} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: featureVar(f) }} />{featureLabel(f)}</li>)}
        </ul>
      )}
      <div ref={box} className="relative touch-pan-y" onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-full" role="img" aria-label="Daily AI spend by feature, in US dollars">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} className="stroke-gray-200 dark:stroke-gray-800" />
              <text x={P.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" className="fill-gray-500 dark:fill-gray-400">{fmtUsd(t)}</text>
            </g>
          ))}
          {days.map((d, i) => {
            const cx = P.l + slot * i + slot / 2;
            let acc = 0;
            const segs = feats.filter((f) => (d.v[f] ?? 0) > 0);
            return (
              <g key={d.day} opacity={hover == null || hover === i ? 1 : 0.45}>
                {segs.map((f, j) => {
                  const v = d.v[f]; const y0 = y(acc), y1 = y(acc + v); acc += v;
                  const top = j === segs.length - 1, hgt = Math.max(0.5, y0 - y1), r = top ? Math.min(4, bw / 2, hgt) : 0;
                  const x0 = cx - bw / 2;
                  const path = r ? `M${x0},${y0} V${y1 + r} Q${x0},${y1} ${x0 + r},${y1} H${x0 + bw - r} Q${x0 + bw},${y1} ${x0 + bw},${y1 + r} V${y0} Z`
                                 : `M${x0},${y0} V${y1} H${x0 + bw} V${y0} Z`;
                  return <path key={f} d={path} fill={featureVar(f)} stroke="var(--ai-surface)" strokeWidth={segs.length > 1 ? 1 : 0} />;
                })}
              </g>
            );
          })}
          {days.map((d, i) => (i % every === 0 ? (
            <text key={d.day} x={P.l + slot * i + slot / 2} y={H - 8} textAnchor="middle" fontSize="11" className="fill-gray-500 dark:fill-gray-400">{fmtDay(d.day)}</text>
          ) : null))}
        </svg>
        {h && (
          <div className="absolute top-1 z-10 pointer-events-none rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg px-3 py-2 text-xs min-w-[170px]"
               style={{ left: `${Math.min(70, Math.max(0, ((P.l + slot * hover! + slot / 2) / W) * 100 - 10))}%` }}>
            <p className="font-semibold text-gray-900 dark:text-white mb-1">{fmtDay(h.day)} · {fmtUsd(h.total)}</p>
            {feats.filter((f) => (h.v[f] ?? 0) > 0).reverse().map((f) => (
              <p key={f} className="flex items-center justify-between gap-3 text-gray-700 dark:text-gray-300">
                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm" style={{ background: featureVar(f) }} />{featureLabel(f)}</span>
                <span className="tabular-nums">{fmtUsd(h.v[f])}</span>
              </p>
            ))}
            {h.total === 0 && <p className="text-gray-500">No AI spend</p>}
          </div>
        )}
      </div>
    </div>
  );
}
