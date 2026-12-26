import crypto from 'crypto';
import Notification from '../models/Notification.js';
import { getNativeDb } from '../config/db.js';

export function generateRequestNumber() {
  const year = new Date().getFullYear();
  const randomPart = crypto.randomInt(1000, 9999);
  const timeSuffix = String(Date.now()).slice(-2);
  return `REQ-${year}-${randomPart}${timeSuffix}`;
}

export function roundMoney(amount) {
  return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}

export function parsePagination(query = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 10));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

export async function createNotification({
  userId,
  title,
  message,
  type = 'SYSTEM',
  requestId = null,
  requestNumber = '',
}) {
  if (!userId) return null;
  try {
    return await Notification.create({
      userId: String(userId),
      title,
      message,
      type,
      requestId,
      requestNumber,
    });
  } catch (err) {
    console.error('Failed to create notification:', err.message);
    return null;
  }
}

export async function notifyAdmins({
  title,
  message,
  type = 'NEW_REQUEST',
  requestId = null,
  requestNumber = '',
}) {
  try {
    const db = getNativeDb();
    const admins = await db
      .collection('user')
      .find({ role: { $in: ['admin', 'ADMIN'] } })
      .project({ _id: 1, id: 1 })
      .toArray();

    if (!admins.length) return [];

    const docs = admins.map((admin) => ({
      userId: String(admin._id || admin.id),
      title,
      message,
      type,
      requestId,
      requestNumber,
    }));

    return await Notification.insertMany(docs);
  } catch (err) {
    console.error('Failed to notify admins:', err.message);
    return [];
  }
}
