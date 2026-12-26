import express from 'express';
import CollectionRequest from '../models/CollectionRequest.js';
import RecyclingCenter from '../models/RecyclingCenter.js';
import { verifyToken, requireRole } from '../middlewares/auth.js';
import {
  schedulePickupSchema,
  recordCollectionSchema,
  recordRecyclingSchema,
} from '../utils/validators.js';
import { parsePagination, roundMoney, createNotification } from '../utils/helpers.js';

const router = express.Router();

// Operator: dashboard overview cards and chart datasets
router.get(
  '/api/operator/overview',
  verifyToken,
  requireRole('operator'),
  async (req, res, next) => {
    try {
      const operatorId = req.user.id;

      const [statusAgg, categoryAgg, monthlyWeightAgg] = await Promise.all([
        CollectionRequest.aggregate([
          { $match: { assignedOperatorId: operatorId } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        CollectionRequest.aggregate([
          {
            $match: {
              assignedOperatorId: operatorId,
              status: { $in: ['COLLECTED', 'AWAITING_PAYMENT', 'PAID', 'COMPLETED'] },
            },
          },
          { $unwind: '$items' },
          {
            $group: {
              _id: '$items.categoryName',
              totalWeight: { $sum: { $ifNull: ['$items.actualWeight', 0] } },
            },
          },
          { $sort: { totalWeight: -1 } },
        ]),
        CollectionRequest.aggregate([
          {
            $match: {
              assignedOperatorId: operatorId,
              collectedAt: { $ne: null },
            },
          },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m', date: '$collectedAt' } },
              totalWeight: { $sum: '$totalActualWeight' },
              collections: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
          { $limit: 12 },
        ]),
      ]);

      const counts = {};
      let totalAssigned = 0;
      for (const row of statusAgg) {
        counts[row._id] = row.count;
        totalAssigned += row.count;
      }

      const collectedCount =
        (counts.COLLECTED || 0) + (counts.AWAITING_PAYMENT || 0) + (counts.PAID || 0);
      const totalCollectedWeight = roundMoney(
        categoryAgg.reduce((sum, item) => sum + (item.totalWeight || 0), 0)
      );

      res.json({
        summary: {
          totalAssigned,
          newAssigned: counts.APPROVED || 0,
          scheduledPickups: counts.SCHEDULED || 0,
          collectedRequests: collectedCount,
          completedRequests: counts.COMPLETED || 0,
          totalCollectedWeight,
        },
        charts: {
          collectionStats: [
            { name: 'New', value: counts.APPROVED || 0 },
            { name: 'Scheduled', value: counts.SCHEDULED || 0 },
            { name: 'Collected / Paid', value: collectedCount },
            { name: 'Completed', value: counts.COMPLETED || 0 },
          ],
          categoryDistribution: categoryAgg.map((row) => ({
            name: row._id,
            weight: roundMoney(row.totalWeight),
          })),
          monthlyWeight: monthlyWeightAgg.map((row) => ({
            month: row._id,
            weight: roundMoney(row.totalWeight),
            collections: row.collections,
          })),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// Operator: list own assigned requests with search, status filter, sort, pagination
router.get(
  '/api/operator/requests',
  verifyToken,
  requireRole('operator'),
  async (req, res, next) => {
    try {
      const { page, limit, skip } = parsePagination(req.query);
      const filter = { assignedOperatorId: req.user.id };

      if (req.query.search) {
        const regex = new RegExp(req.query.search.trim(), 'i');
        filter.$or = [{ requestNumber: regex }, { customerName: regex }, { areaName: regex }];
      }

      if (req.query.status && req.query.status !== 'ALL') {
        filter.status = req.query.status.toUpperCase();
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
  }
);

// Operator: get single assigned request details
router.get(
  '/api/operator/requests/:id',
  verifyToken,
  requireRole('operator'),
  async (req, res, next) => {
    try {
      const request = await CollectionRequest.findOne({
        _id: req.params.id,
        assignedOperatorId: req.user.id,
      });

      if (!request) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Assigned collection request not found',
        });
      }

      res.json({ request });
    } catch (err) {
      next(err);
    }
  }
);

// Operator Step 2: confirm pickup schedule (APPROVED -> SCHEDULED)
router.patch(
  '/api/operator/requests/:id/schedule',
  verifyToken,
  requireRole('operator'),
  async (req, res, next) => {
    try {
      const parsed = schedulePickupSchema.parse(req.body);
      const request = await CollectionRequest.findOne({
        _id: req.params.id,
        assignedOperatorId: req.user.id,
      });

      if (!request) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Assigned collection request not found',
        });
      }

      if (!['APPROVED', 'SCHEDULED'].includes(request.status)) {
        return res.status(400).json({
          error: 'Invalid State',
          message: `Cannot schedule a request in ${request.status} status`,
        });
      }

      request.scheduledDate = new Date(parsed.scheduledDate);
      request.scheduledTimeSlot = parsed.scheduledTimeSlot;
      request.status = 'SCHEDULED';
      request.statusHistory.push({
        status: 'SCHEDULED',
        note: `Pickup scheduled for ${parsed.scheduledDate} (${parsed.scheduledTimeSlot})`,
        updatedBy: req.user.id,
      });

      await request.save();

      await createNotification({
        userId: request.customerId,
        title: 'Pickup Scheduled',
        message: `Your pickup ${request.requestNumber} is scheduled for ${parsed.scheduledDate} (${parsed.scheduledTimeSlot}).`,
        type: 'PICKUP_SCHEDULED',
        requestId: request._id,
        requestNumber: request.requestNumber,
      });

      res.json({
        message: 'Pickup schedule confirmed successfully',
        request,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Operator Step 3 & D: record actual weights & auto-calculate final fee on backend
router.patch(
  '/api/operator/requests/:id/collect',
  verifyToken,
  requireRole('operator'),
  async (req, res, next) => {
    try {
      const parsed = recordCollectionSchema.parse(req.body);
      const request = await CollectionRequest.findOne({
        _id: req.params.id,
        assignedOperatorId: req.user.id,
      });

      if (!request) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Assigned collection request not found',
        });
      }

      if (request.status !== 'SCHEDULED') {
        return res.status(400).json({
          error: 'Invalid State',
          message: 'Waste collection can only be recorded for SCHEDULED pickups',
        });
      }

      const weightMap = new Map(
        parsed.items.map((entry) => [String(entry.categoryId), roundMoney(entry.actualWeight)])
      );

      let totalActualWeight = 0;
      let finalFee = 0;

      for (const item of request.items) {
        const recordedWeight = weightMap.get(String(item.categoryId));
        if (!recordedWeight || recordedWeight <= 0) {
          return res.status(400).json({
            error: 'Missing Weight',
            message: `Actual collected weight is required for ${item.categoryName}`,
          });
        }

        item.actualWeight = recordedWeight;
        totalActualWeight += recordedWeight;
        // Strict backend calculation using locked unitPrice
        finalFee += recordedWeight * item.unitPrice;
      }

      request.totalActualWeight = roundMoney(totalActualWeight);
      request.finalFee = roundMoney(finalFee);
      request.collectedAt = parsed.collectedAt ? new Date(parsed.collectedAt) : new Date();
      request.collectionProofImage = parsed.collectionProofImage || '';
      request.collectionNotes = parsed.collectionNotes || '';
      request.status = 'AWAITING_PAYMENT';

      request.statusHistory.push(
        {
          status: 'COLLECTED',
          note: `Collected ${request.totalActualWeight} kg on site`,
          updatedBy: req.user.id,
        },
        {
          status: 'AWAITING_PAYMENT',
          note: `Final collection fee calculated: ৳${request.finalFee.toFixed(2)}`,
          updatedBy: req.user.id,
        }
      );

      await request.save();

      await createNotification({
        userId: request.customerId,
        title: 'Waste Collected — Invoice Ready',
        message: `${request.totalActualWeight} kg collected for ${request.requestNumber}. Final fee is ৳${request.finalFee.toFixed(2)}. Please complete payment via Stripe.`,
        type: 'AWAITING_PAYMENT',
        requestId: request._id,
        requestNumber: request.requestNumber,
      });

      res.json({
        message: 'Collection recorded and final fee calculated successfully',
        request,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Operator Step E: list PAID (pending sorting) and COMPLETED (processed) requests
router.get(
  '/api/operator/recycling',
  verifyToken,
  requireRole('operator'),
  async (req, res, next) => {
    try {
      const requests = await CollectionRequest.find({
        assignedOperatorId: req.user.id,
        status: { $in: ['PAID', 'COMPLETED'] },
      }).sort({ updatedAt: -1 });

      res.json({ requests });
    } catch (err) {
      next(err);
    }
  }
);

// Operator Step E: record recyclable vs non-recyclable weights for a category
router.patch(
  '/api/operator/requests/:id/recycling',
  verifyToken,
  requireRole('operator'),
  async (req, res, next) => {
    try {
      const parsed = recordRecyclingSchema.parse(req.body);
      const request = await CollectionRequest.findOne({
        _id: req.params.id,
        assignedOperatorId: req.user.id,
      });

      if (!request) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Assigned collection request not found',
        });
      }

      if (request.status !== 'PAID' || request.paymentStatus !== 'PAID') {
        return res.status(400).json({
          error: 'Payment Required',
          message: 'Recycling can only be recorded after customer payment is verified as PAID',
        });
      }

      const item = request.items.find((i) => String(i.categoryId) === String(parsed.categoryId));
      if (!item) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Waste category item not found in this request',
        });
      }

      const sumWeights = roundMoney(parsed.recyclableWeight + parsed.nonRecyclableWeight);
      const actualWeight = roundMoney(item.actualWeight || 0);

      if (Math.abs(sumWeights - actualWeight) > 0.01) {
        return res.status(400).json({
          error: 'Weight Mismatch',
          message: `Recyclable (${parsed.recyclableWeight} kg) + Non-recyclable (${parsed.nonRecyclableWeight} kg) must equal actual collected weight (${actualWeight} kg)`,
        });
      }

      let centerName = '';
      let centerId = null;
      if (parsed.recyclingCenterId) {
        const center = await RecyclingCenter.findOne({
          _id: parsed.recyclingCenterId,
          isActive: true,
        });
        if (!center) {
          return res.status(400).json({
            error: 'Invalid Recycling Center',
            message: 'Selected recycling center was not found or is inactive',
          });
        }
        centerId = center._id;
        centerName = center.name;
      }

      item.recyclableWeight = roundMoney(parsed.recyclableWeight);
      item.nonRecyclableWeight = roundMoney(parsed.nonRecyclableWeight);
      item.recyclingCenterId = centerId;
      item.recyclingCenterName = centerName;
      item.processingNotes = parsed.processingNotes || '';
      item.processingStatus = 'PROCESSED';
      item.processedAt = new Date();

      await request.save();

      res.json({
        message: `Recycling data saved for ${item.categoryName}`,
        request,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Operator Step 8: mark request as COMPLETED once all categories are PROCESSED
router.patch(
  '/api/operator/requests/:id/complete',
  verifyToken,
  requireRole('operator'),
  async (req, res, next) => {
    try {
      const request = await CollectionRequest.findOne({
        _id: req.params.id,
        assignedOperatorId: req.user.id,
      });

      if (!request) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Assigned collection request not found',
        });
      }

      if (request.status !== 'PAID') {
        return res.status(400).json({
          error: 'Invalid State',
          message: 'Only PAID requests can be marked as COMPLETED',
        });
      }

      const unprocessed = request.items.filter((i) => i.processingStatus !== 'PROCESSED');
      if (unprocessed.length > 0) {
        return res.status(400).json({
          error: 'Incomplete Processing',
          message: `All waste categories must be processed first (${unprocessed.map((i) => i.categoryName).join(', ')} still PENDING)`,
        });
      }

      request.status = 'COMPLETED';
      request.statusHistory.push({
        status: 'COMPLETED',
        note: 'All waste categories sorted and recycled',
        updatedBy: req.user.id,
      });

      await request.save();

      await createNotification({
        userId: request.customerId,
        title: 'Recycling Completed',
        message: `Your collection ${request.requestNumber} has been fully sorted and recycled. View your recycling summary in your dashboard.`,
        type: 'RECYCLING_COMPLETED',
        requestId: request._id,
        requestNumber: request.requestNumber,
      });

      res.json({
        message: 'Collection request marked as COMPLETED',
        request,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
