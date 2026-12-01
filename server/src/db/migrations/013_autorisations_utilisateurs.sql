-- Surcharge individuelle : absence = droit hérité du plafond du rôle.
CREATE TABLE IF NOT EXISTS user_permission_overrides (
 user_id INTEGER NOT NULL REFERENCES users(id),
 permission_code TEXT NOT NULL,
 allowed INTEGER NOT NULL CHECK (allowed IN (0,1)),
 updated_by INTEGER REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT (datetime('now')),
 PRIMARY KEY(user_id, permission_code)
);
CREATE TABLE IF NOT EXISTS user_permission_history (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 target_user_id INTEGER NOT NULL REFERENCES users(id),
 permission_code TEXT NOT NULL,
 previous_allowed INTEGER NOT NULL CHECK(previous_allowed IN (0,1)),
 new_allowed INTEGER NOT NULL CHECK(new_allowed IN (0,1)),
 changed_by INTEGER NOT NULL REFERENCES users(id),
 changed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_permission_history_target ON user_permission_history(target_user_id, id DESC);
