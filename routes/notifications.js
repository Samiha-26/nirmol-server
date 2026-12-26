import express from 'express';
import Notification from '../models/Notification.js';
import { verifyToken } from '../middlewares/auth.js';

const router = express.Router();

// Get logged-in user's notifications
router.get('/api/notifications', verifyToken, async (req, res, next) => {
  try {
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(limit),
      Notification.countDocuments({ userId: req.user.id, isRead: false }),
    ]);

    res.json({ notifications, unreadCount });
  } catch (err) {
    next(err);
  }
});

// Mark all notifications as read
router.patch('/api/notifications/read-all', verifyToken, async (req, res, next) => {
  try {
    await Notification.updateMany(
      { userId: req.user.id, isRead: false },
      { $set: { isRead: true } }
    );
    res.json({ message: 'All notifications marked as read' });
  } catch (err) {
    next(err);
  }
});

// Mark a single notification as read (ownership enforced)
router.patch('/api/notifications/:id/read', verifyToken, async (req, res, next) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      { $set: { isRead: true } },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json({ error: 'Not Found', message: 'Notification not found' });
    }

    res.json({ notification });
  } catch (err) {
    next(err);
  }
});

export default router;
