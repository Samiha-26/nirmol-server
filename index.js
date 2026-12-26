import express from 'express';
import cors from 'cors';
import 'dotenv/config';

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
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

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Nirmol server is running on port ${PORT}`);
  });
}

export default app;
