-- ============================================================
-- GOSPEL SCREEN TV - ADMIN SETUP SCRIPT
-- ============================================================
-- Run these SQL commands in your MySQL database to set up admin access

-- Step 1: Add 'role' column to login table with ENUM if it doesn't exist
ALTER TABLE login ADD COLUMN role ENUM('user', 'admin') DEFAULT 'user';

-- Step 2: Create activity table if it doesn't exist (for tracking admin activity)
CREATE TABLE IF NOT EXISTS activity (
  id INT AUTO_INCREMENT PRIMARY KEY,
  type VARCHAR(50),
  message TEXT,
  user VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Step 3a: OPTION A - Set existing user as admin (CHANGE 'your-email@example.com' to your actual email)
UPDATE login SET role = 'admin' WHERE email = 'your-email@example.com';

-- Step 3b: OPTION B - Create new admin user with bcrypt hashed password
-- Password: admin123 (bcrypt hash)
INSERT INTO login (name, email, password, role) 
VALUES ('Admin', 'admin@gospelscreen.com', '$2b$10$UqSfXJb.4kW/1TInRi/sg.9NS6UKg9JHku3WdbkeU8wJypZQ9eEP6', 'admin');

-- Step 4: Verify the changes
SELECT id, name, email, role FROM login WHERE role = 'admin';

-- ============================================================
-- OPTIONAL: Create additional admin users
-- ============================================================
-- INSERT INTO login (name, email, password, role) 
-- VALUES ('Admin 2', 'admin2@gospelscreen.com', '$2b$10$8iqbfgKfNjvZ8YqJ4K1H/eKZz5r7N3Zx5yXpT6Q9H8H8K8L8M8N8O', 'admin');

-- ============================================================
-- To check all users and their roles:
-- ============================================================
-- SELECT id, name, email, role FROM login;

-- ============================================================
-- NOTE: Default admin credentials (if using Step 3b):
-- Email: admin@gospelscreen.com
-- Password: admin123
-- ============================================================
