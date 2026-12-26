import { createRemoteJWKSet, jwtVerify } from 'jose';
import mongoose from 'mongoose';
import 'dotenv/config';
import { getNativeDb } from '../config/db.js';

const CLIENT_URL = (process.env.CLIENT_URL || 'http://localhost:3000').trim().replace(/\/+$/, '');
let JWKS = null;

try {
  JWKS = createRemoteJWKSet(new URL(`${CLIENT_URL}/api/auth/jwks`));
} catch {
  JWKS = null;
}

const SECRET = new TextEncoder().encode(
  process.env.BETTER_AUTH_SECRET || process.env.JWT_SECRET || 'nirmol_dev_jwt_secret_key'
);

async function findLiveUser(payload) {
  try {
    const db = getNativeDb();
    const users = db.collection('user');
    const userId = payload.sub || payload.id;

    if (userId) {
      const queries = [{ id: userId }, { _id: userId }];
      if (mongoose.Types.ObjectId.isValid(userId)) {
        queries.push({ _id: new mongoose.Types.ObjectId(userId) });
      }
      const userDoc = await users.findOne({ $or: queries });
      if (userDoc) return userDoc;
    }

    if (payload.email) {
      return await users.findOne({ email: payload.email.toLowerCase() });
    }
  } catch (err) {
    console.error('Live user lookup error:', err.message);
  }
  return null;
}

export async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Missing or malformed authorization header',
    });
  }

  const token = authHeader.split(' ')[1];

  try {
    let payload = null;
    let verifyError = null;

    if (JWKS) {
      try {
        const result = await jwtVerify(token, JWKS);
        payload = result.payload;
      } catch (err) {
        verifyError = err;
      }
    }

    if (!payload) {
      try {
        const result = await jwtVerify(token, SECRET);
        payload = result.payload;
      } catch (err) {
        verifyError = err;
      }
    }

    if (!payload) {
      throw verifyError || new Error('Token verification failed');
    }

    const liveUser = await findLiveUser(payload);

    if (liveUser && (liveUser.isActive === false || liveUser.status === 'inactive')) {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Your account has been deactivated by an administrator',
      });
    }

    req.user = {
      id: String(liveUser?._id || liveUser?.id || payload.sub || payload.id),
      email: liveUser?.email || payload.email,
      name: liveUser?.name || payload.name || '',
      phone: liveUser?.phone || payload.phone || '',
      image: liveUser?.image || payload.image || '',
      role: String(liveUser?.role || payload.role || 'customer').toLowerCase(),
      isActive: liveUser ? liveUser.isActive !== false : true,
    };

    next();
  } catch (err) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Invalid or expired access token',
      details: err.message,
    });
  }
}

export function requireRole(allowedRoles) {
  const roles = (Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles]).map((r) =>
    r.toLowerCase()
  );

  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Authentication required before checking permissions',
      });
    }

    if (req.user.isActive === false) {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Your account is inactive',
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Forbidden',
        message: `Access denied. Requires one of [${roles.join(', ')}] role`,
      });
    }

    next();
  };
}
