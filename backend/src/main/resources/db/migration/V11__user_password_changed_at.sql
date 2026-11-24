-- V11: moc thoi gian doi mat khau; token cap truoc moc nay bi vo hieu
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMP;
