import { db } from '../config/db';

// Reputation: five scores from 0 to 100, worked out from what a person has actually done.
//   Creator  - how well their own posts do (quantity, engagement per post, reach)
//   Helpful  - replies that others like, and replies to people's questions
//   Community- taking part in communities, minus bans
//   Debate   - arguments made and liked, votes cast
//   Trust    - account age, confirmed identity, clean moderation record, steady activity
// Likes people gave themselves do not count. Everything uses a curve that flattens, so spamming does not help.

export interface Reputation {
  creator: number; community: number; helpful: number; debate: number; trust: number; computed_at: string;
  details: { tips: { score: string; tip: string }[]; facts: Record<string, number | boolean> };
}
const sat = (x: number) => 1 - Math.exp(-Math.max(0, x));          // 0 -> 0, grows then flattens toward 1
const clamp = (x: number) => Math.max(0, Math.min(100, Math.round(x)));
export const band = (score: number) => (score >= 75 ? 'Top' : score >= 50 ? 'Established' : score >= 25 ? 'Growing' : 'Starting');
export const FRESH_HOURS = 6;
export const DEFAULT_TRUST = 45;       // used for people with no snapshot yet, so nobody is penalised for being unscored
export const MIN_TRUST_TO_CREATE_COMMUNITY = 30;

export async function rawFacts(userId: string): Promise<Record<string, number | boolean> | null> {
  const { rows } = await db.query(
    `SELECT EXTRACT(EPOCH FROM (NOW() - u.created_at)) / 86400 AS age_days, u.verified, u.email_verified, u.is_onboarded, u.followers_count, u.bot_score,
        (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id AND p.is_published AND p.reply_to_id IS NULL AND p.created_at > NOW() - INTERVAL '90 days') AS posts,
        (SELECT COALESCE(SUM(p.likes_count + 2 * p.reposts_count + 2 * p.replies_count), 0) FROM posts p WHERE p.user_id = u.id AND p.is_published AND p.reply_to_id IS NULL AND p.created_at > NOW() - INTERVAL '90 days') AS eng,
        (SELECT COUNT(*) FROM likes l JOIN posts p ON p.id = l.post_id WHERE p.user_id = u.id AND l.user_id = u.id AND p.created_at > NOW() - INTERVAL '90 days') AS self_likes,
        (SELECT COUNT(*) FROM posts r JOIN posts par ON par.id = r.reply_to_id WHERE r.user_id = u.id AND r.is_published AND par.user_id <> u.id AND r.created_at > NOW() - INTERVAL '90 days') AS replies,
        (SELECT COALESCE(SUM(r.likes_count), 0) FROM posts r JOIN posts par ON par.id = r.reply_to_id WHERE r.user_id = u.id AND r.is_published AND par.user_id <> u.id AND r.created_at > NOW() - INTERVAL '90 days') AS reply_likes,
        (SELECT COUNT(*) FROM posts r JOIN posts par ON par.id = r.reply_to_id WHERE r.user_id = u.id AND r.is_published AND par.user_id <> u.id AND par.content ~ '[?？]' AND r.created_at > NOW() - INTERVAL '90 days') AS question_replies,
        (SELECT COUNT(*) FROM community_members m WHERE m.user_id = u.id) AS communities,
        (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id AND p.is_published AND p.community_id IS NOT NULL AND p.created_at > NOW() - INTERVAL '90 days') AS community_posts,
        (SELECT COALESCE(SUM(p.likes_count), 0) FROM posts p WHERE p.user_id = u.id AND p.is_published AND p.community_id IS NOT NULL AND p.created_at > NOW() - INTERVAL '90 days') AS community_likes,
        (SELECT COUNT(*) FROM community_bans b WHERE b.user_id = u.id) AS bans,
        (SELECT COUNT(*) FROM debate_arguments a WHERE a.user_id = u.id AND a.created_at > NOW() - INTERVAL '90 days') AS arguments,
        (SELECT COALESCE(SUM(a.likes_count), 0) FROM debate_arguments a WHERE a.user_id = u.id AND a.created_at > NOW() - INTERVAL '90 days') AS argument_likes,
        (SELECT COUNT(*) FROM debate_votes v WHERE v.user_id = u.id AND v.created_at > NOW() - INTERVAL '90 days') AS debate_votes,
        (SELECT COUNT(*) FROM user_badges b WHERE b.user_id = u.id AND b.badge_id = 'debate_champion') AS champion,
        (SELECT COUNT(*) FROM moderation_queue q JOIN posts p ON p.id = q.post_id WHERE p.user_id = u.id AND q.status IN ('rejected','warned') AND q.created_at > NOW() - INTERVAL '180 days') AS violations
       FROM users u WHERE u.id = $1`, [userId]);
  if (!rows[0]) return null;
  const r: Record<string, number | boolean> = {};
  for (const [k, v] of Object.entries(rows[0])) r[k] = typeof v === 'boolean' ? v : Number(v ?? 0);
  return r;
}

