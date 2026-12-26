import express from 'express';
import { verifyToken } from '../middlewares/auth.js';
import { uploadSingleImage } from '../middlewares/upload.js';
import { uploadBufferToCloudinary } from '../config/cloudinary.js';

const router = express.Router();

const ALLOWED_FOLDERS = {
  categories: 'nirmol/categories',
  profiles: 'nirmol/profiles',
  waste: 'nirmol/waste',
  proofs: 'nirmol/proofs',
};

router.post('/api/upload', verifyToken, (req, res, next) => {
  uploadSingleImage(req, res, async (uploadErr) => {
    if (uploadErr) {
      if (uploadErr.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          error: 'File Too Large',
          message: 'Image size must not exceed 5MB',
        });
      }
      return next(uploadErr);
    }

    if (!req.file) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Please attach an image file under the "image" field',
      });
    }

    try {
      const folderKey = String(req.body?.folder || req.query?.folder || '').toLowerCase();
      const targetFolder = ALLOWED_FOLDERS[folderKey] || 'nirmol/general';

      const uploaded = await uploadBufferToCloudinary(req.file.buffer, targetFolder);
      res.status(201).json({
        message: 'Image uploaded successfully',
        url: uploaded.url,
        publicId: uploaded.publicId,
      });
    } catch (err) {
      next(err);
    }
  });
});

export default router;
