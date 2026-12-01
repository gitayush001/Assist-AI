import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export async function auth(req, res, next) {
  const authorization = req.headers.authorization || '';
  const token = authorization.startsWith('Bearer ')
    ? authorization.slice(7).trim()
    : null;

  if (!token) {
    return res.status(401).json({ message: 'Please sign in to continue.' });
  }

  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    return res.status(500).json({
      message: 'Authentication is not configured on the server.'
    });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ['HS256']
    });

    if (!payload.id) {
      return res.status(401).json({
        message: 'Invalid session. Please sign in again.'
      });
    }

    // Always load the current account from MongoDB. Do not trust a role
    // or account status stored only in an older JWT.
    const user = await User.findById(payload.id).select('name role isActive');

    if (!user || !user.isActive) {
      return res.status(401).json({
        message: 'Account is unavailable. Please sign in again.'
      });
    }

    if (!['customer', 'admin'].includes(user.role)) {
      return res.status(403).json({
        message: 'This account does not have permission to use the application.'
      });
    }

    req.user = {
      id: user.id,
      role: user.role,
      name: user.name
    };

    return next();
  } catch (error) {
    // Invalid, expired, malformed, or no-longer-valid account tokens.
    if (error.name === 'JsonWebTokenError' ||
        error.name === 'TokenExpiredError' ||
        error.name === 'CastError') {
      return res.status(401).json({
        message: 'Session expired or invalid. Please sign in again.'
      });
    }

    return next(error);
  }
}

export function adminOnly(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({
      message: 'Administrator access required.'
    });
  }

  return next();
}
