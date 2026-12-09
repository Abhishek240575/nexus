import { Router } from 'express';
import { protect, optionalAuth } from '../middlewares/auth.middleware';
import * as c from '../controllers/notes.controller';

const router = Router();
router.get('/post/:postId', optionalAuth, c.listNotes);
router.post('/post/:postId', protect, c.createNote);
router.post('/:id/rate', protect, c.rateNote);
export default router;
