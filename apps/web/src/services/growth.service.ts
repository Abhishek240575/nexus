import { api } from './api.client';

export interface GrowthSummary {
  generated_at: string; days: number; weeks: number;
  definitions: { timezone: string; active_user_day: string; activation: string; retention: string; excluded: string };
  overview: {
    totals: { total_users: number; new_users: number; new_users_prev: number };
    active: { dau_today_so_far: number; dau_yesterday: number; wau: number; mau: number; stickiness_pct: number | null };
    series: { day: string; new_users: number; active_users: number; posts: number }[];
  };
  funnel: { steps: { key: string; label: string; count: number; pct_of_registered: number | null }[]; still_in_window: number };
  retention: {
    cohorts: { week_start: string; size: number; d1: Ret; d7: Ret; d30: Ret }[];
    overall: { d1: Ret; d7: Ret; d30: Ret };
  };
}
export interface Ret { eligible: number; retained: number; pct: number | null }

export const growthService = {
  summary: (days: number, weeks: number) =>
    api.get('/api/growth/summary', { params: { days, weeks } }).then((r) => r.data.data as GrowthSummary),
  // Fire and forget: reports that a real visit (app open and visible for 30s+) happened.
  engagedSession: () => api.post('/api/growth/event', { event: 'engaged_session' }).catch(() => undefined),
};
