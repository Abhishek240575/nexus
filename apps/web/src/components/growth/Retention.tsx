import type { GrowthSummary, Ret } from '@/services/growth.service';

function Ring({ label, r }: { label: string; r: Ret }) {
  const R = 30, C = 2 * Math.PI * R, p = r.pct ?? 0;
  return (
    <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 sm:p-4 flex flex-col sm:flex-row items-center text-center sm:text-left gap-2 sm:gap-4 shadow-sm">
      <svg viewBox="0 0 80 80" className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 -rotate-90" aria-hidden="true">
        <circle cx="40" cy="40" r={R} fill="none" strokeWidth="9" className="stroke-gray-200 dark:stroke-gray-800" />
        {r.pct != null && <circle cx="40" cy="40" r={R} fill="none" strokeWidth="9" strokeLinecap="round" stroke="#1d9bf0"
          strokeDasharray={`${(p / 100) * C} ${C}`} />}
      </svg>
      <div>
        <p className="text-sm text-gray-600 dark:text-gray-400">{label}</p>
        <p className="text-2xl sm:text-3xl font-bold tabular-nums text-gray-900 dark:text-white">{r.pct == null ? '—' : `${r.pct}%`}</p>
        <p className="text-xs text-gray-500 dark:text-gray-400">{r.eligible > 0 ? `${r.retained} of ${r.eligible}` : 'Too early'}</p>
      </div>
    </div>
  );
}

function Cell({ r }: { r: Ret }) {
  if (r.pct == null) return <td className="px-2 sm:px-3 py-2.5 text-center text-gray-400">—</td>;
  const a = Math.min(0.9, 0.1 + r.pct / 110);
  return (
    <td className="px-1 sm:px-2 py-1.5" title={`${r.retained} of ${r.eligible} users`}>
      <div className="rounded-lg py-1.5 text-center" style={{ background: `rgba(29,155,240,${a})` }}>
        <span className={`font-bold tabular-nums ${a > 0.5 ? 'text-white' : 'text-gray-900 dark:text-white'}`}>{r.pct}%</span>
        <span className={`block text-[11px] ${a > 0.5 ? 'text-white/90' : 'text-gray-700 dark:text-gray-200'}`}>{r.retained}/{r.eligible}</span>
      </div>
    </td>
  );
}

export default function Retention({ data }: { data: GrowthSummary['retention'] }) {
  const wk = (s: string) => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Ring label="Next day (D1)" r={data.overall.d1} />
        <Ring label="After 7 days (D7)" r={data.overall.d7} />
        <Ring label="After 30 days (D30)" r={data.overall.d30} />
      </div>
      <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
        <h3 className="font-bold text-lg text-gray-900 dark:text-white">By signup week</h3>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">Each row is people who signed up that week. A dash means it is too early to measure.</p>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
              <th className="px-2 py-2 text-left font-semibold">Week of</th><th className="px-2 py-2 font-semibold">Users</th>
              <th className="px-2 py-2 font-semibold">D1</th><th className="px-2 py-2 font-semibold">D7</th><th className="px-2 py-2 font-semibold">D30</th>
            </tr>
          </thead>
          <tbody>
            {data.cohorts.length === 0 && <tr><td colSpan={5} className="px-2 py-4 text-gray-600 dark:text-gray-400">No signups in this period.</td></tr>}
            {data.cohorts.map((c) => (
              <tr key={c.week_start} className="border-t border-gray-100 dark:border-gray-800">
                <td className="px-2 py-2 whitespace-nowrap text-gray-900 dark:text-white">{wk(c.week_start)}</td>
                <td className="px-2 py-2 text-center tabular-nums text-gray-900 dark:text-white">{c.size}</td>
                <Cell r={c.d1} /><Cell r={c.d7} /><Cell r={c.d30} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
