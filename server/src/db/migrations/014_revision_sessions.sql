-- Une récupération d'urgence peut révoquer immédiatement les anciens accès
-- sans changer les rôles ni toucher aux opérations financières.
ALTER TABLE users ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN recovery_password_change_required INTEGER NOT NULL DEFAULT 0 CHECK (recovery_password_change_required IN (0,1));
