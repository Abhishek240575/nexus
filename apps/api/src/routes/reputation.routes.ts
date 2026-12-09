import { Router } from 'express';
import { protect, optionalAuth } from '../middlewares/auth.middleware';
import * as c from '../controllers/reputation.controller';

const router = Router();
router.get('/me', protect, c.myReputation);
router.get('/:handle', optionalAuth, c.publicReputation);
export default router;
