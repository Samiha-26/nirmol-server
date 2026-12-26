import { z } from 'zod';

export const categorySchema = z.object({
  name: z.string().trim().min(2, 'Category name must be at least 2 characters').max(100),
  description: z.string().trim().min(5, 'Description must be at least 5 characters').max(600),
  examples: z.union([z.array(z.string().trim()), z.string()]).optional().default([]),
  preparationRule: z.string().trim().max(250).optional().default(''),
  image: z.string().trim().url('A valid category image URL is required'),
  pricePerKg: z.coerce.number().min(0, 'Price per kg cannot be negative'),
  isActive: z.boolean().optional().default(true),
});

export const categoryUpdateSchema = categorySchema.partial();

export const serviceAreaSchema = z.object({
  name: z.string().trim().min(2, 'Area name must be at least 2 characters').max(100),
  cityOrDistrict: z.string().trim().min(2, 'City or district is required').max(100),
  description: z.string().trim().max(400).optional().default(''),
  isActive: z.boolean().optional().default(true),
});

export const serviceAreaUpdateSchema = serviceAreaSchema.partial();

export const recyclingCenterSchema = z.object({
  name: z.string().trim().min(2, 'Recycling center name is required').max(120),
  district: z.string().trim().min(2, 'District is required').max(100),
  address: z.string().trim().max(300).optional().default(''),
  isActive: z.boolean().optional().default(true),
});

export const createRequestSchema = z.object({
  items: z
    .array(
      z.object({
        categoryId: z.string().min(1, 'Category ID is required'),
        estimatedWeight: z.coerce
          .number()
          .positive('Estimated weight must be greater than 0')
          .max(10000, 'Estimated weight is unrealistically high'),
        description: z.string().trim().max(300).optional().default(''),
        wasteImage: z.string().trim().optional().default(''),
      })
    )
    .min(1, 'Select at least one waste category'),
  serviceAreaId: z.string().min(1, 'Please select an active service area'),
  pickupAddress: z.string().trim().min(5, 'Pickup address must be at least 5 characters').max(300),
  preferredDate: z.string().min(1, 'Preferred pickup date is required'),
  preferredTimeSlot: z.string().trim().min(2, 'Preferred time slot is required').max(60),
  instructions: z.string().trim().max(500).optional().default(''),
});

export const schedulePickupSchema = z.object({
  scheduledDate: z.string().min(1, 'Confirmed pickup date is required'),
  scheduledTimeSlot: z.string().trim().min(2, 'Pickup time slot is required').max(60),
});

export const recordCollectionSchema = z.object({
  items: z
    .array(
      z.object({
        categoryId: z.string().min(1, 'Category ID is required'),
        actualWeight: z.coerce
          .number()
          .positive('Actual weight must be greater than 0')
          .max(10000),
      })
    )
    .min(1, 'Actual weights are required for each category'),
  collectedAt: z.string().optional(),
  collectionProofImage: z.string().trim().optional().default(''),
  collectionNotes: z.string().trim().max(500).optional().default(''),
});

export const recordRecyclingSchema = z.object({
  categoryId: z.string().min(1, 'Category ID is required'),
  recyclableWeight: z.coerce.number().min(0, 'Recyclable weight cannot be negative'),
  nonRecyclableWeight: z.coerce.number().min(0, 'Non-recyclable weight cannot be negative'),
  recyclingCenterId: z.string().optional().nullable(),
  processingNotes: z.string().trim().max(500).optional().default(''),
});

export const createOperatorSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required').max(100),
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  phone: z.string().trim().min(6, 'Phone number is required').max(30),
  password: z.string().min(6, 'Temporary password must be at least 6 characters').max(100),
  image: z.string().trim().optional().default(''),
});

export const updateOperatorSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().min(6).max(30).optional(),
  image: z.string().trim().optional(),
  isActive: z.boolean().optional(),
});

export const rejectRequestSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a rejection reason').max(500),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100).optional(),
  phone: z.string().trim().min(6, 'Phone number must be at least 6 characters').max(30).optional(),
  image: z.string().trim().optional(),
  address: z.string().trim().max(300).optional(),
});

export const aiChatSchema = z.object({
  message: z.string().trim().min(1, 'Message cannot be empty').max(1500),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().max(2000),
      })
    )
    .max(20)
    .optional()
    .default([]),
});
