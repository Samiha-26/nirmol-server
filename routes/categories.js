import express from 'express';
import WasteCategory from '../models/WasteCategory.js';
import CollectionRequest from '../models/CollectionRequest.js';
import { verifyToken, requireRole } from '../middlewares/auth.js';
import { categorySchema, categoryUpdateSchema } from '../utils/validators.js';
import { parsePagination } from '../utils/helpers.js';

const router = express.Router();

function normalizeExamples(examples) {
  if (Array.isArray(examples)) {
    return examples.map((item) => item.trim()).filter(Boolean);
  }
  if (typeof examples === 'string') {
    return examples
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

// Public: list active waste categories
router.get('/api/categories', async (req, res, next) => {
  try {
    const categories = await WasteCategory.find({ isActive: true }).sort({ createdAt: 1 });
    res.json({ categories });
  } catch (err) {
    next(err);
  }
});

// Public: single category details
router.get('/api/categories/:id', async (req, res, next) => {
  try {
    const category = await WasteCategory.findById(req.params.id);
    if (!category) {
      return res.status(404).json({ error: 'Not Found', message: 'Waste category not found' });
    }
    res.json({ category });
  } catch (err) {
    next(err);
  }
});

// Admin: list all categories with search, status filter, and pagination
router.get('/api/admin/categories', verifyToken, requireRole('admin'), async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = {};

    if (req.query.search) {
      const regex = new RegExp(req.query.search.trim(), 'i');
      filter.$or = [{ name: regex }, { description: regex }];
    }

    if (req.query.status === 'active') filter.isActive = true;
    if (req.query.status === 'inactive') filter.isActive = false;

    const [categories, total] = await Promise.all([
      WasteCategory.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      WasteCategory.countDocuments(filter),
    ]);

    res.json({
      categories,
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

// Admin: create waste category
router.post('/api/admin/categories', verifyToken, requireRole('admin'), async (req, res, next) => {
  try {
    const parsed = categorySchema.parse(req.body);
    const category = await WasteCategory.create({
      ...parsed,
      examples: normalizeExamples(parsed.examples),
    });

    res.status(201).json({
      message: 'Waste category created successfully',
      category,
    });
  } catch (err) {
    next(err);
  }
});

// Admin: update waste category
router.patch(
  '/api/admin/categories/:id',
  verifyToken,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const parsed = categoryUpdateSchema.parse(req.body);
      if (parsed.examples !== undefined) {
        parsed.examples = normalizeExamples(parsed.examples);
      }

      const category = await WasteCategory.findByIdAndUpdate(
        req.params.id,
        { $set: parsed },
        { new: true, runValidators: true }
      );

      if (!category) {
        return res.status(404).json({ error: 'Not Found', message: 'Waste category not found' });
      }

      res.json({
        message: 'Waste category updated successfully',
        category,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: delete unused category, or deactivate if already used in collection requests
router.delete(
  '/api/admin/categories/:id',
  verifyToken,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const category = await WasteCategory.findById(req.params.id);
      if (!category) {
        return res.status(404).json({ error: 'Not Found', message: 'Waste category not found' });
      }

      const usedInRequest = await CollectionRequest.exists({
        'items.categoryId': category._id,
      });

      if (usedInRequest) {
        category.isActive = false;
        await category.save();
        return res.json({
          action: 'deactivated',
          message:
            'Category is used in existing collection records, so it was deactivated instead of deleted',
          category,
        });
      }

      await category.deleteOne();
      res.json({
        action: 'deleted',
        message: 'Unused waste category deleted successfully',
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
