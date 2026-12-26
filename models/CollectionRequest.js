import mongoose from 'mongoose';

export const REQUEST_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'SCHEDULED',
  'COLLECTED',
  'AWAITING_PAYMENT',
  'PAID',
  'COMPLETED',
  'CANCELLED',
];

export const PAYMENT_STATUSES = ['UNPAID', 'PENDING', 'PAID', 'FAILED'];

export const PROCESSING_STATUSES = ['PENDING', 'PROCESSED'];

const requestItemSchema = new mongoose.Schema(
  {
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WasteCategory',
      required: true,
    },
    categoryName: {
      type: String,
      required: true,
      trim: true,
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    estimatedWeight: {
      type: Number,
      required: true,
      min: [0.1, 'Estimated weight must be greater than 0'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    wasteImage: {
      type: String,
      trim: true,
      default: '',
    },
    actualWeight: {
      type: Number,
      default: null,
      min: 0,
    },
    recyclableWeight: {
      type: Number,
      default: null,
      min: 0,
    },
    nonRecyclableWeight: {
      type: Number,
      default: null,
      min: 0,
    },
    recyclingCenterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RecyclingCenter',
      default: null,
    },
    recyclingCenterName: {
      type: String,
      trim: true,
      default: '',
    },
    processingNotes: {
      type: String,
      trim: true,
      default: '',
    },
    processingStatus: {
      type: String,
      enum: PROCESSING_STATUSES,
      default: 'PENDING',
    },
    processedAt: {
      type: Date,
      default: null,
    },
  },
  { _id: true }
);

const statusHistorySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: REQUEST_STATUSES,
      required: true,
    },
    note: {
      type: String,
      default: '',
    },
    updatedBy: {
      type: String,
      default: '',
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const collectionRequestSchema = new mongoose.Schema(
  {
    requestNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    customerId: {
      type: String,
      required: true,
      index: true,
    },
    customerName: {
      type: String,
      required: true,
      trim: true,
    },
    customerEmail: {
      type: String,
      required: true,
      trim: true,
    },
    customerPhone: {
      type: String,
      trim: true,
      default: '',
    },
    assignedOperatorId: {
      type: String,
      default: null,
      index: true,
    },
    assignedOperatorName: {
      type: String,
      trim: true,
      default: '',
    },
    assignedOperatorEmail: {
      type: String,
      trim: true,
      default: '',
    },
    assignedOperatorPhone: {
      type: String,
      trim: true,
      default: '',
    },
    items: {
      type: [requestItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one waste category must be selected',
      },
    },
    serviceAreaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ServiceArea',
      required: true,
    },
    areaName: {
      type: String,
      required: true,
      trim: true,
    },
    cityOrDistrict: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    pickupAddress: {
      type: String,
      required: true,
      trim: true,
    },
    preferredDate: {
      type: Date,
      required: true,
    },
    preferredTimeSlot: {
      type: String,
      required: true,
      trim: true,
    },
    instructions: {
      type: String,
      trim: true,
      default: '',
    },
    scheduledDate: {
      type: Date,
      default: null,
    },
    scheduledTimeSlot: {
      type: String,
      trim: true,
      default: '',
    },
    collectedAt: {
      type: Date,
      default: null,
    },
    collectionProofImage: {
      type: String,
      trim: true,
      default: '',
    },
    collectionNotes: {
      type: String,
      trim: true,
      default: '',
    },
    totalEstimatedWeight: {
      type: Number,
      required: true,
      min: 0,
    },
    totalActualWeight: {
      type: Number,
      default: 0,
      min: 0,
    },
    estimatedFee: {
      type: Number,
      required: true,
      min: 0,
    },
    finalFee: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: REQUEST_STATUSES,
      default: 'REQUESTED',
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'UNPAID',
      index: true,
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: '',
    },
    cancellationReason: {
      type: String,
      trim: true,
      default: '',
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

collectionRequestSchema.index({ createdAt: -1 });
collectionRequestSchema.index({ customerId: 1, createdAt: -1 });
collectionRequestSchema.index({ assignedOperatorId: 1, status: 1 });

const CollectionRequest =
  mongoose.models.CollectionRequest ||
  mongoose.model('CollectionRequest', collectionRequestSchema);

export default CollectionRequest;