export function score(f: Record<string, number | boolean>): Omit<Reputation, 'computed_at'> {
  const n = (k: string) => Number(f[k] ?? 0);
  const posts = n('posts'); const avgEng = posts ? Math.max(0, n('eng') - n('self_likes')) / posts : 0;
  const creator = clamp(100 * (0.35 * sat(posts / 20) + 0.45 * sat(avgEng / 15) * sat(posts / 5) + 0.2 * Math.min(1, Math.log(1 + n('followers_count')) / Math.log(1001))));
  const helpful = clamp(100 * (0.4 * sat(n('replies') / 30) + 0.4 * sat(n('reply_likes') / 25) + 0.2 * sat(n('question_replies') / 10)));
  const community = clamp(100 * (0.3 * sat(n('communities') / 5) + 0.4 * sat(n('community_posts') / 15) + 0.3 * sat(n('community_likes') / 30)) - 15 * n('bans'));
  const debate = clamp(100 * (0.35 * sat(n('arguments') / 10) + 0.35 * sat(n('argument_likes') / 30) + 0.2 * sat(n('debate_votes') / 20) + 0.1 * Math.min(1, n('champion'))));
  const clean = n('violations') + n('bans') > 0 ? 0 : 30;
  const penalty = 12 * n('violations') + 6 * n('bans');
  const trust = clamp(25 * Math.min(1, n('age_days') / 180) + (f.verified ? 15 : 0) + (f.email_verified ? 10 : 0) + (f.is_onboarded ? 5 : 0) + clean
    + 15 * sat((posts + n('replies')) / 30) - n('bot_score') / 2 - penalty);

  const tips: { score: string; tip: string }[] = [];
  if (n('violations') > 0) tips.push({ score: 'Trust', tip: 'Posts removed or warned by moderators lower your Trust score for 6 months. Follow the community guidelines to recover it.' });
  if (!f.email_verified) tips.push({ score: 'Trust', tip: 'Confirm your email address to raise your Trust score.' });
  if (!f.verified && n('age_days') < 180) tips.push({ score: 'Trust', tip: 'Trust grows with time on Nexus and steady, genuine activity.' });
  if (helpful < 40) tips.push({ score: 'Helpful', tip: 'Answer other people\'s questions with a thoughtful reply. Replies others like count the most.' });
  if (creator < 40) tips.push({ score: 'Creator', tip: 'Post regularly and ask questions: engagement per post matters more than volume.' });
  if (community < 30) tips.push({ score: 'Community', tip: 'Join a community and take part in its conversations.' });
  if (debate < 30) tips.push({ score: 'Debate', tip: 'Vote in debates and add a well-argued point.' });
  return { creator, community, helpful, debate, trust, details: { tips: tips.slice(0, 4), facts: { posts_90d: posts, replies_90d: n('replies'), age_days: Math.floor(n('age_days')), violations_180d: n('violations') } } };
}

export async function computeAndStore(userId: string): Promise<Reputation | null> {
  const f = await rawFacts(userId); if (!f) return null;
  const s = score(f);
  const { rows } = await db.query(
    `INSERT INTO user_reputation (user_id, creator, community, helpful, debate, trust, details, computed_at) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb, NOW())
     ON CONFLICT (user_id) DO UPDATE SET creator = EXCLUDED.creator, community = EXCLUDED.community, helpful = EXCLUDED.helpful, debate = EXCLUDED.debate,
       trust = EXCLUDED.trust, details = EXCLUDED.details, computed_at = NOW() RETURNING computed_at`,
    [userId, s.creator, s.community, s.helpful, s.debate, s.trust, JSON.stringify(s.details)]);
  return { ...s, computed_at: rows[0].computed_at };
}

/** Fresh snapshot (recomputed if older than FRESH_HOURS). */
export async function getReputation(userId: string): Promise<Reputation | null> {
  const { rows } = await db.query(`SELECT creator, community, helpful, debate, trust, details, computed_at FROM user_reputation WHERE user_id = $1 AND computed_at > NOW() - ($2::int || ' hours')::interval`, [userId, FRESH_HOURS]);
  if (rows[0]) return { creator: rows[0].creator, community: rows[0].community, helpful: rows[0].helpful, debate: rows[0].debate, trust: rows[0].trust, details: rows[0].details, computed_at: rows[0].computed_at };
  return computeAndStore(userId);
}

/** Background: refresh people who were active in the last 7 days and have a missing or stale snapshot. */
export async function refreshReputation(limit = 200): Promise<number> {
  const { rows } = await db.query(
    `SELECT u.id FROM users u LEFT JOIN user_reputation r ON r.user_id = u.id
      WHERE u.is_deleted = FALSE AND u.is_bot = FALSE AND (r.user_id IS NULL OR r.computed_at < NOW() - INTERVAL '12 hours')
        AND EXISTS (SELECT 1 FROM growth_activity a WHERE a.user_id = u.id AND a.ts > NOW() - INTERVAL '7 days')
      ORDER BY r.computed_at NULLS FIRST LIMIT $1`, [limit]);
  let done = 0;
  for (const r of rows) { try { if (await computeAndStore(r.id)) done++; } catch { /* one bad row must not stop the rest */ } }
  return done;
}
