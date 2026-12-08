import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import StatTile from '@/components/growth/StatTile';
import StackedBars from '@/components/aicost/StackedBars';
import { FEATURES, PALETTE_CSS, featureLabel, featureVar, fmtInr, fmtNum, fmtUsd } from '@/components/aicost/features';
import { aiCostsService, AiCostSummary } from '@/services/aiCosts.service';

const RANGES = [7, 30, 90];
const card = 'rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm';
const th = 'text-left font-medium text-gray-500 dark:text-gray-400 py-2 pr-3 whitespace-nowrap';
const td = 'py-2 pr-3 tabular-nums whitespace-nowrap';

/** Cheapest current model we would move a feature to, and its price ratio. */
const PRICEY: Record<string, { per: number; name: string }> = {
  'claude-sonnet-4-6': { per: 3, name: 'Sonnet 4.6' }, 'claude-sonnet-4-5': { per: 3, name: 'Sonnet 4.5' },
  'claude-haiku-4-5': { per: 1, name: 'Haiku 4.5' }, 'claude-sonnet-5-5': { per: 2, name: 'Sonnet 5.5' }, 'claude-opus-5-5': { per: 4, name: 'Opus 5.5' },
};

function insights(d: AiCostSummary): string[] {
  const out: string[] = [];
  const total = d.totals.cost_usd;
  if (!total) return ['No AI spend recorded yet in this period.'];
  const top = d.features[0];
  out.push(`${featureLabel(top.feature)} is the biggest cost: ${fmtUsd(top.cost_usd)} of ${fmtUsd(total)} (${Math.round((top.cost_usd / total) * 100)}%).`);
  const pricey = d.models.filter((m) => PRICEY[m.model]);
  const save = pricey.reduce((s, m) => s + m.cost_usd * (1 - 0.1 / PRICEY[m.model].per), 0);
  if (save > 0 && save / total > 0.2) {
    out.push(`${pricey.map((m) => PRICEY[m.model].name).join(', ')} costs ${fmtUsd(pricey.reduce((s, m) => s + m.cost_usd, 0))} here. Moving those calls to Haiku 5.5 would save about ${fmtUsd(save)} (${Math.round((save / total) * 100)}% of spend), if quality holds.`);
  }
  const { cost_usd, projected_usd, nexus_budget_usd, nexus_budget_spent_usd, unbudgeted_usd } = d.month;
  if (nexus_budget_usd && nexus_budget_spent_usd / nexus_budget_usd >= 0.8)
    out.push(`Nexus AI has used ${Math.round((nexus_budget_spent_usd / nexus_budget_usd) * 100)}% of its ${fmtUsd(nexus_budget_usd)} monthly budget; it stops answering at 100%.`);
  if (unbudgeted_usd > 0 && cost_usd > 0)
    out.push(`${fmtUsd(unbudgeted_usd)} this month (${Math.round((unbudgeted_usd / cost_usd) * 100)}%) is outside the Nexus AI budget (moderation, translation, AI Assist…) and has no spending cap.`);
  out.push(`At this month's pace, AI will cost about ${fmtUsd(projected_usd)} (${fmtInr(projected_usd, d.inr_per_usd)}) by month end.`);
  const errs = d.features.filter((f) => f.calls >= 10 && f.errors / f.calls >= 0.05);
  if (errs.length) out.push(`High error rate: ${errs.map((f) => `${featureLabel(f.feature)} ${Math.round((f.errors / f.calls) * 100)}%`).join(', ')}.`);
  return out;
}

