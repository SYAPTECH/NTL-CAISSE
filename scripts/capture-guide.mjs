// Capture réelle de l'application NTL GESTION CAISSE (déployée live) pour le guide + présentation.
// Capture chaque page + modal important avec les profils appropriés.
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = process.env.BASE || 'https://ntl-caisse.onrender.com';
const OUT = 'docs/captures-guide';
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function login(page, username, password) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} });
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.fill('input[autocomplete="username"]', username);
  await page.fill('input[type="password"]', password);
  await page.click('button:has-text("Se connecter")');
  await page.waitForTimeout(2000);
}

async function shot(page, name, full = true) {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
  console.log('  ✓', name);
}

async function main() {
  console.log('=== Capture réelle NTL GESTION CAISSE ===\n');
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  // ---------- Page de connexion ----------
  console.log('--- Connexion ---');
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await sleep(800);
  await shot(page, '01-login');

  // ---------- ADMIN : toutes les pages ----------
  console.log('--- [admin] navigation ---');
  await login(page, 'admin', 'Abc@ntl!2026');
  await sleep(500);
  await shot(page, '02-admin-dashboard');

  const pages = [
    ['payments', '03-admin-payments', 'Versements'],
    ['drivers', '04-admin-drivers', 'Chauffeurs'],
    ['vehicles', '05-admin-vehicles', 'Véhicules'],
    ['assignments', '06-admin-assignments', 'Affectations'],
    ['units', '07-admin-units', 'Unités'],
    ['cash', '08-admin-cash', 'Caisses'],
    ['reports', '09-admin-reports', 'Rapports'],
    ['targets', '10-admin-targets', 'Objectifs'],
    ['users', '11-admin-users', 'Utilisateurs'],
    ['roles', '12-admin-roles', 'Rôles'],
    ['audit', '13-admin-audit', 'Audit'],
    ['backups', '14-admin-backups', 'Sauvegardes'],
    ['settings', '15-admin-settings', 'Paramètres'],
    ['documents', '16-admin-bulkdocs', 'Génération massive'],
    ['profile', '17-admin-profile', 'Profil'],
  ];
  for (const [path, name, label] of pages) {
    await page.goto(`${BASE}/${path}`, { waitUntil: 'networkidle' });
    await sleep(900);
    await shot(page, name);
  }

  // ---------- Modal ajout chauffeur ----------
  console.log('--- [admin] modals ---');
  await page.goto(`${BASE}/drivers`, { waitUntil: 'networkidle' });
  await sleep(800);
  await page.locator('button:has-text("Ajouter")').first().click();
  await sleep(700);
  await shot(page, '18-modal-ajout-chauffeur');
  await page.locator('.modal button:has-text("Annuler")').first().click().catch(() => {});
  await sleep(400);

  await page.goto(`${BASE}/vehicles`, { waitUntil: 'networkidle' });
  await sleep(800);
  await page.locator('button:has-text("Ajouter")').first().click();
  await sleep(700);
  await shot(page, '19-modal-ajout-vehicule');
  await page.locator('.modal button:has-text("Annuler")').first().click().catch(() => {});

  await page.goto(`${BASE}/payments`, { waitUntil: 'networkidle' });
  await sleep(800);
  await page.locator('button:has-text("Enregistrer")').first().click();
  await sleep(700);
  // Saisir matricule chauffeur pour montrer l'autocomplete
  const dInput = page.locator('.modal .autocomplete input').first();
  await dInput.fill('D001');
  await sleep(700);
  await shot(page, '20-modal-versement-autocomplete');
  // Sélectionne la suggestion
  await page.locator('.modal .ac-list .ac-item').first().click().catch(() => {});
  await sleep(500);
  await shot(page, '21-modal-versement-selection');
  // Remplit montant
  await page.locator('.modal input[type="number"]').first().fill('25000').catch(() => {});
  await sleep(400);
  await shot(page, '22-modal-versement-montant');
  await page.locator('.modal button:has-text("Enregistrer")').first().click().catch(() => {});
  await sleep(1200);
  await shot(page, '23-versement-enregistre');

  // ---------- CAISSIER ----------
  console.log('--- [caissier] ---');
  await login(page, 'caissier1', 'Abc@ntl!2026');
  await sleep(500);
  await shot(page, '24-caissier-dashboard');
  await page.goto(`${BASE}/payments`, { waitUntil: 'networkidle' });
  await sleep(900);
  await shot(page, '25-caissier-payments');
  await page.goto(`${BASE}/cash`, { waitUntil: 'networkidle' });
  await sleep(900);
  await shot(page, '26-caissier-cash');

  // ---------- FINANCER (validation) ----------
  console.log('--- [financier] ---');
  await login(page, 'financier', 'Abc@ntl!2026');
  await sleep(500);
  await shot(page, '27-financier-dashboard');
  await page.goto(`${BASE}/payments`, { waitUntil: 'networkidle' });
  await sleep(900);
  await shot(page, '28-financier-payments');

  // ---------- RESPONSABLE UNITÉ ----------
  console.log('--- [responsable] ---');
  await login(page, 'resp1', 'Abc@ntl!2026');
  await sleep(500);
  await shot(page, '29-resp-dashboard');
  await page.goto(`${BASE}/payments`, { waitUntil: 'networkidle' });
  await sleep(900);
  await shot(page, '30-resp-payments');

  // ---------- DEX / DIRECTION ----------
  console.log('--- [direction] ---');
  await login(page, 'direction', 'Abc@ntl!2026');
  await sleep(500);
  await shot(page, '31-dex-dashboard');
  await page.goto(`${BASE}/reports`, { waitUntil: 'networkidle' });
  await sleep(900);
  await shot(page, '32-dex-reports');

  // ---------- PDG (lecture seule) ----------
  console.log('--- [pdg] ---');
  await login(page, 'pdg', 'Abc@ntl!2026');
  await sleep(500);
  await shot(page, '33-pdg-dashboard');

  // ---------- Reçu PDF (document généré) ----------
  console.log('--- reçu généré ---');
  await login(page, 'admin', 'Abc@ntl!2026');
  // Récupère un paiement et affiche le reçu
  await page.goto(`${BASE}/payments`, { waitUntil: 'networkidle' });
  await sleep(900);
  await shot(page, '34-liste-versements');

  console.log('\nErreurs JS :', errors.length);
  await browser.close();
  console.log('\nCaptures terminées dans', OUT);
}

main().catch((e) => { console.error('Erreur :', e); process.exit(1); });
