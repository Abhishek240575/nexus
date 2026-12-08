import { Router } from 'express';
import { protect } from '../middlewares/auth.middleware';
import * as ctrl from './costs.controller';

const router = Router();
router.get('/summary', protect, ctrl.summary);
export default router;
