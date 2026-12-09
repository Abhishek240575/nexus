import { Request, Response } from 'express';
import { db } from '../config/db';
import * as R from '../utils/response';
import { getReputation, band, MIN_TRUST_TO_CREATE_COMMUNITY } from '../services/reputation.service';

type AuthedReq = Request & { user: { id: string } };

/** GET /api/reputation/me  Your five scores with numbers, what raised or lowered them, and how to improve. */
export const myReputation = async (req: Request, res: Response): Promise<void> => {
  const rep = await getReputation((req as AuthedReq).user.id);
  if (!rep) { R.notFound(res, 'User not found'); return; }
  const mk = (label: string, v: number, what: string) => ({ label, score: v, level: band(v), what });
  R.ok(res, {
    scores: [
      mk('Trust', rep.trust, 'How reliable your account looks: age, confirmed email, clean record and steady activity.'),
      mk('Creator', rep.creator, 'How well your own posts do: how often you post, engagement per post and reach.'),
      mk('Helpful', rep.helpful, 'Replies that people like, especially answers to questions.'),
      mk('Community', rep.community, 'Taking part in communities.'),
      mk('Debate', rep.debate, 'Arguments made and liked, and votes cast in debates.'),
    ],
    tips: rep.details.tips, facts: rep.details.facts, updated_at: rep.computed_at,
    effects: [
      'Trust and Creator scores nudge how often your posts appear in the Top feed.',
      'Debate and Trust scores affect how visible your debates are.',
      `A Trust score under ${MIN_TRUST_TO_CREATE_COMMUNITY} pauses creating new communities.`,
    ],
    fairness: 'Scores are recalculated from your activity. Likes you give yourself do not count. Nobody sets them by hand.',
  });
};

/** GET /api/reputation/:handle  Public: only the level of each score (not the number). */
export const publicReputation = async (req: Request, res: Response): Promise<void> => {
  const { rows } = await db.query('SELECT id FROM users WHERE LOWER(handle) = LOWER($1) AND is_deleted = FALSE AND suspended = FALSE AND is_bot = FALSE', [req.params.handle]);
  if (!rows[0]) { R.notFound(res, 'User not found'); return; }
  const rep = await getReputation(rows[0].id);
  if (!rep) { R.notFound(res, 'User not found'); return; }
  R.ok(res, { trust: band(rep.trust), creator: band(rep.creator), helpful: band(rep.helpful), community: band(rep.community), debate: band(rep.debate) });
};
