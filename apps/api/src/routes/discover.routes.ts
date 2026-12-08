import { Router } from 'express';
import { optionalAuth } from '../middlewares/auth.middleware';
import { searchLimiter } from '../middlewares/rateLimiter.middleware';
import * as ctrl from '../controllers/discover.controller';

const router = Router();
router.get('/overview', optionalAuth, ctrl.overview);
router.get('/feed',     optionalAuth, ctrl.exploreFeed);
router.get('/tag/:tag', optionalAuth, ctrl.tagFeed);
router.get('/search',   searchLimiter, optionalAuth, ctrl.searchAll);
export default router;