export default function AiCosts() {
  const [days, setDays] = useState(30);
  const { data: d, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['ai-costs', days], queryFn: () => aiCostsService.summary(days), staleTime: 60_000, retry: false,
  });
  const forbidden = (error as any)?.response?.status === 403;
  const rate = d?.inr_per_usd ?? 85;
  const delta = d && d.totals.previous_cost_usd > 0 ? Math.round(((d.totals.cost_usd - d.totals.previous_cost_usd) / d.totals.previous_cost_usd) * 100) : null;
  const budgetPct = d && d.month.nexus_budget_usd ? Math.min(100, (d.month.nexus_budget_spent_usd / d.month.nexus_budget_usd) * 100) : 0;

  return (
    <div className="ai-viz min-h-screen bg-gray-50 dark:bg-black text-gray-900 dark:text-white">
      <style>{PALETTE_CSS}</style>
      <header className="sticky top-0 z-20 bg-white/90 dark:bg-black/90 backdrop-blur border-b border-gray-200 dark:border-gray-800">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center gap-3">
          <Link to="/admin/growth" className="text-brand shrink-0 text-sm" aria-label="Back to Growth"><span aria-hidden="true">←</span><span className="hidden sm:inline"> Growth</span></Link>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg sm:text-xl font-bold leading-tight truncate">AI spending</h1>
            <p className="text-xs text-gray-500 dark:text-gray-400">Every AI call in Nexus, estimated from list prices</p>
          </div>
          <div className="rounded-full border border-gray-300 dark:border-gray-700 overflow-hidden text-sm shrink-0" role="group" aria-label="Date range">
            {RANGES.map((r) => (
              <button key={r} onClick={() => setDays(r)} aria-pressed={days === r}
                className={`px-3 py-1.5 ${days === r ? 'bg-brand text-white' : 'hover:bg-gray-100 dark:hover:bg-gray-800'}`}>{r}d</button>
            ))}
          </div>
          <button onClick={() => refetch()} disabled={isFetching} aria-label="Refresh"
            className="shrink-0 w-9 h-9 rounded-full border border-gray-300 dark:border-gray-700 flex items-center justify-center disabled:opacity-50 hover:bg-gray-100 dark:hover:bg-gray-800">
            <span className={isFetching ? 'animate-spin inline-block' : ''}>↻</span>
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-5 space-y-5">
        {isLoading && <div className="space-y-4 animate-pulse" aria-busy="true"><div className="h-28 rounded-2xl bg-gray-200 dark:bg-gray-800" /><div className="h-72 rounded-2xl bg-gray-200 dark:bg-gray-800" /></div>}
        {isError && <div className={card}><p className="text-sm">{forbidden ? 'Only Growth admins can see AI spending.' : 'Could not load AI spending. Try again.'}</p></div>}

        {d && (
          <>
            <section aria-label="Key numbers" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <StatTile label={`AI spend, last ${d.days} days`} value={fmtUsd(d.totals.cost_usd)} delta={delta}
                sub={`${fmtInr(d.totals.cost_usd, rate)} · ${delta == null ? 'no earlier period' : `vs previous ${d.days}d`}`} />
              <StatTile label="This month so far" value={fmtUsd(d.month.cost_usd)}
                sub={`Heading for ${fmtUsd(d.month.projected_usd)} (${fmtInr(d.month.projected_usd, rate)}) by month end`} />
              <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
                <p className="text-sm text-gray-600 dark:text-gray-400 leading-tight">Nexus AI monthly budget</p>
                <p className="text-3xl font-bold tabular-nums mt-2">{Math.round(budgetPct)}%</p>
                <div className="h-1.5 rounded-full bg-gray-200 dark:bg-gray-800 mt-2 overflow-hidden" role="meter" aria-valuenow={Math.round(budgetPct)} aria-valuemin={0} aria-valuemax={100} aria-label="Nexus AI budget used">
                  <div className={`h-full rounded-full ${budgetPct >= 90 ? 'bg-red-500' : budgetPct >= 70 ? 'bg-amber-500' : 'bg-brand'}`} style={{ width: `${budgetPct}%` }} />
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{fmtUsd(d.month.nexus_budget_spent_usd)} of {fmtUsd(d.month.nexus_budget_usd)} · AI stops at 100%</p>
              </div>
              <StatTile label={`AI calls, last ${d.days} days`} value={fmtNum(d.totals.calls)}
                sub={`${fmtNum(d.totals.errors)} failed · ${fmtNum(d.totals.web_searches)} web searches`} />
            </section>

            <section className={card} aria-label="What this means">
              <h2 className="font-bold mb-2">What this means</h2>
              <ul className="space-y-1.5 text-sm text-gray-700 dark:text-gray-300 list-disc pl-5">{insights(d).map((t) => <li key={t}>{t}</li>)}</ul>
            </section>

            <section className={card} aria-label="Daily spend">
              <div className="flex items-baseline justify-between gap-2 mb-3">
                <h2 className="font-bold">Daily spend by feature</h2>
                <span className="text-xs text-gray-500 dark:text-gray-400">US dollars · days in IST</span>
              </div>
              <StackedBars rows={d.daily} />
            </section>

            <section aria-label="Unit costs" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <StatTile label="Per new post checked" value={fmtUsd(d.unit_costs.per_post_checked_usd)} sub={`Moderation + language detection · ${fmtNum(d.unit_costs.posts)} posts`} />
              <StatTile label="Per Nexus AI answer" value={fmtUsd(d.unit_costs.per_ai_answer_usd)} sub={`${fmtNum(d.unit_costs.ai_answers)} answers`} />
              <StatTile label="Per translation" value={fmtUsd(d.unit_costs.per_translation_usd)} sub="Cached repeats are free" />
            </section>

            <section className={card} aria-label="By feature">
              <h2 className="font-bold mb-2">By feature</h2>
              <div className="overflow-x-auto -mx-4 px-4">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-gray-200 dark:border-gray-800">
                    <th className={th}>Feature</th><th className={th}>Cost</th><th className={th}>Share</th><th className={th}>Calls</th>
                    <th className={th}>Per call</th><th className={th}>Tokens in / out</th><th className={th}>Failed</th><th className={th}>Avg time</th>
                  </tr></thead>
                  <tbody>
                    {d.features.map((f) => (
                      <tr key={f.feature} className="border-b border-gray-100 dark:border-gray-800/60 last:border-0">
                        <td className="py-2 pr-3">
                          <span className="flex items-center gap-2 font-medium"><span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: featureVar(f.feature) }} />{featureLabel(f.feature)}</span>
                          <span className="block text-xs text-gray-500 dark:text-gray-400 pl-[18px]">{FEATURES[f.feature]?.what}</span>
                        </td>
                        <td className={td + ' font-semibold'}>{fmtUsd(f.cost_usd)}</td>
                        <td className={td}>{(() => { const s = d.totals.cost_usd ? (f.cost_usd / d.totals.cost_usd) * 100 : 0; return s > 0 && s < 1 ? '<1%' : `${Math.round(s)}%`; })()}</td>
                        <td className={td}>{fmtNum(f.calls)}</td>
                        <td className={td}>{fmtUsd(f.cost_per_call_usd)}</td>
                        <td className={td}>{fmtNum(f.tokens_in)} / {fmtNum(f.tokens_out)}</td>
                        <td className={td}>{f.errors ? fmtNum(f.errors) : '—'}</td>
                        <td className={td}>{f.avg_latency_ms == null ? '—' : `${(f.avg_latency_ms / 1000).toFixed(1)}s`}</td>
                      </tr>
                    ))}
                    {!d.features.length && <tr><td colSpan={8} className="py-6 text-center text-gray-500">No AI calls in this period.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="grid md:grid-cols-2 gap-5">
              <section className={card} aria-label="By model">
                <h2 className="font-bold mb-2">By model</h2>
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-gray-200 dark:border-gray-800"><th className={th}>Model</th><th className={th}>Calls</th><th className={th}>Cost</th></tr></thead>
                  <tbody>{d.models.map((m) => (
                    <tr key={m.model} className="border-b border-gray-100 dark:border-gray-800/60 last:border-0">
                      <td className="py-2 pr-3 font-mono text-xs">{m.model}</td><td className={td}>{fmtNum(m.calls)}</td><td className={td + ' font-semibold'}>{fmtUsd(m.cost_usd)}</td>
                    </tr>))}</tbody>
                </table>
              </section>
              <section className={card} aria-label="Top users">
                <h2 className="font-bold mb-2">Highest-cost users</h2>
                {d.top_users.length ? (
                  <table className="w-full text-sm">
                    <thead><tr className="border-b border-gray-200 dark:border-gray-800"><th className={th}>User</th><th className={th}>Calls</th><th className={th}>Cost</th></tr></thead>
                    <tbody>{d.top_users.map((u) => (
                      <tr key={u.handle} className="border-b border-gray-100 dark:border-gray-800/60 last:border-0">
                        <td className="py-2 pr-3"><Link to={`/${u.handle}`} className="text-brand hover:underline">@{u.handle}</Link></td>
                        <td className={td}>{fmtNum(u.calls)}</td><td className={td + ' font-semibold'}>{fmtUsd(u.cost_usd)}</td>
                      </tr>))}</tbody>
                  </table>
                ) : <p className="text-sm text-gray-500">No per-user AI calls yet.</p>}
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Calls tied to a person: Nexus AI and Growth advice. Moderation and translation run per post, not per user.</p>
              </section>
            </div>

            <section className="text-xs text-gray-500 dark:text-gray-400 space-y-1 pb-6">
              <p>{d.note}</p>
              <p>Tracking started: {d.tracking.map((t) => `${featureLabel(t.feature)} ${new Date(t.since).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}${t.backfilled ? ' (history re-priced)' : ''}`).join(' · ') || 'not yet'}.</p>
              <p>Rupee figures use ₹{rate} per US$ (set <code>AI_COST_INR_PER_USD</code> on the server to change it).</p>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
