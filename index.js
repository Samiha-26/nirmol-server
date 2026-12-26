import express from 'express';
import cors from 'cors';
import 'dotenv/config';
import { connectDB } from './config/db.js';
import { verifyToken } from './middlewares/auth.js';
import { notFoundHandler, globalErrorHandler } from './middlewares/errorHandler.js';
import uploadRouter from './routes/upload.js';
import categoriesRouter from './routes/categories.js';
import areasRouter from './routes/areas.js';
import recyclingCentersRouter from './routes/recyclingCenters.js';
import profileRouter from './routes/profile.js';
import notificationsRouter from './routes/notifications.js';
import customerRequestsRouter from './routes/customerRequests.js';
import adminRouter from './routes/admin.js';
import operatorRouter from './routes/operator.js';
import paymentsRouter from './routes/payments.js';
import analyticsRouter from './routes/analytics.js';
import aiRouter from './routes/ai.js';

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use('/api/stripe/webhook', express.raw({ type: 'application/json' }));
app.use(express.json());

app.get('/', (req, res) => {
  res.send('Nirmol server is running!');
});

app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'nirmol-backend-api',
    uptime: `${Math.round(process.uptime())}s`,
    timestamp: new Date().toISOString(),
  });
});

app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    next(err);
  }
});

app.get('/api/auth/verify', verifyToken, (req, res) => {
  res.json({
    valid: true,
    user: req.user,
    message: 'Access token verified successfully',
  });
});

app.use(uploadRouter);
app.use(categoriesRouter);
app.use(areasRouter);
app.use(recyclingCentersRouter);
app.use(profileRouter);
app.use(notificationsRouter);
app.use(customerRequestsRouter);
app.use(adminRouter);
app.use(operatorRouter);
app.use(paymentsRouter);
app.use(analyticsRouter);
app.use(aiRouter);

app.use(notFoundHandler);
app.use(globalErrorHandler);

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Nirmol server is running on port ${PORT}`);
  });
}

export default app;
