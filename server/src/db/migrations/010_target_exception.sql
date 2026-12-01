-- Migration 010 : exceptions individuelles de montant de versement.
-- Un chauffeur ou un véhicule peut bénéficier d'un montant journalier
-- exceptionnel (défini manuellement par la direction / l'administrateur).
-- La synchronisation générale du montant officiel ne doit pas écraser
-- ces exceptions sans autorisation explicite.
--   0 = montant officiel (synchronisé automatiquement)
--   1 = montant exceptionnel (protégé des synchros générales)

ALTER TABLE drivers ADD COLUMN target_exception INTEGER NOT NULL DEFAULT 0;
ALTER TABLE vehicles ADD COLUMN target_exception INTEGER NOT NULL DEFAULT 0;
