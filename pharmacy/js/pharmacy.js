import {
  auth, db, signInWithEmailAndPassword, onAuthStateChanged, signOut,
  hydrateUserAndProfile, collection, getDocs,
} from '../../js/firebase-init.js';
import { esc } from '../../js/imgbb-parser.js';

const $ = (id) => document.getElementById(id);

$('stf-login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await signInWithEmailAndPassword(auth, $('stf-email').value.trim(), $('stf-pass').value);
  } catch (err) {
    $('stf-login-err').textContent = err.message || 'Login failed.';
    $('stf-login-err').classList.remove('hidden');
  }
});

$('stf-logout-btn').addEventListener('click', () => signOut(auth));

onAuthStateChanged(auth, async (fbUser) => {
  if (!fbUser) {
    $('stf-login-screen').classList.remove('hidden');
    $('stf-app').classList.add('hidden');
    return;
  }
  const res = await hydrateUserAndProfile(fbUser);
  if (!['pharmacy', 'admin'].includes(res.userRecord?.role)) {
    $('stf-login-err').textContent = 'Access denied. Authorized pharmacy account required.';
    $('stf-login-err').classList.remove('hidden');
    await signOut(auth);
    return;
  }
  $('stf-login-screen').classList.add('hidden');
  $('stf-app').classList.remove('hidden');
  const snap = await getDocs(collection(db, 'pharmacyInventory'));
  const rows = snap.docs.map((d) => d.data());
  $('stf-content').innerHTML = rows.length
    ? rows.map((r) => '<div class="card" style="margin-bottom:10px;"><pre style="font-size:12px; white-space:pre-wrap;">' + esc(JSON.stringify(r, null, 2)) + '</pre></div>').join('')
    : '<div class="card"><p style="font-size:13px;">Signed in to MediNest Pharmacy Staff Portal. No records in pharmacyInventory yet.</p></div>';
});
