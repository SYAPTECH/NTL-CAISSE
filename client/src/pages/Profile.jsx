import React, { useState, useRef } from 'react';
import { useAuth } from '../App.jsx';
import { api, clearTokens } from '../api.js';
import { Card } from '../components/ui.jsx';

export default function Profile() {
  const { user } = useAuth();
  const [photo, setPhoto] = useState(user.profile_photo || null);
  const [info, setInfo] = useState({
    full_name: user.full_name,
    email: user.email || '',
  });
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [passwordError, setPasswordError] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const fileRef = useRef(null);

  const changeAdminPassword = async (e) => {
    e.preventDefault(); setPasswordError('');
    if (passwords.next !== passwords.confirm) { setPasswordError('La confirmation ne correspond pas.'); return; }
    setPasswordBusy(true);
    try {
      await api('POST', '/auth/admin-password', { currentPassword: passwords.current, newPassword: passwords.next, confirmPassword: passwords.confirm });
      setPasswords({ current: '', next: '', confirm: '' });
      clearTokens();
      window.location.assign('/login');
    } catch (err) { setPasswordError(err.message || 'Changement impossible.'); }
    finally { setPasswordBusy(false); }
  };

  const onFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setError(''); setMsg('');
    // Validation basique du type image.
    if (!/^image\//.test(file.type)) { setError('Le fichier doit être une image.'); return; }
    // Lecture en data URL (base64) pour stockage et affichage immédiat.
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const data = await api('PUT', `/users/${user.id}/photo`, { profilePhoto: reader.result });
        setPhoto(data.profilePhoto);
        setMsg('Photo de profil mise à jour.');
      } catch (err) {
        setError(err.message || 'Échec de l\'envoi de la photo.');
      }
    };
    reader.readAsDataURL(file);
  };

  const saveInfo = async (e) => {
    e.preventDefault();
    setMsg(''); setError('');
    try {
      await api('PUT', `/users/${user.id}`, {
        fullName: info.full_name,
        email: info.email,
      });
      setMsg('Informations du profil enregistrées.');
    } catch (err) {
      setError(err.message || 'Échec de l\'enregistrement.');
    }
  };

  return (
    <div className="page">
      <Card title="Mon profil" className="mb">
        {msg && <div className="success-box">{msg}</div>}
        {error && <div className="error-box">{error}</div>}
        <div className="profile-grid">
          <div className="profile-photo-box">
            <div className="avatar-lg" style={photo ? { backgroundImage: `url(${photo})`, backgroundSize: 'cover', backgroundPosition: 'center' } : null}>
              {!photo ? (user.full_name || 'U').slice(0, 1) : null}
            </div>
            <div className="flex" style={{ gap: 8, marginTop: 12, justifyContent: 'center' }}>
              <input ref={fileRef} type="file" accept="image/*" onChange={onFile} style={{ display: 'none' }} />
              <button className="btn secondary sm" onClick={() => fileRef.current && fileRef.current.click()}>
                📷 Ajouter / modifier la photo
              </button>
              {photo && (
                <button className="btn secondary sm" onClick={() => setPhoto(null)}>🗑️ Retirer</button>
              )}
            </div>
            <div className="muted" style={{ fontSize: 11, marginTop: 8, textAlign: 'center' }}>
              Visibilité : votre photo apparaît sur votre profil.
            </div>
          </div>

          <form className="profile-form" onSubmit={saveInfo}>
            <label className="field">
              <span>Nom complet</span>
              <input value={info.full_name} onChange={(e) => setInfo({ ...info, full_name: e.target.value })} />
            </label>
            <label className="field">
              <span>Adresse e-mail</span>
              <input value={info.email} onChange={(e) => setInfo({ ...info, email: e.target.value })} />
            </label>
            <div className="info-row"><span>Identifiant</span><b>{user.username}</b></div>
            <div className="info-row"><span>Rôle</span><b>{user.role_code.replace('_', ' ')}</b></div>
            {user.num_caisse && <div className="info-row"><span>Numéro de caisse</span><b>{user.num_caisse}</b></div>}
            <div className="info-row"><span>Dernière connexion</span><b>{user.last_login_at || '—'}</b></div>
            <button className="btn" type="submit">Enregistrer</button>
          </form>
        </div>
      </Card>

      <Card title="Sécurité du compte">
        {user.username === 'admin' && user.role_code === 'administrateur' ? (
          <form onSubmit={changeAdminPassword}>
            <p className="muted">Le changement ferme toutes les sessions de ce compte sur tous les appareils. Vous devrez vous reconnecter.</p>
            {passwordError && <div className="error-box" role="alert">{passwordError}</div>}
            <label className="field"><span>Mot de passe actuel</span><input type="password" autoComplete="current-password" required value={passwords.current} onChange={e=>setPasswords({...passwords,current:e.target.value})} /></label>
            <label className="field"><span>Nouveau mot de passe</span><input type="password" autoComplete="new-password" minLength={8} required value={passwords.next} onChange={e=>setPasswords({...passwords,next:e.target.value})} /></label>
            <label className="field"><span>Confirmer le nouveau mot de passe</span><input type="password" autoComplete="new-password" minLength={8} required value={passwords.confirm} onChange={e=>setPasswords({...passwords,confirm:e.target.value})} /></label>
            <button className="btn" disabled={passwordBusy} type="submit">{passwordBusy ? 'Enregistrement…' : 'Changer mon mot de passe'}</button>
          </form>
        ) : <p className="muted" style={{fontSize:14}}>Pour modifier votre mot de passe, contactez l'administrateur.</p>}
      </Card>
    </div>
  );
}
