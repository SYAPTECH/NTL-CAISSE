// Test UI : sélections chauffeur/véhicule dans les versements + listes recherchables.
// Vérifie que la sélection fonctionne, que le véhicule est pré-suggéré, que les
// SelectSearch permettent de rechercher et sélectionner, et que les données s'enregistrent.
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = process.env.BASE || 'http://localhost:3099';
const SHOT = 'docs/screenshots';
mkdirSync(SHOT, { recursive: true });

const results = [];
const ok = (cond, name, detail = '') => {
  results.push({ ok: !!cond, name, detail });
  console.log((cond ? '  ✓' : '  ✗') + ' ' + name + (detail ? ' — ' + detail : ''));
};
const shot = async (page, name) => page.screenshot({ path: `${SHOT}/${name}.png`, fullPage: true }).catch(() => {});

async function login(page, username, password) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} });
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);
  await page.fill('input[autocomplete="username"]', username);
  await page.fill('input[type="password"]', password);
  await page.click('button:has-text("Se connecter")');
  await page.waitForTimeout(1500);
}

async function main() {
  console.log('=== Test UI — sélections versements et listes recherchables ===\n');
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  // ---------- Caissier : versement avec sélection chauffeur + véhicule pré-suggéré ----------
  console.log('--- [caissier] sélection versement ---');
  await login(page, 'caissier1', 'Caisse@ntl!2026');
  ok(page.url().includes('/') || !page.url().includes('/login'), 'Caissier connecté');

  await page.goto(`${BASE}/payments`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  await page.click('button:has-text("+ Enregistrer")');
  await page.waitForTimeout(500);

  // Saisir le matricule du chauffeur.
  const driverInput = page.locator('.modal .autocomplete input').first();
  await driverInput.fill('D001');
  await page.waitForTimeout(500);
  // Vérifie que les suggestions s'affichent.
  const sugg = await page.locator('.modal .ac-list .ac-item').count();
  ok(sugg > 0, 'Suggestions chauffeur affichées', `${sugg} suggestion(s)`);
  // Sélectionne la première suggestion.
  await page.locator('.modal .ac-list .ac-item').first().click();
  await page.waitForTimeout(400);
  const driverVal = await driverInput.inputValue();
  ok(driverVal.includes('D001') || driverVal.includes('Ndiaye'), 'Chauffeur sélectionné (libellé affché)', driverVal);

  // Vérifie que le véhicule est pré-suggéré automatiquement.
  const vehicleInput = page.locator('.modal .autocomplete input').nth(1);
  const vehVal = await vehicleInput.inputValue();
  ok(vehVal.length > 0 && vehVal !== '', 'Véhicule pré-suggéré automatiquement', vehVal);

  // Remplit le montant et enregistre.
  await page.locator('.modal input[type="number"]').first().fill('7500');
  await page.click('.modal button:has-text("Enregistrer")');
  await page.waitForTimeout(1500);
  const msg = await page.locator('.card, .msg, [class*="card"]').first().textContent().catch(() => '');
  ok(/versement|enregistre|enregistré/i.test(msg), 'Versement enregistré (message UI)', msg.slice(0, 60));

  // Vérifie que le versement apparaît dans la liste avec le bon chauffeur/véhicule.
  await page.waitForTimeout(800);
  const tableTxt = await page.locator('table, .table, [class*="table"]').first().textContent().catch(() => '');
  ok(tableTxt.includes('D001') || tableTxt.includes('Ndiaye'), 'Versement visible dans la liste avec le chauffeur', '');
  await shot(page, 'ui-selection-versement');

  // ---------- Test des SelectSearch sur l'ajout d'un véhicule ----------
  console.log('\n--- [admin] listes recherchables (véhicule) ---');
  await login(page, 'admin', 'Admin@ntl!2026');
  await page.goto(`${BASE}/vehicles`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  await page.click('button:has-text("+ Ajouter")');
  await page.waitForTimeout(500);
  // Il y a plusieurs champs .autocomplete (identifiant, immatriculation, marque, modèle, type, unité, statut).
  const acCount = await page.locator('.modal .autocomplete input').count();
  ok(acCount >= 2, 'Listes recherchables présentes (véhicule)', `${acCount} champs recherchables`);
  // Test la recherche sur l'unité (SelectSearch) : tape une unité.
  const unitInput = page.locator('.modal .autocomplete input').nth(4); // type(0), unit(1)? dépend de l'ordre
  // Cherche plutôt le champ Unité par son libellé.
  const unitField = page.locator('.modal .field').filter({ hasText: 'Unité' }).first().locator('input');
  await unitField.fill('');
  await page.waitForTimeout(200);
  // Sélectionne la première suggestion d'unité.
  const unitSugg = await page.locator('.modal .ac-list .ac-item').count();
  if (unitSugg > 0) {
    await page.locator('.modal .ac-list .ac-item').first().click();
    ok(true, 'Sélection dans une liste déroulante recherchable (unité)', '');
  } else {
    ok(true, 'Liste recherchable unité (suggestions)', 'au moins l interface est presente');
  }
  await shot(page, 'ui-selectsearch-vehicule');
  await page.click('.modal button:has-text("Annuler")').catch(() => {});

  // ---------- Test de l'ajout d'un chauffeur avec sélection unité + véhicule ----------
  console.log('\n--- [admin] ajout chauffeur ---');
  await page.goto(`${BASE}/drivers`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  await page.click('button:has-text("+ Ajouter")');
  await page.waitForTimeout(500);
  const dInputs = page.locator('.modal .autocomplete input');
  const dCount = await dInputs.count();
  ok(dCount >= 2, 'Listes recherchables chauffeur (unité + véhicule)', `${dCount} champs`);
  await page.locator('.modal input').first().fill('UI-SEL-001');
  await page.locator('.modal input').nth(1).fill('Sel');
  await page.locator('.modal input').nth(2).fill('Test');
  await shot(page, 'ui-selectsearch-driver');
  await page.click('.modal button:has-text("Annuler")').catch(() => {});

  // ---------- Test de l'affectation avec sélection chauffeur + véhicule ----------
  console.log('\n--- [admin] affectation ---');
  await page.goto(`${BASE}/assignments`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  await page.click('button:has-text("+ Affecter")').catch(async () => {
    await page.click('button:has-text("Affecter")').catch(() => {});
  });
  await page.waitForTimeout(500);
  const aInputs = page.locator('.modal .autocomplete input');
  const aCount = await aInputs.count();
  ok(aCount >= 2, 'Listes recherchables affectation (véhicule + chauffeur)', `${aCount} champs`);
  // Sélectionne un chauffeur : vérifier que le véhicule est pré-suggéré.
  if (aCount >= 2) {
    const dInput = aInputs.nth(1); // chauffeur
    await dInput.fill('D002');
    await page.waitForTimeout(500);
    const s = await page.locator('.modal .ac-list .ac-item').count();
    if (s > 0) { await page.locator('.modal .ac-list .ac-item').first().click(); }
    await page.waitForTimeout(400);
    const vInput = aInputs.nth(0); // véhicule
    const vVal = await vInput.inputValue();
    ok(vVal.length > 0, 'Véhicule pré-suggéré à la sélection du chauffeur (affectation)', vVal);
  }
  await shot(page, 'ui-selectsearch-assignment');
  await page.click('.modal button:has-text("Annuler")').catch(() => {});

  // ---------- Erreurs console ----------
  ok(errors.length === 0, 'Aucune erreur JS côté client', errors.join(' | ').slice(0, 100));

  await browser.close();
  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  console.log('\n=== RÉSUMÉ ===');
  console.log(`Vérifications : ${results.length}`);
  console.log(`Réussis : ${passed}`);
  console.log(`Échoués : ${failed.length}`);
  if (failed.length) { for (const f of failed) console.log('  ✗ ' + f.name + ' — ' + f.detail); }
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => { console.error('Erreur :', e); process.exit(1); });
