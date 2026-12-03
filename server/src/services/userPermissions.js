// Prototype local : les exceptions individuelles priment sur les défauts par
// fonction. Les gardes historiques et contraintes métier restent actifs tant
// qu'ils n'ont pas été révisés : ce module ne constitue pas l'intégration complète.
const { getDb } = require('../db/database');
const ALL=['administrateur','direction','financier','caissier','responsable_unite','pdg'];
const MANAGE=['administrateur','direction','responsable_unite'];
const PAYMENT=['administrateur','direction','financier','caissier'];
const CASH=['administrateur','direction','caissier'];
const DEFINITIONS=[
 ['dashboard.view','Consulter les tableaux de bord',ALL],
 ['dashboard.statistics','Consulter les statistiques',ALL],
 ['drivers.view','Consulter les chauffeurs',ALL],
 ['drivers.create','Ajouter un chauffeur',MANAGE],
 ['drivers.update','Modifier un chauffeur',MANAGE],
 ['drivers.delete','Supprimer un chauffeur',MANAGE],
 ['vehicles.view','Consulter les véhicules',ALL],
 ['vehicles.create','Ajouter un véhicule',MANAGE],
 ['vehicles.update','Modifier un véhicule',MANAGE],
 ['vehicles.delete','Supprimer un véhicule',MANAGE],
 ['payments.view','Consulter les versements',ALL],
 ['payments.create','Enregistrer et valider en caisse un versement',PAYMENT],
 ['payments.update','Modifier un versement',PAYMENT],
 ['payments.cancel','Annuler un versement',PAYMENT],
 ['payments.financial_validation','Effectuer les validations financières',['administrateur','financier']],
 ['cash.view','Consulter les caisses',ALL],
 ['cash.open','Ouvrir une caisse',CASH],
 ['cash.close','Clôturer une caisse',CASH],
 ['reports.view','Consulter les rapports journaliers et exports',ALL],
 ['history.view','Consulter les historiques',ALL],
 ['units.managers.view','Consulter les responsables d’unités',ALL],
 ['users.manage','Gérer les utilisateurs',['administrateur']],
 ['settings.manage','Gérer les paramètres',['administrateur','direction']],
].map(([code,label,roles])=>({code,label,roles}));
const byCode=Object.fromEntries(DEFINITIONS.map(d=>[d.code,d]));
// Le compte existant vérifié en ligne est protégé ; aucun autre compte n'est créé.
function isPrincipal(user){return !!user && user.username==='admin' && user.role_code==='administrateur';}
function roleDefault(roleCode,code,db=getDb()) {
 const d=byCode[code];if(!d)return false;
 const row=db.prepare('SELECT d.allowed FROM role_permission_defaults d JOIN roles r ON r.id=d.role_id WHERE r.code=? AND d.permission_code=?').get(roleCode,code);
 return row ? row.allowed===1 : (roleCode==='administrateur'||d.roles.includes(roleCode));
}
function allowed(user,code,db=getDb()) {
 const d=byCode[code]; if (!user || !d) return false;
 if(isPrincipal(user)) return true;
 const o=db.prepare('SELECT allowed FROM user_permission_overrides WHERE user_id=? AND permission_code=?').get(user.id,code);
 return o ? o.allowed===1 : roleDefault(user.role_code,code,db);
}
function effective(user,db=getDb()){return Object.fromEntries(DEFINITIONS.map(d=>[d.code,allowed(user,d.code,db)]));}
function guard(...codes){return (req,res,next)=>{for(const code of codes){if(!allowed(req.user,code))return res.status(403).json({error:'Autorisation refusée',code:'PERMISSION_DENIED',permission:code});}next();};}
// Mapping explicite des points d'entrée ; toute autre contrainte métier reste active.
function routePermissions(group){return (req,res,next)=>{
 const m=req.method,p=req.path;let codes=[];
 switch(group){
 case 'dashboard': codes=['dashboard.view']; if(p!=='/')codes.push('dashboard.statistics');break;
 case 'drivers': if(m==='GET')codes=['drivers.view',...(/^\/\d+\/?$/.test(p)?['history.view','payments.view']:[])];else if(m==='POST'&&p==='/')codes=['drivers.create'];else if(m==='DELETE')codes=['drivers.delete'];else codes=['drivers.update'];break;
 case 'vehicles': if(m==='GET')codes=['vehicles.view',...(/^\/\d+\/?$/.test(p)?['history.view','payments.view']:[])];else if(m==='POST'&&p==='/')codes=['vehicles.create'];else if(m==='DELETE')codes=['vehicles.delete'];else codes=['vehicles.update'];break;
 case 'payments':
  if(m==='GET')codes=['payments.view',...(p==='/stats'?['dashboard.statistics']:[]),...(/^\/\d+\/?$/.test(p)?['history.view']:[])];
  else if(p==='/'||p==='/sync'||p.endsWith('/first-validation'))codes=['payments.create'];
  else if(p.endsWith('/final-validation')||p.endsWith('/reject')||p.endsWith('/regularize')||p.endsWith('/mark-verified'))codes=['payments.financial_validation'];
  else if(p.endsWith('/cancel'))codes=['payments.cancel'];else codes=['payments.update'];break;
 case 'cash': if(m==='GET')codes=['cash.view',...((p==='/closures'||p.endsWith('/reopenings')||p.endsWith('/closure-history'))?['history.view']:[]),...(/^\/sessions\/\d+\/?$/.test(p)?['payments.view']:[])];else if(p.endsWith('/open'))codes=['cash.open'];else codes=['cash.close'];break;
 case 'reports': codes=['reports.view'];break;
 case 'documents': codes=['reports.view','payments.view'];break;
 case 'audit': codes=['history.view'];break;
 case 'assignments': if(m==='GET')codes=['history.view'];else codes=['drivers.update','vehicles.update'];break;
 case 'targets': if(m!=='GET') codes=['settings.manage'];break;
 case 'arret': codes=['cash.view','history.view'];break;
 case 'users': if(m!=='GET' && !p.endsWith('/photo'))codes=['users.manage'];else if(p==='/roles'||p.endsWith('/permissions'))codes=['users.manage'];else if(p==='/')codes=['units.managers.view'];break;
 case 'settings': if(m!=='GET')codes=['settings.manage'];break;
 }
 for(const code of codes)if(!allowed(req.user,code))return res.status(403).json({error:'Autorisation refusée',code:'PERMISSION_DENIED',permission:code});
 next();
};}
module.exports={DEFINITIONS,allowed,effective,guard,routePermissions,roleDefault,isPrincipal};
