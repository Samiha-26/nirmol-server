import express from 'express';
import ServiceArea from '../models/ServiceArea.js';
import CollectionRequest from '../models/CollectionRequest.js';
import { verifyToken, requireRole } from '../middlewares/auth.js';
import { serviceAreaSchema, serviceAreaUpdateSchema } from '../utils/validators.js';
import { parsePagination } from '../utils/helpers.js';

const router = express.Router();

// Public: list active service areas (used on Customer request pickup form)
router.get('/api/areas', async (req, res, next) => {
  try {
    const filter = { isActive: true };
    if (req.query.district) {
      filter.cityOrDistrict = new RegExp(`^${req.query.district.trim()}$`, 'i');
    }

    const areas = await ServiceArea.find(filter).sort({ cityOrDistrict: 1, name: 1 });
    res.json({ areas });
  } catch (err) {
    next(err);
  }
});

// Admin: list all service areas with search, status filter, and pagination
router.get('/api/admin/areas', verifyToken, requireRole('admin'), async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = {};

    if (req.query.search) {
      const regex = new RegExp(req.query.search.trim(), 'i');
      filter.$or = [{ name: regex }, { cityOrDistrict: regex }, { description: regex }];
    }

    if (req.query.status === 'active') filter.isActive = true;
    if (req.query.status === 'inactive') filter.isActive = false;

    const [areas, total] = await Promise.all([
      ServiceArea.find(filter).sort({ cityOrDistrict: 1, name: 1 }).skip(skip).limit(limit),
      ServiceArea.countDocuments(filter),
    ]);

    res.json({
      areas,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Admin: create service area
router.post('/api/admin/areas', verifyToken, requireRole('admin'), async (req, res, next) => {
  try {
    const parsed = serviceAreaSchema.parse(req.body);
    const area = await ServiceArea.create(parsed);

    res.status(201).json({
      message: 'Service area created successfully',
      area,
    });
  } catch (err) {
    next(err);
  }
});

// Admin: update service area
router.patch('/api/admin/areas/:id', verifyToken, requireRole('admin'), async (req, res, next) => {
  try {
    const parsed = serviceAreaUpdateSchema.parse(req.body);
    const area = await ServiceArea.findByIdAndUpdate(
      req.params.id,
      { $set: parsed },
      { new: true, runValidators: true }
    );

    if (!area) {
      return res.status(404).json({ error: 'Not Found', message: 'Service area not found' });
    }

    res.json({
      message: 'Service area updated successfully',
      area,
    });
  } catch (err) {
    next(err);
  }
});

// Admin: delete unused service area or deactivate if already used
router.delete('/api/admin/areas/:id', verifyToken, requireRole('admin'), async (req, res, next) => {
  try {
    const area = await ServiceArea.findById(req.params.id);
    if (!area) {
      return res.status(404).json({ error: 'Not Found', message: 'Service area not found' });
    }

    const usedInRequest = await CollectionRequest.exists({ serviceAreaId: area._id });
    if (usedInRequest) {
      area.isActive = false;
      await area.save();
      return res.json({
        action: 'deactivated',
        message: 'Service area has existing requests, so it was deactivated instead of deleted',
        area,
      });
    }

    await area.deleteOne();
    res.json({
      action: 'deleted',
      message: 'Unused service area deleted successfully',
    });
  } catch (err) {
    next(err);
  }
});

export default router;
