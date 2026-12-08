import { loginGuard } from '../middlewares/loginGuard.middleware';
import { requireRegistrationProof } from '../middlewares/registrationProof.middleware';
import { Router }  from 'express';
import { body }     from 'express-validator';
import passport     from '../config/passport';
import * as ctrl    from '../controllers/auth.controller';
import { protect }  from '../middlewares/auth.middleware';
import { authLimiter } from '../middlewares/rateLimiter.middleware';
import { validate } from '../middlewares/validate.middleware';

const router = Router();

router.post('/register',
  requireRegistrationProof, authLimiter,
  [
    body('handle').trim().isLength({ min: 3, max: 50 }).matches(/^[a-zA-Z0-9_]+$/).withMessage('Handle may only contain letters, numbers, underscores'),
    body('email').isEmail().trim().toLowerCase(),
    body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
    body('display_name').optional().trim().isLength({ max: 100 }),
  ],
  validate,
  ctrl.register
);

router.post('/login',
  loginGuard, authLimiter,
  [
    body('identifier').trim().notEmpty().withMessage('Email or handle required'),
    body('password').notEmpty().withMessage('Password required'),
  ],
  validate,
  ctrl.login
);

router.post('/refresh', [body('refresh_token').notEmpty()], validate, ctrl.refreshToken);
router.post('/logout', protect, ctrl.logout);
router.get('/verify-email', ctrl.verifyEmail);

router.post('/forgot-password',
  authLimiter,
  [body('email').isEmail().trim().toLowerCase()],
  validate,
  ctrl.forgotPassword
);

router.post('/reset-password',
  authLimiter,
  [body('token').notEmpty(), body('password').isLength({ min: 8 })],
  validate,
  ctrl.resetPassword
);

router.get('/me', protect, ctrl.getMe);

export default router;
