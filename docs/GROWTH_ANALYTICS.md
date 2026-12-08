# Nexus Growth Intelligence (admin dashboard)

Page: `/admin/growth` (admins only). API: `GET /api/growth/summary?days=30&weeks=8`, `POST /api/growth/event`.

## Who can open it
The same rule as the existing admin panel (a verified account with the `creator` tier), plus an explicit allow-list:
`GROWTH_ADMIN_HANDLES=abhishek,anotherhandle` in `~/api/.env` (comma separated, not case sensitive). Everyone else gets 403.

## Setup
1. Run `apps/api/018_growth_analytics.sql` (safe to run twice). It creates `growth_events` and the `growth_activity` view.
2. Add `GROWTH_ADMIN_HANDLES` to `~/api/.env`, restart Node.

## What the numbers mean (single source: `src/growth/definitions.ts`)
- **Active user on a day** = did at least one of: post, comment, like, repost, bookmark, follow, community join,
  space join, debate vote, debate argument, or an *engaged session*. Days are Indian Standard Time.
- **Engaged session** = the app open and visible for 30 seconds or more (reported at most once per 30 minutes).
  A bare app open does not count.
- **DAU / WAU / MAU, stickiness and D1/D7/D30 all use that one definition.**
- **Activation** = finished onboarding AND followed 3+ accounts or communities within 24h of signup AND made one
  interaction within 24h. Only users whose 24h window has closed are counted. Onboarding has no timestamp, so it
  counts as "finished at any time". Test this definition against retention before treating it as the truth.
- **Dn retention** = share of a signup cohort active on exactly day n. Users too new for day n are excluded
  (blank, not 0%).
- Bot-flagged and deleted accounts are excluded everywhere.

## Where the data comes from
Almost everything is read from tables Nexus already has (posts, likes, follows, bookmarks, community members,
space participants, debate votes and arguments), so history exists from day one with no backfill. The only new
data is `growth_events` (user id, event name, time). No IP, device, or content is stored. Rows are deleted with the user.

## Privacy
Mention in the privacy policy that Nexus records, for each signed-in user, when they had a real visit (for product
analytics), and that these records are deleted with the account.

## Not built yet (planned)
Acquisition and channel attribution, referral analytics, content/community/creator performance, churn prediction,
AI growth recommendations. Add them once there are enough users for them to mean something.
