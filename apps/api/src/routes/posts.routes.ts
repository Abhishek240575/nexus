import * as top from '../controllers/top.controller';
import { createThread } from '../controllers/threads.controller';
import * as discover from '../controllers/discover.controller';
import { Router } from 'express';
import { body }   from 'express-validator';
import * as ctrl  from '../controllers/posts.controller';
import { getForYouFeed } from '../controllers/foryou.controller';
import { protect, optionalAuth } from '../middlewares/auth.middleware';
import { postLimiter }           from '../middlewares/rateLimiter.middleware';
import { validate }              from '../middlewares/validate.middleware';

const router = Router();

// â”€â”€â”€ Feed â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get('/feed',         protect,      ctrl.getHomeFeed);
router.get('/feed/explore', optionalAuth, discover.exploreFeed);
router.get('/feed/foryou',  protect,      getForYouFeed);
router.get('/feed/top', protect, top.getTopFeed);

// â”€â”€â”€ Posts CRUD â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.post('/',
  protect,
  postLimiter,
  [
    body('content').optional({ nullable: true }).isString().isLength({ max: 280 }).withMessage('Max 280 characters'),
    body('media_urls').optional().isArray(),
    body('reply_to_id').optional().isUUID(),
    body('quote_of_id').optional().isUUID(),
    body('scheduled_at').optional().isISO8601(),
  ],
  validate,
  ctrl.createPost
);

router.post('/thread', protect, postLimiter, createThread);
router.get('/:id',    optionalAuth, ctrl.getPost);
router.patch('/:id',  protect,      ctrl.updatePost);
router.patch('/:id/schedule', protect, ctrl.reschedulePost);
router.post('/:id/hide',   protect, ctrl.hidePost);
router.post('/:id/unhide', protect, ctrl.unhidePost);
router.delete('/:id', protect,      ctrl.deletePost);

// â”€â”€â”€ Replies â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get('/:id/replies', optionalAuth, ctrl.getReplies);

// â”€â”€â”€ Interactions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.post('/:id/like',     protect, ctrl.likePost);
router.post('/:id/repost',   protect, ctrl.repostPost);
router.post('/:id/bookmark', protect, ctrl.bookmarkPost);

// â”€â”€â”€ Bookmarks â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get('/bookmarks/me', protect, ctrl.getBookmarks);

// â”€â”€â”€ Hashtags â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get('/hashtags/trending',  discover.trendingTags);
router.get('/hashtags/:tag/posts', optionalAuth, discover.tagFeed);

export default router;
