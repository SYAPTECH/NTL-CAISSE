'use strict';
// À appeler dans la même transaction que le changement sensible de compte.
// Le compteur invalide les jetons d'accès déjà signés ; les renouvellements
// sont aussi révoqués. Ne crée ni ne modifie le mot de passe d'un compte.
function revokeSessions(db, userId) {
  db.prepare('UPDATE users SET auth_version=auth_version+1 WHERE id=?').run(userId);
  db.prepare('UPDATE refresh_tokens SET revoked=1 WHERE user_id=? AND revoked=0').run(userId);
}
module.exports = { revokeSessions };
