import { useQuery } from '@tanstack/react-query';
import { Loader2, Info, Lightbulb } from 'lucide-react';
import { reputationService, type Level } from '@/services/reputation.service';

const LEVEL_STYLE: Record<Level, string> = {
  Top: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  Established: 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300',
  Growing: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  Starting: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
};

export default function Reputation() {
  const { data, isLoading, isError } = useQuery({ queryKey: ['reputation', 'me'], queryFn: reputationService.me });
  return (
    <div className="max-w-2xl mx-auto p-4 space-y-4">
      <div>
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">Your reputation</h1>
        <p className="text-sm text-gray-500">Five scores worked out from what you actually do on Nexus.</p>
      </div>
      {isLoading && <div className="flex justify-center py-10"><Loader2 className="animate-spin text-sky-500" /></div>}
      {isError && <p className="text-sm text-red-600">Could not load your reputation. Please try again.</p>}
      {data && (<>
        <div className="space-y-3">
          {data.scores.map((s) => (
            <div key={s.label} className="rounded-xl border border-gray-200 dark:border-gray-800 p-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-gray-900 dark:text-white">{s.label}</span>
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${LEVEL_STYLE[s.level]}`}>{s.level} · {s.score}</span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden" role="progressbar" aria-valuenow={s.score} aria-valuemin={0} aria-valuemax={100} aria-label={`${s.label} score`}>
                <div className="h-full bg-sky-500" style={{ width: `${s.score}%` }} />
              </div>
              <p className="mt-2 text-xs text-gray-500">{s.what}</p>
            </div>
          ))}
        </div>
        {data.tips.length > 0 && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-900/10 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300"><Lightbulb size={16} /> How to improve</p>
            <ul className="mt-2 space-y-1.5 text-sm text-gray-700 dark:text-gray-300">
              {data.tips.map((t, i) => <li key={i}><span className="font-medium">{t.score}:</span> {t.tip}</li>)}
            </ul>
          </div>
        )}
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white"><Info size={16} /> What your scores affect</p>
          <ul className="mt-2 list-disc pl-5 space-y-1 text-sm text-gray-600 dark:text-gray-400">
            {data.effects.map((e, i) => <li key={i}>{e}</li>)}
          </ul>
          <p className="mt-3 text-xs text-gray-500">{data.fairness} Other people see only a level (Starting, Growing, Established or Top), never your numbers.</p>
        </div>
      </>)}
    </div>
  );
}
