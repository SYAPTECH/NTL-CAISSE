-- Migration 011 : Type de transmission des véhicules.
-- Champ « TYPE DE TRANSMISSION » : Manuelle ou Automatique.
-- Obligatoire pour tout nouveau véhicule. Les véhicules déjà enregistrés
-- conservent la valeur temporaire « Non renseigné » jusqu'à leur mise à jour.
-- Valeurs : 'manuelle' | 'automatique' | 'Non renseigné'

ALTER TABLE vehicles ADD COLUMN transmission TEXT NOT NULL DEFAULT 'Non renseigné';
