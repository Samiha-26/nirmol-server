import express from 'express';
import Stripe from 'stripe';
import 'dotenv/config';
import CollectionRequest from '../models/CollectionRequest.js';
import Payment from '../models/Payment.js';
import { verifyToken, requireRole } from '../middlewares/auth.js';
import { parsePagination, createNotification } from '../utils/helpers.js';

const router = express.Router();

const CLIENT_URL = (process.env.CLIENT_URL || 'http://localhost:3000').trim().replace(/\/+$/, '');
const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;

function ensureStripeConfigured(res) {
  if (!stripe) {
    res.status(503).json({
      error: 'Payment Gateway Unavailable',
      message: 'STRIPE_SECRET_KEY is not configured on the server',
    });
    return false;
  }
  return true;
}

// Idempotent server-side payment finalization (called by webhook & server-side session verify)
async function finalizeVerifiedPayment(session) {
  if (!session || session.payment_status !== 'paid') {
    return { alreadyProcessed: false, paid: false };
  }

  const requestId = session.metadata?.requestId;
  const transactionId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id || session.id;

  // Prevent duplicate transaction processing
  const existingTx = await Payment.findOne({ transactionId, status: 'PAID' });
  if (existingTx) {
    return { alreadyProcessed: true, paid: true, payment: existingTx };
  }

  const request = await CollectionRequest.findById(requestId);
  if (!request) {
    throw new Error('Associated collection request not found');
  }

  // Prevent multiple successful payments for the same request
  const existingPaidForRequest = await Payment.findOne({
    requestId: request._id,
    status: 'PAID',
  });
  if (existingPaidForRequest) {
    return { alreadyProcessed: true, paid: true, payment: existingPaidForRequest };
  }

  const payment = await Payment.findOneAndUpdate(
    { stripeSessionId: session.id },
    {
      $set: {
        requestId: request._id,
        requestNumber: request.requestNumber,
        customerId: request.customerId,
        customerEmail: request.customerEmail,
        stripeSessionId: session.id,
        transactionId,
        amount: request.finalFee,
        currency: (session.currency || 'bdt').toLowerCase(),
        method: 'Stripe Card',
        status: 'PAID',
        paidAt: new Date(),
      },
    },
    { new: true, upsert: true }
  );

  if (request.paymentStatus !== 'PAID') {
    request.paymentStatus = 'PAID';
    if (request.status === 'AWAITING_PAYMENT') {
      request.status = 'PAID';
    }
    request.statusHistory.push({
      status: 'PAID',
      note: `Verified Stripe payment (${transactionId}) — ৳${request.finalFee.toFixed(2)}`,
      updatedBy: request.customerId,
    });
    await request.save();

    await createNotification({
      userId: request.customerId,
      title: 'Payment Verified',
      message: `Your payment of ৳${request.finalFee.toFixed(2)} for ${request.requestNumber} is verified.`,
      type: 'PAYMENT_COMPLETED',
      requestId: request._id,
      requestNumber: request.requestNumber,
    });

    if (request.assignedOperatorId) {
      await createNotification({
        userId: request.assignedOperatorId,
        title: 'Customer Payment Received',
        message: `Payment verified for ${request.requestNumber}. You can now log waste sorting & recycling.`,
        type: 'PAYMENT_COMPLETED',
        requestId: request._id,
        requestNumber: request.requestNumber,
      });
    }
  }

  return { alreadyProcessed: false, paid: true, payment, request };
}

