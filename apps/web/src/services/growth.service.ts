import { api } from './api.client';

export interface GrowthSummary {
  generated_at: string; days: number; weeks: number;
  definitions: { timezone: string; active_user_day: string; meaningful_active?: string; weekly_report?: string; activation: string; retention: string; excluded: string };
  overview: {
    totals: { total_users: number; new_users: number; new_users_prev: number };
    active: { dau_today_so_far: number; dau_yesterday: number; wau: number; mau: number; stickiness_pct: number | null;
      meaningful?: { dau_yesterday: number; wau: number; mau: number }; session_only?: { dau_yesterday: number; wau: number; mau: number } };
    series: { day: string; new_users: number; active_users: number; meaningful_users?: number; posts: number }[];
  };
  funnel: { steps: { key: string; label: string; count: number; pct_of_registered: number | null }[]; still_in_window: number };
  retention: {
    cohorts: { week_start: string; size: number; d1: Ret; d7: Ret; d30: Ret }[];
    overall: { d1: Ret; d7: Ret; d30: Ret };
  };
}
export interface Ret { eligible: number; retained: number; pct: number | null }

export interface GrowthModules {
  generated_at: string; days: number;
  acquisition: { sources: { source: string; signups: number; matured: number; activated: number; activation_pct: number | null }[]; tracked_signups: number; note: string };
  referrals: { referred_signups: number; share_of_signups_pct: number | null; referred_activated: number; activation_pct: number | null; top_referrers: { handle: string; signups: number; activated: number }[] };
  content: { posters: number; creator_share_pct: number | null; top_posts: { id: string; handle: string; snippet: string; likes: number; reposts: number; replies: number; views: number; engagement: number }[]; languages: { language: string; posts: number }[] };
  communities: { handle: string; name: string; members: number; new_members: number; posts: number; posters: number; participation_pct: number | null }[];
  creators: { handle: string; name: string; posts: number; engagement: number; new_followers: number }[];
  churn: { previously_active: number; churned: number; churn_pct: number | null; active_30d: number; at_risk: number; at_risk_creators: { handle: string; posts_60d: number; last_active: string }[] };
}

export interface WeekRow {
  week_start: string; partial: boolean; days: number; registrations: number;
  activation: { eligible: number; activated: number; pct: number | null };
  active: { wau: number; meaningful_wau: number; session_only_wau: number; avg_dau: number; avg_meaningful_dau: number };
  retention: { d1: Ret; d7: Ret };
  posts: number; replies: number; posts_per_active: number | null; replies_per_active: number | null;
  community: { participants: number; pct_of_meaningful: number | null };
  ai: { users: number; messages: number; pct_of_active: number | null; returning: number; returning_pct: number | null };
  sources: { source: string; signups: number; matured: number; activated: number; activation_pct: number | null }[];
}

export const growthService = {
  weekly: (weeks: number) =>
    api.get('/api/growth/weekly', { params: { weeks } }).then((r) => r.data.data as { generated_at: string; weeks: WeekRow[] }),
  modules: (days: number) =>
    api.get('/api/growth/modules', { params: { days } }).then((r) => r.data.data as GrowthModules),
  attribution: (body: Record<string, string | null>) => api.post('/api/growth/attribution', body),
  recommendations: (days: number) =>
    api.post('/api/growth/recommendations', { days }).then((r) => r.data.data as { text: string; cached: boolean }),
  summary: (days: number, weeks: number) =>
    api.get('/api/growth/summary', { params: { days, weeks } }).then((r) => r.data.data as GrowthSummary),
  // Fire and forget: reports that a real visit (app open and visible for 30s+) happened.
  engagedSession: () => api.post('/api/growth/event', { event: 'engaged_session' }).catch(() => undefined),
};
