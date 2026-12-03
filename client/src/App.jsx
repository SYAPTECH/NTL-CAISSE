import React, { createContext, useContext, useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate, Link } from 'react-router-dom';
import { api, getToken, clearTokens } from './api.js';
import Watermark from './components/Watermark.jsx';
import { startAutoSync, syncOfflineQueue, getQueueCount, getLegacyQueueCount } from './offline.js';
import Login from './pages/Login.jsx';
import ChangePassword from './pages/ChangePassword.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Drivers from './pages/Drivers.jsx';
import Vehicles from './pages/Vehicles.jsx';
import Assignments from './pages/Assignments.jsx';
import RestDays from './pages/RestDays.jsx';
import Units from './pages/Units.jsx';
import Users from './pages/Users.jsx';
import Permissions from './pages/Permissions.jsx';
import Roles from './pages/Roles.jsx';
import Profile from './pages/Profile.jsx';
import Targets from './pages/Targets.jsx';
import Payments from './pages/Payments.jsx';
import Cash from './pages/Cash.jsx';
import Charges from './pages/Charges.jsx';
import Exceptions from './pages/Exceptions.jsx';
import ArretCaisse from './pages/ArretCaisse.jsx';
import Marques from './pages/Marques.jsx';
import Reports from './pages/Reports.jsx';
import Alerts from './pages/Alerts.jsx';
import Settings from './pages/Settings.jsx';
import Audit from './pages/Audit.jsx';
import Backups from './pages/Backups.jsx';
import BulkDocs from './pages/BulkDocs.jsx';
import AdminIdentifiers from './pages/AdminIdentifiers.jsx';
import AdminReplacements from './pages/AdminReplacements.jsx';
import AdminAmounts from './pages/AdminAmounts.jsx';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

const ALL = ['administrateur', 'direction', 'financier', 'caissier', 'responsable_unite', 'pdg'];

const NAV = [
  { group: 'Supervision', items: [
    { to: '/', label: 'Tableau de bord', icon: '📊', roles: ['administrateur', 'direction', 'financier', 'caissier', 'responsable_unite', 'pdg'] },
    { to: '/alerts', label: 'Alertes', icon: '🔔', roles: ['administrateur', 'direction', 'financier', 'caissier', 'responsable_unite', 'pdg'] },
  ]},
  { group: 'Opérations', items: [
    { to: '/drivers', label: 'Chauffeurs', icon: '👤', roles: ['administrateur', 'direction', 'responsable_unite', 'caissier', 'pdg'] },
    { to: '/vehicles', label: 'Véhicules', icon: '🚚', roles: ['administrateur', 'direction', 'responsable_unite', 'caissier', 'pdg'] },
    { to: '/assignments', label: 'Affectations', icon: '🔗', roles: ['administrateur', 'direction', 'responsable_unite', 'pdg'] },
    { to: '/rest-days', label: 'Repos & absences', icon: '📅', roles: ['administrateur', 'direction', 'responsable_unite', 'pdg'] },
    { to: '/units', label: 'Unités', icon: '🏢', roles: ['administrateur', 'direction', 'responsable_unite', 'pdg'] },
  ]},
  { group: 'Finance', items: [
    { to: '/payments', label: 'Versements', icon: '💰', roles: ['administrateur', 'direction', 'financier', 'caissier', 'pdg'] },
    { to: '/charges', label: 'Charges', icon: '🧾', roles: ['administrateur', 'direction', 'financier', 'caissier', 'responsable_unite', 'pdg'] },
    { to: '/cash', label: 'Caisses', icon: '🧾', roles: ['administrateur', 'direction', 'financier', 'caissier', 'pdg'] },
    { to: '/arret-caisse', label: 'Arrêtés caisse', icon: '📄', roles: ['administrateur', 'direction', 'financier', 'caissier', 'responsable_unite', 'pdg'] },
    { to: '/exceptions', label: 'Versements exceptionnels', icon: '⚠️', roles: ['administrateur', 'direction', 'financier', 'caissier', 'responsable_unite'] },
    { to: '/targets', label: 'Recettes & échéances', icon: '🎯', roles: ['administrateur', 'direction', 'financier', 'responsable_unite', 'pdg'] },
    { to: '/reports', label: 'Rapports', icon: '📈', roles: ['administrateur', 'direction', 'financier', 'caissier', 'responsable_unite', 'pdg'] },
    { to: '/documents', label: 'Génération massive', icon: '📚', roles: ['administrateur', 'direction', 'financier', 'caissier', 'responsable_unite', 'pdg'] },
  ]},
  { group: 'Administration', items: [
    { to: '/users', label: 'Utilisateurs', icon: '🔐', roles: ['administrateur', 'direction', 'pdg'] },
    { to: '/permissions', label: 'Gestion des autorisations', icon: '🔑', roles: ['administrateur'] },
    { to: '/roles', label: 'Rôles & permissions', icon: '🛡️', roles: ['administrateur'] },
    { to: '/settings', label: 'Paramètres', icon: '⚙️', roles: ['administrateur', 'direction'] },
    { to: '/audit', label: "Journal d'audit", icon: '📜', roles: ['administrateur', 'direction', 'pdg'] },
    { to: '/backups', label: 'Sauvegardes', icon: '💾', roles: ['administrateur', 'pdg'] },
    { to: '/marques', label: 'Marques & modèles', icon: '🏷️', roles: ['administrateur', 'direction', 'responsable_unite'] },
  ]},
  { group: 'Identifiants & remplacements', items: [
    { to: '/admin/identifiants', label: 'Identifiants', icon: '🆔', roles: ['administrateur', 'direction', 'pdg'] },
    { to: '/admin/remplacements', label: 'Remplacements', icon: '🔁', roles: ['administrateur', 'direction'] },
    { to: '/admin/montants', label: 'Montants versement', icon: '💰', roles: ['administrateur', 'direction', 'pdg'] },
  ]},
];

