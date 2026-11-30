-- Run once on an EXISTING database (new installs get this from schema.sql):
--   mysql -u root -p projectflow < database/migrations/002_invitations.sql
-- Safe to run more than once.
USE projectflow;

CREATE TABLE IF NOT EXISTS invitations (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  workspace_id INT UNSIGNED NOT NULL,
  email        VARCHAR(190) NOT NULL,
  role         ENUM('admin','manager','member') NOT NULL DEFAULT 'member',
  token_hash   CHAR(64) NOT NULL UNIQUE,
  invited_by   INT UNSIGNED NULL,
  sent_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at   DATETIME NOT NULL,
  accepted_at  DATETIME NULL,
  revoked_at   DATETIME NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_inv_ws (workspace_id, email),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (invited_by)   REFERENCES users(id)      ON DELETE SET NULL
) ENGINE=InnoDB;
