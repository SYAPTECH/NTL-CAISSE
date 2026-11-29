-- Migration 006 : ajout de l'état « archivee » aux notifications/alertes.
-- SQLite ne permet pas de modifier une contrainte CHECK en place : la table
-- notifications est recréée avec la contrainte élargie, puis les données
-- existantes sont recopiées. L'historique est conservé.

ALTER TABLE notifications RENAME TO notifications_old;

CREATE TABLE notifications (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  type         TEXT NOT NULL,
  title        TEXT NOT NULL,
  message      TEXT NOT NULL,
  entity_type  TEXT,
  entity_id    INTEGER,
  unit_id      INTEGER REFERENCES units(id) ON DELETE SET NULL,
  priority     TEXT NOT NULL DEFAULT 'normal'
               CHECK (priority IN ('faible','normal','eleve','critique')),
  status       TEXT NOT NULL DEFAULT 'nouvelle'
               CHECK (status IN ('nouvelle','consultee','traitee','archivee')),
  assigned_to  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  read_at      TEXT,
  archived_at  TEXT,
  archived_by  INTEGER REFERENCES users(id) ON DELETE SET NULL
);

INSERT INTO notifications (id, type, title, message, entity_type, entity_id, unit_id, priority, status, assigned_to, created_at, read_at)
SELECT id, type, title, message, entity_type, entity_id, unit_id, priority, status, assigned_to, created_at, read_at
FROM notifications_old;

DROP TABLE notifications_old;

CREATE INDEX IF NOT EXISTS idx_notif_type ON notifications(type);
CREATE INDEX IF NOT EXISTS idx_notif_status ON notifications(status);
CREATE INDEX IF NOT EXISTS idx_notif_assigned ON notifications(assigned_to);
