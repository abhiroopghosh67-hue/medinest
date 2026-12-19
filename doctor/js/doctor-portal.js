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
  query,
  where,
  makeRecordId,
  showToast,
} from '../../js/firebase-init.js';
import { esc } from '../../js/imgbb-parser.js';
import { downloadPrescriptionPdf } from '../../js/pdf-utils.js';

const $ = (id) => document.getElementById(id);
let currentUser = null;
let doctorProfile = null;
let activeTab = 'dashboard';
let appointments = [];
let prescriptions = [];
let leaves = [];

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard & Live Queue' },
  { id: 'appointments', label: 'My Appointments' },
  { id: 'prescribe', label: 'Create Prescription' },
  { id: 'prescriptions', label: 'Prescription History' },
  { id: 'leaves', label: 'Leave Requests' },
];

async function loadDoctorData() {
  if (!doctorProfile) return;
  const [aptS, rxS, lvS] = await Promise.all([
    getDocs(query(collection(db, 'appointments'), where('doctorId', '==', doctorProfile.doctorId))),
    getDocs(query(collection(db, 'prescriptions'), where('doctorId', '==', doctorProfile.doctorId))),
    getDocs(query(collection(db, 'leaveRequests'), where('doctorId', '==', doctorProfile.doctorId))),
  ]);
  appointments = aptS.docs.map((d) => d.data()).sort((a, b) => `${b.date} ${b.slotStart}`.localeCompare(`${a.date} ${a.slotStart}`));
  prescriptions = rxS.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  leaves = lvS.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

function renderNav() {
  const nav = $('doc-nav');
  nav.innerHTML = NAV_ITEMS.map(
    (n) => `<button type="button" data-tab="${n.id}" class="${activeTab === n.id ? 'active' : ''}">${esc(n.label)}</button>`
  ).join('');
  nav.querySelectorAll('button').forEach((b) =>
    b.addEventListener('click', () => {
      activeTab = b.getAttribute('data-tab');
      $('doc-page-title').textContent = b.textContent;
      $('doc-sidebar').classList.remove('open');
      renderNav();
      renderView();
    })
  );
}

function renderView() {
  const root = $('doc-content');
  const today = new Date().toISOString().slice(0, 10);
  const todayApts = appointments.filter((a) => a.date === today);
  const eligibleWaiting = todayApts.filter((a) => a.fullPaymentVerified && ['Confirmed', 'Checked In', 'Waiting'].includes(a.status));
  const current = todayApts.find((a) => ['Called', 'In Consultation'].includes(a.status));

  if (activeTab === 'dashboard') {
    root.innerHTML = `
      <div class="grid-4" style="margin-bottom:18px;">
        <div class="card"><p class="label">Today's Appointments</p><p style="font-size:24px; font-weight:800;">${todayApts.length}</p></div>
        <div class="card"><p class="label">Total Assigned</p><p style="font-size:24px; font-weight:800;">${appointments.length}</p></div>
        <div class="card"><p class="label">100% Paid Waiting</p><p style="font-size:24px; font-weight:800;">${eligibleWaiting.length}</p></div>
        <div class="card"><p class="label">Slot Capacity</p><p style="font-size:20px; font-weight:800;">${doctorProfile.patientsPerHour || 4} / hr</p></div>
      </div>

      <div class="card" style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; margin-bottom:18px;">
        <div>
          <p class="label">ACTIVE CONSULTATION</p>
          ${
            current
              ? `<p style="font-size:17px; font-weight:800;">${esc(current.patientName)} (${esc(current.patientId)})</p><p style="font-size:12px; color:var(--mn-muted);">${esc(current.appointmentId)} | ${esc(current.slotLabel)}</p>`
              : '<p style="font-size:13px; color:var(--mn-muted);">No patient currently called. Click Next Patient to call the next 100%-paid patient.</p>'
          }
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${current ? `<button type="button" id="btn-complete-apt" class="btn btn-secondary btn-sm">Complete Appointment</button>` : ''}
          <button type="button" id="btn-next-patient" class="btn btn-primary btn-sm">Next Patient</button>
        </div>
      </div>

      <div class="card">
        <h3 style="font-size:16px; margin-bottom:10px;">Today's Queue (Only 100% Verified Payments Can Be Called)</h3>
        ${
          todayApts.length
            ? todayApts
                .map(
                  (a) => `<div style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid var(--mn-border); font-size:13px;"><span><strong>${esc(a.patientName)}</strong> (${esc(a.slotLabel)})</span><span><span class="badge">${esc(a.status)}</span> <span class="badge ${a.fullPaymentVerified ? 'badge-success' : 'badge-warn'}">${esc(a.paymentStatus)}</span></span></div>`
                )
                .join('')
            : '<p style="font-size:13px; color:var(--mn-muted);">No appointments scheduled for today.</p>'
        }
      </div>
    `;

    $('btn-next-patient')?.addEventListener('click', async () => {
      const now = new Date().toISOString();
      if (current) {
        await updateDoc(doc(db, 'appointments', current.appointmentId), { status: 'Completed', completedAt: now, updatedAt: now });
        if (current.prescriptionId) {
          await updateDoc(doc(db, 'prescriptions', current.prescriptionId), { isLocked: true, status: 'Finalized', lockedAt: now });
        }
      }
      if (eligibleWaiting.length > 0) {
        const next = eligibleWaiting[0];
        await updateDoc(doc(db, 'appointments', next.appointmentId), { status: 'Called', calledAt: now, updatedAt: now });
        showToast(`Called ${next.patientName}.`, 'success');
      } else {
        showToast('Previous consultation finalized. No 100%-paid waiting patients remaining.');
      }
      await loadDoctorData();
      renderView();
    });

    $('btn-complete-apt')?.addEventListener('click', async () => {
      if (!current) return;
      const now = new Date().toISOString();
      await updateDoc(doc(db, 'appointments', current.appointmentId), { status: 'Completed', completedAt: now, updatedAt: now });
      if (current.prescriptionId) {
        await updateDoc(doc(db, 'prescriptions', current.prescriptionId), { isLocked: true, status: 'Finalized', lockedAt: now });
      }
      showToast('Appointment completed and prescription locked.', 'success');
      await loadDoctorData();
      renderView();
    });
    return;
  }

  if (activeTab === 'prescribe') {
    const eligible = appointments.filter((a) => a.fullPaymentVerified && a.status !== 'Cancelled');
    root.innerHTML = `
      <form id="rx-form" class="card" style="max-width:720px; display:flex; flex-direction:column; gap:12px;">
        <h3 style="font-size:17px;">Create Digital Prescription (5-Minute Edit Window)</h3>
        <select id="rx-apt" class="input" required>
          <option value="">Select 100%-Paid Assigned Appointment</option>
          ${eligible.map((a) => `<option value="${esc(a.appointmentId)}">${esc(a.appointmentId)} - ${esc(a.patientName)} (${esc(a.date)})</option>`).join('')}
        </select>
        <input type="text" id="rx-diag" class="input" placeholder="Diagnosis" required />
        <input type="text" id="rx-med" class="input" placeholder="Medicine Name (e.g., Paracetamol 500mg)" required />
        <div class="grid-3">
          <input type="text" id="rx-dose" class="input" placeholder="Dosage (1 tab)" required />
          <input type="text" id="rx-freq" class="input" placeholder="Frequency (1-0-1)" required />
          <input type="text" id="rx-dur" class="input" placeholder="Duration (5 days)" required />
        </div>
        <textarea id="rx-advice" rows="2" class="input" placeholder="Advice & Follow-up Instructions"></textarea>
        <button type="submit" class="btn btn-primary">Save Prescription</button>
      </form>
    `;
    $('rx-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const apt = eligible.find((a) => a.appointmentId === $('rx-apt').value);
      if (!apt) return;
      const prescriptionId = makeRecordId('RX');
      const nowMs = Date.now();
      const now = new Date(nowMs).toISOString();
      const rxDoc = {
        prescriptionId,
        appointmentId: apt.appointmentId,
        patientId: apt.patientId,
        patientUid: apt.patientUid || '',
        patientName: apt.patientName,
        doctorId: doctorProfile.doctorId,
        doctorUid: currentUser.uid,
        doctorName: doctorProfile.name,
        diagnosis: $('rx-diag').value.trim(),
        medicines: [{ name: $('rx-med').value.trim(), dosage: $('rx-dose').value.trim(), frequency: $('rx-freq').value.trim(), duration: $('rx-dur').value.trim(), instructions: '' }],
        advice: $('rx-advice').value.trim(),
        editableUntilMs: nowMs + 5 * 60 * 1000,
        isLocked: false,
        status: 'Draft',
        createdAt: now,
      };
      await setDoc(doc(db, 'prescriptions', prescriptionId), rxDoc);
      await updateDoc(doc(db, 'appointments', apt.appointmentId), { prescriptionId, status: 'In Consultation', updatedAt: now });
      showToast('Prescription saved (editable for 5 minutes).', 'success');
      activeTab = 'prescriptions';
      await loadDoctorData();
      renderNav();
      renderView();
    });
    return;
  }

  if (activeTab === 'prescriptions') {
    root.innerHTML = prescriptions.length
      ? prescriptions
          .map(
            (rx) => `<div class="card" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;"><div><strong>${esc(rx.prescriptionId)} - ${esc(rx.patientName)}</strong><p style="font-size:12px; color:var(--mn-muted);">${esc(rx.diagnosis)}</p></div><button type="button" data-dl-rx="${esc(rx.prescriptionId)}" class="btn btn-primary btn-sm">Download PDF</button></div>`
          )
          .join('')
      : '<div class="card">No prescriptions yet.</div>';
    root.querySelectorAll('[data-dl-rx]').forEach((b) =>
      b.addEventListener('click', () => {
        const rx = prescriptions.find((x) => x.prescriptionId === b.getAttribute('data-dl-rx'));
        if (rx) downloadPrescriptionPdf(rx);
      })
    );
    return;
  }

  if (activeTab === 'leaves') {
    root.innerHTML = `
      <div class="grid-2">
        <form id="lv-form" class="card" style="display:flex; flex-direction:column; gap:10px;">
          <h3 style="font-size:16px;">Request Leave from Admin</h3>
          <input type="text" id="lv-sub" class="input" placeholder="Subject" required />
          <input type="date" id="lv-date" class="input" required />
          <div class="grid-2">
            <input type="time" id="lv-start" class="input" value="10:00" required />
            <input type="time" id="lv-end" class="input" value="13:00" required />
          </div>
          <textarea id="lv-reason" rows="2" class="input" placeholder="Reason" required></textarea>
          <button type="submit" class="btn btn-primary btn-sm">Submit Leave Request</button>
        </form>
        <div style="display:flex; flex-direction:column; gap:8px;">
          ${leaves.map((l) => `<div class="card"><strong>${esc(l.subject)}</strong> <span class="badge">${esc(l.status)}</span><p style="font-size:12px; color:var(--mn-muted);">${esc(l.leaveDate)} (${esc(l.startTime)}-${esc(l.endTime)})</p></div>`).join('')}
        </div>
      </div>
    `;
    $('lv-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const leaveId = makeRecordId('LVE');
      await setDoc(doc(db, 'leaveRequests', leaveId), {
        leaveId, doctorId: doctorProfile.doctorId, doctorUid: currentUser.uid, doctorName: doctorProfile.name,
        subject: $('lv-sub').value.trim(), leaveDate: $('lv-date').value, startTime: $('lv-start').value, endTime: $('lv-end').value,
        reason: $('lv-reason').value.trim(), status: 'Pending', createdAt: new Date().toISOString(),
      });
      showToast('Leave request sent to Admin.', 'success');
      await loadDoctorData();
      renderView();
    });
    return;
  }

  root.innerHTML = appointments.length
    ? appointments
        .map(
          (a) => `<div class="card" style="margin-bottom:8px;"><strong>${esc(a.appointmentId)}</strong> - ${esc(a.patientName)} (${esc(a.date)} ${esc(a.slotLabel)}) <span class="badge">${esc(a.status)}</span> <span class="badge">${esc(a.paymentStatus)}</span></div>`
        )
        .join('')
    : '<div class="card">No appointments assigned yet.</div>';
}

