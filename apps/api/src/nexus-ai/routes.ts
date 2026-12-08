import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from './deps';
import * as c from './controller';

const router = Router();

const chatLimiter = rateLimit({
  windowMs: 60_000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests. Please slow down.', message: 'Too many requests. Please slow down.' },
});

router.use(authenticate);
router.post('/chat', chatLimiter, c.chat);
router.post('/chat/stream', chatLimiter, c.chatStream);
router.get('/conversations', c.listConversations);
router.get('/conversations/:id', c.getConversation);
router.patch('/conversations/:id', c.renameConversation);
router.delete('/conversations/:id', c.deleteConversation);
router.get('/usage', c.usage);
router.post('/feedback', c.feedback);

export default router;
