import mongoose from 'mongoose';

const recyclingCenterSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Recycling center name is required'],
      trim: true,
      unique: true,
    },
    district: {
      type: String,
      required: [true, 'District is required'],
      trim: true,
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

const RecyclingCenter =
  mongoose.models.RecyclingCenter ||
  mongoose.model('RecyclingCenter', recyclingCenterSchema);

export default RecyclingCenter;
