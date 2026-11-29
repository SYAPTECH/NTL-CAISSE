-- Migration 008 : Migration des données existantes vers les nouveaux formats
-- d'identifiants (V/CH/UN) et remplissage du pool centralisé.
--
-- Migrer les données existantes sans perte :
--   1. Chauffeurs : matricule D001 → CH001 (préfixe D remplacé par CH).
--   2. Unités : code numérique '1' → 'UN1', '2' → 'UN2'…
--   3. Remplir le pool d'identifiants (identifier_pool) avec tous les
--      identifiants existants (unité/chauffeur/véhicule actifs).
--   4. Historique d'attribution pour chaque identifiant existant.
--   5. Montant de versement centralisé (défini à partir de la valeur la plus
--      courante de daily_target_amount, ou 30000 FCFA par défaut).

-- 1. Chauffeurs : D001 → CH001 (remplace le préfixe D par CH pour les matricules).
UPDATE drivers
SET matricule = 'CH' || substr(matricule, 2)
WHERE matricule LIKE 'D%'
  AND matricule GLOB 'D[0-9]*';

-- 2. Unités : code numérique → UNn (UN1, UN2, …).
UPDATE units
SET code = 'UN' || code
WHERE code GLOB '[0-9]*'
  AND code NOT LIKE 'UN%';

-- 3. Remplir le pool d'identifiants avec les identifiants existants.
-- Unité (la table units n'a pas de soft-delete : tous les identifiants sont actifs)
INSERT OR IGNORE INTO identifier_pool (type, identifier, status, entity_id, entity_label)
SELECT 'unit', code, 'actif', id, name FROM units;

-- Chauffeur
INSERT OR IGNORE INTO identifier_pool (type, identifier, status, entity_id, entity_label)
SELECT 'driver', matricule, 'actif', id, last_name || ' ' || first_name FROM drivers WHERE deleted_at IS NULL;

-- Véhicule
INSERT OR IGNORE INTO identifier_pool (type, identifier, status, entity_id, entity_label)
SELECT 'vehicle', vehicle_identifier, 'actif', id, 'Véhicule ' || registration FROM vehicles WHERE deleted_at IS NULL;

-- 4. Historique d'attribution pour chaque identifiant existant.
INSERT INTO identifier_assignment_history (pool_id, type, identifier, entity_id, entity_label, assigned_by, assigned_at)
SELECT p.id, p.type, p.identifier, p.entity_id, p.entity_label, NULL, datetime('now')
FROM identifier_pool p
WHERE p.status = 'actif'
  AND NOT EXISTS (
    SELECT 1 FROM identifier_assignment_history h
    WHERE h.pool_id = p.id
  );

-- 5. Montant de versement centralisé : 30000 FCFA par défaut (valeur de
-- départ standard). Les modifications futures sont gérées par l'interface.
INSERT INTO payment_amount_settings (amount, currency, is_active, effective_at, updated_by, updated_at)
SELECT 30000, 'FCFA', 1, datetime('now'), 'migration', datetime('now')
WHERE NOT EXISTS (SELECT 1 FROM payment_amount_settings);

-- Historique du montant initial.
INSERT INTO payment_amount_history (old_amount, new_amount, changed_by, note)
SELECT NULL, 30000, 'migration', 'Migration des données existantes'
WHERE NOT EXISTS (SELECT 1 FROM payment_amount_history);
