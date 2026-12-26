import express from 'express';
import crypto from 'crypto';
import mongoose from 'mongoose';
import CollectionRequest from '../models/CollectionRequest.js';
import { getNativeDb } from '../config/db.js';
import { verifyToken, requireRole } from '../middlewares/auth.js';
import {
  createOperatorSchema,
  updateOperatorSchema,
  rejectRequestSchema,
} from '../utils/validators.js';
import { parsePagination, roundMoney, createNotification } from '../utils/helpers.js';

const router = express.Router();

const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:3000';
const PRE_COLLECTION_STATUSES = ['REQUESTED', 'APPROVED', 'SCHEDULED'];

function buildUserFilter(id) {
  const filters = [{ id }, { _id: id }];
  if (mongoose.Types.ObjectId.isValid(id)) {
    filters.push({ _id: new mongoose.Types.ObjectId(id) });
  }
  return { $or: filters };
}

function hashPasswordBetterAuth(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.scryptSync(password.normalize('NFKC'), salt, 64, {
    N: 16384,
    r: 16,
    p: 1,
    maxmem: 128 * 16384 * 16 * 2,
  });
  return `${salt}:${key.toString('hex')}`;
}

// =====================================================
// ADMIN: MANAGE OPERATORS
// =====================================================

router.get('/api/admin/operators', verifyToken, requireRole('admin'), async (req, res, next) => {
  try {
    const db = getNativeDb();
    const { page, limit, skip } = parsePagination(req.query);
    const filter = { role: { $in: ['operator', 'OPERATOR'] } };

    if (req.query.search) {
      const regex = new RegExp(req.query.search.trim(), 'i');
      filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
    }

    if (req.query.status === 'active') filter.isActive = { $ne: false };
    if (req.query.status === 'inactive') filter.isActive = false;

    const usersCollection = db.collection('user');
    const [rawOperators, total] = await Promise.all([
      usersCollection.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
      usersCollection.countDocuments(filter),
    ]);

    const operatorIds = rawOperators.map((op) => String(op._id || op.id));
    const statsAgg = operatorIds.length
      ? await CollectionRequest.aggregate([
          { $match: { assignedOperatorId: { $in: operatorIds } } },
          {
            $group: {
              _id: '$assignedOperatorId',
              assignedCount: { $sum: 1 },
              completedCount: {
                $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] },
              },
              totalCollectedWeight: { $sum: '$totalActualWeight' },
            },
          },
        ])
      : [];

    const statsMap = new Map(statsAgg.map((row) => [row._id, row]));

    const operators = rawOperators.map((op) => {
      const id = String(op._id || op.id);
      const stat = statsMap.get(id);
      return {
        id,
        name: op.name || '',
        email: op.email || '',
        phone: op.phone || '',
        image: op.image || '',
        role: 'operator',
        isActive: op.isActive !== false,
        createdAt: op.createdAt,
        stats: {
          assignedCount: stat?.assignedCount || 0,
          completedCount: stat?.completedCount || 0,
          totalCollectedWeight: roundMoney(stat?.totalCollectedWeight || 0),
        },
      };
    });

    res.json({
      operators,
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

router.get(
  '/api/admin/operators/:id',
  verifyToken,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const db = getNativeDb();
      const op = await db.collection('user').findOne({
        ...buildUserFilter(req.params.id),
        role: { $in: ['operator', 'OPERATOR'] },
      });

      if (!op) {
        return res.status(404).json({ error: 'Not Found', message: 'Operator not found' });
      }

      const opId = String(op._id || op.id);
      const assignedRequests = await CollectionRequest.find({ assignedOperatorId: opId })
        .sort({ createdAt: -1 })
        .limit(20);

      const completedCount = assignedRequests.filter((r) => r.status === 'COMPLETED').length;
      const totalCollectedWeight = roundMoney(
        assignedRequests.reduce((sum, r) => sum + (r.totalActualWeight || 0), 0)
      );

      res.json({
        operator: {
          id: opId,
          name: op.name || '',
          email: op.email || '',
          phone: op.phone || '',
          image: op.image || '',
          role: 'operator',
          isActive: op.isActive !== false,
          createdAt: op.createdAt,
        },
        stats: {
          assignedCount: assignedRequests.length,
          completedCount,
          totalCollectedWeight,
        },
        assignedRequests,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/api/admin/operators', verifyToken, requireRole('admin'), async (req, res, next) => {
  try {
    const parsed = createOperatorSchema.parse(req.body);
    const db = getNativeDb();
    const usersCol = db.collection('user');

    const existing = await usersCol.findOne({ email: parsed.email });
    if (existing) {
      return res.status(409).json({
        error: 'Duplicate Email',
        message: 'An account with this email already exists',
      });
    }

    let createdUser = null;

    // Try Better Auth's sign-up endpoint first so password hashing is 100% synced
    try {
      const response = await fetch(`${CLIENT_URL}/api/auth/sign-up/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: parsed.name,
          email: parsed.email,
          password: parsed.password,
        }),
      });

      if (response.ok) {
        createdUser = await usersCol.findOne({ email: parsed.email });
      }
    } catch {
      // Fallback to direct DB creation below if client server isn't reachable
    }

    if (createdUser) {
      await usersCol.updateOne(
        { _id: createdUser._id },
        {
          $set: {
            role: 'operator',
            phone: parsed.phone,
            image: parsed.image || '',
            isActive: true,
            updatedAt: new Date(),
          },
        }
      );
      createdUser = await usersCol.findOne({ _id: createdUser._id });
    } else {
      const now = new Date();
      const userObjectId = new mongoose.Types.ObjectId();
      await usersCol.insertOne({
        _id: userObjectId,
        name: parsed.name,
        email: parsed.email,
        emailVerified: true,
        phone: parsed.phone,
        image: parsed.image || '',
        role: 'operator',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });

      await db.collection('account').insertOne({
        _id: new mongoose.Types.ObjectId(),
        accountId: String(userObjectId),
        providerId: 'credential',
        userId: userObjectId,
        password: hashPasswordBetterAuth(parsed.password),
        createdAt: now,
        updatedAt: now,
      });

      createdUser = await usersCol.findOne({ _id: userObjectId });
    }

    res.status(201).json({
      message: 'Operator account created successfully',
      operator: {
        id: String(createdUser._id || createdUser.id),
        name: createdUser.name,
        email: createdUser.email,
        phone: createdUser.phone || parsed.phone,
        image: createdUser.image || '',
        role: 'operator',
        isActive: true,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/api/admin/operators/:id',
  verifyToken,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const parsed = updateOperatorSchema.parse(req.body);
      const db = getNativeDb();
      const updates = { updatedAt: new Date() };

      if (parsed.name !== undefined) updates.name = parsed.name;
      if (parsed.phone !== undefined) updates.phone = parsed.phone;
      if (parsed.image !== undefined) updates.image = parsed.image;
      if (parsed.isActive !== undefined) updates.isActive = parsed.isActive;

      const result = await db.collection('user').findOneAndUpdate(
        { ...buildUserFilter(req.params.id), role: { $in: ['operator', 'OPERATOR'] } },
        { $set: updates },
        { returnDocument: 'after' }
      );

      const updated = result?.value || result;
      if (!updated) {
        return res.status(404).json({ error: 'Not Found', message: 'Operator not found' });
      }

      res.json({
        message: 'Operator updated successfully',
        operator: {
          id: String(updated._id || updated.id),
          name: updated.name,
          email: updated.email,
          phone: updated.phone || '',
          image: updated.image || '',
          role: 'operator',
          isActive: updated.isActive !== false,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/api/admin/operators/:id',
  verifyToken,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const db = getNativeDb();
      const usersCol = db.collection('user');
      const op = await usersCol.findOne({
        ...buildUserFilter(req.params.id),
        role: { $in: ['operator', 'OPERATOR'] },
      });

      if (!op) {
        return res.status(404).json({ error: 'Not Found', message: 'Operator not found' });
      }

      const opId = String(op._id || op.id);
      const hasRecords = await CollectionRequest.exists({ assignedOperatorId: opId });

      if (hasRecords) {
        await usersCol.updateOne(
          { _id: op._id },
          { $set: { isActive: false, updatedAt: new Date() } }
        );
        return res.json({
          action: 'deactivated',
          message: 'Operator has existing collection records, so the account was deactivated',
        });
      }

      await Promise.all([
        usersCol.deleteOne({ _id: op._id }),
        db.collection('account').deleteMany({ $or: [{ userId: op._id }, { userId: opId }] }),
        db.collection('session').deleteMany({ $or: [{ userId: op._id }, { userId: opId }] }),
      ]);

      res.json({
        action: 'deleted',
        message: 'Unused operator account deleted successfully',
      });
    } catch (err) {
      next(err);
    }
  }
);

// =====================================================
// ADMIN: MANAGE COLLECTION REQUESTS
// =====================================================

router.get('/api/admin/requests', verifyToken, requireRole('admin'), async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = {};

    if (req.query.search) {
      const regex = new RegExp(req.query.search.trim(), 'i');
      filter.$or = [{ requestNumber: regex }, { customerName: regex }, { cityOrDistrict: regex }];
    }

    if (req.query.status && req.query.status !== 'ALL') {
      filter.status = req.query.status.toUpperCase();
    }

    if (req.query.paymentStatus && req.query.paymentStatus !== 'ALL') {
      filter.paymentStatus = req.query.paymentStatus.toUpperCase();
    }

    const sortDir = req.query.sort === 'oldest' ? 1 : -1;

    const [requests, total] = await Promise.all([
      CollectionRequest.find(filter).sort({ createdAt: sortDir }).skip(skip).limit(limit),
      CollectionRequest.countDocuments(filter),
    ]);

    res.json({
      requests,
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

router.get('/api/admin/requests/:id', verifyToken, requireRole('admin'), async (req, res, next) => {
  try {
    const request = await CollectionRequest.findById(req.params.id);
    if (!request) {
      return res.status(404).json({ error: 'Not Found', message: 'Collection request not found' });
    }
    res.json({ request });
  } catch (err) {
    next(err);
  }
});

// Admin: approve request and assign an active Operator
router.patch(
  '/api/admin/requests/:id/approve',
  verifyToken,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const { operatorId } = req.body;
      if (!operatorId) {
        return res.status(400).json({
          error: 'Bad Request',
          message: 'Please select an active operator to assign',
        });
      }

      const request = await CollectionRequest.findById(req.params.id);
      if (!request) {
        return res
          .status(404)
          .json({ error: 'Not Found', message: 'Collection request not found' });
      }

      if (request.status !== 'REQUESTED') {
        return res.status(400).json({
          error: 'Invalid State',
          message: `Only REQUESTED pickups can be approved (current status: ${request.status})`,
        });
      }

      const db = getNativeDb();
      const operator = await db.collection('user').findOne({
        ...buildUserFilter(operatorId),
        role: { $in: ['operator', 'OPERATOR'] },
        isActive: { $ne: false },
      });

      if (!operator) {
        return res.status(400).json({
          error: 'Invalid Operator',
          message: 'Selected operator was not found or is inactive',
        });
      }

      const opId = String(operator._id || operator.id);
      request.assignedOperatorId = opId;
      request.assignedOperatorName = operator.name || 'Operator';
      request.assignedOperatorEmail = operator.email || '';
      request.assignedOperatorPhone = operator.phone || '';
      request.status = 'APPROVED';
      request.statusHistory.push({
        status: 'APPROVED',
        note: `Approved and assigned to ${request.assignedOperatorName}`,
        updatedBy: req.user.id,
      });

      await request.save();

      await Promise.all([
        createNotification({
          userId: request.customerId,
          title: 'Request Approved',
          message: `Your request ${request.requestNumber} was approved and assigned to ${request.assignedOperatorName}.`,
          type: 'REQUEST_APPROVED',
          requestId: request._id,
          requestNumber: request.requestNumber,
        }),
        createNotification({
          userId: opId,
          title: 'New Assigned Pickup',
          message: `You have been assigned pickup ${request.requestNumber} in ${request.areaName}, ${request.cityOrDistrict}.`,
          type: 'REQUEST_APPROVED',
          requestId: request._id,
          requestNumber: request.requestNumber,
        }),
      ]);

      res.json({
        message: 'Request approved and operator assigned successfully',
        request,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: reassign Operator before collection starts
router.patch(
  '/api/admin/requests/:id/reassign',
  verifyToken,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const { operatorId } = req.body;
      if (!operatorId) {
        return res.status(400).json({ error: 'Bad Request', message: 'Operator ID is required' });
      }

      const request = await CollectionRequest.findById(req.params.id);
      if (!request) {
        return res
          .status(404)
          .json({ error: 'Not Found', message: 'Collection request not found' });
      }

      if (!['APPROVED', 'SCHEDULED'].includes(request.status)) {
        return res.status(400).json({
          error: 'Invalid State',
          message: 'Operator can only be reassigned before collection starts',
        });
      }

      const db = getNativeDb();
      const operator = await db.collection('user').findOne({
        ...buildUserFilter(operatorId),
        role: { $in: ['operator', 'OPERATOR'] },
        isActive: { $ne: false },
      });

      if (!operator) {
        return res.status(400).json({
          error: 'Invalid Operator',
          message: 'Selected operator was not found or is inactive',
        });
      }

      const opId = String(operator._id || operator.id);
      request.assignedOperatorId = opId;
      request.assignedOperatorName = operator.name || 'Operator';
      request.assignedOperatorEmail = operator.email || '';
      request.assignedOperatorPhone = operator.phone || '';
      request.statusHistory.push({
        status: request.status,
        note: `Reassigned to operator ${request.assignedOperatorName}`,
        updatedBy: req.user.id,
      });

      await request.save();

      await Promise.all([
        createNotification({
          userId: opId,
          title: 'Pickup Reassigned to You',
          message: `Request ${request.requestNumber} has been assigned to you.`,
          type: 'REQUEST_APPROVED',
          requestId: request._id,
          requestNumber: request.requestNumber,
        }),
        createNotification({
          userId: request.customerId,
          title: 'Operator Updated',
          message: `${request.assignedOperatorName} is now assigned to your pickup ${request.requestNumber}.`,
          type: 'SYSTEM',
          requestId: request._id,
          requestNumber: request.requestNumber,
        }),
      ]);

      res.json({
        message: 'Operator reassigned successfully',
        request,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: reject request before collection starts
router.patch(
  '/api/admin/requests/:id/reject',
  verifyToken,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const parsed = rejectRequestSchema.parse(req.body);
      const request = await CollectionRequest.findById(req.params.id);

      if (!request) {
        return res
          .status(404)
          .json({ error: 'Not Found', message: 'Collection request not found' });
      }

      if (!PRE_COLLECTION_STATUSES.includes(request.status)) {
        return res.status(400).json({
          error: 'Invalid State',
          message: 'Cannot reject a request after collection has started',
        });
      }

      request.status = 'REJECTED';
      request.rejectionReason = parsed.reason;
      request.statusHistory.push({
        status: 'REJECTED',
        note: parsed.reason,
        updatedBy: req.user.id,
      });

      await request.save();

      await createNotification({
        userId: request.customerId,
        title: 'Request Rejected',
        message: `Your request ${request.requestNumber} was rejected. Reason: ${parsed.reason}`,
        type: 'REQUEST_REJECTED',
        requestId: request._id,
        requestNumber: request.requestNumber,
      });

      res.json({
        message: 'Collection request rejected',
        request,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
