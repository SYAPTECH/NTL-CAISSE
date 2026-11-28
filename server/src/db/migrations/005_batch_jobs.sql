-- Migration 005 : jobs de génération massive de documents (reçus, rapports).
-- Permet la génération par lots en arrière-plan avec suivi de progression,
-- sans bloquer l'application, pour de très grands volumes de documents.

CREATE TABLE IF NOT EXISTS batch_jobs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  job_type      TEXT NOT NULL,                 -- 'recus' | 'rapports'
  format        TEXT NOT NULL,                 -- 'xlsx' | 'pdf' | 'zip'
  filters       TEXT NOT NULL DEFAULT '{}',    -- JSON filtres (date, chauffeur, véhicule, caissier, unité, mode)
  total         INTEGER NOT NULL DEFAULT 0,
  processed     INTEGER NOT NULL DEFAULT 0,
  failed        INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'en_cours'
                CHECK (status IN ('en_cours', 'termine', 'echoue', 'en_attente')),
  file_path     TEXT,
  file_name     TEXT,
  file_size     INTEGER,
  error         TEXT,
  created_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_by_name TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  started_at    TEXT,
  finished_at   TEXT
);

CREATE INDEX IF NOT EXISTS idx_batch_jobs_created ON batch_jobs(created_at);
CREATE INDEX IF NOT EXISTS idx_batch_jobs_status ON batch_jobs(status);
