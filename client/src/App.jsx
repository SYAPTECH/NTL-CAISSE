import React, { createContext, useContext, useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate, Link } from 'react-router-dom';
import { api, getToken, clearTokens } from './api.js';
import Watermark from './components/Watermark.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Drivers from './pages/Drivers.jsx';
import Vehicles from './pages/Vehicles.jsx';
import Assignments from './pages/Assignments.jsx';
import RestDays from './pages/RestDays.jsx';
import Units from './pages/Units.jsx';
import Users from './pages/Users.jsx';
import Targets from './pages/Targets.jsx';
import Payments from './pages/Payments.jsx';
import Cash from './pages/Cash.jsx';
import Reports from './pages/Reports.jsx';
import Alerts from './pages/Alerts.jsx';
import Settings from './pages/Settings.jsx';
import Audit from './pages/Audit.jsx';
import Backups from './pages/Backups.jsx';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

const NAV = [
  { group: 'Supervision', items: [
    { to: '/', label: 'Tableau de bord', icon: '📊', roles: ['administrateur', 'direction', 'financier', 'caissier', 'responsable_unite'] },
    { to: '/alerts', label: 'Alertes', icon: '🔔', roles: ['administrateur', 'direction', 'financier', 'caissier', 'responsable_unite'] },
  ]},
  { group: 'Opérations', items: [
    { to: '/drivers', label: 'Chauffeurs', icon: '👤', roles: ['administrateur', 'direction', 'responsable_unite'] },
    { to: '/vehicles', label: 'Véhicules', icon: '🚚', roles: ['administrateur', 'direction', 'responsable_unite'] },
    { to: '/assignments', label: 'Affectations', icon: '🔗', roles: ['administrateur', 'direction', 'responsable_unite'] },
    { to: '/rest-days', label: 'Repos & absences', icon: '📅', roles: ['administrateur', 'direction', 'responsable_unite'] },
    { to: '/units', label: 'Unités', icon: '🏢', roles: ['administrateur', 'direction', 'responsable_unite'] },
  ]},
  { group: 'Finance', items: [
    { to: '/payments', label: 'Versements', icon: '💰', roles: ['administrateur', 'direction', 'financier', 'caissier'] },
    { to: '/cash', label: 'Caisses', icon: '🧾', roles: ['administrateur', 'direction', 'financier', 'caissier'] },
    { to: '/targets', label: 'Recettes & échéances', icon: '🎯', roles: ['administrateur', 'direction', 'financier', 'responsable_unite'] },
    { to: '/reports', label: 'Rapports', icon: '📈', roles: ['administrateur', 'direction', 'financier', 'caissier', 'responsable_unite'] },
  ]},
  { group: 'Administration', items: [
    { to: '/users', label: 'Utilisateurs', icon: '🔐', roles: ['administrateur', 'direction'] },
    { to: '/settings', label: 'Paramètres', icon: '⚙️', roles: ['administrateur', 'direction'] },
    { to: '/audit', label: "Journal d'audit", icon: '📜', roles: ['administrateur', 'direction'] },
    { to: '/backups', label: 'Sauvegardes', icon: '💾', roles: ['administrateur'] },
  ]},
];

function Layout({ user, onLogout, children }) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const [theme, setTheme] = useState(() => localStorage.getItem('ntl_theme') || 'light');
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('ntl_theme', theme);
  }, [theme]);

  const items = NAV.flatMap((g) => g.items).filter((it) => it.roles.includes(user.role_code));
  const current = items.find((it) => it.to === location.pathname) || { label: 'NTL CAISSE' };

  return (
    <div className="app-shell">
      <Watermark />
      <aside className={'sidebar ' + (open ? 'open' : '')}>
        <div className="brand">
          <div className="logo">NTL</div>
          <div>
            <b>NTL CAISSE</b>
            <small>Ndaw Transport Logistique</small>
          </div>
        </div>
        <nav className="nav">
          {NAV.filter((g) => g.items.some((it) => it.roles.includes(user.role_code))).map((g) => (
            <div className="nav-group" key={g.group}>
              <div className="group-title">{g.group}</div>
              {g.items.filter((it) => it.roles.includes(user.role_code)).map((it) => (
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
            <div className="user-chip">
              <div className="avatar">{(user.full_name || 'U').slice(0, 1)}</div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{user.full_name}</div>
                <div className="muted" style={{ fontSize: 11 }}>{user.role_code.replace('_', ' ')}</div>
              </div>
            </div>
            <button className="btn secondary sm" onClick={onLogout}>Déconnexion</button>
          </div>
        </div>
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
      .catch(() => { setUser(null); setLoading(false); });
  }, []);

  const onLogout = async () => {
    try { await api('POST', '/auth/logout', { refreshToken: localStorage.getItem('ntl_refresh') }); } catch (e) { /* ignore */ }
    clearTokens();
    setUser(null);
    navigate('/login');
  };

  if (loading) return <div className="login-page"><div className="login-card">Chargement…</div></div>;
  if (!user) return (
    <AuthCtx.Provider value={{ user, setUser }}>
      <Routes>
        <Route path="/login" element={<Login onLogin={setUser} />} />
        <Route path="*" element={<Navigate to="/login" />} />
      </Routes>
    </AuthCtx.Provider>
  );

  return (
    <AuthCtx.Provider value={{ user, setUser }}>
      <Layout user={user} onLogout={onLogout}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/drivers" element={<Drivers />} />
          <Route path="/vehicles" element={<Vehicles />} />
          <Route path="/assignments" element={<Assignments />} />
          <Route path="/rest-days" element={<RestDays />} />
          <Route path="/units" element={<Units />} />
          <Route path="/users" element={<Users />} />
          <Route path="/targets" element={<Targets />} />
          <Route path="/payments" element={<Payments />} />
          <Route path="/cash" element={<Cash />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/alerts" element={<Alerts />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/audit" element={<Audit />} />
          <Route path="/backups" element={<Backups />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </Layout>
    </AuthCtx.Provider>
  );
}
