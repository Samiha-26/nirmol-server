import express from 'express';
import mongoose from 'mongoose';
import { getNativeDb } from '../config/db.js';
import { verifyToken } from '../middlewares/auth.js';
import { updateProfileSchema } from '../utils/validators.js';

const router = express.Router();

function buildUserFilter(userId) {
  const filters = [{ id: userId }, { _id: userId }];
  if (mongoose.Types.ObjectId.isValid(userId)) {
    filters.push({ _id: new mongoose.Types.ObjectId(userId) });
  }
  return { $or: filters };
}

// Get current logged-in user's profile
router.get('/api/profile', verifyToken, async (req, res, next) => {
  try {
    const db = getNativeDb();
    const userDoc = await db.collection('user').findOne(buildUserFilter(req.user.id));

    if (!userDoc) {
      return res.json({
        profile: {
          id: req.user.id,
          name: req.user.name,
          email: req.user.email,
          phone: req.user.phone || '',
          image: req.user.image || '',
          address: '',
          role: req.user.role,
        },
      });
    }

    res.json({
      profile: {
        id: String(userDoc._id || userDoc.id),
        name: userDoc.name || '',
        email: userDoc.email || '',
        phone: userDoc.phone || '',
        image: userDoc.image || '',
        address: userDoc.address || '',
        role: String(userDoc.role || 'customer').toLowerCase(),
        createdAt: userDoc.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Update current user's profile (email & role cannot be modified here)
router.patch('/api/profile', verifyToken, async (req, res, next) => {
  try {
    const parsed = updateProfileSchema.parse(req.body);
    const updates = { updatedAt: new Date() };

    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.phone !== undefined) updates.phone = parsed.phone;
    if (parsed.image !== undefined) updates.image = parsed.image;
    if (parsed.address !== undefined) updates.address = parsed.address;

    const db = getNativeDb();
    const result = await db
      .collection('user')
      .findOneAndUpdate(buildUserFilter(req.user.id), { $set: updates }, { returnDocument: 'after' });

    const updatedUser = result?.value || result;
    if (!updatedUser) {
      return res.status(404).json({ error: 'Not Found', message: 'User profile not found' });
    }

    res.json({
      message: 'Profile updated successfully',
      profile: {
        id: String(updatedUser._id || updatedUser.id),
        name: updatedUser.name || '',
        email: updatedUser.email || '',
        phone: updatedUser.phone || '',
        image: updatedUser.image || '',
        address: updatedUser.address || '',
        role: String(updatedUser.role || 'customer').toLowerCase(),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
