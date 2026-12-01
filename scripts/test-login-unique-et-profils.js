#!/usr/bin/env node
/**
 * Test E2E navigateur réel (Chromium) — Unicité de la fenêtre de connexion,
 * responsive (PC / Tablette / Téléphone) et parcours complets par profil (Scénarios 1 à 8).
 */
const path = require('path');
const fs = require('fs');

const PW_PATH = '/home/user/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core';
const CHROMIUM_BIN = '/home/user/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';

const { chromium } = require(PW_PATH);

let passed = 0;
let failed = 0;
function assert(cond, label, detail = '') {
  if (cond) {
    passed++;
    console.log(`  ✅ ${label}`);
  } else {
    failed++;
    console.error(`  ❌ ${label}${detail ? ' — ' + detail : ''}`);
  }
}

async function verifySingleLoginDOM(page, contextName) {
  const counts = await page.evaluate(() => {
    const q = (sel) => document.querySelectorAll(sel).length;
    const logo = document.querySelector('.login-card .logo-img');
    const text = document.body.innerText || '';
    return {
      loginPage: q('.login-page'),
      loginFrame: q('.login-frame'),
      loginCard: q('form.login-card'),
      logos: q('.login-card .logo-img'),
      logoLoaded: Boolean(logo && logo.complete && logo.naturalWidth > 0),
      userInputs: q('input[name="username"]'),
      pwdInputs: q('input[name="password"]'),
      submitBtns: Array.from(document.querySelectorAll('button')).filter((b) => b.textContent.trim() === 'Se connecter').length,
      appShell: q('.app-shell'),
      sidebar: q('.sidebar'),
      topbar: q('.topbar'),
      hasSlogan: text.includes('Votre partenaire de confiance, sur la route comme en affaires.'),
      hasTitle: text.includes('NTL GESTION CAISSE'),
      hasInternalHint: text.includes("Réservé aux utilisateurs internes de NTL. Les chauffeurs n'ont pas accès à l'application."),
      hasSyaptech: text.includes('SYAPTECH'),
    };
  });

  assert(counts.loginPage === 1, `[${contextName}] 1 seul conteneur .login-page`, `trouvé=${counts.loginPage}`);
  assert(counts.loginFrame === 1, `[${contextName}] 1 seul cadre .login-frame`, `trouvé=${counts.loginFrame}`);
  assert(counts.loginCard === 1, `[${contextName}] 1 seul formulaire form.login-card`, `trouvé=${counts.loginCard}`);
  assert(counts.logos === 1 && counts.logoLoaded, `[${contextName}] 1 seul logo NTL chargé`, JSON.stringify(counts));
  assert(counts.userInputs === 1, `[${contextName}] 1 seul champ Nom d'utilisateur`, `trouvé=${counts.userInputs}`);
  assert(counts.pwdInputs === 1, `[${contextName}] 1 seul champ Mot de passe`, `trouvé=${counts.pwdInputs}`);
  assert(counts.submitBtns === 1, `[${contextName}] 1 seul bouton « Se connecter »`, `trouvé=${counts.submitBtns}`);
  assert(counts.appShell === 0 && counts.sidebar === 0 && counts.topbar === 0, `[${contextName}] Aucune interface interne superposée`, JSON.stringify(counts));
  assert(counts.hasSlogan && counts.hasTitle && counts.hasInternalHint && counts.hasSyaptech, `[${contextName}] Tous les textes requis (slogan, titre, mention interne, SYAPTECH) présents`);
}

async function verifyAuthenticatedShell(page, expectedRoleText, contextName) {
  await page.waitForSelector('.app-shell', { timeout: 10000 });
  const state = await page.evaluate(() => {
    const q = (sel) => document.querySelectorAll(sel).length;
    return {
      loginPage: q('.login-page'),
      loginCard: q('.login-card'),
      appShell: q('.app-shell'),
      sidebar: q('.sidebar'),
      topbar: q('.topbar'),
      navLinks: Array.from(document.querySelectorAll('.sidebar .nav-item')).map((a) => a.textContent.trim()),
      topbarText: document.querySelector('.topbar')?.innerText || '',
      pathname: window.location.pathname,
    };
  });
  assert(state.loginPage === 0 && state.loginCard === 0, `[${contextName}] Fenêtre de connexion totalement disparue`, JSON.stringify(state));
  assert(state.appShell === 1 && state.sidebar === 1 && state.topbar === 1, `[${contextName}] 1 seule interface affichée (sans doublon sidebar/topbar/shell)`, JSON.stringify(state));
  assert(state.topbarText.includes(expectedRoleText), `[${contextName}] Profil affiché : ${expectedRoleText}`, `topbar=${state.topbarText}`);
  return state;
}

