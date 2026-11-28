-- NTL GESTION CAISSE — Migration v3 (SYAPTECH)
-- Modifications : identité, profils utilisateurs, unités, PDG.

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------- utilisateurs
-- Numéro de caisse attribué à l'utilisateur (par l'administrateur).
ALTER TABLE users ADD COLUMN num_caisse TEXT;
-- Photo de profil (chemin relatif vers /uploads).
ALTER TABLE users ADD COLUMN profile_photo TEXT;

-- ---------------------------------------------------------------- unités
-- Nom du chef d'unité (remplace l'usage du champ "description" pour les
-- responsables d'unité). La colonne description est conservée pour
-- compatibilité mais n'est plus utilisée par l'interface.
ALTER TABLE units ADD COLUMN chef_unit_name TEXT;

-- ---------------------------------------------------------------- roles
-- Rôle PDG (supervision en lecture seule) et mise à jour du rôle Direction.
INSERT INTO roles (code, name, description) VALUES
  ('pdg', 'PDG — Supervision (lecture seule)', 'Supervision globale en temps réel, aucune modification')
  ON CONFLICT(code) DO NOTHING;

UPDATE roles SET name = 'DEX — Directeur d''Exploitation' WHERE code = 'direction';

-- Permissions spécifiques à la supervision PDG (lecture seule).
INSERT INTO permissions (code, name, module) VALUES
  ('pdg_lecture_seule', 'Supervision PDG — lecture seule', 'pdg')
  ON CONFLICT(code) DO NOTHING;

-- Attribution des permissions de lecture au rôle PDG.
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.code = 'pdg' AND p.code IN
  ('consultation_tous', 'pdg_lecture_seule', 'validation_financiere');
