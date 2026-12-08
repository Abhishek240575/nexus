import { ReactNode } from 'react';

export default function StatTile({ label, value, sub, delta, spark }: {
  label: string; value: string; sub?: string; delta?: number | null; spark?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-gray-600 dark:text-gray-400 leading-tight">{label}</p>
        {delta != null && (
          <span className={`shrink-0 text-xs font-semibold rounded-full px-2 py-0.5 ${
            delta >= 0 ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                       : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'}`}>
            {delta >= 0 ? '▲' : '▼'} {Math.abs(delta)}%
          </span>
        )}
      </div>
      <div className="flex items-end justify-between gap-2 mt-2">
        <p className="text-3xl font-bold tabular-nums text-gray-900 dark:text-white">{value}</p>
        {spark}
      </div>
      {sub && <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{sub}</p>}
    </div>
  );
}
