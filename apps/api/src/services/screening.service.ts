import { db } from '../config/db';
import { moderateContent, detectLanguage } from './moderation.service';

export type Decision = 'PASS' | 'WARN' | 'FLAG' | 'BLOCK';
export interface Screen {
  decision: Decision; reason: string | null; suggestion: string | null;
  categories: string[]; confidence: number; language: string | null;
  /** True when the AI check could not run, so the post is held only because of an outage. */
  outage: boolean;
}

const DECISIONS: Decision[] = ['PASS', 'WARN', 'FLAG', 'BLOCK'];
export const OUTAGE_REASON = 'Automatic safety check unavailable; held until it can be checked';
export const OUTAGE_MESSAGE =
  'Our automatic safety check is temporarily unavailable. Your post is saved and will appear as soon as it has been checked, usually within a few minutes.';

const held = (why: string): Screen => ({
  decision: 'FLAG', reason: why, suggestion: null, categories: ['system_error'], confidence: 0, language: null, outage: true,
});

/**
 * Checks text before anyone else can see it. Fails CLOSED: any failure, a missing API key or a
 * malformed AI reply holds the post for review instead of publishing it unchecked.
 * Set MODERATION_FAIL_MODE=publish only for local development.
 */
export const screenContent = async (content: string | null | undefined): Promise<Screen> => {
  const text = (content ?? '').trim();
  if (!text) return { decision: 'PASS', reason: null, suggestion: null, categories: [], confidence: 1, language: null, outage: false };
  const failOpen = process.env.MODERATION_FAIL_MODE === 'publish';

  if (!process.env.ANTHROPIC_API_KEY?.trim()) {
    if (failOpen) return { decision: 'PASS', reason: null, suggestion: null, categories: [], confidence: 0, language: null, outage: true };
    return held(OUTAGE_REASON);
  }
  try {
    const language = await detectLanguage(text).catch(() => 'Unknown');
    const r: any = await moderateContent(text, language);
    const decision = String(r?.decision ?? '').toUpperCase() as Decision;
    const categories = Array.isArray(r?.categories) ? r.categories.map(String).slice(0, 10) : [];
    if (!DECISIONS.includes(decision)) {
      console.error('[Screening] malformed moderation result, holding:', JSON.stringify(r)?.slice(0, 200));
      return { ...held(OUTAGE_REASON), language };
    }
    const outage = categories.includes('system_error');
    if (outage && failOpen) return { decision: 'PASS', reason: null, suggestion: null, categories: [], confidence: 0, language, outage: true };
    return {
      decision, reason: r?.reason ? String(r.reason).slice(0, 500) : null, suggestion: r?.suggestion ? String(r.suggestion).slice(0, 500) : null,
      categories, confidence: Number(r?.confidence) || 0, language, outage,
    };
  } catch (e) {
    console.error('[Screening] failed, holding for review:', (e as Error).message);
    return failOpen ? { decision: 'PASS', reason: null, suggestion: null, categories: [], confidence: 0, language: null, outage: true } : held(OUTAGE_REASON);
  }
};

/**
 * Applies a screening result to a saved post. FLAG hides the post and puts it in the review queue
 * (replacing any older pending entry); WARN/PASS set or clear the content warning. BLOCK is handled
 * by the caller (a new post is deleted, an edit is refused before it is saved).
 */
export const applyScreen = async (postId: string, s: Screen): Promise<void> => {
  if (s.language && s.language !== 'Unknown') await db.query('UPDATE posts SET language = $1 WHERE id = $2', [s.language, postId]);
  if (s.decision === 'FLAG') {
    await db.query('UPDATE posts SET is_published = FALSE WHERE id = $1', [postId]);
    await db.query(`DELETE FROM moderation_queue WHERE post_id = $1 AND status = 'pending'`, [postId]);
    await db.query(
      `INSERT INTO moderation_queue (post_id, ai_decision, ai_reason, ai_categories, ai_confidence) VALUES ($1,'FLAG',$2,$3,$4)`,
      [postId, s.reason, s.categories, Math.min(0.999, Math.max(0, s.confidence))]);
    return;
  }
  await db.query('UPDATE posts SET has_warning = $1, warning_reason = $2 WHERE id = $3',
    [s.decision === 'WARN', s.decision === 'WARN' ? s.reason : null, postId]);
};

/** A held post becomes visible only if it isn't hidden by its author and its scheduled time has come. */
export const PUBLISH_IF_DUE = `is_published = (hidden_at IS NULL AND (scheduled_at IS NULL OR scheduled_at <= NOW()))`;

/**
 * Outage recovery: re-checks posts that were held only because the AI check was down. Clean posts are
 * published automatically; anything the AI now flags or blocks stays in the queue for a human.
 */
export const recheckOutageHolds = async (limit = 25): Promise<{ checked: number; published: number }> => {
  const { rows } = await db.query(
    `SELECT q.id AS qid, p.id, p.content FROM moderation_queue q JOIN posts p ON p.id = q.post_id
      WHERE q.status = 'pending' AND 'system_error' = ANY(q.ai_categories) AND q.created_at < NOW() - INTERVAL '1 minute'
      ORDER BY q.created_at LIMIT $1`, [limit]);
  let published = 0, failures = 0;
  for (const r of rows) {
    const s = await screenContent(r.content);
    if (s.outage) {
      // Three failures in a row = the service is still down: stop and try again next round.
      if (++failures >= 3) break;
      continue;
    }
    failures = 0;
    if (s.decision === 'PASS' || s.decision === 'WARN') {
      await applyScreen(r.id, s);
      await db.query(`UPDATE posts SET ${PUBLISH_IF_DUE} WHERE id = $1`, [r.id]);
      await db.query(`UPDATE moderation_queue SET status = $1, reviewer_note = 'Automatically re-checked after an outage', reviewed_at = NOW() WHERE id = $2`,
        [s.decision === 'WARN' ? 'warned' : 'approved', r.qid]);
      published++;
    } else {
      await db.query(`UPDATE moderation_queue SET ai_decision = $1, ai_reason = $2, ai_categories = $3, ai_confidence = $4 WHERE id = $5`,
        [s.decision, s.reason, s.categories, Math.min(0.999, Math.max(0, s.confidence)), r.qid]);
    }
  }
  // A post that still can't be checked after an hour goes to a human instead of waiting forever.
  await db.query(
    `UPDATE moderation_queue SET ai_categories = ARRAY['unchecked'], ai_reason = 'Automatic check kept failing; needs a human review'
      WHERE status = 'pending' AND 'system_error' = ANY(ai_categories) AND created_at < NOW() - INTERVAL '1 hour'`);
  return { checked: rows.length, published };
};
