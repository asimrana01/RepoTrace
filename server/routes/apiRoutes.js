import { watchRuns } from '../runner/progress.js';
import { activity } from '../controllers/activityController.js';
import { dispatchTest, testStatus } from '../controllers/demoActions.js';
import { Router } from 'express';
import { getCurrentUser } from '../controllers/userController.js';
import { getUserRepos } from '../controllers/repoController.js';
import {
  createProject,
  deleteProject,
  getProject,
  listProjects,
} from '../controllers/projectController.js';
import { listProjectRuns } from '../controllers/runController.js';
import { requireCsrf } from '../middleware/csrfProtection.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();

router.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

router.get('/run-events', requireAuth, watchRuns);
router.get('/activity', requireAuth, activity);
router.get('/me', requireAuth, getCurrentUser);
router.get('/repos', requireAuth, getUserRepos);
router.get('/projects', requireAuth, listProjects);
router.post('/projects', requireAuth, requireCsrf, createProject);
router.get('/projects/:id', requireAuth, getProject);
router.get('/projects/:id/runs', requireAuth, listProjectRuns);
router.post('/projects/:id/test-runs', requireAuth, requireCsrf, dispatchTest);
router.get('/projects/:id/test-runs/:runId', requireAuth, testStatus);
router.delete('/projects/:id', requireAuth, requireCsrf, deleteProject);

export default router;
