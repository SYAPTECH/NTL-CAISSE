-- Historiser les versions de clôture avant toute nouvelle clôture ou régularisation.
-- Aucune clôture existante n'est modifiée par cette migration.
CREATE TABLE IF NOT EXISTS cash_closure_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cash_session_id INTEGER NOT NULL REFERENCES cash_sessions(id),
  original_closure_id INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL,
  event TEXT NOT NULL CHECK(event IN ('nouvelle_cloture','regularisation')),
  changed_by INTEGER NOT NULL REFERENCES users(id),
  changed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_cash_closure_history_session ON cash_closure_history(cash_session_id,id DESC);
