-- Add account status to creators table
-- This allows admins to enable/disable creator accounts

ALTER TABLE creators ADD COLUMN is_active TINYINT(1) DEFAULT 1;

-- Optional: Add a timestamp for when the status was last updated
ALTER TABLE creators ADD COLUMN status_updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

-- Verify the changes
SELECT id, uploader, email, is_active, status_updated_at FROM creators LIMIT 5;
