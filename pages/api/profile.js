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

      const [profiles] = await db.execute(
        'SELECT age, gender, height, weight, activity_level, health_goal, daily_calorie_target, daily_water_target_ml FROM ai_nutri_user_profiles WHERE user_id = ?',
        [userId]
      );

      if (profiles.length === 0) {
        return respondError(res, 'Profile not found');
      }

      const profile = profiles[0];
      return respondSuccess(
        res,
        {
          age: parseInt(profile.age, 10),
          gender: profile.gender,
          height: parseFloat(profile.height),
          weight: parseFloat(profile.weight),
          activity_level: profile.activity_level,
          health_goal: profile.health_goal,
          daily_calorie_target: parseInt(profile.daily_calorie_target, 10),
          daily_water_target_ml: parseInt(profile.daily_water_target_ml, 10),
        },
        'Profile retrieved successfully'
      );

    } else if (method === 'POST') {
      const data = req.body || {};
      const userId = parseInt(data.user_id || '0', 10);

      if (userId <= 0) {
        return respondError(res, 'User ID is required');
      }

      const age = parseInt(data.age || '25', 10);
      const gender = (data.gender || 'Other').trim();
      const height = parseFloat(data.height || '170.0');
      const weight = parseFloat(data.weight || '70.0');
      const activityLevel = (data.activity_level || 'lightly_active').trim();
      const healthGoal = (data.health_goal || 'stay_healthy').trim();

      // Harris-Benedict Equation for BMR
      let bmr;
      if (gender.toLowerCase() === 'male') {
        bmr = 88.362 + (13.397 * weight) + (4.799 * height) - (5.677 * age);
      } else if (gender.toLowerCase() === 'female') {
        bmr = 447.593 + (9.247 * weight) + (3.098 * height) - (4.330 * age);
      } else {
        bmr = 267.9 + (11.322 * weight) + (3.948 * height) - (5.003 * age);
      }

      // TDEE Multipliers
      const multipliers = {
        sedentary: 1.2,
        lightly_active: 1.375,
        moderately_active: 1.55,
        very_active: 1.725,
      };
      const multiplier = multipliers[activityLevel] || 1.375;
      const tdee = bmr * multiplier;

      // Adjust calorie targets
      let calorieTarget;
      if (healthGoal === 'lose_weight') {
        calorieTarget = tdee - 500;
      } else if (healthGoal === 'gain_muscle') {
        calorieTarget = tdee + 400;
      } else {
        calorieTarget = tdee;
      }
      calorieTarget = Math.max(1200, Math.round(calorieTarget));

      // Hydration target (35ml per kg, with activity modifiers)
      let waterTarget = weight * 35;
      if (activityLevel === 'moderately_active') {
        waterTarget += 300;
      } else if (activityLevel === 'very_active') {
        waterTarget += 700;
      }
      waterTarget = Math.max(1500, Math.round(waterTarget));

      // Upsert profile into ai_nutri_user_profiles using cross-database compatible syntax
      const sql = `
        INSERT INTO ai_nutri_user_profiles (user_id, age, gender, height, weight, activity_level, health_goal, daily_calorie_target, daily_water_target_ml)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE 
          age = ?,
          gender = ?,
          height = ?,
          weight = ?,
          activity_level = ?,
          health_goal = ?,
          daily_calorie_target = ?,
          daily_water_target_ml = ?
      `;

      const params = [
        userId, age, gender, height, weight, activityLevel, healthGoal, calorieTarget, waterTarget, // for INSERT
        age, gender, height, weight, activityLevel, healthGoal, calorieTarget, waterTarget          // for UPDATE
      ];

      await db.execute(sql, params);

      return respondSuccess(
        res,
        {
          age,
          gender,
          height,
          weight,
          activity_level: activityLevel,
          health_goal: healthGoal,
          daily_calorie_target: calorieTarget,
          daily_water_target_ml: waterTarget,
        },
        'Profile updated successfully'
      );
    } else {
      return respondError(res, 'Method not allowed', 405);
    }
  } catch (error) {
    console.error('Profile endpoint error:', error);
    return respondError(res, 'Failed to process profile: ' + error.message, 500);
  }
}
