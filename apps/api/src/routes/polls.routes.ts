import { Router } from 'express';
import { protect, optionalAuth } from '../middlewares/auth.middleware';
import { postLimiter } from '../middlewares/rateLimiter.middleware';
import * as c from '../controllers/polls.controller';

const router = Router();
router.post('/', protect, postLimiter, c.createPollPost);
router.get('/mine', protect, c.myPolls);
router.get('/post/:postId', optionalAuth, c.getPoll);
router.post('/post/:postId/vote', protect, c.votePoll);
router.get('/post/:postId/analytics', protect, c.pollAnalytics);
export default router;
