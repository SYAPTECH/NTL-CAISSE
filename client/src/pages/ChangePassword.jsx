import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, clearTokens } from '../api.js';
import { useAuth } from '../App.jsx';

export default function ChangePassword() {
  const { setUser } = useAuth() || {};
  const [cur, setCur] = useState('');
  const [pwd, setPwd] = useState('');
  const [conf, setConf] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (pwd.length < 8) { setError('Le nouveau mot de passe doit contenir au moins 8 caractères.'); return; }
    if (pwd !== conf) { setError('Les deux mots de passe ne correspondent pas.'); return; }
    setLoading(true);
    try {
      await api('POST', '/auth/change-password', { currentPassword: cur, newPassword: pwd });
      clearTokens();
      if (setUser) setUser(null);
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err.message || 'Échec de la réinitialisation.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-frame">
        <form className="login-card" onSubmit={submit}>
        <img className="logo-img" src="/ntl-logo.jpg" alt="NTL GESTION CAISSE — logo officiel NTL" />
        <div className="slogan">Votre partenaire de confiance, sur la route comme en affaires.</div>
        <h1>NTL GESTION CAISSE</h1>
        <div className="sub">NDAW TRANSPORTS LOGISTIQUE — réinitialisation obligatoire</div>
        <div className="success-box">
          Pour des raisons de sécurité, vous devez définir un nouveau mot de passe avant de continuer.
        </div>
        {error && <div className="error-box">{error}</div>}
        <label className="field">
          <span>Mot de passe actuel</span>
          <input type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" />
        </label>
        <label className="field">
          <span>Nouveau mot de passe</span>
          <div className="pwd-wrap">
            <input type={show ? 'text' : 'password'} value={pwd} onChange={(e) => setPwd(e.target.value)} autoComplete="new-password" style={{ paddingRight: 42 }} />
            <button type="button" className="eye-btn" onClick={() => setShow((s) => !s)} title={show ? 'Masquer' : 'Afficher'}>👁️</button>
          </div>
        </label>
        <label className="field">
          <span>Confirmer le nouveau mot de passe</span>
          <div className="pwd-wrap">
            <input type={show ? 'text' : 'password'} value={conf} onChange={(e) => setConf(e.target.value)} autoComplete="new-password" style={{ paddingRight: 42 }} />
            <button type="button" className="eye-btn" onClick={() => setShow((s) => !s)} title={show ? 'Masquer' : 'Afficher'}>👁️</button>
          </div>
        </label>
        <button className="btn" style={{ width: '100%', justifyContent: 'center' }} disabled={loading || !cur || !pwd || !conf}>
          {loading ? 'Validation…' : 'Réinitialiser le mot de passe'}
        </button>
        <div className="hint" style={{ opacity: 0.6 }}>SYAPTECH</div>
        </form>
      </div>
    </div>
  );
}
