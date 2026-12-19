import {
  auth,
  db,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  hydrateUserAndProfile,
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  makeRecordId,
  showToast,
} from '../../js/firebase-init.js';
import { esc, parseImgbbInput } from '../../js/imgbb-parser.js';

const $ = (id) => document.getElementById(id);
let activeTab = 'dashboard';
let patients = [];
let appointments = [];
let media = [];

const NAV = [
  { id: 'dashboard', label: 'Today Check-ins & Queue' },
  { id: 'register', label: 'Offline Patient Registration' },
  { id: 'search', label: 'Patient Search & QR Lookup' },
  { id: 'payments', label: 'Offline Cash/UPI Payment' },
  { id: 'media', label: 'IMGBB Image Upload' },
];

async function loadRecData() {
  const [pS, aS, mS] = await Promise.all([getDocs(collection(db, 'patients')), getDocs(collection(db, 'appointments')), getDocs(collection(db, 'mediaAssets'))]);
  patients = pS.docs.map((d) => d.data());
  appointments = aS.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  media = mS.docs.map((d) => d.data()).filter((m) => m.recordStatus !== 'deleted');
}

function renderNav() {
  $('rec-nav').innerHTML = NAV.map((n) => `<button type="button" data-tab="${n.id}" class="${activeTab === n.id ? 'active' : ''}">${esc(n.label)}</button>`).join('');
  $('rec-nav').querySelectorAll('button').forEach((b) =>
    b.addEventListener('click', () => {
      activeTab = b.getAttribute('data-tab');
      $('rec-page-title').textContent = b.textContent;
      $('rec-sidebar').classList.remove('open');
      renderNav();
      renderView();
    })
  );
}

