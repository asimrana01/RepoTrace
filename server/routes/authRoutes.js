import { Router } from 'express';
import {
  handleGitHubCallback,
  logout,
  startGitHubAuth,
} from '../controllers/authController.js';

const router = Router();

router.get('/github', startGitHubAuth);
router.get('/github/callback', handleGitHubCallback);
router.post('/logout', logout);

export default router;
