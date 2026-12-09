import { Router } from 'express';
import { protect, optionalAuth } from '../middlewares/auth.middleware';
import * as c from '../controllers/events.controller';

const router = Router();
router.get('/', optionalAuth, c.listEvents);
router.post('/', protect, c.createEvent);
router.get('/:id', optionalAuth, c.getEvent);
router.get('/:id/ics', optionalAuth, c.eventIcs);
router.post('/:id/rsvp', protect, c.rsvp);
router.delete('/:id', protect, c.cancelEvent);
export default router;
