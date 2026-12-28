import mongoose from 'mongoose';
import { destroySessionAndClearCookie } from '../config/session.js';
import { generateCsrfToken } from '../middleware/csrfProtection.js';
import { User } from '../models/User.js';

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((err) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });
}

export async function getCurrentUser(req, res) {
  const { userId } = req.session;

  if (!mongoose.isValidObjectId(userId)) {
    await destroySessionAndClearCookie(req, res);
    return res.status(401).json({ error: 'Session is no longer valid.' });
  }

  const user = await User.findById(userId)
    .select('githubId username name avatarUrl -_id')
    .lean();

  if (!user) {
    await destroySessionAndClearCookie(req, res);
    return res.status(401).json({ error: 'Session is no longer valid.' });
  }

  if (typeof req.session.csrfToken !== 'string' || req.session.csrfToken.length === 0) {
    req.session.csrfToken = generateCsrfToken();
    await saveSession(req);
  }

  return res.status(200).json({
    user: {
      githubId: user.githubId,
      username: user.username,
      name: user.name,
      avatarUrl: user.avatarUrl,
    },
    csrfToken: req.session.csrfToken,
  });
}
