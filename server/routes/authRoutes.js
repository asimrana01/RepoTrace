import { Router } from 'express';
import {
  handleGitHubCallback,
  logout,
  startGitHubAuth,
} from '../controllers/authController.js';
import { requireCsrf } from '../middleware/csrfProtection.js';

const router = Router();

router.get('/github', startGitHubAuth);
router.get('/github/callback', handleGitHubCallback);
router.post('/logout', requireCsrf, logout);

export default router;
