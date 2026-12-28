import { Router } from 'express';
import { getCurrentUser } from '../controllers/userController.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();

router.get('/me', requireAuth, getCurrentUser);

export default router;
