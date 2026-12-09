// One place that defines what the numbers mean. Every query below uses these, so DAU, WAU, MAU and
// D1/D7/D30 retention always share the same definition of "active".
export const TZ = 'Asia/Kolkata';

/** Actions that make a user "active" on a day. A bare app open is NOT here. */
export const ACTIVE_KINDS = [
  'post', 'comment', 'like', 'repost', 'bookmark', 'follow', 'community_join',
  'space_join', 'debate_vote', 'debate_argument', 'engaged_session',
] as const;

/** Real interactions: everything in ACTIVE_KINDS except a bare 30-second session.
 *  "Meaningful active" users did at least one of these; "session-only" users were active only by opening the app. */
export const MEANINGFUL_KINDS = ACTIVE_KINDS.filter((k) => k !== 'engaged_session');

/** Actions that count as a "first interaction" for activation (following is a separate step). */
export const INTERACTION_KINDS = [
  'post', 'comment', 'like', 'repost', 'bookmark', 'space_join', 'debate_vote', 'debate_argument',
] as const;

export const ACTIVATION_FOLLOWS = 3;       // accounts + communities followed in the first 24 hours
export const ACTIVATION_WINDOW_HOURS = 24;

export const DEFINITIONS = {
  timezone: TZ,
  active_user_day:
    'A user is active on a day if they did at least one of: ' + ACTIVE_KINDS.join(', ') +
    ' (engaged_session = app open and visible for 30+ seconds). Days are Indian Standard Time.',
  meaningful_active:
    'Meaningful active = did at least one real interaction (' + MEANINGFUL_KINDS.join(', ') + '). ' +
    'Session-only active = counted as active only because the app was open and visible for 30+ seconds, with no interaction. ' +
    'Headline active numbers include both; the split shows how many actives actually took part.',
  weekly_report:
    'Weeks run Monday to Sunday, Indian Standard Time. The current week is partial and marked so. Per-active-user rates divide by ' +
    'meaningful weekly actives. Activation, D1 and D7 are for people who signed up that week and have had long enough. ' +
    'Nexus AI returning = share of the previous week\'s Nexus AI users who used it again this week.',
  activation:
    `A new user is activated if they finished onboarding, AND followed at least ${ACTIVATION_FOLLOWS} accounts or communities ` +
    `within ${ACTIVATION_WINDOW_HOURS} hours of signing up, AND did at least one interaction (${INTERACTION_KINDS.join(', ')}) ` +
    `within ${ACTIVATION_WINDOW_HOURS} hours. Only users whose ${ACTIVATION_WINDOW_HOURS}-hour window has closed are counted. ` +
    'Onboarding has no timestamp, so it is "finished at any time".',
  retention:
    'Dn retention = share of a signup cohort that was active on exactly day n after their signup day. Only users old enough ' +
    'to have a complete day n are counted, so recent cohorts show blank instead of a misleadingly low number.',
  excluded: 'Bot-flagged and deleted accounts are excluded everywhere.',
} as const;
