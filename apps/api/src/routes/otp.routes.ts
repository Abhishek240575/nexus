import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as ctrl from '../controllers/otp.controller';
const r = Router();
const lim = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false,
  message: { success: false, error: 'Too many requests. Try again later.', message: 'Too many requests. Try again later.' } });
r.get('/config', ctrl.config);
r.post('/send', lim, ctrl.send);
r.post('/verify', lim, ctrl.verify);
export default r;
