import { getDbConnection } from '../../lib/db';
import { handlePreflight, respondSuccess, respondError } from '../../lib/utils';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  if (req.method !== 'GET') {
    return respondError(res, 'Only GET requests are allowed', 405);
  }

  const userId = parseInt(req.query.user_id || '0', 10);
  if (userId <= 0) {
    return respondError(res, 'User ID is required');
  }

  const filter = (req.query.filter || 'weekly').trim(); // weekly or monthly
  const daysToFetch = filter === 'monthly' ? 30 : 7;

  try {
    const db = await getDbConnection();

    // 1. Pre-populate the last N days structure to guarantee complete time series in JSON response
    const analyticsData = {};
    for (let i = daysToFetch - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().slice(0, 10); // YYYY-MM-DD

      // Format display name: 'd M' (e.g., '24 Jun') or 'D' (e.g., 'Wed')
      let displayName;
      if (filter === 'monthly') {
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        displayName = `${d.getDate().toString().padLeft ? d.getDate().toString().padStart(2, '0') : d.getDate()} ${months[d.getMonth()]}`;
      } else {
        const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        displayName = weekdays[d.getDay()];
      }

      analyticsData[dateStr] = {
        date: dateStr,
        display_name: displayName,
        calories: 0.0,
        protein: 0.0,
        carbs: 0.0,
        fat: 0.0,
        water_ml: 0,
        scans_count: 0
      };
    }

    // 2. Fetch food scan aggregations
    const [scans] = await db.execute(
      `SELECT DATE(scanned_at) as scan_date, 
              SUM(calories) as total_calories,
              SUM(protein) as total_protein,
              SUM(carbs) as total_carbs,
              SUM(fat) as total_fat,
              COUNT(id) as total_scans
       FROM ai_nutri_food_scans
       WHERE user_id = ? AND scanned_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
       GROUP BY DATE(scanned_at)`,
      [userId, daysToFetch]
    );

    for (const scan of scans) {
      // Date from MySQL might be an actual Date object or string depending on connection settings
      let scanDateStr = scan.scan_date;
      if (scanDateStr instanceof Date) {
        scanDateStr = scanDateStr.toISOString().slice(0, 10);
      } else if (typeof scanDateStr === 'string') {
        scanDateStr = scanDateStr.slice(0, 10);
      }

      if (analyticsData[scanDateStr]) {
        analyticsData[scanDateStr].calories = parseFloat(scan.total_calories || '0');
        analyticsData[scanDateStr].protein = parseFloat(scan.total_protein || '0');
        analyticsData[scanDateStr].carbs = parseFloat(scan.total_carbs || '0');
        analyticsData[scanDateStr].fat = parseFloat(scan.total_fat || '0');
        analyticsData[scanDateStr].scans_count = parseInt(scan.total_scans || '0', 10);
      }
    }

    // 3. Fetch water intake aggregations
    const [waters] = await db.execute(
      `SELECT DATE(logged_at) as log_date, 
              SUM(amount_ml) as total_water
       FROM ai_nutri_water_intake
       WHERE user_id = ? AND logged_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
       GROUP BY DATE(logged_at)`,
      [userId, daysToFetch]
    );

    for (const water of waters) {
      let logDateStr = water.log_date;
      if (logDateStr instanceof Date) {
        logDateStr = logDateStr.toISOString().slice(0, 10);
      } else if (typeof logDateStr === 'string') {
        logDateStr = logDateStr.slice(0, 10);
      }

      if (analyticsData[logDateStr]) {
        analyticsData[logDateStr].water_ml = parseInt(water.total_water || '0', 10);
      }
    }

    // 4. Calculate averages and summary statistics
    const responseList = Object.values(analyticsData);
    let totalCalories = 0;
    let totalWater = 0;
    let totalScans = 0;

    for (const day of responseList) {
      totalCalories += day.calories;
      totalWater += day.water_ml;
      totalScans += day.scans_count;
    }

    // 5. Fetch count of junk food scans
    const [junkResult] = await db.execute(
      `SELECT COUNT(id) as junk_count 
       FROM ai_nutri_food_scans 
       WHERE user_id = ? AND is_junk = 1 AND scanned_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)`,
      [userId, daysToFetch]
    );
    const junkFoodScans = parseInt(junkResult[0]?.junk_count || '0', 10);

    const avgCalories = daysToFetch > 0 ? Math.round(totalCalories / daysToFetch) : 0;
    const avgWater = daysToFetch > 0 ? Math.round(totalWater / daysToFetch) : 0;
    const healthyScans = Math.max(0, totalScans - junkFoodScans);

    return respondSuccess(
      res,
      {
        summary: {
          total_calories: parseFloat(totalCalories.toFixed(2)),
          avg_calories: parseFloat(avgCalories.toFixed(2)),
          total_water_ml: totalWater,
          avg_water_ml: parseFloat(avgWater.toFixed(2)),
          total_scans: totalScans,
          junk_scans: junkFoodScans,
          healthy_scans: healthyScans,
        },
        chart_data: responseList
      },
      'Analytics retrieved successfully'
    );
  } catch (error) {
    console.error('Analytics endpoint error:', error);
    return respondError(res, 'Failed to retrieve health analytics: ' + error.message, 500);
  }
}
