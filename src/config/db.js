const mongoose = require('mongoose');

/**
 * Connect to MongoDB Atlas using the MONGODB_URI environment variable.
 * Exits the process on failure so the server does not run in a broken state.
 */
async function connectDB() {
  const mongoUri = process.env.MONGODB_URI;

  if (!mongoUri) {
    console.error('[DB] Missing MONGODB_URI environment variable.');
    process.exit(1);
  }

  try {
    const conn = await mongoose.connect(mongoUri);
    console.log(`[DB] MongoDB connected: ${conn.connection.host}`);
    return conn;
  } catch (error) {
    console.error(`[DB] MongoDB connection failed: ${error.message}`);
    process.exit(1);
  }
}

module.exports = connectDB;
