import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, setTokens } from '../api.js';
import Watermark from '../components/Watermark.jsx';

export default function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = await api('POST', '/auth/login', { username, password });
      setTokens(data.accessToken, data.refreshToken);
      onLogin(data.user);
      navigate('/');
    } catch (err) {
      setError(err.message || 'Identifiants incorrects');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <Watermark />
      <form className="login-card" onSubmit={submit}>
        <div className="logo">NTL</div>
        <h1>NTL CAISSE</h1>
        <div className="sub">Ndaw Transport Logistique — connexion sécurisée</div>
        {error && <div className="error-box">{error}</div>}
        <label className="field">
          <span>Nom d'utilisateur</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus />
        </label>
        <label className="field">
          <span>Mot de passe</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </label>
        <button className="btn" style={{ width: '100%', justifyContent: 'center' }} disabled={loading || !username || !password}>
          {loading ? 'Connexion…' : 'Se connecter'}
        </button>
        <div className="hint">Réservé aux utilisateurs internes de NTL. Les chauffeurs n'ont pas accès à l'application.</div>
        <div className="hint" style={{ opacity: 0.6 }}>SYAPTECH</div>
      </form>
    </div>
  );
}