async function doLogin(page, username, password) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.fill('input[name="username"]', username);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');

  // Si première connexion après seed (must_change_password = 1), valider l'écran unique
  // de réinitialisation obligatoire puis se reconnecter vers le tableau de bord.
  const landed = await Promise.race([
    page.waitForSelector('.app-shell', { timeout: 10000 }).then(() => 'shell'),
    page.waitForSelector('input[autocomplete="new-password"]', { timeout: 10000 }).then(() => 'reset'),
  ]);

  if (landed === 'reset') {
    const resetCards = await page.locator('form.login-card').count();
    assert(resetCards === 1, `[${username}] Écran de réinitialisation initiale unique (1 seule carte)`, `trouvé=${resetCards}`);
    const inputs = page.locator('form.login-card input');
    await inputs.nth(0).fill(password);
    await inputs.nth(1).fill(password);
    await inputs.nth(2).fill(password);
    await page.click('form.login-card button:has-text("Réinitialiser")');
    await page.waitForSelector('input[name="username"]', { timeout: 10000 });
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForSelector('.app-shell', { timeout: 10000 });
  }
  await page.waitForLoadState('networkidle');
}

(async () => {
  console.log('=== TESTS NAVIGATEUR RÉEL — CONNEXION UNIQUE & PROFILS ===');
  const browser = await chromium.launch({ executablePath: CHROMIUM_BIN, headless: true });

  try {
    // -----------------------------------------------------------------------
    // A. Vérification multi-écrans (Ordinateur, Tablette, Téléphone) + option afficher/masquer
    // -----------------------------------------------------------------------
    console.log('\n--- A. Vérification responsive (PC / Tablette / Téléphone) & éléments UI ---');
    const viewports = [
      { name: 'Ordinateur 1920x1080', width: 1920, height: 1080, shot: '/tmp/verify-login-desktop.png' },
      { name: 'Laptop 1366x768', width: 1366, height: 768, shot: '/tmp/verify-login-laptop.png' },
      { name: 'Tablette 768x1024', width: 768, height: 1024, shot: '/tmp/verify-login-tablet.png' },
      { name: 'Téléphone 375x812', width: 375, height: 812, shot: '/tmp/verify-login-mobile.png' },
    ];

    for (const vp of viewports) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      let bgStatus = 0;
      page.on('response', (res) => {
        if (res.url().includes('login-background.jpg')) bgStatus = res.status();
      });
      await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
      assert(bgStatus === 200, `[${vp.name}] Image de fond chargée HTTP 200`, `status=${bgStatus}`);
      await verifySingleLoginDOM(page, vp.name);

      // Vérifier le placement horizontal du cadre .login-frame :
      //  - sur écrans >= 1024px : décalé vers la droite au-delà de la Suzuki Celerio bleue (> 53.5% de la largeur) ;
      //  - sur tablette/mobile < 1024px : centré horizontalement.
      const box = await page.locator('.login-frame').boundingBox();
      if (vp.width >= 1024) {
        assert(
          box.x >= vp.width * 0.535 && box.x + box.width <= vp.width - 16,
          `[${vp.name}] Fenêtre décalée à droite sans masquer la Celerio bleue`,
          `x=${Math.round(box.x)}..${Math.round(box.x + box.width)} sur ${vp.width}px`
        );
      } else {
        const centerDelta = Math.abs((box.x + box.width / 2) - vp.width / 2);
        assert(centerDelta <= 2, `[${vp.name}] Fenêtre parfaitement centrée horizontalement`, `delta=${centerDelta}px`);
      }

      if (vp.width === 1920) {
        // Tester l'option afficher/masquer le mot de passe
        const typeBefore = await page.getAttribute('input[name="password"]', 'type');
        await page.click('.eye-btn');
        const typeShown = await page.getAttribute('input[name="password"]', 'type');
        await page.click('.eye-btn');
        const typeHidden = await page.getAttribute('input[name="password"]', 'type');
        assert(typeBefore === 'password' && typeShown === 'text' && typeHidden === 'password', '[Ordinateur] Option afficher/masquer le mot de passe fonctionnelle');

        // Tester actualisation sur /login
        await page.reload({ waitUntil: 'networkidle' });
        await verifySingleLoginDOM(page, 'Ordinateur après actualisation /login');
      }

      await page.screenshot({ path: vp.shot, fullPage: false });
      assert(fs.existsSync(vp.shot), `[${vp.name}] Capture enregistrée : ${vp.shot}`);
      await ctx.close();
    }

    // -----------------------------------------------------------------------
    // Scénario 8 : Accès direct à une URL interne sans être connecté
    // -----------------------------------------------------------------------
    console.log('\n--- Scénario 8 : Accès direct à une URL interne sans authentification ---');
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      for (const internalUrl of ['/users', '/payments', '/cash', '/vehicles', '/settings', '/']) {
        await page.goto(`${BASE}${internalUrl}`, { waitUntil: 'networkidle' });
        const pathname = new URL(page.url()).pathname;
        assert(pathname === '/login', `Accès non connecté à ${internalUrl} -> redirigé vers /login`, `url=${pathname}`);
      }
      await verifySingleLoginDOM(page, 'Après redirection non authentifiée');
      await ctx.close();
    }

    // -----------------------------------------------------------------------
    // Scénarios 1, 7, 6 : Connexion Admin + Actualisation + Déconnexion puis reconnexion
    // -----------------------------------------------------------------------
    console.log('\n--- Scénarios 1, 7 & 6 : Administrateur, Actualisation & Déconnexion/Reconnexion ---');
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();

      // Scénario 1 : Connexion administrateur
      await doLogin(page, 'admin', 'Admin@ntl!2026');
      assert(new URL(page.url()).pathname === '/', '[Scénario 1 - Admin] Redirigé automatiquement vers /');
      const adminState = await verifyAuthenticatedShell(page, 'Administrateur', 'Scénario 1 - Admin');
      assert(
        adminState.navLinks.some((l) => l.includes('Utilisateurs')) &&
        adminState.navLinks.some((l) => l.includes('Rôles & permissions')) &&
        adminState.navLinks.some((l) => l.includes('Paramètres')) &&
        adminState.navLinks.some((l) => l.includes('Sauvegardes')),
        '[Scénario 1 - Admin] Accès complet aux menus d’administration'
      );
      await page.screenshot({ path: '/tmp/verify-dashboard-admin.png' });

      // Scénario 7 : Actualisation de la page après connexion (sur / puis sur /users)
      await page.reload({ waitUntil: 'networkidle' });
      await verifyAuthenticatedShell(page, 'Administrateur', 'Scénario 7 - Admin après F5 sur /');
      await page.click('a[href="/users"]');
      await page.waitForLoadState('networkidle');
      assert(new URL(page.url()).pathname === '/users', '[Scénario 7 - Admin] Navigation vers /users OK');
      await page.reload({ waitUntil: 'networkidle' });
      assert(new URL(page.url()).pathname === '/users', '[Scénario 7 - Admin] Session maintenue sur /users après actualisation');
      await verifyAuthenticatedShell(page, 'Administrateur', 'Scénario 7 - Admin après F5 sur /users');

      // Scénario 6 : Déconnexion puis nouvelle connexion
      await page.click('button:has-text("Déconnexion")');
      await page.waitForSelector('form.login-card', { timeout: 10000 });
      await page.waitForLoadState('networkidle');
      assert(new URL(page.url()).pathname === '/login', '[Scénario 6 - Déconnexion] Redirigé vers /login');
      const tokensAfterLogout = await page.evaluate(() => ({
        access: localStorage.getItem('ntl_access'),
        refresh: localStorage.getItem('ntl_refresh'),
      }));
      assert(!tokensAfterLogout.access && !tokensAfterLogout.refresh, '[Scénario 6 - Déconnexion] Jetons de session supprimés');
      await verifySingleLoginDOM(page, 'Scénario 6 - Après déconnexion');

      // Empêcher qu'une ancienne page reste visible après déconnexion
      await page.goto(`${BASE}/users`, { waitUntil: 'networkidle' });
      assert(new URL(page.url()).pathname === '/login', '[Scénario 6 - Post-déconnexion] /users bloqué et redirigé vers /login');
      await verifySingleLoginDOM(page, 'Scénario 6 - Blocage page interne après déconnexion');

      // Nouvelle connexion immédiate
      await doLogin(page, 'admin', 'Admin@ntl!2026');
      await verifyAuthenticatedShell(page, 'Administrateur', 'Scénario 6 - Nouvelle connexion réussie');
      await ctx.close();
    }

    // -----------------------------------------------------------------------
    // Scénarios 2, 3, 4, 5 : Direction, Financier, Caissier, Responsable d'unité
    // -----------------------------------------------------------------------
    const roleScenarios = [
      {
        num: 2,
        label: 'Direction',
        user: 'direction',
        pass: 'Direction@ntl!2026',
        roleBadge: "DEX — Directeur d'Exploitation",
        mustHaveMenus: ['Tableau de bord', 'Versements', 'Utilisateurs', 'Paramètres', "Journal d'audit"],
        mustNotHaveMenus: ['Rôles & permissions', 'Sauvegardes'],
        forbiddenPath: '/roles',
      },
      {
        num: 3,
        label: 'Responsable financier',
        user: 'financier',
        pass: 'Financier@ntl!2026',
        roleBadge: 'Comptable',
        mustHaveMenus: ['Tableau de bord', 'Versements', 'Charges', 'Caisses', 'Arrêtés caisse', 'Rapports'],
        mustNotHaveMenus: ['Utilisateurs', 'Rôles & permissions', 'Paramètres', 'Affectations'],
        forbiddenPath: '/users',
      },
      {
        num: 4,
        label: 'Caissier',
        user: 'caissier1',
        pass: 'Caisse@ntl!2026',
        roleBadge: 'Caissier',
        mustHaveMenus: ['Tableau de bord', 'Versements', 'Caisses', 'Arrêtés caisse', 'Chauffeurs', 'Véhicules'],
        mustNotHaveMenus: ['Utilisateurs', 'Rôles & permissions', 'Paramètres', 'Affectations', 'Sauvegardes'],
        forbiddenPath: '/users',
      },
      {
        num: 5,
        label: "Responsable d'unité",
        user: 'resp1',
        pass: 'Resp@ntl!2026',
        roleBadge: "Responsable d'unité",
        mustHaveMenus: ['Tableau de bord', 'Chauffeurs', 'Véhicules', 'Affectations', 'Repos & absences', 'Unités'],
        mustNotHaveMenus: ['Utilisateurs', 'Rôles & permissions', 'Paramètres', 'Caisses', 'Sauvegardes'],
        forbiddenPath: '/cash',
      },
    ];

    for (const sc of roleScenarios) {
      console.log(`\n--- Scénario ${sc.num} : Connexion ${sc.label} (${sc.user}) ---`);
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const serverErrors = [];
      page.on('response', (res) => {
        if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
      });

      await doLogin(page, sc.user, sc.pass);
      assert(serverErrors.length === 0, `[Scénario ${sc.num} - ${sc.label}] Aucune erreur serveur 5xx au chargement du tableau de bord`, serverErrors.join(', '));
      assert(new URL(page.url()).pathname === '/', `[Scénario ${sc.num} - ${sc.label}] Redirigé vers son tableau de bord /`);
      const st = await verifyAuthenticatedShell(page, sc.roleBadge, `Scénario ${sc.num} - ${sc.label}`);

      for (const m of sc.mustHaveMenus) {
        assert(st.navLinks.some((l) => l.includes(m)), `[Scénario ${sc.num} - ${sc.label}] Menu autorisé présent : ${m}`);
      }
      for (const m of sc.mustNotHaveMenus) {
        assert(!st.navLinks.some((l) => l.includes(m)), `[Scénario ${sc.num} - ${sc.label}] Menu non autorisé absent : ${m}`);
      }

      // Vérifier l'isolement métier spécifique Caissier / Responsable d'unité via API authentifiée
      if (sc.user === 'caissier1') {
        const cashiers = await page.evaluate(async () => {
          const token = localStorage.getItem('ntl_access');
          const r = await fetch('/api/dashboard/cashiers', { headers: { Authorization: 'Bearer ' + token } });
          return r.json();
        });
        assert(Array.isArray(cashiers) && cashiers.length === 1 && cashiers[0].username === 'caissier1', '[Scénario 4 - Caissier] Isolement strict sur sa propre caisse');
      }
      if (sc.user === 'resp1') {
        const units = await page.evaluate(async () => {
          const token = localStorage.getItem('ntl_access');
          const r = await fetch('/api/units', { headers: { Authorization: 'Bearer ' + token } });
          return r.json();
        });
        assert(Array.isArray(units) && units.length === 1, "[Scénario 5 - Responsable d'unité] Isolement strict sur sa seule unité");
      }

      // Vérifier qu'un accès direct à une route hors profil redirige proprement vers /
      await page.goto(`${BASE}${sc.forbiddenPath}`, { waitUntil: 'networkidle' });
      assert(new URL(page.url()).pathname === '/', `[Scénario ${sc.num} - ${sc.label}] Route hors profil (${sc.forbiddenPath}) redirigée vers /`);

      // Déconnexion propre en fin de session
      await page.click('button:has-text("Déconnexion")');
      await page.waitForSelector('form.login-card', { timeout: 10000 });
      assert(new URL(page.url()).pathname === '/login', `[Scénario ${sc.num} - ${sc.label}] Déconnexion propre vers /login`);
      await ctx.close();
    }
  } finally {
    await browser.close();
  }

  console.log(`\n=== BILAN : ${passed} réussis, ${failed} échoués ===`);
  if (failed > 0) process.exit(1);
})();
