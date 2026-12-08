import { useEffect, useRef, useState } from 'react';

interface Pt { day: string; new_users: number; active_users: number; posts: number }

/** Area chart with a touch- and mouse-friendly tooltip. Plain SVG, no library. */
export default function AreaChart({ data }: { data: Pt[] }) {
  const [W, setW] = useState(700);
  const H = W < 480 ? 210 : 260, P = { l: 30, r: 10, t: 12, b: 26 };
  const [hover, setHover] = useState<number | null>(null);
  const [show, setShow] = useState({ active: true, new: true });
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const set = () => setW(Math.max(280, Math.round(el.clientWidth)));
    set();
    const ro = new ResizeObserver(set); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const vals = data.flatMap((d) => [show.active ? d.active_users : 0, show.new ? d.new_users : 0]);
  const max = Math.max(2, ...vals);
  const x = (i: number) => P.l + (data.length <= 1 ? 0 : (i * (W - P.l - P.r)) / (data.length - 1));
  const y = (v: number) => P.t + (1 - v / max) * (H - P.t - P.b);
  const line = (k: 'active_users' | 'new_users') => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join(' ');
  const area = (k: 'active_users' | 'new_users') => `${line(k)} L${x(data.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;
  const ticks = Array.from(new Set([0, Math.round(max / 2), max]));
  const every = Math.max(1, Math.ceil(data.length / Math.max(3, Math.floor((W - 40) / 80))));
  const fmtDay = (s: string) => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

  const move = (e: React.PointerEvent) => {
    const r = box.current?.getBoundingClientRect(); if (!r || !data.length) return;
    const rel = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((rel - P.l) / (W - P.l - P.r)) * (data.length - 1));
    setHover(Math.min(data.length - 1, Math.max(0, i)));
  };
  const h = hover != null ? data[hover] : null;

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-2">
        {([['active', 'Active users', '#1d9bf0'], ['new', 'New signups', '#a855f7']] as const).map(([k, label, c]) => (
          <button key={k} onClick={() => setShow((s) => ({ ...s, [k]: !s[k] }))} aria-pressed={show[k]}
            className={`text-sm px-3 py-1 rounded-full border transition-colors ${show[k]
              ? 'border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white'
              : 'border-gray-200 dark:border-gray-800 text-gray-400 line-through'}`}>
            <span className="inline-block w-2.5 h-2.5 rounded-full mr-2 align-middle" style={{ background: c }} />{label}
          </button>
        ))}
      </div>
      <div ref={box} className="relative touch-pan-y" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-full" role="img" aria-label="Daily active users and new signups">
          <defs>
            <linearGradient id="gA" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#1d9bf0" stopOpacity=".35" /><stop offset="100%" stopColor="#1d9bf0" stopOpacity="0" /></linearGradient>
            <linearGradient id="gN" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#a855f7" stopOpacity=".3" /><stop offset="100%" stopColor="#a855f7" stopOpacity="0" /></linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} className="stroke-gray-200 dark:stroke-gray-800" />
              <text x={P.l - 6} y={y(t) + 4} textAnchor="end" fontSize="12" className="fill-gray-500 dark:fill-gray-400">{t}</text>
            </g>
          ))}
          {data.map((d, i) => (i % every === 0 ? (
            <text key={d.day} x={x(i)} y={H - 6} textAnchor="middle" fontSize="12" className="fill-gray-500 dark:fill-gray-400">{fmtDay(d.day)}</text>
          ) : null))}
          {show.new && <><path d={area('new_users')} fill="url(#gN)" /><path d={line('new_users')} fill="none" stroke="#a855f7" strokeWidth="2.5" strokeLinejoin="round" /></>}
          {show.active && <><path d={area('active_users')} fill="url(#gA)" /><path d={line('active_users')} fill="none" stroke="#1d9bf0" strokeWidth="2.5" strokeLinejoin="round" /></>}
          {hover != null && h && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} className="stroke-gray-400" strokeDasharray="3 3" />
              {show.active && <circle cx={x(hover)} cy={y(h.active_users)} r="5" fill="#1d9bf0" className="stroke-white dark:stroke-gray-900" strokeWidth="2" />}
              {show.new && <circle cx={x(hover)} cy={y(h.new_users)} r="5" fill="#a855f7" className="stroke-white dark:stroke-gray-900" strokeWidth="2" />}
            </g>
          )}
        </svg>
        {hover != null && h && (
          <div className="pointer-events-none absolute top-2 z-10 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-lg px-3 py-2 text-sm"
               style={{ left: `${Math.min(70, Math.max(2, (x(hover) / W) * 100 - 10))}%` }}>
            <p className="font-semibold text-gray-900 dark:text-white">{fmtDay(h.day)}</p>
            <p className="text-gray-700 dark:text-gray-300">Active: <b>{h.active_users}</b></p>
            <p className="text-gray-700 dark:text-gray-300">New: <b>{h.new_users}</b></p>
            <p className="text-gray-700 dark:text-gray-300">Posts: <b>{h.posts}</b></p>
          </div>
        )}
      </div>
    </div>
  );
}
