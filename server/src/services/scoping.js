// Isolement des données par profil — confidentialité entre unités et entre caisses.
//
// Règles (appliquées côté serveur, jamais seulement masquées en interface) :
//  - administrateur / direction / financier / pdg : accès global à toutes les données.
//  - responsable_unite : uniquement les chauffeurs et les véhicules de sa propre unité.
//  - caissier          : uniquement les chauffeurs et les véhicules affectés à sa
//    propre caisse (la caisse operate dans l'unité de rattachement du caissier).
//
// Un utilisateur restreint sans unité rattachée ne voit aucune donnée (clause 1=0).

const GLOBAL_ROLES = ['administrateur', 'direction', 'financier', 'pdg'];
const RESTRICTED_ROLES = ['responsable_unite', 'caissier'];

// Détermine le profil d'accès de l'utilisateur.
function scopeProfile(user) {
  if (!user) return { global: false, unitId: null };
  if (GLOBAL_ROLES.includes(user.role_code)) return { global: true };
  if (RESTRICTED_ROLES.includes(user.role_code)) {
    return { global: false, unitId: user.unit_id != null ? Number(user.unit_id) : null };
  }
  // Fonction inconnue : refus par défaut, jamais accès global implicite.
  return { global: false, unitId: null };
}

// Clause SQL d'isolement pour une table aliasée (chauffeurs / véhicules).
// Retourne { clause, args } — clause vide si accès global.
function scopeClause(user, alias = '') {
  const p = scopeProfile(user);
  if (p.global) return { clause: '', args: [] };
  if (p.unitId == null) return { clause: '1=0', args: [] };
  return { clause: `${alias}.unit_id = ?`, args: [p.unitId] };
}

// Vérifie qu'une ligne (avec colonne unit_id) est dans le périmètre de l'utilisateur.
function inScope(user, row) {
  const p = scopeProfile(user);
  if (p.global) return true;
  if (p.unitId == null) return false;
  return row && Number(row.unit_id) === p.unitId;
}

// Les paiements sont isolés par caissier, pas seulement par unité. Les
// versements exceptionnels de ce caissier restent visibles même lorsqu'ils
// portent l'unité d'origine d'un chauffeur hors unité.
function paymentScopeClause(user, alias = 'p') {
  const p = scopeProfile(user);
  if (p.global) return { clause: '', args: [] };
  if (p.unitId == null) return { clause: '1=0', args: [] };
  if (user.role_code === 'caissier') return { clause: `${alias}.cashier_id = ?`, args: [user.id] };
  if (user.role_code === 'responsable_unite') return { clause: `${alias}.unit_id = ?`, args: [p.unitId] };
  return { clause: '1=0', args: [] };
}

module.exports = { scopeProfile, scopeClause, inScope, paymentScopeClause, GLOBAL_ROLES, RESTRICTED_ROLES };
