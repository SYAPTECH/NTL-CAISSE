-- Préparation locale : défauts par fonction, sans effacer les préférences individuelles.
CREATE TABLE IF NOT EXISTS role_permission_defaults (
  role_id INTEGER NOT NULL REFERENCES roles(id),
  permission_code TEXT NOT NULL,
  allowed INTEGER NOT NULL CHECK(allowed IN (0,1)),
  updated_by INTEGER NOT NULL REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(role_id,permission_code)
);
CREATE TABLE IF NOT EXISTS role_permission_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role_id INTEGER NOT NULL REFERENCES roles(id),
  permission_code TEXT NOT NULL,
  previous_allowed INTEGER NOT NULL CHECK(previous_allowed IN (0,1)),
  new_allowed INTEGER NOT NULL CHECK(new_allowed IN (0,1)),
  changed_by INTEGER NOT NULL REFERENCES users(id),
  changed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_role_permission_history ON role_permission_history(role_id,id DESC);
