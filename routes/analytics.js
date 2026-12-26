import express from 'express';
import CollectionRequest from '../models/CollectionRequest.js';
import Payment from '../models/Payment.js';
import { getNativeDb } from '../config/db.js';
import { verifyToken, requireRole } from '../middlewares/auth.js';
import { roundMoney } from '../utils/helpers.js';

const router = express.Router();

// Admin: complete dashboard overview + Challenge 3 MongoDB aggregation pipelines
router.get(
  '/api/admin/overview',
  verifyToken,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const db = getNativeDb();
      const usersCol = db.collection('user');

      const [
        totalCustomers,
        totalOperators,
        statusAgg,
        categoryAgg,
        recycledAgg,
        monthlyRequestsAgg,
        monthlyRevenueAgg,
        areaAgg,
        centerAgg,
        totalRevenueAgg,
      ] = await Promise.all([
        usersCol.countDocuments({ role: { $in: ['customer', 'CUSTOMER'] } }),
        usersCol.countDocuments({ role: { $in: ['operator', 'OPERATOR'] } }),
        CollectionRequest.aggregate([
          { $group: { _id: '$status', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
        ]),
        CollectionRequest.aggregate([
          {
            $match: {
              status: { $in: ['COLLECTED', 'AWAITING_PAYMENT', 'PAID', 'COMPLETED'] },
            },
          },
          { $unwind: '$items' },
          {
            $group: {
              _id: '$items.categoryName',
              totalWeight: { $sum: { $ifNull: ['$items.actualWeight', 0] } },
              requestCount: { $sum: 1 },
            },
          },
          { $sort: { totalWeight: -1 } },
        ]),
        CollectionRequest.aggregate([
          { $match: { status: { $in: ['PAID', 'COMPLETED'] } } },
          { $unwind: '$items' },
          { $match: { 'items.processingStatus': 'PROCESSED' } },
          {
            $group: {
              _id: null,
              recyclableWeight: { $sum: { $ifNull: ['$items.recyclableWeight', 0] } },
              nonRecyclableWeight: { $sum: { $ifNull: ['$items.nonRecyclableWeight', 0] } },
            },
          },
        ]),
        CollectionRequest.aggregate([
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
              requests: { $sum: 1 },
              weight: { $sum: { $ifNull: ['$totalActualWeight', 0] } },
            },
          },
          { $sort: { _id: 1 } },
          { $limit: 12 },
        ]),
        Payment.aggregate([
          { $match: { status: 'PAID' } },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: '%Y-%m',
                  date: { $ifNull: ['$paidAt', '$createdAt'] },
                },
              },
              revenue: { $sum: '$amount' },
              transactions: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
          { $limit: 12 },
        ]),
        CollectionRequest.aggregate([
          {
            $group: {
              _id: { area: '$areaName', district: '$cityOrDistrict' },
              requests: { $sum: 1 },
              totalWeight: { $sum: { $ifNull: ['$totalActualWeight', 0] } },
            },
          },
          { $sort: { requests: -1 } },
          { $limit: 10 },
        ]),
        CollectionRequest.aggregate([
          { $unwind: '$items' },
          {
            $match: {
              'items.processingStatus': 'PROCESSED',
              'items.recyclingCenterName': { $nin: ['', null] },
            },
          },
          {
            $group: {
              _id: '$items.recyclingCenterName',
              recyclableWeight: { $sum: { $ifNull: ['$items.recyclableWeight', 0] } },
              nonRecyclableWeight: { $sum: { $ifNull: ['$items.nonRecyclableWeight', 0] } },
              processedItems: { $sum: 1 },
            },
          },
          { $sort: { recyclableWeight: -1 } },
        ]),
        Payment.aggregate([
          { $match: { status: 'PAID' } },
          { $group: { _id: null, totalRevenue: { $sum: '$amount' } } },
        ]),
      ]);

      const statusMap = {};
      let totalRequests = 0;
      for (const row of statusAgg) {
        statusMap[row._id] = row.count;
        totalRequests += row.count;
      }

      const totalWasteCollected = roundMoney(
        categoryAgg.reduce((sum, c) => sum + (c.totalWeight || 0), 0)
      );
      const totalRecycledWaste = roundMoney(recycledAgg[0]?.recyclableWeight || 0);
      const totalNonRecycledWaste = roundMoney(recycledAgg[0]?.nonRecyclableWeight || 0);
      const processedTotal = totalRecycledWaste + totalNonRecycledWaste;
      const recoveryRate =
        processedTotal > 0 ? roundMoney((totalRecycledWaste / processedTotal) * 100) : 0;

      res.json({
        summary: {
          totalCustomers,
          totalOperators,
          totalRequests,
          pendingRequests: statusMap.REQUESTED || 0,
          scheduledPickups: statusMap.SCHEDULED || 0,
          completedRequests: statusMap.COMPLETED || 0,
          totalWasteCollected,
          totalRecycledWaste,
          totalRevenue: roundMoney(totalRevenueAgg[0]?.totalRevenue || 0),
        },
        charts: {
          monthlyRequests: monthlyRequestsAgg.map((row) => ({
            month: row._id,
            requests: row.requests,
            weight: roundMoney(row.weight),
          })),
          monthlyRevenue: monthlyRevenueAgg.map((row) => ({
            month: row._id,
            revenue: roundMoney(row.revenue),
            transactions: row.transactions,
          })),
          categoryDistribution: categoryAgg.map((row) => ({
            name: row._id,
            weight: roundMoney(row.totalWeight),
            percentage:
              totalWasteCollected > 0
                ? Math.round((row.totalWeight / totalWasteCollected) * 100)
                : 0,
            requestCount: row.requestCount,
          })),
          recycledVsNonRecycled: {
            recycled: totalRecycledWaste,
            nonRecycled: totalNonRecycledWaste,
            recoveryRate,
          },
          statusDistribution: statusAgg.map((row) => ({
            status: row._id,
            count: row.count,
          })),
          areaStats: areaAgg.map((row) => ({
            area: `${row._id.area}, ${row._id.district}`,
            requests: row.requests,
            weight: roundMoney(row.totalWeight),
          })),
          recyclingCenterPerformance: centerAgg.map((row) => {
            const total = row.recyclableWeight + row.nonRecyclableWeight;
            return {
              center: row._id,
              recyclableWeight: roundMoney(row.recyclableWeight),
              nonRecyclableWeight: roundMoney(row.nonRecyclableWeight),
              recoveryRate: total > 0 ? roundMoney((row.recyclableWeight / total) * 100) : 0,
              processedItems: row.processedItems,
            };
          }),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
