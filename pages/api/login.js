import bcrypt from 'bcryptjs';
import { getDbConnection } from '../../lib/db';
import { handlePreflight, respondSuccess, respondError } from '../../lib/utils';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  if (req.method !== 'POST') {
    return respondError(res, 'Only POST requests are allowed', 405);
  }

  const { email, password } = req.body || {};

  const trimmedEmail = (email || '').trim();
  const trimmedPassword = (password || '').trim();

  if (!trimmedEmail || !trimmedPassword) {
    return respondError(res, 'Email and password are required');
  }

  try {
    const db = await getDbConnection();

    // Fetch user from ai_nutri_users
    const [users] = await db.execute(
      'SELECT id, name, email, password FROM ai_nutri_users WHERE email = ?',
      [trimmedEmail]
    );

    if (users.length === 0) {
      return respondError(res, 'Invalid email or password');
    }

    const user = users[0];

    // Verify password hash
    const isPasswordValid = await bcrypt.compare(trimmedPassword, user.password);
    if (!isPasswordValid) {
      return respondError(res, 'Invalid email or password');
    }

    // Fetch profile from ai_nutri_user_profiles
    const [profiles] = await db.execute(
      'SELECT age, gender, height, weight, activity_level, health_goal, daily_calorie_target, daily_water_target_ml FROM ai_nutri_user_profiles WHERE user_id = ?',
      [user.id]
    );

    let profile;
    if (profiles.length === 0) {
      // If profile doesn't exist, create default
      await db.execute(
        'INSERT INTO ai_nutri_user_profiles (user_id, age, gender, height, weight, activity_level, health_goal, daily_calorie_target, daily_water_target_ml) VALUES (?, 25, "Other", 170, 70, "lightly_active", "stay_healthy", 2000, 2500)',
        [user.id]
      );
      profile = {
        age: 25,
        gender: 'Other',
        height: 170.0,
        weight: 70.0,
        activity_level: 'lightly_active',
        health_goal: 'stay_healthy',
        daily_calorie_target: 2000,
        daily_water_target_ml: 2500,
      };
    } else {
      const dbProfile = profiles[0];
      profile = {
        age: parseInt(dbProfile.age, 10),
        gender: dbProfile.gender,
        height: parseFloat(dbProfile.height),
        weight: parseFloat(dbProfile.weight),
        activity_level: dbProfile.activity_level,
        health_goal: dbProfile.health_goal,
        daily_calorie_target: parseInt(dbProfile.daily_calorie_target, 10),
        daily_water_target_ml: parseInt(dbProfile.daily_water_target_ml, 10),
      };
    }

    return respondSuccess(
      res,
      {
        user: {
          id: parseInt(user.id, 10),
          name: user.name,
          email: user.email,
        },
        profile: profile,
      },
      'Login successful'
    );
  } catch (error) {
    console.error('Login error:', error);
    return respondError(res, 'Failed to login: ' + error.message, 500);
  }
}
