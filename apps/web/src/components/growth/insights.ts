import type { GrowthSummary } from '@/services/growth.service';

export interface Insight { tone: 'good' | 'warn' | 'info'; title: string; body: string }

/** Plain-language reading of the numbers. Rule based and deliberately cautious about small samples. */
export function buildInsights(d: GrowthSummary): Insight[] {
  const out: Insight[] = [];
  const o = d.overview;
  const reg = d.funnel.steps[0]?.count ?? 0;

  if (o.active.mau < 30) {
    out.push({ tone: 'info', title: 'Small sample',
      body: `Only ${o.active.mau} people were active in the last 30 days, so one person moves every percentage a lot. Use the counts, not just the percentages.` });
  }

  if (o.totals.new_users_prev > 0) {
    const ch = Math.round(((o.totals.new_users - o.totals.new_users_prev) / o.totals.new_users_prev) * 100);
    out.push({ tone: ch >= 0 ? 'good' : 'warn', title: ch >= 0 ? 'Signups are up' : 'Signups are down',
      body: `${o.totals.new_users} new users in the last ${d.days} days, ${ch >= 0 ? '+' : ''}${ch}% compared with the ${d.days} days before.` });
  } else if (o.totals.new_users > 0) {
    out.push({ tone: 'info', title: 'New signups', body: `${o.totals.new_users} new users in the last ${d.days} days, with no earlier period to compare.` });
  } else {
    out.push({ tone: 'warn', title: 'No new signups', body: `Nobody signed up in the last ${d.days} days. Growth starts with acquisition.` });
  }

  if (reg > 0) {
    const mid = d.funnel.steps.filter((s) => ['onboarded', 'followed_enough', 'interacted'].includes(s.key));
    const weakest = [...mid].sort((a, b) => (a.pct_of_registered ?? 0) - (b.pct_of_registered ?? 0))[0];
    if (weakest && (weakest.pct_of_registered ?? 100) < 60) {
      out.push({ tone: 'warn', title: 'Weakest step in onboarding',
        body: `"${weakest.label}": ${weakest.count} of ${reg} new users (${weakest.pct_of_registered}%). This is the first place to improve.` });
    }
  }

  const r = d.retention.overall;
  if (r.d1.eligible >= 5) {
    out.push({ tone: (r.d1.pct ?? 0) >= 25 ? 'good' : 'warn', title: 'Coming back the next day',
      body: `${r.d1.retained} of ${r.d1.eligible} users were active the day after signing up (${r.d1.pct}%).` });
  } else {
    out.push({ tone: 'info', title: 'Retention is too early to judge',
      body: `Only ${r.d1.eligible} user(s) are old enough to measure next-day return. Check again when there are 20 or more.` });
  }
  return out.slice(0, 4);
}
