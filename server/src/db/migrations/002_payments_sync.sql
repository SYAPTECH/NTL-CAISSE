-- Migration 002 : synchronisation hors ligne
-- Ajout de la date réelle de synchronisation (distincte de la date de saisie).
ALTER TABLE payments ADD COLUMN synced_at TEXT;
