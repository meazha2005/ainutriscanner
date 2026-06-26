import mysql from 'mysql2/promise';

let pool;

/**
 * Retrieves the cached MySQL database pool or creates a new one.
 */
export async function getDbConnection() {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'ai_nutri_scanner',
      port: parseInt(process.env.DB_PORT || '3306', 10),
      timezone: '+05:30', // Set connection session time zone to India Standard Time
      waitForConnections: true,
      connectionLimit: 5, // Low connection limit suited for serverless lambdas
      maxIdle: 5,
      idleTimeout: 60000,
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 0
    });
  }
  return pool;
}