// Customer: create Stripe Checkout Session for an AWAITING_PAYMENT request
router.post(
  '/api/payments/create-checkout-session',
  verifyToken,
  requireRole('customer'),
  async (req, res, next) => {
    try {
      if (!ensureStripeConfigured(res)) return;

      const { requestId } = req.body;
      if (!requestId) {
        return res.status(400).json({ error: 'Bad Request', message: 'requestId is required' });
      }

      const request = await CollectionRequest.findOne({
        _id: requestId,
        customerId: req.user.id,
      });

      if (!request) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Collection request not found',
        });
      }

      if (request.paymentStatus === 'PAID' || request.status === 'PAID' || request.status === 'COMPLETED') {
        return res.status(409).json({
          error: 'Already Paid',
          message: 'This collection request has already been paid',
        });
      }

      if (request.status !== 'AWAITING_PAYMENT' || request.finalFee <= 0) {
        return res.status(400).json({
          error: 'Not Ready for Payment',
          message: 'Final fee is not ready for payment yet',
        });
      }

      const existingPaid = await Payment.exists({ requestId: request._id, status: 'PAID' });
      if (existingPaid) {
        return res.status(409).json({
          error: 'Already Paid',
          message: 'A verified payment already exists for this request',
        });
      }

      const lineItems = request.items.map((item) => ({
        price_data: {
          currency: 'bdt',
          product_data: {
            name: `${item.categoryName} (${item.actualWeight} kg)`,
            description: `Collection ${request.requestNumber} — locked rate ৳${item.unitPrice}/kg`,
          },
          unit_amount: Math.max(100, Math.round(item.actualWeight * item.unitPrice * 100)),
        },
        quantity: 1,
      }));

      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        payment_method_types: ['card'],
        customer_email: request.customerEmail,
        line_items: lineItems,
        metadata: {
          requestId: String(request._id),
          requestNumber: request.requestNumber,
          customerId: request.customerId,
        },
        success_url: `${CLIENT_URL}/dashboard/payments?status=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${CLIENT_URL}/dashboard/payments?status=cancelled&session_id={CHECKOUT_SESSION_ID}`,
      });

      await Payment.create({
        requestId: request._id,
        requestNumber: request.requestNumber,
        customerId: request.customerId,
        customerEmail: request.customerEmail,
        stripeSessionId: session.id,
        amount: request.finalFee,
        currency: 'bdt',
        method: 'Stripe Card',
        status: 'PENDING',
      });

      request.paymentStatus = 'PENDING';
      await request.save();

      res.status(201).json({
        url: session.url,
        sessionId: session.id,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Customer: verify Stripe session server-side after returning from Stripe Checkout
router.post(
  '/api/payments/verify-session',
  verifyToken,
  requireRole('customer'),
  async (req, res, next) => {
    try {
      if (!ensureStripeConfigured(res)) return;

      const { sessionId } = req.body;
      if (!sessionId) {
        return res.status(400).json({ error: 'Bad Request', message: 'sessionId is required' });
      }

      const session = await stripe.checkout.sessions.retrieve(sessionId);

      if (session.metadata?.customerId !== req.user.id) {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'This payment session does not belong to your account',
        });
      }

      if (session.payment_status !== 'paid') {
        await Payment.findOneAndUpdate(
          { stripeSessionId: session.id, status: 'PENDING' },
          { $set: { status: 'FAILED' } }
        );
        if (session.metadata?.requestId) {
          await CollectionRequest.findOneAndUpdate(
            { _id: session.metadata.requestId, paymentStatus: { $ne: 'PAID' } },
            { $set: { paymentStatus: 'FAILED' } }
          );
        }
        return res.status(400).json({
          verified: false,
          message: 'Payment was not completed with Stripe. You can retry payment anytime.',
        });
      }

      const result = await finalizeVerifiedPayment(session);
      res.json({
        verified: true,
        alreadyProcessed: result.alreadyProcessed,
        message: 'Payment verified successfully with Stripe',
        payment: result.payment,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Customer: record cancelled checkout so customer can retry cleanly
router.post(
  '/api/payments/cancel-session',
  verifyToken,
  requireRole('customer'),
  async (req, res, next) => {
    try {
      const { sessionId } = req.body;
      if (!sessionId) {
        return res.status(400).json({ error: 'Bad Request', message: 'sessionId is required' });
      }

      const payment = await Payment.findOne({
        stripeSessionId: sessionId,
        customerId: req.user.id,
      });

      if (payment && payment.status === 'PENDING') {
        payment.status = 'CANCELLED';
        await payment.save();

        await CollectionRequest.findOneAndUpdate(
          { _id: payment.requestId, paymentStatus: { $ne: 'PAID' } },
          { $set: { paymentStatus: 'UNPAID' } }
        );
      }

      res.json({
        message: 'Payment session cancelled. You can retry payment anytime.',
      });
    } catch (err) {
      next(err);
    }
  }
);

// Stripe Webhook (raw body required)
router.post('/api/stripe/webhook', async (req, res) => {
  if (!stripe) {
    return res.status(503).send('Stripe not configured');
  }

  const sig = req.headers['stripe-signature'];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  let event;
  try {
    if (webhookSecret && sig) {
      event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
    } else {
      event = JSON.parse(req.body.toString());
    }
  } catch (err) {
    console.error('Stripe webhook signature error:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  try {
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      await finalizeVerifiedPayment(session);
    } else if (event.type === 'checkout.session.expired') {
      const session = event.data.object;
      await Payment.findOneAndUpdate(
        { stripeSessionId: session.id, status: 'PENDING' },
        { $set: { status: 'CANCELLED' } }
      );
      if (session.metadata?.requestId) {
        await CollectionRequest.findOneAndUpdate(
          { _id: session.metadata.requestId, paymentStatus: { $ne: 'PAID' } },
          { $set: { paymentStatus: 'UNPAID' } }
        );
      }
    }
    res.json({ received: true });
  } catch (err) {
    console.error('Webhook processing error:', err.message);
    res.status(500).json({ error: 'Webhook handler failed' });
  }
});

// Customer: list own payment history
router.get('/api/payments', verifyToken, requireRole('customer'), async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = { customerId: req.user.id };

    if (req.query.status && req.query.status !== 'ALL') {
      filter.status = req.query.status.toUpperCase();
    }

    const [payments, total] = await Promise.all([
      Payment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Payment.countDocuments(filter),
    ]);

    res.json({
      payments,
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

// Customer: single payment transaction details
router.get('/api/payments/:id', verifyToken, requireRole('customer'), async (req, res, next) => {
  try {
    const payment = await Payment.findOne({
      _id: req.params.id,
      customerId: req.user.id,
    }).populate('requestId', 'requestNumber items totalActualWeight finalFee status pickupAddress');

    if (!payment) {
      return res.status(404).json({ error: 'Not Found', message: 'Payment record not found' });
    }

    res.json({ payment });
  } catch (err) {
    next(err);
  }
});

export default router;
