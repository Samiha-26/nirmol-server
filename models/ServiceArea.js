import mongoose from 'mongoose';

const serviceAreaSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Area name is required'],
      trim: true,
      maxlength: [100, 'Area name cannot exceed 100 characters'],
    },
    cityOrDistrict: {
      type: String,
      required: [true, 'City or district is required'],
      trim: true,
      maxlength: [100, 'City or district cannot exceed 100 characters'],
      index: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [400, 'Description cannot exceed 400 characters'],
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

serviceAreaSchema.index({ name: 1, cityOrDistrict: 1 }, { unique: true });

const ServiceArea =
  mongoose.models.ServiceArea || mongoose.model('ServiceArea', serviceAreaSchema);

export default ServiceArea;
