import type { GrowthSummary } from '@/services/growth.service';

export default function Funnel({ funnel }: { funnel: GrowthSummary['funnel'] }) {
  const reg = funnel.steps[0]?.count ?? 0;
  if (reg === 0) return <p className="text-gray-600 dark:text-gray-400">No new users in this period yet.</p>;
  const mid = funnel.steps.filter((s) => ['onboarded', 'followed_enough', 'interacted'].includes(s.key));
  const weakest = [...mid].sort((a, b) => (a.pct_of_registered ?? 0) - (b.pct_of_registered ?? 0))[0]?.key;
  return (
    <ol className="space-y-4">
      {funnel.steps.map((s, i) => {
        const lost = reg - s.count;
        const isWeak = s.key === weakest && (s.pct_of_registered ?? 100) < 100;
        return (
          <li key={s.key}>
            <div className="flex items-center gap-3">
              <span className={`w-7 h-7 shrink-0 rounded-full text-sm font-bold flex items-center justify-center ${
                s.key === 'activated' ? 'bg-emerald-500 text-white' : 'bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-200'}`}>{i + 1}</span>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-base text-gray-900 dark:text-white">{s.label}</span>
                  <span className="shrink-0 tabular-nums text-gray-900 dark:text-white">
                    <b className="text-lg">{s.count}</b> <span className="text-gray-600 dark:text-gray-400 text-sm">{s.pct_of_registered ?? 0}%</span>
                  </span>
                </div>
                <div className="h-3 rounded-full bg-gray-200 dark:bg-gray-800 overflow-hidden mt-1.5" role="progressbar"
                     aria-valuenow={s.pct_of_registered ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label={s.label}>
                  <div className={`h-full rounded-full ${s.key === 'activated' ? 'bg-emerald-500' : isWeak ? 'bg-amber-500' : 'bg-brand'}`}
                       style={{ width: `${Math.max(2, s.pct_of_registered ?? 0)}%` }} />
                </div>
                {i > 0 && lost > 0 && (
                  <p className={`text-xs mt-1 ${isWeak ? 'text-amber-700 dark:text-amber-300 font-semibold' : 'text-gray-500 dark:text-gray-400'}`}>
                    {lost} of {reg} did not get here{isWeak ? ' — weakest step' : ''}
                  </p>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
