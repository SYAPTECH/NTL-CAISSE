-- Une seule ligne officielle active ; en cas de doublon ancien, on conserve la
-- dernière version par id et on désactive les autres sans supprimer l'historique.
UPDATE payment_amount_settings SET is_active=0
 WHERE is_active=1 AND id<>(SELECT MAX(id) FROM payment_amount_settings WHERE is_active=1);
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_amount_single_active
 ON payment_amount_settings(is_active) WHERE is_active=1;

-- Réparer les valeurs non exceptionnelles sans toucher aux paiements ou aux
-- objectifs explicitement configurés dans daily_targets.
UPDATE drivers SET daily_target_amount=(SELECT amount FROM payment_amount_settings WHERE is_active=1)
 WHERE deleted_at IS NULL AND COALESCE(target_exception,0)=0
   AND EXISTS(SELECT 1 FROM payment_amount_settings WHERE is_active=1);
UPDATE vehicles SET daily_target_amount=(SELECT amount FROM payment_amount_settings WHERE is_active=1)
 WHERE deleted_at IS NULL AND COALESCE(target_exception,0)=0
   AND EXISTS(SELECT 1 FROM payment_amount_settings WHERE is_active=1);

-- Garde-fous en base : un formulaire ouvert avant une modification ne peut pas
-- réécrire une ancienne valeur sur une fiche sans exception individuelle.
CREATE TRIGGER IF NOT EXISTS drivers_amount_on_insert AFTER INSERT ON drivers
 WHEN NEW.deleted_at IS NULL AND COALESCE(NEW.target_exception,0)=0
   AND EXISTS(SELECT 1 FROM payment_amount_settings WHERE is_active=1)
   AND NEW.daily_target_amount IS NOT (SELECT amount FROM payment_amount_settings WHERE is_active=1)
 BEGIN UPDATE drivers SET daily_target_amount=(SELECT amount FROM payment_amount_settings WHERE is_active=1) WHERE id=NEW.id; END;
CREATE TRIGGER IF NOT EXISTS drivers_amount_on_update AFTER UPDATE OF daily_target_amount,target_exception ON drivers
 WHEN NEW.deleted_at IS NULL AND COALESCE(NEW.target_exception,0)=0
   AND EXISTS(SELECT 1 FROM payment_amount_settings WHERE is_active=1)
   AND NEW.daily_target_amount IS NOT (SELECT amount FROM payment_amount_settings WHERE is_active=1)
 BEGIN UPDATE drivers SET daily_target_amount=(SELECT amount FROM payment_amount_settings WHERE is_active=1) WHERE id=NEW.id; END;
CREATE TRIGGER IF NOT EXISTS vehicles_amount_on_insert AFTER INSERT ON vehicles
 WHEN NEW.deleted_at IS NULL AND COALESCE(NEW.target_exception,0)=0
   AND EXISTS(SELECT 1 FROM payment_amount_settings WHERE is_active=1)
   AND NEW.daily_target_amount IS NOT (SELECT amount FROM payment_amount_settings WHERE is_active=1)
 BEGIN UPDATE vehicles SET daily_target_amount=(SELECT amount FROM payment_amount_settings WHERE is_active=1) WHERE id=NEW.id; END;
CREATE TRIGGER IF NOT EXISTS vehicles_amount_on_update AFTER UPDATE OF daily_target_amount,target_exception ON vehicles
 WHEN NEW.deleted_at IS NULL AND COALESCE(NEW.target_exception,0)=0
   AND EXISTS(SELECT 1 FROM payment_amount_settings WHERE is_active=1)
   AND NEW.daily_target_amount IS NOT (SELECT amount FROM payment_amount_settings WHERE is_active=1)
 BEGIN UPDATE vehicles SET daily_target_amount=(SELECT amount FROM payment_amount_settings WHERE is_active=1) WHERE id=NEW.id; END;
-- Même en cas de création par une autre API utilisant SQL, la propagation est
-- incluse dans la même transaction que l'activation officielle.
CREATE TRIGGER IF NOT EXISTS payment_amount_propagate_insert AFTER INSERT ON payment_amount_settings
 WHEN NEW.is_active=1
 BEGIN
  UPDATE drivers SET daily_target_amount=NEW.amount, updated_at=datetime('now') WHERE deleted_at IS NULL AND COALESCE(target_exception,0)=0;
  UPDATE vehicles SET daily_target_amount=NEW.amount, updated_at=datetime('now') WHERE deleted_at IS NULL AND COALESCE(target_exception,0)=0;
 END;
CREATE TRIGGER IF NOT EXISTS payment_amount_propagate_activate AFTER UPDATE OF is_active ON payment_amount_settings
 WHEN NEW.is_active=1 AND OLD.is_active<>1
 BEGIN
  UPDATE drivers SET daily_target_amount=NEW.amount, updated_at=datetime('now') WHERE deleted_at IS NULL AND COALESCE(target_exception,0)=0;
  UPDATE vehicles SET daily_target_amount=NEW.amount, updated_at=datetime('now') WHERE deleted_at IS NULL AND COALESCE(target_exception,0)=0;
 END;
