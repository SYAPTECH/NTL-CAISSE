import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, setTokens } from '../api.js';

export default function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    const u = (username || e.currentTarget.elements.username?.value || '').trim();
    const p = password || e.currentTarget.elements.password?.value || '';
    if (!u || !p) {
      setError("Veuillez renseigner votre nom d'utilisateur et votre mot de passe.");
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await api('POST', '/auth/login', { username: u, password: p });
      setTokens(data.accessToken, data.refreshToken);
      onLogin(data.user);
      // Première connexion / réinitialisation admin : imposer la réinitialisation du mot de passe.
      if (data.user.must_change_password) {
        navigate('/change-password', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      setError(err.message || 'Identifiants incorrects');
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
          <div className="sub">NDAW TRANSPORTS LOGISTIQUE — connexion sécurisée</div>
          {error && <div className="error-box">{error}</div>}
          <label className="field">
            <span>Nom d'utilisateur</span>
            <div className="input-with-icon">
              <span className="input-icon">👤</span>
              <input
                name="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                autoFocus
              />
            </div>
          </label>
          <label className="field">
            <span>Mot de passe</span>
            <div className="pwd-wrap">
              <div className="input-with-icon">
                <span className="input-icon">🔒</span>
                <input
                  name="password"
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  style={{ paddingRight: 42 }}
                />
              </div>
              <button
                type="button"
                className="eye-btn"
                onClick={() => setShowPwd((s) => !s)}
                title={showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                aria-label={showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              >
                👁️
              </button>
            </div>
          </label>
          <button type="submit" className="btn" style={{ width: '100%', justifyContent: 'center' }} disabled={loading}>
            {loading ? 'Connexion…' : 'Se connecter'}
          </button>
          <div className="hint">Réservé aux utilisateurs internes de NTL. Les chauffeurs n'ont pas accès à l'application.</div>
          <div className="hint" style={{ opacity: 0.6 }}>SYAPTECH</div>
        </form>
      </div>
    </div>
  );
}
