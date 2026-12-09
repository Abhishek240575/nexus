import { db } from '../config/db';

/** Optional tables: removed if they exist, skipped quietly if a deployment doesn't have them. */
const optional = async (sql: string, params: unknown[]) => { try { await db.query(sql, params); } catch { /* table absent */ } };

/**
 * Permanently anonymises an account (DPDP / GDPR erasure). Personal fields are wiped, sessions ended,
 * personal records removed and posts taken down. Post rows are kept as "[deleted]" only so that other
 * people's replies keep their thread.
 */
export const anonymiseUser = async (userId: string): Promise<void> => {
  await db.query(`
    UPDATE users SET
      email          = 'deleted_' || id || '@deleted.deemona.in',
      handle         = 'deleted_' || substring(id::text, 1, 8),
      display_name   = 'Deleted User',
      bio            = NULL, avatar_url = NULL, location = NULL, website = NULL,
      is_deleted     = TRUE,
      cookie_consent = FALSE
    WHERE id = $1`, [userId]);
  await db.query(`UPDATE posts SET content = '[deleted]', media_urls = '{}', is_published = FALSE WHERE user_id = $1`, [userId]);
  for (const sql of [
    'DELETE FROM user_consents WHERE user_id = $1',
    'DELETE FROM user_nominees WHERE user_id = $1',
    'DELETE FROM notifications WHERE user_id = $1',
    'DELETE FROM follows WHERE follower_id = $1 OR following_id = $1',
    'DELETE FROM bookmarks WHERE user_id = $1',
    'DELETE FROM refresh_tokens WHERE user_id = $1',
  ]) await db.query(sql, [userId]);
  await optional('DELETE FROM community_members WHERE user_id = $1 AND role <> \'owner\'', [userId]);
  await optional('DELETE FROM community_join_requests WHERE user_id = $1', [userId]);
  await optional('DELETE FROM nexus_ai_conversations WHERE user_id = $1', [userId]);
  await optional('DELETE FROM user_acquisition WHERE user_id = $1', [userId]);
  await optional('UPDATE ai_usage_log SET user_id = NULL WHERE user_id = $1', [userId]);
  await db.query('UPDATE deletion_requests SET completed_at = NOW() WHERE user_id = $1 AND completed_at IS NULL AND cancelled_at IS NULL', [userId]);
};

/** Carries out every deletion whose grace period has ended. Run on a timer. */
export const processDueDeletions = async (): Promise<number> => {
  const { rows } = await db.query(
    `SELECT DISTINCT user_id FROM deletion_requests
      WHERE cancelled_at IS NULL AND completed_at IS NULL AND scheduled_for <= NOW() LIMIT 50`);
  for (const r of rows) {
    try { await anonymiseUser(r.user_id); } catch (e) { console.error('[Privacy] deletion failed for', r.user_id, (e as Error).message); }
  }
  return rows.length;
};
