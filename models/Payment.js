import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(
  {
    requestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CollectionRequest',
      required: true,
      index: true,
    },
    requestNumber: {
      type: String,
      required: true,
      index: true,
    },
    customerId: {
      type: String,
      required: true,
      index: true,
    },
    customerEmail: {
      type: String,
      trim: true,
      default: '',
    },
    stripeSessionId: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
    },
    transactionId: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: 'bdt',
      lowercase: true,
    },
    method: {
      type: String,
      default: 'Stripe Card',
    },
    status: {
      type: String,
      enum: ['PENDING', 'PAID', 'FAILED', 'CANCELLED'],
      default: 'PENDING',
      index: true,
    },
    paidAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent multiple successful PAID payments for the same collection request
paymentSchema.index(
  { requestId: 1 },
  { unique: true, partialFilterExpression: { status: 'PAID' } }
);

const Payment = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);

export default Payment;
