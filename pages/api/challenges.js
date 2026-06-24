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

      const date = (req.query.date || '').trim() || new Date().toISOString().slice(0, 10);
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(date)) {
        return respondError(res, 'Invalid date format, use YYYY-MM-DD');
      }

      // 1. Fetch user targets (calorie and water targets)
      const [profiles] = await db.execute(
        'SELECT daily_calorie_target, daily_water_target_ml FROM ai_nutri_user_profiles WHERE user_id = ?',
        [userId]
      );
      const profile = profiles[0];
      const calorieTarget = profile ? parseInt(profile.daily_calorie_target, 10) : 2000;
      const waterTarget = profile ? parseInt(profile.daily_water_target_ml, 10) : 2500;

      // 2. Fetch today's total logged water
      const [waterTodayRes] = await db.execute(
        'SELECT SUM(amount_ml) as total FROM ai_nutri_water_intake WHERE user_id = ? AND DATE(logged_at) = ?',
        [userId, date]
      );
      const todayWater = waterTodayRes[0]?.total !== null ? parseInt(waterTodayRes[0].total, 10) : 0;

      // 3. Fetch today's food scans
      const [scansToday] = await db.execute(
        'SELECT calories, is_junk FROM ai_nutri_food_scans WHERE user_id = ? AND DATE(scanned_at) = ?',
        [userId, date]
      );

      let todayCalories = 0;
      let hasHealthyScan = false;
      let hasJunkScan = false;
      const scanCount = scansToday.length;

      for (const scan of scansToday) {
        todayCalories += parseFloat(scan.calories);
        if (Boolean(scan.is_junk)) {
          hasJunkScan = true;
        } else {
          hasHealthyScan = true;
        }
      }

      // 4. Fetch manually completed challenges for this date
      const [manualCompletedRows] = await db.execute(
        'SELECT challenge_title FROM ai_nutri_user_challenges WHERE user_id = ? AND completed_at = ? AND completed = 1',
        [userId, date]
      );
      const manualCompleted = manualCompletedRows.map(row => row.challenge_title);

      // 5. Build active challenges list
      const challenges = [
        {
          title: 'Hydration Champion',
          description: `Drink at least ${(waterTarget / 1000).toFixed(1)}L of water today.`,
          points: 50,
          category: 'hydration',
          is_completed: todayWater >= waterTarget,
          is_auto: true,
          current_progress: todayWater,
          target_value: waterTarget,
          unit: 'ml'
        },
        {
          title: 'Mindful Eating Scan',
          description: 'Analyze at least one healthy (non-junk) meal using the AI scanner.',
          points: 60,
          category: 'nutrition',
          is_completed: hasHealthyScan,
          is_auto: true,
          current_progress: hasHealthyScan ? 1 : 0,
          target_value: 1,
          unit: 'scan'
        },
        {
          title: 'Junk-Free Day',
          description: 'Log your meals and avoid eating any junk foods today.',
          points: 100,
          category: 'nutrition',
          is_completed: scanCount > 0 && !hasJunkScan,
          is_auto: true,
          current_progress: (scanCount > 0 && !hasJunkScan) ? 1 : 0,
          target_value: 1,
          unit: 'day'
        },
        {
          title: 'Calorie Control',
          description: `Keep your daily calorie intake within your recommended target of ${calorieTarget} kcal.`,
          points: 80,
          category: 'nutrition',
          is_completed: todayCalories > 0 && todayCalories <= calorieTarget,
          is_auto: true,
          current_progress: Math.round(todayCalories),
          target_value: calorieTarget,
          unit: 'kcal'
        },
        {
          title: 'Active Walk',
          description: 'Complete a 30-minute walk or exercise session (Self-reported).',
          points: 40,
          category: 'activity',
          is_completed: manualCompleted.includes('Active Walk'),
          is_auto: false,
          current_progress: manualCompleted.includes('Active Walk') ? 1 : 0,
          target_value: 1,
          unit: 'session'
        }
      ];

      // 6. Optimized Streak Calculation (Batched queries instead of looping queries)
      // Fetch 30-day water summaries
      const [water30Days] = await db.execute(
        `SELECT DATE(logged_at) as log_date, SUM(amount_ml) as total 
         FROM ai_nutri_water_intake 
         WHERE user_id = ? AND logged_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY) 
         GROUP BY DATE(logged_at)`,
        [userId]
      );
      const waterMap = {};
      for (const w of water30Days) {
        let key = w.log_date;
        if (key instanceof Date) key = key.toISOString().slice(0, 10);
        else if (typeof key === 'string') key = key.slice(0, 10);
        waterMap[key] = parseInt(w.total, 10);
      }

      // Fetch 30-day scans summaries
      const [scans30Days] = await db.execute(
        `SELECT DATE(scanned_at) as scan_date, 
                SUM(calories) as total_calories,
                SUM(CASE WHEN is_junk = 1 THEN 1 ELSE 0 END) as junk_count,
                SUM(CASE WHEN is_junk = 0 THEN 1 ELSE 0 END) as healthy_count
         FROM ai_nutri_food_scans 
         WHERE user_id = ? AND scanned_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY) 
         GROUP BY DATE(scanned_at)`,
        [userId]
      );
      const scansMap = {};
      for (const s of scans30Days) {
        let key = s.scan_date;
        if (key instanceof Date) key = key.toISOString().slice(0, 10);
        else if (typeof key === 'string') key = key.slice(0, 10);
        scansMap[key] = {
          calories: parseFloat(s.total_calories),
          junkCount: parseInt(s.junk_count, 10),
          healthyCount: parseInt(s.healthy_count, 10),
          totalCount: parseInt(s.junk_count, 10) + parseInt(s.healthy_count, 10)
        };
      }

      // Fetch 30-day manual challenges summaries
      const [manual30Days] = await db.execute(
        `SELECT completed_at, COUNT(id) as count 
         FROM ai_nutri_user_challenges 
         WHERE user_id = ? AND completed = 1 AND completed_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
         GROUP BY completed_at`,
        [userId]
      );
      const manualMap = {};
      for (const m of manual30Days) {
        let key = m.completed_at;
        if (key instanceof Date) key = key.toISOString().slice(0, 10);
        else if (typeof key === 'string') key = key.slice(0, 10);
        manualMap[key] = parseInt(m.count, 10);
      }

      // Run streak counting loop backwards in JS memory
      let streak = 0;
      for (let i = 0; i < 30; i++) {
        const checkDateObj = new Date();
        checkDateObj.setDate(checkDateObj.getDate() - i);
        const checkDateStr = checkDateObj.toISOString().slice(0, 10);

        const wVal = waterMap[checkDateStr] || 0;
        const scanData = scansMap[checkDateStr] || { calories: 0, junkCount: 0, healthyCount: 0, totalCount: 0 };
        const mCount = manualMap[checkDateStr] || 0;

        let completedCount = 0;
        if (wVal >= waterTarget) completedCount++;
        if (scanData.healthyCount > 0) completedCount++;
        if (scanData.totalCount > 0 && scanData.junkCount === 0) completedCount++;
        if (scanData.calories > 0 && scanData.calories <= calorieTarget) completedCount++;
        completedCount += mCount;

        if (completedCount > 0) {
          streak++;
        } else {
          // If we hit a day with 0 completed challenges:
          // If it is index 0 (today) and today has no completions, we don't break the streak immediately
          // since the day isn't over yet, but if it is i > 0, the streak is broken!
          if (i > 0) {
            break;
          }
        }
      }

      return respondSuccess(
        res,
        {
          challenges,
          date,
          streak,
          points_earned: manualCompleted.length * 40
        },
        'Challenges and streak fetched successfully'
      );

    } else if (method === 'POST') {
      const data = req.body || {};
      const userId = parseInt(data.user_id || '0', 10);

      if (userId <= 0) {
        return respondError(res, 'User ID is required');
      }

      const challengeTitle = (data.challenge_title || '').trim();
      const completed = data.completed ? 1 : 0;
      const date = (data.date || '').trim() || new Date().toISOString().slice(0, 10);

      if (!challengeTitle) {
        return respondError(res, 'Challenge title is required');
      }

      // Upsert challenge completion status
      const sql = `
        INSERT INTO ai_nutri_user_challenges (user_id, challenge_title, completed, completed_at)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE completed = ?
      `;
      await db.execute(sql, [userId, challengeTitle, completed, date, completed]);

      return respondSuccess(
        res,
        {
          challenge_title: challengeTitle,
          completed: Boolean(completed),
          completed_at: date
        },
        'Challenge status updated successfully'
      );
    } else {
      return respondError(res, 'Method not allowed', 405);
    }
  } catch (error) {
    console.error('Challenges endpoint error:', error);
    return respondError(res, 'Failed to process challenges: ' + error.message, 500);
  }
}
