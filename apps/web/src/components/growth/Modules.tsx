import { ReactNode, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { growthService, GrowthModules } from '@/services/growth.service';

const card = 'rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 sm:p-5 shadow-sm';
const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-IN'));
const pct = (p: number | null | undefined) => (p == null ? '—' : `${p}%`);

function Card({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className={card}>
      <h2 className="font-bold text-lg">{title}</h2>
      {sub && <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">{sub}</p>}
      {!sub && <div className="mb-3" />}
      {children}
    </section>
  );
}

const Empty = ({ text }: { text: string }) => <p className="text-sm text-gray-600 dark:text-gray-400">{text}</p>;

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto -mx-1">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-gray-600 dark:text-gray-400">
            {head.map((h, i) => <th key={h} scope="col" className={`py-2 px-1 font-medium align-bottom ${i > 0 ? "text-right" : ""}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-gray-100 dark:border-gray-800">
              {r.map((c, j) => <td key={j} className={`py-2 px-1 tabular-nums ${j > 0 ? 'text-right' : 'font-medium break-words'}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Handle = ({ h }: { h: string }) => <Link to={`/${h}`} className="text-brand hover:underline">@{h}</Link>;

export function Sources({ m }: { m: GrowthModules }) {
  const a = m.acquisition; const r = m.referrals;
  return (
    <div className="space-y-4">
      <Card title="Where signups come from" sub={`Last ${m.days} days. Activation is counted only for people who have had 24 hours.`}>
        {a.sources.length === 0 ? <Empty text="No signups in this period." /> : (
          <Table head={['Source', 'Signups', 'Activated', 'Rate']}
            rows={a.sources.map((s) => [s.source, fmt(s.signups), fmt(s.activated), pct(s.activation_pct)])} />
        )}
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-3">{a.note} Tracked links: add <code>?utm_source=whatsapp&amp;utm_campaign=name</code> to any URL you share.</p>
      </Card>
      <Card title="Referrals" sub="People who joined through an invite link (?ref=handle).">
        <div className="grid grid-cols-3 gap-3 mb-4">
          {[['Referred signups', fmt(r.referred_signups)], ['Share of signups', pct(r.share_of_signups_pct)], ['Activation rate', pct(r.activation_pct)]].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-gray-50 dark:bg-gray-800/60 p-3">
              <p className="text-xs text-gray-600 dark:text-gray-400">{k}</p><p className="text-xl font-bold tabular-nums">{v}</p>
            </div>
          ))}
        </div>
        {r.top_referrers.length === 0 ? <Empty text="No referred signups yet. Invite links live in Settings." /> : (
          <Table head={['Referrer', 'Signups', 'Activated']} rows={r.top_referrers.map((t) => [<Handle key={t.handle} h={t.handle} />, fmt(t.signups), fmt(t.activated)])} />
        )}
      </Card>
    </div>
  );
}

export function Content({ m }: { m: GrowthModules }) {
  return (
    <div className="space-y-4">
      <Card title="Top posts" sub={`Public posts from the last ${m.days} days. Engagement = likes + 2 x reposts + 2 x replies.`}>
        {m.content.top_posts.length === 0 ? <Empty text="No posts yet." /> : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {m.content.top_posts.map((p) => (
              <li key={p.id} className="py-3">
                <p className="text-sm"><Handle h={p.handle} /> <span className="text-gray-500">· engagement {fmt(p.engagement)}</span></p>
                <p className="text-sm text-gray-800 dark:text-gray-200 mt-0.5 break-words">{p.snippet}</p>
                <p className="text-xs text-gray-500 mt-1">{fmt(p.likes)} likes · {fmt(p.reposts)} reposts · {fmt(p.replies)} replies · {fmt(p.views)} views</p>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-3">
          {fmt(m.content.posters)} people posted ({pct(m.content.creator_share_pct)} of 30-day active users).
          {m.content.languages.length > 0 && ' Languages: ' + m.content.languages.map((l) => `${l.language} ${l.posts}`).join(', ') + '.'}
        </p>
      </Card>
      <Card title="Communities" sub="Public communities, most active first.">
        {m.communities.length === 0 ? <Empty text="No public communities yet." /> : (
          <Table head={['Community', 'Members', 'New', 'Posts', 'Posting']}
            rows={m.communities.map((c) => [c.name, fmt(c.members), fmt(c.new_members), fmt(c.posts), pct(c.participation_pct)])} />
        )}
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-3">"Posting" is the share of members who posted in the period.</p>
      </Card>
      <Card title="Creators" sub="By engagement received on posts in the period.">
        {m.creators.length === 0 ? <Empty text="No creators yet." /> : (
          <Table head={['Creator', 'Posts', 'Engagement', 'New followers']}
            rows={m.creators.map((c) => [<Handle key={c.handle} h={c.handle} />, fmt(c.posts), fmt(c.engagement), fmt(c.new_followers)])} />
        )}
      </Card>
    </div>
  );
}

export function Health({ m, days }: { m: GrowthModules; days: number }) {
  const c = m.churn;
  const [text, setText] = useState<string | null>(null);
  const rec = useMutation({ mutationFn: () => growthService.recommendations(days), onSuccess: (r) => setText(r.text) });
  const err = (rec.error as any)?.response?.data?.message || (rec.error ? 'Could not generate recommendations.' : null);
  return (
    <div className="space-y-4">
      <Card title="Churn and at-risk users" sub="Active = did something meaningful (post, like, follow and so on). Not affected by the date range.">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[['Active, last 30d', fmt(c.active_30d)], ['At risk (quiet 14d+)', fmt(c.at_risk)], ['Churned', fmt(c.churned)], ['Churn rate', pct(c.churn_pct)]].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-gray-50 dark:bg-gray-800/60 p-3">
              <p className="text-xs text-gray-600 dark:text-gray-400">{k}</p><p className="text-xl font-bold tabular-nums">{v}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-3">Churned = active 31 to 60 days ago, but not in the last 30. Of {fmt(c.previously_active)} such users.</p>
        {c.at_risk_creators.length > 0 && (
          <div className="mt-4">
            <h3 className="font-semibold text-sm mb-1">Creators who have gone quiet</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">Posted 2+ times in the last 60 days, nothing in the last 14. A personal message from you may bring them back.</p>
            <Table head={['Creator', 'Posts (60d)', 'Last active']}
              rows={c.at_risk_creators.map((x) => [<Handle key={x.handle} h={x.handle} />, fmt(x.posts_60d), new Date(x.last_active).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })])} />
          </div>
        )}
      </Card>
      <Card title="AI recommendations" sub="Nexus AI reads the summary numbers (no names, no post text) and suggests what to do next.">
        <button onClick={() => rec.mutate()} disabled={rec.isPending} className="px-4 py-2 rounded-full bg-brand text-white text-sm font-semibold disabled:opacity-50">
          {rec.isPending ? 'Thinking…' : text ? 'Regenerate' : 'Generate recommendations'}
        </button>
        {err && <p className="text-sm text-red-600 dark:text-red-400 mt-3" role="alert">{err}</p>}
        {text && <div className="mt-4 text-sm leading-relaxed whitespace-pre-wrap text-gray-800 dark:text-gray-200">{text.replace(/\*\*/g, '')}</div>}
        {text && <p className="text-xs text-gray-500 dark:text-gray-400 mt-3">Generated by AI from small samples. Treat as ideas, not facts. Results are cached for an hour.</p>}
      </Card>
    </div>
  );
}
