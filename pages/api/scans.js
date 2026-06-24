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

      const limit = parseInt(req.query.limit || '50', 10);
      const offset = parseInt(req.query.offset || '0', 10);

      const [scans] = await db.execute(
        `SELECT id, food_name, calories, protein, carbs, fat, health_score, is_junk, 
                desi_swap_name, desi_swap_calories, desi_swap_reason, local_image_path, scanned_at 
         FROM ai_nutri_food_scans 
         WHERE user_id = ? 
         ORDER BY scanned_at DESC 
         LIMIT ? OFFSET ?`,
        [userId.toString(), limit.toString(), offset.toString()] // stringify for execute compatibility with some drivers
      );

      const formattedScans = scans.map(scan => ({
        id: parseInt(scan.id, 10),
        food_name: scan.food_name,
        calories: parseFloat(scan.calories),
        protein: parseFloat(scan.protein),
        carbs: parseFloat(scan.carbs),
        fat: parseFloat(scan.fat),
        health_score: parseInt(scan.health_score, 10),
        is_junk: Boolean(scan.is_junk),
        desi_swap_name: scan.desi_swap_name,
        desi_swap_calories: scan.desi_swap_calories !== null ? parseFloat(scan.desi_swap_calories) : null,
        desi_swap_reason: scan.desi_swap_reason,
        local_image_path: scan.local_image_path,
        scanned_at: scan.scanned_at
      }));

      return respondSuccess(res, formattedScans, 'Scan history retrieved successfully');

    } else if (method === 'POST') {
      const data = req.body || {};
      const userId = parseInt(data.user_id || '0', 10);

      if (userId <= 0) {
        return respondError(res, 'User ID is required');
      }

      const foodName = (data.food_name || '').trim();
      if (!foodName) {
        return respondError(res, 'Food name is required');
      }

      const calories = parseFloat(data.calories || '0');
      const protein = parseFloat(data.protein || '0');
      const carbs = parseFloat(data.carbs || '0');
      const fat = parseFloat(data.fat || '0');
      const healthScore = parseInt(data.health_score || '50', 10);
      const isJunk = data.is_junk ? 1 : 0;

      const desiSwapName = (data.desi_swap_name || '').trim() || null;
      const desiSwapCalories = data.desi_swap_calories !== undefined && data.desi_swap_calories !== null ? parseFloat(data.desi_swap_calories) : null;
      const desiSwapReason = (data.desi_swap_reason || '').trim() || null;
      const localImagePath = (data.local_image_path || '').trim() || null;

      const [result] = await db.execute(
        `INSERT INTO ai_nutri_food_scans 
         (user_id, food_name, calories, protein, carbs, fat, health_score, is_junk, 
          desi_swap_name, desi_swap_calories, desi_swap_reason, local_image_path) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId, foodName, calories, protein, carbs, fat, healthScore, isJunk,
          desiSwapName, desiSwapCalories, desiSwapReason, localImagePath
        ]
      );

      const scanId = result.insertId;

      return respondSuccess(
        res,
        {
          id: parseInt(scanId, 10),
          user_id: userId,
          food_name: foodName,
          calories,
          protein,
          carbs,
          fat,
          health_score: healthScore,
          is_junk: Boolean(isJunk),
          desi_swap_name: desiSwapName,
          desi_swap_calories: desiSwapCalories,
          desi_swap_reason: desiSwapReason,
          local_image_path: localImagePath,
          scanned_at: new Date().toISOString().slice(0, 19).replace('T', ' ') // YYYY-MM-DD HH:MM:SS
        },
        'Scan saved successfully'
      );
    } else {
      return respondError(res, 'Method not allowed', 405);
    }
  } catch (error) {
    console.error('Scans endpoint error:', error);
    return respondError(res, 'Failed to process scan: ' + error.message, 500);
  }
}
