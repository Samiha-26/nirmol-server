import express from 'express';
import CollectionRequest from '../models/CollectionRequest.js';
import WasteCategory from '../models/WasteCategory.js';
import ServiceArea from '../models/ServiceArea.js';
import Payment from '../models/Payment.js';
import { verifyToken, requireRole } from '../middlewares/auth.js';
import { createRequestSchema } from '../utils/validators.js';
import {
  generateRequestNumber,
  roundMoney,
  parsePagination,
  createNotification,
  notifyAdmins,
} from '../utils/helpers.js';

const router = express.Router();

const CANCELLABLE_STATUSES = ['REQUESTED', 'APPROVED', 'SCHEDULED'];

// Customer: dashboard overview stats & recent requests
router.get(
  '/api/customer/overview',
  verifyToken,
  requireRole('customer'),
  async (req, res, next) => {
    try {
      const customerId = req.user.id;

      const [statusAgg, weightAgg, paidAgg, recentRequests, awaitingPayment] = await Promise.all([
        CollectionRequest.aggregate([
          { $match: { customerId } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        CollectionRequest.aggregate([
          {
            $match: {
              customerId,
              status: { $in: ['COLLECTED', 'AWAITING_PAYMENT', 'PAID', 'COMPLETED'] },
            },
          },
          { $group: { _id: null, totalWeight: { $sum: '$totalActualWeight' } } },
        ]),
        Payment.aggregate([
          { $match: { customerId, status: 'PAID' } },
          { $group: { _id: null, totalPaid: { $sum: '$amount' } } },
        ]),
        CollectionRequest.find({ customerId }).sort({ createdAt: -1 }).limit(5),
        CollectionRequest.findOne({
          customerId,
          status: 'AWAITING_PAYMENT',
          paymentStatus: { $ne: 'PAID' },
        }).sort({ updatedAt: -1 }),
      ]);

      const statusBreakdown = {};
      let totalRequests = 0;
      for (const row of statusAgg) {
        statusBreakdown[row._id] = row.count;
        totalRequests += row.count;
      }

      res.json({
        summary: {
          totalRequests,
          pendingRequests: statusBreakdown.REQUESTED || 0,
          scheduledPickups: statusBreakdown.SCHEDULED || 0,
          completedCollections: statusBreakdown.COMPLETED || 0,
          totalWasteCollected: roundMoney(weightAgg[0]?.totalWeight || 0),
          totalAmountPaid: roundMoney(paidAgg[0]?.totalPaid || 0),
        },
        statusBreakdown,
        awaitingPayment,
        recentRequests,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Customer: create a new waste collection request
router.post('/api/requests', verifyToken, requireRole('customer'), async (req, res, next) => {
  try {
    const parsed = createRequestSchema.parse(req.body);

    const area = await ServiceArea.findOne({ _id: parsed.serviceAreaId, isActive: true });
    if (!area) {
      return res.status(400).json({
        error: 'Invalid Service Area',
        message: 'Please select an active service area',
      });
    }

    const categoryIds = [...new Set(parsed.items.map((item) => item.categoryId))];
    const categories = await WasteCategory.find({
      _id: { $in: categoryIds },
      isActive: true,
    });

    if (categories.length !== categoryIds.length) {
      return res.status(400).json({
        error: 'Invalid Category',
        message: 'One or more selected waste categories are inactive or not found',
      });
    }

    const categoryMap = new Map(categories.map((cat) => [String(cat._id), cat]));

    let totalEstimatedWeight = 0;
    let estimatedFee = 0;

    const items = parsed.items.map((entry) => {
      const cat = categoryMap.get(entry.categoryId);
      const weight = roundMoney(entry.estimatedWeight);
      totalEstimatedWeight += weight;
      estimatedFee += weight * cat.pricePerKg;

      return {
        categoryId: cat._id,
        categoryName: cat.name,
        unitPrice: cat.pricePerKg,
        estimatedWeight: weight,
        description: entry.description || '',
        wasteImage: entry.wasteImage || '',
        processingStatus: 'PENDING',
      };
    });

    const requestNumber = generateRequestNumber();

    const newRequest = await CollectionRequest.create({
      requestNumber,
      customerId: req.user.id,
      customerName: req.user.name || 'Customer',
      customerEmail: req.user.email,
      customerPhone: req.user.phone || '',
      items,
      serviceAreaId: area._id,
      areaName: area.name,
      cityOrDistrict: area.cityOrDistrict,
      pickupAddress: parsed.pickupAddress,
      preferredDate: new Date(parsed.preferredDate),
      preferredTimeSlot: parsed.preferredTimeSlot,
      instructions: parsed.instructions || '',
      totalEstimatedWeight: roundMoney(totalEstimatedWeight),
      estimatedFee: roundMoney(estimatedFee),
      status: 'REQUESTED',
      paymentStatus: 'UNPAID',
      statusHistory: [
        {
          status: 'REQUESTED',
          note: 'Collection request submitted by customer',
          updatedBy: req.user.id,
        },
      ],
    });

    await notifyAdmins({
      title: 'New Collection Request',
      message: `${newRequest.customerName} submitted ${requestNumber} in ${area.name}, ${area.cityOrDistrict}.`,
      type: 'NEW_REQUEST',
      requestId: newRequest._id,
      requestNumber,
    });

    res.status(201).json({
      message: 'Waste collection request submitted successfully',
      request: newRequest,
    });
  } catch (err) {
    next(err);
  }
});

// Customer: list own collection requests with search, status filter, sort, and pagination
router.get('/api/requests', verifyToken, requireRole('customer'), async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = { customerId: req.user.id };

    if (req.query.search) {
      filter.requestNumber = new RegExp(req.query.search.trim(), 'i');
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
});

// Customer: view details of own request
router.get('/api/requests/:id', verifyToken, requireRole('customer'), async (req, res, next) => {
  try {
    const request = await CollectionRequest.findOne({
      _id: req.params.id,
      customerId: req.user.id,
    });

    if (!request) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Collection request not found',
      });
    }

    res.json({ request });
  } catch (err) {
    next(err);
  }
});

// Customer: cancel own request before collection starts
router.patch(
  '/api/requests/:id/cancel',
  verifyToken,
  requireRole('customer'),
  async (req, res, next) => {
    try {
      const request = await CollectionRequest.findOne({
        _id: req.params.id,
        customerId: req.user.id,
      });

      if (!request) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Collection request not found',
        });
      }

      if (!CANCELLABLE_STATUSES.includes(request.status)) {
        return res.status(400).json({
          error: 'Cannot Cancel',
          message: `Requests in ${request.status} status can no longer be cancelled`,
        });
      }

      const reason = String(req.body?.reason || 'Cancelled by customer').trim();
      request.status = 'CANCELLED';
      request.cancellationReason = reason;
      request.statusHistory.push({
        status: 'CANCELLED',
        note: reason,
        updatedBy: req.user.id,
      });
      await request.save();

      if (request.assignedOperatorId) {
        await createNotification({
          userId: request.assignedOperatorId,
          title: 'Assigned Pickup Cancelled',
          message: `Customer cancelled request ${request.requestNumber}.`,
          type: 'REQUEST_CANCELLED',
          requestId: request._id,
          requestNumber: request.requestNumber,
        });
      }

      res.json({
        message: 'Collection request cancelled successfully',
        request,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