const NAV_PERMISSION = { '/':'dashboard.view', '/drivers':'drivers.view', '/vehicles':'vehicles.view', '/payments':'payments.view', '/cash':'cash.view', '/reports':'reports.view', '/documents':'reports.view', '/audit':'history.view', '/assignments':'history.view', '/users':'units.managers.view', '/settings':'settings.manage' };
function maySee(user, item) { const p = NAV_PERMISSION[item.to]; if (item.to === '/permissions' && user.username !== 'admin') return false; return item.roles.includes(user.role_code) && (!p || user.permissions?.[p] !== false); }

const ROLE_LABELS = {
  administrateur: 'Administrateur',
  direction: 'DEX — Directeur d\'Exploitation',
  financier: 'Comptable',
  caissier: 'Caissier',
  responsable_unite: 'Responsable d\'unité',
  pdg: 'PDG — Supervision',
};

function roleLabel(code) { return ROLE_LABELS[code] || code.replace('_', ' '); }

function Layout({ user, onLogout, children }) {
  const [open, setOpen] = useState(false);
  const [online, setOnline] = useState(navigator.onLine !== false);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  const [queueState, setQueueState] = useState({ pending: 0, legacy: 0, error: '' });
  useEffect(() => {
    if (user.role_code !== 'caissier') return;
    let active = true;
    const update = (result = {}) => {
      if (!active || result.busy) return;
      try {
        const rejected = (result.results || []).filter(x => x.ok !== true);
        const error = result.error || (rejected.length ? rejected.map(x => `${x.client_ref || 'Référence inconnue'} : ${x.error || 'non confirmé'}`).join(' ; ') : '');
        setQueueState({ pending: getQueueCount(user.id), legacy: getLegacyQueueCount(), error });
      } catch (e) { setQueueState({ pending: 0, legacy: 0, error: e.message }); }
    };
    const onStorage = () => {
      if (!active) return;
      try { setQueueState(s => ({ ...s, pending: getQueueCount(user.id), legacy: getLegacyQueueCount() })); }
      catch (e) { setQueueState(s => ({ ...s, error: e.message })); }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('ntl-queue-updated', onStorage);
    window.addEventListener('ntl-queue-changed', onStorage);
    const stop = startAutoSync(user.id, update);
    update();
    return () => { active = false; stop(); window.removeEventListener('storage', onStorage); window.removeEventListener('ntl-queue-updated', onStorage); window.removeEventListener('ntl-queue-changed', onStorage); };
  }, [user.id, user.role_code]);
  const retryQueue = async () => {
    try {
      const result = await syncOfflineQueue(user.id);
      if (result.busy) return;
      const bad = (result.results || []).filter(x => x.ok !== true);
      setQueueState({ pending: getQueueCount(user.id), legacy: getLegacyQueueCount(), error: bad.map(x => `${x.client_ref || 'Référence inconnue'} : ${x.error || 'non confirmé'}`).join(' ; ') });
    } catch (e) { setQueueState(s => ({ ...s, error: e.message })); }
  };
  const location = useLocation();
  const [theme, setTheme] = useState(() => localStorage.getItem('ntl_theme') || 'light');
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('ntl_theme', theme);
  }, [theme]);

  const isPdg = user.role_code === 'pdg';
  const items = NAV.flatMap((g) => g.items).filter((it) => maySee(user, it));
  const current = items.find((it) => it.to === location.pathname) || { label: 'NTL GESTION CAISSE' };

  return (
    <div className="app-shell">
      <Watermark />
      <div className={'sidebar-overlay ' + (open ? 'show' : '')} onClick={() => setOpen(false)} />
      <aside className={'sidebar ' + (open ? 'open' : '')}>
        <div className="brand">
          <img className="brand-logo" src="/ntl-logo.jpg" alt="NTL — logo officiel NTL" />
          <div>
            <b>NTL GESTION CAISSE</b>
            <small>NDAW TRANSPORTS LOGISTIQUE</small>
            <span className="brand-slogan">Votre partenaire de confiance, sur la route comme en affaires.</span>
          </div>
        </div>
        <nav className="nav">
          {NAV.filter((g) => g.items.some((it) => maySee(user, it))).map((g) => (
            <div className="nav-group" key={g.group}>
              <div className="group-title">{g.group}</div>
              {g.items.filter((it) => maySee(user, it)).map((it) => (
                <Link
                  key={it.to}
                  to={it.to}
                  className={'nav-item ' + (location.pathname === it.to ? 'active' : '')}
                  onClick={() => setOpen(false)}
                >
                  <span className="ico">{it.icon}</span> {it.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="syaptech">Conçu et développé par SYAPTECH</div>
      </aside>

      <div className="main">
        <div className="topbar">
          <div className="flex">
            <button className="btn secondary sm menu-toggle" onClick={() => setOpen((o) => !o)}>☰</button>
            <h1>{current.label}</h1>
          </div>
          <div className="flex">
            <button className="btn secondary sm" onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}>
              {theme === 'light' ? '🌙' : '☀️'}
            </button>
            <Link to="/profile" className="btn secondary sm" onClick={() => setOpen(false)}>Mon profil</Link>
            <div className="user-chip">
              <div className="avatar">{(user.full_name || 'U').slice(0, 1)}</div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{user.full_name}</div>
                <div className="muted" style={{ fontSize: 11 }}>
                  {roleLabel(user.role_code)}
                  {isPdg && ' — lecture seule'}
                </div>
              </div>
            </div>
            <button className="btn secondary sm" onClick={onLogout}>Déconnexion</button>
          </div>
        </div>
        {isPdg && (
          <div className="pdg-banner">
            🔒 Vue PDG — supervision actualisée régulièrement. Aucune modification n'est autorisée sur ce profil.
          </div>
        )}
        {!online && <div className="alert warn" role="status">Connexion indisponible : les données affichées peuvent ne pas être à jour.</div>}
        {user.role_code === 'caissier' && (queueState.pending > 0 || queueState.legacy > 0 || queueState.error) && (
          <div className="alert warn" role="status">
            {queueState.pending > 0 && <span>{queueState.pending} versement(s) sur cet appareil en attente de confirmation serveur. </span>}
            {queueState.legacy > 0 && <span>Ancienne file sans propriétaire ({queueState.legacy}) conservée : contactez un administrateur. </span>}
            {queueState.error && <span>Synchronisation : {queueState.error}. Les opérations non confirmées restent sur cet appareil. </span>}
            {queueState.pending > 0 && <button className="btn secondary sm" onClick={retryQueue}>↻ Réessayer</button>}
          </div>
        )}
        <div className="content">{children}</div>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const token = getToken();
    if (!token) { setLoading(false); return; }
    api('GET', '/auth/me').then((u) => { setUser(u); setLoading(false); })
      .catch(() => { clearTokens(); setUser(null); setLoading(false); });
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    const refresh = () => { if (navigator.onLine && document.visibilityState === 'visible') api('GET', '/auth/me').then(u => { if (active) setUser(u); }).catch(() => {}); };
    window.addEventListener('online', refresh); window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 15000);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('online', refresh); window.removeEventListener('focus', refresh); };
  }, [user?.id]);

  const onLogout = async () => {
    try { await api('POST', '/auth/logout', { refreshToken: localStorage.getItem('ntl_refresh') }); } catch (e) { /* ignore */ }
    clearTokens();
    setUser(null);
    navigate('/login', { replace: true });
  };

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--bg)', color: 'var(--text-muted)', fontSize: 14 }}>
        Chargement…
      </div>
    );
  }
  if (!user) return (
    <AuthCtx.Provider value={{ user, setUser }}>
      <Routes>
        <Route path="/login" element={<Login onLogin={setUser} />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </AuthCtx.Provider>
  );

  // Réinitialisation obligatoire du mot de passe : l'accès est bloqué jusqu'à la validation.
  if (user && user.must_change_password) {
    return (
      <AuthCtx.Provider value={{ user, setUser }}>
        <Routes>
          <Route path="*" element={<ChangePassword />} />
        </Routes>
      </AuthCtx.Provider>
    );
  }

  // Vérifie que la route demandée est autorisée pour le profil connecté (selon NAV).
  const navRolesByPath = Object.fromEntries(NAV.flatMap((g) => g.items.map((it) => [it.to, it.roles])));
  const guard = (path, element) => {
    const allowed = navRolesByPath[path];
    if ((path === '/permissions' && user.username !== 'admin') || (allowed && !allowed.includes(user.role_code)) || (NAV_PERMISSION[path] && user.permissions?.[NAV_PERMISSION[path]] === false)) {
      return <div className="card">Accès non autorisé pour votre compte.</div>;
    }
    return element;
  };

  return (
    <AuthCtx.Provider value={{ user, setUser }}>
      <Layout user={user} onLogout={onLogout}>
        <Routes>
          <Route path="/" element={guard('/', <Dashboard />)} />
          <Route path="/drivers" element={guard('/drivers', <Drivers />)} />
          <Route path="/vehicles" element={guard('/vehicles', <Vehicles />)} />
          <Route path="/assignments" element={guard('/assignments', <Assignments />)} />
          <Route path="/rest-days" element={guard('/rest-days', <RestDays />)} />
          <Route path="/units" element={guard('/units', <Units />)} />
          <Route path="/users" element={guard('/users', <Users />)} />
          <Route path="/permissions" element={guard('/permissions', <Permissions />)} />
          <Route path="/roles" element={guard('/roles', <Roles />)} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/targets" element={guard('/targets', <Targets />)} />
          <Route path="/payments" element={guard('/payments', <Payments />)} />
          <Route path="/charges" element={guard('/charges', <Charges />)} />
          <Route path="/cash" element={guard('/cash', <Cash />)} />
          <Route path="/arret-caisse" element={guard('/arret-caisse', <ArretCaisse />)} />
          <Route path="/exceptions" element={guard('/exceptions', <Exceptions />)} />
          <Route path="/reports" element={guard('/reports', <Reports />)} />
          <Route path="/documents" element={guard('/documents', <BulkDocs />)} />
          <Route path="/alerts" element={guard('/alerts', <Alerts />)} />
          <Route path="/settings" element={guard('/settings', <Settings />)} />
          <Route path="/audit" element={guard('/audit', <Audit />)} />
          <Route path="/backups" element={guard('/backups', <Backups />)} />
          <Route path="/admin/identifiants" element={guard('/admin/identifiants', <AdminIdentifiers />)} />
          <Route path="/admin/remplacements" element={guard('/admin/remplacements', <AdminReplacements />)} />
          <Route path="/admin/montants" element={guard('/admin/montants', <AdminAmounts />)} />
          <Route path="/marques" element={guard('/marques', <Marques />)} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </AuthCtx.Provider>
  );
}
