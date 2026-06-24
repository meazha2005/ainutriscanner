import { getDbConnection } from '../../lib/db';
import { handlePreflight, respondSuccess, respondError } from '../../lib/utils';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  const { method } = req;
  try {
    const db = await getDbConnection();

    if (method === 'GET') {
      const userId = parseInt(req.query.user_id || '0', 10);
      if (userId <= 0) {
        return respondError(res, 'User ID is required');
      }

      // Default to today's date in YYYY-MM-DD (server timezone)
      const date = (req.query.date || '').trim() || new Date().toISOString().slice(0, 10);
      
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(date)) {
        return respondError(res, 'Invalid date format, use YYYY-MM-DD');
      }

      // Sum today's water intake
      const [sumResult] = await db.execute(
        'SELECT SUM(amount_ml) as total_today FROM ai_nutri_water_intake WHERE user_id = ? AND DATE(logged_at) = ?',
        [userId, date]
      );
      const totalToday = sumResult[0]?.total_today !== null ? parseInt(sumResult[0].total_today, 10) : 0;

      // Get individual logs for today
      const [logs] = await db.execute(
        'SELECT id, amount_ml, logged_at FROM ai_nutri_water_intake WHERE user_id = ? AND DATE(logged_at) = ? ORDER BY logged_at DESC',
        [userId, date]
      );

      const formattedLogs = logs.map(log => ({
        id: parseInt(log.id, 10),
        amount_ml: parseInt(log.amount_ml, 10),
        logged_at: log.logged_at
      }));

      return respondSuccess(
        res,
        {
          date,
          total_ml: totalToday,
          logs: formattedLogs
        },
        'Water intake retrieved successfully'
      );

    } else if (method === 'POST') {
      const data = req.body || {};
      const userId = parseInt(data.user_id || '0', 10);
      
      if (userId <= 0) {
        return respondError(res, 'User ID is required');
      }

      const amountMl = parseInt(data.amount_ml || '0', 10);
      if (amountMl <= 0) {
        return respondError(res, 'Amount must be positive');
      }

      // Insert log
      await db.execute(
        'INSERT INTO ai_nutri_water_intake (user_id, amount_ml) VALUES (?, ?)',
        [userId, amountMl]
      );

      // Get today's local date in YYYY-MM-DD format
      const todayStr = new Date().toISOString().slice(0, 10);

      // Calculate new total for today
      const [totalResult] = await db.execute(
        'SELECT SUM(amount_ml) as total_today FROM ai_nutri_water_intake WHERE user_id = ? AND DATE(logged_at) = ?',
        [userId, todayStr]
      );
      const newTotal = totalResult[0]?.total_today !== null ? parseInt(totalResult[0].total_today, 10) : 0;

      return respondSuccess(
        res,
        {
          added_ml: amountMl,
          total_ml: newTotal,
          logged_at: new Date().toISOString().slice(0, 19).replace('T', ' ')
        },
        'Water logged successfully'
      );
    } else {
      return respondError(res, 'Method not allowed', 405);
    }
  } catch (error) {
    console.error('Water endpoint error:', error);
    return respondError(res, 'Failed to process water intake: ' + error.message, 500);
  }
}
