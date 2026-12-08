import { Router } from 'express';
import { protect } from '../middlewares/auth.middleware';
import * as c from './controller';

const router = Router();
router.use(protect);
router.post('/event', c.track);
router.get('/summary', c.summary);
export default router;
