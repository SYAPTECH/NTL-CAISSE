-- 004_soft_delete.sql
-- Suppression logique (soft delete) pour conserver l'historique financier :
-- un utilisateur / chauffeur / véhicule « supprimé » disparaît des listes actives
-- mais ses données restent en base (versements, audit, historiques).
ALTER TABLE users    ADD COLUMN deleted_at TEXT;
ALTER TABLE drivers   ADD COLUMN deleted_at TEXT;
ALTER TABLE vehicles  ADD COLUMN deleted_at TEXT;

-- Index pour les filtres de suppression logique.
CREATE INDEX IF NOT EXISTS idx_users_deleted    ON users(deleted_at);
CREATE INDEX IF NOT EXISTS idx_drivers_deleted  ON drivers(deleted_at);
CREATE INDEX IF NOT EXISTS idx_vehicles_deleted ON vehicles(deleted_at);
