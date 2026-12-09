import { Router } from 'express';
import { protect, optionalAuth } from '../middlewares/auth.middleware';
import * as c from '../controllers/economy.controller';

const router = Router();
router.get('/:handle', optionalAuth, c.overview);
router.get('/:handle/leaderboard', optionalAuth, c.leaderboard);
router.post('/:handle/rewards', protect, c.createReward);
router.delete('/:handle/rewards/:rewardId', protect, c.retireReward);
router.post('/:handle/rewards/:rewardId/redeem', protect, c.redeem);
router.get('/:handle/redemptions', protect, c.listRedemptions);
router.post('/:handle/redemptions/:id/resolve', protect, c.resolveRedemption);
export default router;
