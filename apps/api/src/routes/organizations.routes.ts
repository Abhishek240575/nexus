import { Router } from 'express';
import { protect, optionalAuth } from '../middlewares/auth.middleware';
import * as ctrl from '../controllers/organizations.controller';

const router = Router();
router.get('/search',  optionalAuth, ctrl.searchOrgs);
router.get('/mine',    protect,      ctrl.myOrgs);
router.post('/',       protect,      ctrl.createOrg);
router.get('/:handle',          optionalAuth, ctrl.getOrg);
router.patch('/:handle',        protect,      ctrl.updateOrg);
router.post('/:handle/follow',  protect,      ctrl.followOrg);
router.get('/:handle/feed',     optionalAuth, ctrl.getOrgFeed);
router.get('/:handle/members',  optionalAuth, ctrl.listMembers);
router.post('/:handle/members', protect,      ctrl.addMember);
router.delete('/:handle/members/:userHandle', protect, ctrl.removeMember);
router.get('/:handle/analytics', protect,     ctrl.analytics);
router.post('/:handle/verification-request', protect, ctrl.requestVerification);
export default router;
