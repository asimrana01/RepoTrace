import mongoose from 'mongoose';
import { SESSION_COOKIE_NAME, getCookieOptions } from '../config/session.js';
import { User } from '../models/User.js';

function clearInvalidSession(req, res) {
  return new Promise((resolve) => {
    const finish = () => {
      res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions());
      resolve();
    };

    if (!req.session) {
      finish();
      return;
    }

    req.session.destroy(() => finish());
  });
}

export async function getCurrentUser(req, res) {
  const { userId } = req.session;

  if (!mongoose.isValidObjectId(userId)) {
    await clearInvalidSession(req, res);
    return res.status(401).json({ error: 'Session is no longer valid.' });
  }

  const user = await User.findById(userId)
    .select('githubId username name avatarUrl -_id')
    .lean();

  if (!user) {
    await clearInvalidSession(req, res);
    return res.status(401).json({ error: 'Session is no longer valid.' });
  }

  return res.status(200).json({
    user: {
      githubId: user.githubId,
      username: user.username,
      name: user.name,
      avatarUrl: user.avatarUrl,
    },
  });
}
