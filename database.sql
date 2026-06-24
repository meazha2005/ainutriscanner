-- Database creation (optional, user can run this or import tables directly)
-- CREATE DATABASE IF NOT EXISTS `ai_nutri_scanner`;
-- USE `ai_nutri_scanner`;

-- Users table
CREATE TABLE IF NOT EXISTS `ai_nutri_users` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(150) NOT NULL UNIQUE,
  `password` VARCHAR(255) NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- User Profiles table for health targets and metrics
CREATE TABLE IF NOT EXISTS `ai_nutri_user_profiles` (
  `user_id` INT PRIMARY KEY,
  `age` INT NOT NULL,
  `gender` VARCHAR(20) NOT NULL,
  `height` DOUBLE NOT NULL, -- in cm
  `weight` DOUBLE NOT NULL, -- in kg
  `activity_level` VARCHAR(50) NOT NULL, -- sedentary, lightly_active, moderately_active, very_active
  `health_goal` VARCHAR(50) NOT NULL, -- lose_weight, maintain, gain_muscle, stay_healthy
  `daily_calorie_target` INT NOT NULL,
  `daily_water_target_ml` INT NOT NULL,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `ai_nutri_users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Food scans table
CREATE TABLE IF NOT EXISTS `ai_nutri_food_scans` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `food_name` VARCHAR(150) NOT NULL,
  `calories` DOUBLE NOT NULL,
  `protein` DOUBLE NOT NULL,
  `carbs` DOUBLE NOT NULL,
  `fat` DOUBLE NOT NULL,
  `health_score` INT NOT NULL, -- 1 to 100
  `is_junk` TINYINT(1) NOT NULL DEFAULT 0,
  `desi_swap_name` VARCHAR(150) DEFAULT NULL,
  `desi_swap_calories` DOUBLE DEFAULT NULL,
  `desi_swap_reason` TEXT DEFAULT NULL,
  `local_image_path` VARCHAR(255) DEFAULT NULL,
  `scanned_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `ai_nutri_users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Water intake tracker table
CREATE TABLE IF NOT EXISTS `ai_nutri_water_intake` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `amount_ml` INT NOT NULL,
  `logged_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `ai_nutri_users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- User Challenges table
CREATE TABLE IF NOT EXISTS `ai_nutri_user_challenges` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `challenge_title` VARCHAR(255) NOT NULL,
  `completed` TINYINT(1) NOT NULL DEFAULT 0,
  `completed_at` DATE NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `ai_nutri_users`(`id`) ON DELETE CASCADE,
  UNIQUE KEY `user_challenge_date` (`user_id`, `challenge_title`, `completed_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
