-- Une version globale protège les éditeurs individuels et collectifs contre
-- les modifications concurrentes. Une seule ligne, incrémentée en transaction.
CREATE TABLE IF NOT EXISTS permission_revision (
  id INTEGER PRIMARY KEY CHECK(id=1),
  version INTEGER NOT NULL CHECK(version>=0)
);
INSERT OR IGNORE INTO permission_revision(id,version) VALUES(1,0);