function renderView() {
  const root = $('rec-content');
  if (activeTab === 'dashboard') {
    const today = new Date().toISOString().slice(0, 10);
    const todayApts = appointments.filter((a) => a.date === today);
    root.innerHTML = todayApts.length
      ? todayApts
          .map(
            (a) => `<div class="card" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
              <div><strong>${esc(a.appointmentId)} - ${esc(a.patientName)}</strong><p style="font-size:12px; color:var(--mn-muted);">${esc(a.doctorName)} | ${esc(a.slotLabel)}</p></div>
              <div><span class="badge">${esc(a.status)}</span> ${
              !a.tokenNumber ? `<button type="button" data-tok="${esc(a.appointmentId)}" class="btn btn-primary btn-sm">Check-In &amp; Token</button>` : `<span class="badge badge-mint">Token #${a.tokenNumber}</span>`
            }</div>
            </div>`
          )
          .join('')
      : '<div class="card">No appointments for today.</div>';

    root.querySelectorAll('[data-tok]').forEach((b) =>
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-tok');
        const apt = appointments.find((x) => x.appointmentId === id);
        const tokenNumber = appointments.filter((x) => x.date === apt.date && x.doctorId === apt.doctorId && x.tokenNumber).length + 1;
        await updateDoc(doc(db, 'appointments', id), { tokenNumber, status: apt.fullPaymentVerified ? 'Waiting' : 'Checked In', updatedAt: new Date().toISOString() });
        showToast(`Assigned Token #${tokenNumber}.`, 'success');
        await loadRecData();
        renderView();
      })
    );
    return;
  }

  if (activeTab === 'register') {
    root.innerHTML = `
      <form id="rec-reg-form" class="card" style="max-width:600px; display:flex; flex-direction:column; gap:10px;">
        <h3 style="font-size:17px;">Offline Patient Registration (Duplicate Checked)</h3>
        <input type="text" id="rp-name" class="input" placeholder="Full Name" required />
        <input type="tel" id="rp-mob" class="input" placeholder="Mobile Number" required />
        <input type="date" id="rp-dob" class="input" required />
        <input type="text" id="rp-emerg" class="input" placeholder="Emergency Contact" required />
        <input type="text" id="rp-addr" class="input" placeholder="Residential Address" required />
        <button type="submit" class="btn btn-primary btn-sm">Register &amp; Generate Patient ID</button>
      </form>
    `;
    $('rec-reg-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const mob = $('rp-mob').value.trim();
      const dup = patients.find((p) => p.mobile === mob);
      if (dup && !window.confirm(`Mobile ${mob} already belongs to ${dup.fullName} (${dup.patientId}). Register as a distinct family member?`)) {
        return;
      }
      const patientId = makeRecordId('PAT');
      const now = new Date().toISOString();
      await setDoc(doc(db, 'patients', patientId), {
        patientId, uid: '', fullName: $('rp-name').value.trim(), mobile: mob, dob: $('rp-dob').value, age: 0,
        gender: 'Male', emergencyContact: $('rp-emerg').value.trim(), address: $('rp-addr').value.trim(),
        qrToken: `MEDINEST:PATIENT:${patientId}`, registrationSource: 'receptionist_offline', recordStatus: 'active', createdAt: now, updatedAt: now,
      });
      showToast(`Registered ${patientId}.`, 'success');
      await loadRecData();
    });
    return;
  }

  if (activeTab === 'media') {
    root.innerHTML = `
      <form id="rec-med-form" class="card" style="max-width:560px; display:flex; flex-direction:column; gap:10px; margin-bottom:16px;">
        <h3 style="font-size:17px;">Add IMGBB Embed / Image</h3>
        <input type="text" id="rm-title" class="input" placeholder="Title" required />
        <textarea id="rm-raw" rows="3" class="input" placeholder="IMGBB HTML, BBCode, or HTTPS URL" required></textarea>
        <button type="submit" class="btn btn-primary btn-sm">Save Image</button>
      </form>
      <div class="grid-3">${media.map((m) => `<div class="card"><img src="${esc(m.imageUrl)}" alt="${esc(m.title)}" style="width:100%; height:130px; object-fit:cover;" /><p style="font-weight:700; margin-top:6px;">${esc(m.title)}</p></div>`).join('')}</div>
    `;
    $('rec-med-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const parsed = parseImgbbInput($('rm-raw').value);
      if (!parsed.valid) return showToast(parsed.error, 'error');
      const assetId = makeRecordId('MED');
      await setDoc(doc(db, 'mediaAssets', assetId), { assetId, title: $('rm-title').value.trim(), category: 'general', imageUrl: parsed.imageUrl, sourceType: parsed.sourceType, enabled: true, recordStatus: 'active', createdAt: new Date().toISOString() });
      showToast('IMGBB image saved.', 'success');
      await loadRecData();
      renderView();
    });
    return;
  }

  if (activeTab === 'payments') {
    root.innerHTML = `
      <form id="rec-pay-form" class="card" style="max-width:480px; display:flex; flex-direction:column; gap:10px;">
        <h3 style="font-size:17px;">Record Offline Cash / UPI Payment</h3>
        <input type="text" id="rpy-apt" class="input" placeholder="Appointment ID (MN-APT-...)" required />
        <input type="number" id="rpy-amt" class="input" placeholder="Amount (INR)" required />
        <select id="rpy-method" class="input"><option value="CASH">Cash</option><option value="UPI_OFFLINE">Offline UPI</option></select>
        <button type="submit" class="btn btn-primary btn-sm">Record &amp; Verify Payment</button>
      </form>
    `;
    $('rec-pay-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const aptId = $('rpy-apt').value.trim();
      const amt = Number($('rpy-amt').value);
      const apt = appointments.find((x) => x.appointmentId === aptId);
      if (!apt) return showToast('Appointment not found.', 'error');
      const paymentId = makeRecordId('PAY');
      const now = new Date().toISOString();
      await setDoc(doc(db, 'payments', paymentId), { paymentId, appointmentId: aptId, patientId: apt.patientId, amount: amt, method: $('rpy-method').value, status: 'Approved', createdAt: now });
      const newTotal = Math.min(apt.consultationFee, Number(apt.totalPaid || 0) + amt);
      const fullVerified = newTotal >= apt.consultationFee;
      await updateDoc(doc(db, 'appointments', aptId), { totalPaid: newTotal, fullPaymentVerified: fullVerified, paymentStatus: fullVerified ? 'Paid (100%)' : 'Partial (50% Verified)', status: 'Confirmed', updatedAt: now });
      showToast('Offline payment recorded.', 'success');
      await loadRecData();
    });
    return;
  }

  // Patient Search / QR lookup (excludes clinical history)
  root.innerHTML = `
    <div class="card">
      <h3 style="font-size:16px; margin-bottom:10px;">Patient Directory (Demographics &amp; Contact Only)</h3>
      ${patients.map((p) => `<div style="padding:8px 0; border-bottom:1px solid var(--mn-border); font-size:13px;"><strong>${esc(p.fullName)}</strong> (${esc(p.patientId)}) | ${esc(p.mobile)}</div>`).join('')}
    </div>
  `;
}

$('rec-login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await signInWithEmailAndPassword(auth, $('rec-email').value.trim(), $('rec-pass').value);
  } catch (err) {
    $('rec-login-err').textContent = err.message || 'Login failed.';
    $('rec-login-err').classList.remove('hidden');
  }
});
$('rec-logout-btn').addEventListener('click', () => signOut(auth));
$('rec-menu-btn').addEventListener('click', () => $('rec-sidebar').classList.toggle('open'));

onAuthStateChanged(auth, async (fbUser) => {
  if (!fbUser) {
    $('rec-login-screen').classList.remove('hidden');
    $('rec-app').classList.add('hidden');
    return;
  }
  const res = await hydrateUserAndProfile(fbUser);
  if (!['receptionist', 'admin'].includes(res.userRecord?.role)) {
    $('rec-login-err').textContent = 'Access denied. Receptionist account required.';
    $('rec-login-err').classList.remove('hidden');
    await signOut(auth);
    return;
  }
  $('rec-login-screen').classList.add('hidden');
  $('rec-app').classList.remove('hidden');
  await loadRecData();
  renderNav();
  renderView();
});
