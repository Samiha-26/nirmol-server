import mongoose from 'mongoose';
import 'dotenv/config';

const MONGODB_URL = process.env.MONGODB_URL;
const DB_NAME = process.env.DB_NAME || 'nirmol';

let cachedConnection = null;
let connectionPromise = null;

export async function connectDB() {
  if (cachedConnection && mongoose.connection.readyState === 1) {
    return cachedConnection;
  }

  if (!MONGODB_URL) {
    throw new Error('MONGODB_URL is not defined in environment variables');
  }

  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(MONGODB_URL, {
        dbName: DB_NAME,
        bufferCommands: false,
      })
      .then((mongooseInstance) => {
        cachedConnection = mongooseInstance;
        console.log(`Connected to MongoDB database: ${DB_NAME}`);
        return mongooseInstance;
      })
      .catch((err) => {
        connectionPromise = null;
        console.error('MongoDB connection error:', err.message);
        throw err;
      });
  }

  return connectionPromise;
}

export function getNativeDb() {
  if (!mongoose.connection?.db) {
    throw new Error('MongoDB connection is not initialized yet');
  }
  return mongoose.connection.db;
}
