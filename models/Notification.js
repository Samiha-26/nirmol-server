import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = [
  'NEW_REQUEST',
  'REQUEST_APPROVED',
  'REQUEST_REJECTED',
  'PICKUP_SCHEDULED',
  'WASTE_COLLECTED',
  'AWAITING_PAYMENT',
  'PAYMENT_COMPLETED',
  'RECYCLING_COMPLETED',
  'REQUEST_CANCELLED',
  'SYSTEM',
];

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      default: 'SYSTEM',
    },
    requestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CollectionRequest',
      default: null,
    },
    requestNumber: {
      type: String,
      trim: true,
      default: '',
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ userId: 1, createdAt: -1 });

const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);

export default Notification;
