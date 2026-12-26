import express from 'express';
import RecyclingCenter from '../models/RecyclingCenter.js';
import { verifyToken, requireRole } from '../middlewares/auth.js';
import { recyclingCenterSchema } from '../utils/validators.js';

const router = express.Router();

// Authenticated users (Operator/Admin): list active recycling centers
router.get('/api/recycling-centers', verifyToken, async (req, res, next) => {
  try {
    const centers = await RecyclingCenter.find({ isActive: true }).sort({ name: 1 });
    res.json({ centers });
  } catch (err) {
    next(err);
  }
});

// Admin: list all recycling centers
router.get(
  '/api/admin/recycling-centers',
  verifyToken,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const centers = await RecyclingCenter.find().sort({ createdAt: -1 });
      res.json({ centers });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: create recycling center
router.post(
  '/api/admin/recycling-centers',
  verifyToken,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const parsed = recyclingCenterSchema.parse(req.body);
      const center = await RecyclingCenter.create(parsed);
      res.status(201).json({
        message: 'Recycling center created successfully',
        center,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: update recycling center
router.patch(
  '/api/admin/recycling-centers/:id',
  verifyToken,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const parsed = recyclingCenterSchema.partial().parse(req.body);
      const center = await RecyclingCenter.findByIdAndUpdate(
        req.params.id,
        { $set: parsed },
        { new: true, runValidators: true }
      );
      if (!center) {
        return res.status(404).json({ error: 'Not Found', message: 'Recycling center not found' });
      }
      res.json({
        message: 'Recycling center updated successfully',
        center,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