$('doc-login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errBox = $('doc-login-err');
  errBox.classList.add('hidden');
  try {
    let loginId = $('doc-user').value.trim();
    if (!loginId.includes('@')) {
      const snap = await getDocs(collection(db, 'doctors'));
      const found = snap.docs.map((d) => d.data()).find((d) => (d.name || '').toLowerCase() === loginId.toLowerCase());
      if (!found?.email) throw new Error('Doctor name not found in Firestore. Enter your official doctor email or sync catalog.');
      loginId = found.email;
    }
    await signInWithEmailAndPassword(auth, loginId, $('doc-pass').value);
  } catch (err) {
    errBox.textContent = err.message || 'Doctor authentication failed.';
    errBox.classList.remove('hidden');
  }
});

$('doc-logout-btn').addEventListener('click', () => signOut(auth));
$('doc-menu-btn').addEventListener('click', () => $('doc-sidebar').classList.toggle('open'));

onAuthStateChanged(auth, async (fbUser) => {
  if (!fbUser) {
    $('doc-login-screen').classList.remove('hidden');
    $('doc-app').classList.add('hidden');
    return;
  }
  const res = await hydrateUserAndProfile(fbUser);
  if (res.userRecord?.role !== 'doctor' || !res.profile) {
    $('doc-login-err').textContent = 'Only authorized Doctor accounts can sign in here.';
    $('doc-login-err').classList.remove('hidden');
    await signOut(auth);
    return;
  }
  currentUser = res.userRecord;
  doctorProfile = res.profile;
  $('doc-name-lbl').textContent = doctorProfile.name;
  $('doc-login-screen').classList.add('hidden');
  $('doc-app').classList.remove('hidden');
  await loadDoctorData();
  renderNav();
  renderView();
});
