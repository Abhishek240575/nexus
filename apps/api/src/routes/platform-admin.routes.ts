import { Router } from 'express';
import { protect } from '../middlewares/auth.middleware';
import * as ctrl from '../controllers/platform-admin.controller';

const router = Router();
router.get('/me',                     protect, ctrl.adminMe);
router.get('/org-verification',       protect, ctrl.listOrgVerification);
router.post('/org-verification/:id',  protect, ctrl.reviewOrgVerification);
router.post('/orgs/:handle/unverify', protect, ctrl.unverifyOrg);
router.get('/audit',                  protect, ctrl.auditTrail);
export default router;
