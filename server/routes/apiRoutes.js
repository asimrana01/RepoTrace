import { Router } from 'express';
import { getCurrentUser } from '../controllers/userController.js';
import { getUserRepos } from '../controllers/repoController.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();

router.get('/me', requireAuth, getCurrentUser);
router.get('/repos', requireAuth, getUserRepos);

export default router;
