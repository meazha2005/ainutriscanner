import bcrypt from 'bcryptjs';
import { getDbConnection } from '../../lib/db';
import { handlePreflight, respondSuccess, respondError } from '../../lib/utils';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  if (req.method !== 'POST') {
    return respondError(res, 'Only POST requests are allowed', 405);
  }

  const { name, email, password } = req.body || {};

  const trimmedName = (name || '').trim();
  const trimmedEmail = (email || '').trim();
  const trimmedPassword = (password || '').trim();

  if (!trimmedName || !trimmedEmail || !trimmedPassword) {
    return respondError(res, 'Name, email, and password are required');
  }

  // Basic email validation
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(trimmedEmail)) {
    return respondError(res, 'Invalid email address format');
  }

  if (trimmedPassword.length < 6) {
    return respondError(res, 'Password must be at least 6 characters long');
  }

  try {
    const db = await getDbConnection();

    // Check if email already exists in ai_nutri_users
    const [existingUsers] = await db.execute(
      'SELECT id FROM ai_nutri_users WHERE email = ?',
      [trimmedEmail]
    );

    if (existingUsers.length > 0) {
      return respondError(res, 'Email is already registered');
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(trimmedPassword, 10);

    // Insert user
    const [userResult] = await db.execute(
      'INSERT INTO ai_nutri_users (name, email, password) VALUES (?, ?, ?)',
      [trimmedName, trimmedEmail, hashedPassword]
    );

    const userId = userResult.insertId;

    // Auto-create a default profile for the user in ai_nutri_user_profiles
    await db.execute(
      'INSERT INTO ai_nutri_user_profiles (user_id, age, gender, height, weight, activity_level, health_goal, daily_calorie_target, daily_water_target_ml) VALUES (?, 25, "Other", 170, 70, "lightly_active", "stay_healthy", 2000, 2500)',
      [userId]
    );

    return respondSuccess(
      res,
      {
        id: userId,
        name: trimmedName,
        email: trimmedEmail,
      },
      'Registration successful'
    );
  } catch (error) {
    console.error('Registration error:', error);
    return respondError(res, 'Failed to register user: ' + error.message, 500);
  }
}
