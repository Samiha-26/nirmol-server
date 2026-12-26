import mongoose from 'mongoose';

const wasteCategorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Category name is required'],
      trim: true,
      unique: true,
      maxlength: [100, 'Category name cannot exceed 100 characters'],
    },
    description: {
      type: String,
      required: [true, 'Category description is required'],
      trim: true,
      maxlength: [600, 'Description cannot exceed 600 characters'],
    },
    examples: {
      type: [String],
      default: [],
    },
    preparationRule: {
      type: String,
      trim: true,
      default: '',
    },
    image: {
      type: String,
      required: [true, 'Category image is required'],
      trim: true,
    },
    pricePerKg: {
      type: Number,
      required: [true, 'Price per kg is required'],
      min: [0, 'Price per kg cannot be negative'],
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

const WasteCategory =
  mongoose.models.WasteCategory || mongoose.model('WasteCategory', wasteCategorySchema);

export default WasteCategory;
