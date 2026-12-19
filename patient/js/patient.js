import {
  auth,
  db,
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
import { STARTER_DEPARTMENTS, STARTER_DOCTORS, STARTER_LAB_TESTS, doctorSlug } from '../../js/catalog-data.js';
import { esc } from '../../js/imgbb-parser.js';
import { applySavedA11y, toggleLargeText, toggleHighContrast, getLang, setLang } from '../../js/i18n.js';
import { downloadInvoicePdf, downloadPrescriptionPdf } from '../../js/pdf-utils.js';
import { buildUpiUri, renderQrCanvas, HOSPITAL_UPI_ID } from '../../js/upi-qr.js';

applySavedA11y();
const $ = (id) => document.getElementById(id);

let patient = null;
let activeTab = 'dashboard';
let state = { appointments: [], prescriptions: [], invoices: [], payments: [], labBookings: [], labReports: [], labServices: [], notifications: [], complaints: [] };

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'book', label: 'Book Appointment' },
  { id: 'appointments', label: 'My Appointments' },
  { id: 'queue', label: 'My Live Queue' },
  { id: 'lab', label: 'Lab Tests & Reports' },
  { id: 'prescriptions', label: 'Prescription History' },
  { id: 'billing', label: 'Billing & Invoices' },
  { id: 'qr', label: 'My Patient ID & QR' },
  { id: 'profile', label: 'My Profile' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'complaints', label: 'Feedback & Complaints' },
  { id: 'settings', label: 'Language & Accessibility' },
];

async function loadPatientData() {
  if (!patient) return;
  const uid = auth.currentUser?.uid || patient.authUid || '';
  const [aS, rxS, invS, payS, lbS, lrS, lsS, nS, cS] = await Promise.all([
    getDocs(query(collection(db, 'appointments'), where('patientId', '==', patient.patientId))),
    getDocs(query(collection(db, 'prescriptions'), where('patientId', '==', patient.patientId))),
    getDocs(query(collection(db, 'invoices'), where('patientId', '==', patient.patientId))),
    uid ? getDocs(query(collection(db, 'payments'), where('patientUid', '==', uid))).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
    getDocs(query(collection(db, 'labBookings'), where('patientId', '==', patient.patientId))),
    getDocs(query(collection(db, 'labReports'), where('patientId', '==', patient.patientId))),
    getDocs(collection(db, 'labServices')).catch(() => ({ docs: [] })),
    uid ? getDocs(query(collection(db, 'notifications'), where('userUid', '==', uid))).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
    getDocs(query(collection(db, 'complaints'), where('patientId', '==', patient.patientId))),
  ]);
  state.appointments = aS.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  state.prescriptions = rxS.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  state.invoices = invS.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  state.payments = payS.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  state.labBookings = lbS.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  state.labReports = lrS.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  state.labServices = lsS.docs.length ? lsS.docs.map((d) => d.data()) : STARTER_LAB_TESTS;
  state.notifications = nS.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  state.complaints = cS.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

function computePatientSummary() {
  const scheduledApts = state.appointments.filter((a) => !['Completed', 'Cancelled'].includes(a.status));
  const completedApts = state.appointments.filter((a) => a.status === 'Completed');
  const cancelledApts = state.appointments.filter((a) => a.status === 'Cancelled');

  const pendingLab = state.labBookings.filter((b) => !['Completed', 'Cancelled'].includes(b.status));
  const completedLab = state.labBookings.filter((b) => b.status === 'Completed');

  const verifiedPays = state.payments.filter((p) => ['Verified', 'Paid', 'Succeeded', 'Completed'].includes(p.status));
  const pendingPays = state.payments.filter((p) => p.status === 'Pending Verification' || p.status === 'Pending');
  const cancelledPays = state.payments.filter((p) => ['Cancelled', 'Failed', 'Rejected', 'Refunded'].includes(p.status));

  const nonCancelledApts = state.appointments.filter((a) => a.status !== 'Cancelled');
  const aptPaidTotal = nonCancelledApts.reduce((sum, a) => sum + Number(a.totalPaid || 0), 0);
  const aptFeeTotal = nonCancelledApts.reduce((sum, a) => sum + Number(a.consultationFee || 0), 0);
  const verifiedPaySum = verifiedPays.reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const labTotalCost = state.labBookings.filter((b) => b.status !== 'Cancelled').reduce((sum, b) => sum + Number(b.price || 0), 0);
  const totalPayable = aptFeeTotal + labTotalCost;
  const totalPaidAmount = verifiedPays.length > 0 ? Math.max(verifiedPaySum, aptPaidTotal) : aptPaidTotal;
  const paymentsMadeCount = verifiedPays.length > 0 ? verifiedPays.length : nonCancelledApts.filter((a) => Number(a.totalPaid || 0) > 0).length;
  const paidPercentage = totalPayable > 0 ? Math.min(100, Math.round((totalPaidAmount / totalPayable) * 100)) : 0;

  const cancelledAptIds = new Set(cancelledPays.map((p) => p.appointmentId).filter(Boolean));
  const extraCancelledApts = cancelledApts.filter((a) => !cancelledAptIds.has(a.appointmentId));
  const cancelledPaymentsCount = cancelledPays.length + extraCancelledApts.length;
  const cancelledAmount = cancelledPays.reduce((s, p) => s + Number(p.amount || 0), 0)
    + extraCancelledApts.reduce((s, a) => s + Number(a.totalPaid || 0), 0);

  const openComplaints = state.complaints.filter((c) => !['Resolved', 'Closed'].includes(c.status));
  const unreadNotifs = state.notifications.filter((n) => !n.read);

  return {
    totalBookings: state.appointments.length,
    scheduledApts,
    completedApts,
    cancelledApts,
    totalLabTests: state.labBookings.length,
    pendingLab,
    completedLab,
    readyReportsCount: state.labReports.length,
    paymentsMadeCount,
    pendingPaysCount: pendingPays.length,
    totalPaidAmount,
    totalPayable,
    paidPercentage,
    cancelledPaymentsCount,
    cancelledAmount,
    openComplaints,
    unreadNotifs,
  };
}

function renderPaymentSummaryCard(s) {
  return `
    <div class="card" style="margin-bottom:18px;">
      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
        <h3 style="font-size:16px;">Comprehensive Payment Summary</h3>
        <span class="badge ${s.paidPercentage === 100 ? 'badge-success' : s.paidPercentage > 0 ? 'badge-warn' : ''}">${s.paidPercentage}% Paid</span>
      </div>
      <div style="background:var(--mn-canvas); border:1px solid var(--mn-border); border-radius:6px; height:10px; overflow:hidden; margin-bottom:14px;">
        <div style="height:100%; width:${s.paidPercentage}%; background:var(--mn-success); transition:width 0.3s ease;"></div>
      </div>
      <div class="grid-4">
        <div class="card">
          <p class="label">Payments Made</p>
          <p style="font-size:20px; font-weight:800;">${s.paymentsMadeCount}</p>
          <p style="font-size:11px; color:var(--mn-muted);">${s.pendingPaysCount} pending verification</p>
        </div>
        <div class="card">
          <p class="label">Total Amount Paid</p>
          <p style="font-size:20px; font-weight:800; color:var(--mn-success);">Rs. ${s.totalPaidAmount}</p>
          <p style="font-size:11px; color:var(--mn-muted);">Out of Rs. ${s.totalPayable}</p>
        </div>
        <div class="card">
          <p class="label">Paid Percentage</p>
          <p style="font-size:20px; font-weight:800;">${s.paidPercentage}%</p>
          <p style="font-size:11px; color:var(--mn-muted);">Balance: Rs. ${Math.max(0, s.totalPayable - s.totalPaidAmount)}</p>
        </div>
        <div class="card">
          <p class="label">Cancelled Payments</p>
          <p style="font-size:20px; font-weight:800; color:${s.cancelledPaymentsCount > 0 ? 'var(--mn-danger)' : 'var(--mn-ink)'};">${s.cancelledPaymentsCount}</p>
          <p style="font-size:11px; color:var(--mn-muted);">Cancelled value: Rs. ${s.cancelledAmount}</p>
        </div>
      </div>
    </div>
  `;
}

function renderNav() {
  const nav = $('pat-nav');
  nav.innerHTML = NAV_ITEMS.map(
    (n) => `<button type="button" data-tab="${n.id}" class="${activeTab === n.id ? 'active' : ''}">${esc(n.label)}</button>`
  ).join('');
  nav.querySelectorAll('button').forEach((b) =>
    b.addEventListener('click', () => {
      activeTab = b.getAttribute('data-tab');
      $('pat-page-title').textContent = b.textContent;
      $('pat-sidebar').classList.remove('open');
      renderNav();
      renderView();
    })
  );
}

async function renderView() {
  const root = $('pat-content');

  if (activeTab === 'dashboard') {
    const s = computePatientSummary();
    root.innerHTML = `
      <div class="grid-4" style="margin-bottom:18px;">
        <div class="card">
          <p class="label">Appointments Booked</p>
          <p style="font-size:24px; font-weight:800;">${s.totalBookings}</p>
          <p style="font-size:11px; color:var(--mn-muted);">${s.scheduledApts.length > 0 ? `${s.scheduledApts.length} scheduled` : '0 scheduled (none yet)'}</p>
        </div>
        <div class="card">
          <p class="label">Lab Tests &amp; Reports</p>
          <p style="font-size:24px; font-weight:800;">${s.totalLabTests}</p>
          <p style="font-size:11px; color:var(--mn-muted);">${s.pendingLab.length} pending | ${s.readyReportsCount} reports ready</p>
        </div>
        <div class="card">
          <p class="label">Prescriptions</p>
          <p style="font-size:24px; font-weight:800;">${state.prescriptions.length}</p>
          <p style="font-size:11px; color:var(--mn-muted);">${state.prescriptions.length === 0 ? '0 prescriptions issued' : 'Available to view'}</p>
        </div>
        <div class="card">
          <p class="label">Invoices &amp; Paid</p>
          <p style="font-size:24px; font-weight:800;">Rs. ${s.totalPaidAmount}</p>
          <p style="font-size:11px; color:var(--mn-muted);">${s.paymentsMadeCount} payment(s) | ${s.paidPercentage}% paid</p>
        </div>
      </div>

      ${renderPaymentSummaryCard(s)}

      <div class="card" style="margin-bottom:18px;">
        <h3 style="font-size:16px; margin-bottom:10px;">Appointment Schedule Status</h3>
        ${s.scheduledApts.length > 0 ? `
          <div style="border:1px solid var(--mn-border); border-radius:8px; padding:12px; font-size:13px;">
            <p><strong>Scheduled:</strong> ${esc(s.scheduledApts[0].doctorName)} (${esc(s.scheduledApts[0].departmentName || 'OPD')})</p>
            <p style="color:var(--mn-muted); margin-top:4px;">Date: <strong>${esc(s.scheduledApts[0].date || s.scheduledApts[0].appointmentDate || '')}</strong> | Time: <strong>${esc(s.scheduledApts[0].slotLabel || s.scheduledApts[0].slotTime || '')}</strong> | Status: <span class="badge">${esc(s.scheduledApts[0].status)}</span></p>
          </div>
        ` : '<p style="font-size:13px; color:var(--mn-muted);">Scheduled appointments: <strong>0</strong>. You have not scheduled an appointment yet.</p>'}
      </div>

      <div class="card">
        <h3 style="font-size:16px; margin-bottom:10px;">Quick Actions</h3>
        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <button type="button" id="q-go-prof" class="btn btn-primary btn-sm">Open My 360 Profile</button>
          <button type="button" id="q-go-book" class="btn btn-secondary btn-sm">Book New Appointment</button>
          <button type="button" id="q-go-lab" class="btn btn-secondary btn-sm">Lab Tests (${s.totalLabTests})</button>
          <button type="button" id="q-go-queue" class="btn btn-secondary btn-sm">Live Queue</button>
          <button type="button" id="q-go-qr" class="btn btn-secondary btn-sm">Patient QR Card</button>
        </div>
      </div>
    `;
    $('q-go-prof').addEventListener('click', () => { activeTab = 'profile'; renderNav(); renderView(); });
    $('q-go-book').addEventListener('click', () => { activeTab = 'book'; renderNav(); renderView(); });
    $('q-go-lab').addEventListener('click', () => { activeTab = 'lab'; renderNav(); renderView(); });
    $('q-go-queue').addEventListener('click', () => { activeTab = 'queue'; renderNav(); renderView(); });
    $('q-go-qr').addEventListener('click', () => { activeTab = 'qr'; renderNav(); renderView(); });
    return;
  }

  if (activeTab === 'book') {
    root.innerHTML = `
      <div class="card">
        <h3 style="font-size:17px;">Select Department &amp; Doctor</h3>
        <div class="grid-2" style="margin-top:12px;">
          <select id="pb-dept" class="input">${STARTER_DEPARTMENTS.map((d) => `<option value="${esc(d.departmentId)}">${esc(d.name)}</option>`).join('')}</select>
          <select id="pb-doc" class="input"></select>
        </div>
        <a id="pb-go" href="../doctor/dr-arbind-kumar/index.html" class="btn btn-primary btn-sm" style="margin-top:14px;">Open Doctor Folder &amp; Select Time Slot</a>
      </div>
    `;
    const syncDoc = () => {
      const deptId = $('pb-dept').value;
      let list = STARTER_DOCTORS.filter((d) => d.departmentId === deptId);
      if (!list.length) list = STARTER_DOCTORS;
      $('pb-doc').innerHTML = list.map((d) => `<option value="${esc(d.doctorId)}">${esc(d.name)} (Rs. ${d.consultationFee})</option>`).join('');
      const chosen = STARTER_DOCTORS.find((d) => d.doctorId === $('pb-doc').value) || list[0];
      $('pb-go').href = `../doctor/${doctorSlug(chosen)}/index.html?id=${encodeURIComponent(chosen.doctorId)}`;
    };
    $('pb-dept').addEventListener('change', syncDoc);
    $('pb-doc').addEventListener('change', () => {
      const chosen = STARTER_DOCTORS.find((d) => d.doctorId === $('pb-doc').value);
      if (chosen) $('pb-go').href = `../doctor/${doctorSlug(chosen)}/index.html?id=${encodeURIComponent(chosen.doctorId)}`;
    });
    syncDoc();
    return;
  }

  if (activeTab === 'appointments') {
    root.innerHTML = state.appointments.length
      ? state.appointments
          .map((a) => {
            const rem = Math.max(0, Number(a.consultationFee) - Number(a.totalPaid || 0));
            return `<div class="card" style="margin-bottom:12px;">
              <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:12px; align-items:center;">
                <div>
                  <strong>${esc(a.appointmentId)} - ${esc(a.doctorName)}</strong>
                  <p style="font-size:12px; color:var(--mn-muted);">Booked For: ${esc(a.patientSnapshot?.fullName || a.patientName)} | Service: ${esc(a.departmentName || 'Consultation')}</p>
                  <p style="font-size:12px; color:var(--mn-muted);">${esc(a.date)} | ${esc(a.slotLabel)} | Paid: Rs. ${a.totalPaid || 0} / Rs. ${a.consultationFee}</p>
                </div>
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                  <span class="badge">${esc(a.status)}</span>
                  <span class="badge ${a.fullPaymentVerified ? 'badge-success' : 'badge-warn'}">${esc(a.paymentStatus)}</span>
                  <a href="../booking.html?id=${encodeURIComponent(a.appointmentId)}" target="_blank" class="btn btn-secondary btn-sm" data-tip="Open unique booking pass">Booking Pass</a>
                  ${rem > 0 && a.status !== 'Cancelled' ? `<button type="button" data-pay-apt="${esc(a.appointmentId)}" data-rem="${rem}" class="btn btn-primary btn-sm" data-tip="Generate UPI QR for remaining Rs. ${rem}">Pay Balance Rs. ${rem}</button>` : ''}
                </div>
              </div>
              <div style="margin-top:12px; display:flex; align-items:center; gap:14px; background:var(--mn-canvas); padding:10px; border-radius:8px; border:1px solid var(--mn-border);">
                <canvas data-apt-qr="${esc(a.appointmentId)}"></canvas>
                <div style="font-size:12px; color:var(--mn-muted);">
                  <p style="font-weight:700; color:var(--mn-ink);">Unique Booking QR</p>
                  <p>Scan to view person, selected service, and total paid (Rs. ${a.totalPaid || 0}).</p>
                </div>
              </div>
            </div>`;
          })
          .join('') +
        `<div id="pat-upi-modal" class="card hidden" style="margin-top:16px; border-color:var(--mn-mint-strong); max-width:460px;">
          <h3 style="font-size:17px;">Scan Hospital UPI QR (<span id="pm-apt-id"></span>)</h3>
          <p style="font-size:12px; color:var(--mn-muted); margin-top:4px;">UPI ID: <strong>${HOSPITAL_UPI_ID}</strong> | Amount Due: <strong id="pm-amt"></strong></p>
          <canvas id="pm-upi-canvas" style="margin:12px auto; display:block;"></canvas>
          <form id="pm-utr-form" style="display:flex; flex-direction:column; gap:8px;">
            <input type="text" id="pm-utr-input" class="input" placeholder="Enter 12-digit UTR after scanning" required />
            <button type="submit" class="btn btn-primary btn-sm" data-tip="Submit UTR for Admin verification">Submit Payment Reference</button>
          </form>
        </div>`
      : '<div class="card">No appointments booked yet.</div>';

    for (const a of state.appointments) {
      const c = root.querySelector(`canvas[data-apt-qr="${a.appointmentId}"]`);
      const bookingUrl = `${window.location.origin}${window.location.pathname.replace(/\/patient\/.*$/, '')}/booking.html?id=${encodeURIComponent(a.appointmentId)}`;
      await renderQrCanvas(c, bookingUrl, 96);
    }

    root.querySelectorAll('[data-pay-apt]').forEach((b) =>
      b.addEventListener('click', async () => {
        const aptId = b.getAttribute('data-pay-apt');
        const rem = Number(b.getAttribute('data-rem'));
        const modal = $('pat-upi-modal');
        modal.classList.remove('hidden');
        $('pm-apt-id').textContent = aptId;
        $('pm-amt').textContent = `Rs. ${rem}`;
        await renderQrCanvas($('pm-upi-canvas'), buildUpiUri({ upiId: HOSPITAL_UPI_ID, amount: rem, note: `MediNest ${aptId}` }), 180);
        modal.scrollIntoView({ behavior: 'smooth' });

        $('pm-utr-form').onsubmit = async (e) => {
          e.preventDefault();
          const paymentId = makeRecordId('PAY');
          await setDoc(doc(db, 'payments', paymentId), {
            paymentId, appointmentId: aptId, patientId: patient.patientId, patientUid: auth.currentUser.uid,
            stage: 'balance_50', amount: rem, method: 'UPI_MANUAL', utrNumber: $('pm-utr-input').value.trim(),
            status: 'Pending Verification', createdAt: new Date().toISOString(),
          });
          showToast('Payment UTR submitted for Admin verification.', 'success');
          modal.classList.add('hidden');
        };
      })
    );
    return;
  }

  if (activeTab === 'queue') {
    const active = state.appointments.filter((a) => !['Completed', 'Cancelled'].includes(a.status));
    root.innerHTML = active.length
      ? active
          .map((a) =>
            !a.fullPaymentVerified
              ? `<div class="card" style="border-color:#FDE68A; background:#FFFBEB; margin-bottom:10px;">
                  <strong>${esc(a.doctorName)} (${esc(a.date)} ${esc(a.slotLabel)})</strong>
                  <p style="font-size:13px; margin-top:6px;">Queue position locked. Complete 100% of the consultation fee (Remaining: Rs. ${Math.max(0, a.consultationFee - (a.totalPaid || 0))}) and verification to unlock live queue access.</p>
                 </div>`
              : `<div class="card" style="margin-bottom:10px;">
                  <strong>${esc(a.doctorName)} (${esc(a.appointmentId)})</strong>
                  <p style="font-size:13px; margin-top:6px;">Token: <strong>#${a.tokenNumber || 'Pending Check-In'}</strong> | Status: <span class="badge badge-success">${esc(a.status)}</span></p>
                 </div>`
          )
          .join('')
      : '<div class="card">No active queue items.</div>';
    return;
  }

  if (activeTab === 'prescriptions') {
    root.innerHTML = state.prescriptions.length
      ? state.prescriptions
          .map(
            (rx) => `<div class="card" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;"><div><strong>${esc(rx.prescriptionId)} - ${esc(rx.diagnosis)}</strong><p style="font-size:12px; color:var(--mn-muted);">${esc(rx.doctorName)}</p></div><button type="button" data-rx-dl="${esc(rx.prescriptionId)}" class="btn btn-primary btn-sm">Download PDF</button></div>`
          )
          .join('')
      : '<div class="card">No prescriptions yet.</div>';
    root.querySelectorAll('[data-rx-dl]').forEach((b) =>
      b.addEventListener('click', () => {
        const rx = state.prescriptions.find((x) => x.prescriptionId === b.getAttribute('data-rx-dl'));
        if (rx) downloadPrescriptionPdf(rx);
      })
    );
    return;
  }

  if (activeTab === 'billing') {
    root.innerHTML = state.invoices.length
      ? state.invoices
          .map(
            (inv) => `<div class="card" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;"><div><strong>${esc(inv.invoiceNumber)}</strong><p style="font-size:12px; color:var(--mn-muted);">${esc(inv.doctorName)} | Total: Rs. ${inv.consultationFee} | Paid: Rs. ${inv.totalPaid || 0}</p></div><button type="button" data-inv-dl="${esc(inv.invoiceNumber)}" class="btn btn-secondary btn-sm">Invoice PDF</button></div>`
          )
          .join('')
      : '<div class="card">No invoices yet.</div>';
    root.querySelectorAll('[data-inv-dl]').forEach((b) =>
      b.addEventListener('click', () => {
        const inv = state.invoices.find((x) => x.invoiceNumber === b.getAttribute('data-inv-dl'));
        if (inv) downloadInvoicePdf(inv);
      })
    );
    return;
  }

  if (activeTab === 'qr') {
    root.innerHTML = `
      <div class="card qr-card-box">
        <h3 style="font-size:18px;">MediNest Patient QR Card</h3>
        <canvas id="pat-qr-canvas" style="margin:18px auto; display:block;"></canvas>
        <p style="font-weight:800; color:var(--mn-primary-deep);">${esc(patient.fullName)}</p>
        <p style="font-weight:700; font-size:14px;">${esc(patient.patientId)}</p>
        <p style="font-size:12px; color:var(--mn-muted); margin-top:6px;">Stores only your Patient ID reference. Medical history stays private.</p>
        <button type="button" onclick="window.print()" class="btn btn-secondary btn-sm no-print" style="margin-top:14px;">Print QR Card</button>
      </div>
    `;
    const QRCode = await import('https://esm.sh/qrcode@1.5.4');
    await QRCode.toCanvas($('pat-qr-canvas'), patient.qrToken || `MEDINEST:PATIENT:${patient.patientId}`, { width: 190 });
    return;
  }

  if (activeTab === 'lab') {
    const services = state.labServices.filter((s) => s.enabled !== false);
    root.innerHTML = `
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); gap:16px; margin-bottom:20px;">
        <form id="pat-lab-form" class="card" style="display:flex; flex-direction:column; gap:10px;">
          <h3 style="font-size:17px;">Book Diagnostic / Lab Test</h3>
          <label style="font-size:12px; font-weight:600;">Select Test</label>
          <select id="pl-test" class="input" required>
            ${services.map((s) => `<option value="${esc(s.labServiceId)}">${esc(s.name)} (${esc(s.price)} INR)</option>`).join('')}
          </select>
          <label style="font-size:12px; font-weight:600;">Preferred Date</label>
          <input type="date" id="pl-date" class="input" value="${new Date().toISOString().slice(0, 10)}" required />
          <label style="display:flex; align-items:center; gap:8px; font-size:12px;">
            <input type="checkbox" id="pl-home" /> Request Home Sample Collection
          </label>
          <input type="text" id="pl-addr" class="input" placeholder="Collection address (if home sample)" value="${esc(patient.address || '')}" />
          <input type="text" id="pl-notes" class="input" placeholder="Clinical notes or doctor referral (optional)" />
          <button type="submit" class="btn btn-primary btn-sm">Submit Lab Request</button>
        </form>

        <div class="card">
          <h3 style="font-size:17px; margin-bottom:10px;">Verified Lab Reports (${state.labReports.length})</h3>
          ${state.labReports.length ? state.labReports.map((r) => `
            <div style="border:1px solid var(--mn-border); border-radius:6px; padding:10px; margin-bottom:8px; font-size:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                <strong>${esc(r.testName || r.title || 'Lab Report')}</strong>
                <span class="badge badge-success">${esc(r.status || 'Verified')}</span>
              </div>
              <p style="color:var(--mn-muted); margin:4px 0;">${esc(r.summary || r.findings || 'Report published by MediNest Lab.')}</p>
              <p style="color:var(--mn-muted);">Report ID: ${esc(r.reportId)} | Date: ${esc((r.createdAt || '').slice(0, 10))}</p>
              ${r.reportUrl && /^https?:\/\//i.test(r.reportUrl) ? `<a href="${esc(r.reportUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" style="margin-top:6px;">Open Report File</a>` : ''}
            </div>
          `).join('') : '<p style="font-size:13px; color:var(--mn-muted);">No published lab reports yet. Reports uploaded by Laboratory Staff or Admin appear here automatically.</p>'}
        </div>
      </div>

      <div class="card">
        <h3 style="font-size:17px; margin-bottom:10px;">Lab Test Requests & Status (${state.labBookings.length})</h3>
        ${state.labBookings.length ? `<div class="table-wrap"><table class="mn-table"><thead><tr><th>Request ID</th><th>Test Name</th><th>Date</th><th>Collection</th><th>Requested By</th><th>Status</th></tr></thead><tbody>
          ${state.labBookings.map((b) => `
            <tr>
              <td><code>${esc(b.labBookingId)}</code></td>
              <td><strong>${esc(b.testName)}</strong><br/><span style="font-size:11px; color:var(--mn-muted);">${esc(b.category || '')}</span></td>
              <td>${esc(b.scheduledDate)}</td>
              <td>${b.homeSampleCollection ? 'Home Sample' : 'Hospital Lab'}</td>
              <td>${esc(b.requestedByName || 'Patient Self-Request')}</td>
              <td><span class="badge ${b.status === 'Completed' ? 'badge-success' : b.status === 'Cancelled' ? 'badge-danger' : 'badge-warn'}">${esc(b.status)}</span></td>
            </tr>
          `).join('')}
        </tbody></table></div>` : '<p style="font-size:13px; color:var(--mn-muted);">No lab requests yet.</p>'}
      </div>
    `;

    $('pat-lab-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const testObj = services.find((s) => s.labServiceId === $('pl-test').value) || services[0];
      const labBookingId = makeRecordId('MN-LB');
      const now = new Date().toISOString();
      await setDoc(doc(db, 'labBookings', labBookingId), {
        labBookingId,
        patientId: patient.patientId,
        patientUid: auth.currentUser?.uid || patient.authUid || '',
        patientName: patient.fullName,
        labServiceId: testObj.labServiceId,
        testName: testObj.name,
        category: testObj.category || 'Pathology',
        price: Number(testObj.price || 0),
        scheduledDate: $('pl-date').value,
        homeSampleCollection: $('pl-home').checked,
        collectionAddress: $('pl-home').checked ? $('pl-addr').value.trim() : 'Hospital Diagnostic Center',
        notes: $('pl-notes').value.trim(),
        status: 'Requested',
        requestedByRole: 'patient',
        requestedByName: patient.fullName,
        createdAt: now,
        updatedAt: now,
      });
      showToast('Lab test request submitted.', 'success');
      await loadPatientData();
      renderView();
    });
    return;
  }

  if (activeTab === 'profile') {
    const s = computePatientSummary();
    const pendingInvoices = state.invoices.filter((i) => !['Paid', 'Refunded'].includes(i.status));

    root.innerHTML = `
      <div class="card" style="margin-bottom:18px;">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; border-bottom:1px solid var(--mn-border); padding-bottom:12px; margin-bottom:14px;">
          <div>
            <h3 style="font-size:18px;">${esc(patient.fullName)}</h3>
            <p style="font-size:12px; color:var(--mn-muted);">
              Patient ID: <strong>${esc(patient.patientId)}</strong> | Mobile: <strong>${esc(patient.mobile)}</strong> | Email: <strong>${esc(patient.authEmail || auth.currentUser?.email || '')}</strong>
            </p>
            <p style="font-size:12px; color:var(--mn-muted); margin-top:3px;">
              Blood Group: <strong>${esc(patient.bloodGroup || 'Not set')}</strong> | Gender: <strong>${esc(patient.gender || 'Not set')}</strong> | Emergency Contact: <strong>${esc(patient.emergencyContact || 'Not set')}</strong>
            </p>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" id="prof-go-book" class="btn btn-primary btn-sm">Book Appointment</button>
            <button type="button" id="prof-go-lab" class="btn btn-secondary btn-sm">Lab &amp; Reports</button>
          </div>
        </div>
        <div class="grid-4">
          <div class="card">
            <p class="label">Total Bookings</p>
            <p style="font-size:22px; font-weight:800;">${s.totalBookings}</p>
            <p style="font-size:11px; color:var(--mn-muted);">${s.scheduledApts.length} scheduled | ${s.completedApts.length} completed | ${s.cancelledApts.length} cancelled</p>
          </div>
          <div class="card">
            <p class="label">Lab Tests &amp; Reports</p>
            <p style="font-size:22px; font-weight:800;">${s.totalLabTests}</p>
            <p style="font-size:11px; color:var(--mn-muted);">${s.pendingLab.length} pending | ${s.readyReportsCount} reports ready</p>
          </div>
          <div class="card">
            <p class="label">Payments (${s.paidPercentage}%)</p>
            <p style="font-size:22px; font-weight:800;">${s.paymentsMadeCount} Paid</p>
            <p style="font-size:11px; color:var(--mn-muted);">Rs. ${s.totalPaidAmount} paid | ${s.cancelledPaymentsCount} cancelled</p>
          </div>
          <div class="card">
            <p class="label">Prescriptions &amp; Requests</p>
            <p style="font-size:22px; font-weight:800;">${state.prescriptions.length}</p>
            <p style="font-size:11px; color:var(--mn-muted);">${s.openComplaints.length} pending complaint(s) | ${s.unreadNotifs.length} alert(s)</p>
          </div>
        </div>
      </div>

      ${renderPaymentSummaryCard(s)}

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); gap:16px; margin-bottom:18px;">
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <h4 style="font-size:15px;">Appointments &amp; Schedule (${s.totalBookings})</h4>
            <button type="button" id="prof-go-apts" class="btn btn-secondary btn-sm">Open All</button>
          </div>
          ${state.appointments.length ? state.appointments.map((a) => `
            <div style="border:1px solid var(--mn-border); border-radius:6px; padding:10px; margin-bottom:8px; font-size:12px;">
              <div style="display:flex; justify-content:space-between; gap:8px;">
                <strong>${esc(a.doctorName)}</strong>
                <span class="badge ${a.status === 'Confirmed' || a.status === 'Completed' ? 'badge-success' : a.status === 'Cancelled' ? 'badge-danger' : 'badge-warn'}">${esc(a.status)}</span>
              </div>
              <p style="color:var(--mn-muted); margin-top:4px;">${esc(a.departmentName)} | Date: <strong>${esc(a.date || a.appointmentDate || '')}</strong> | Time: <strong>${esc(a.slotLabel || a.slotTime || '')}</strong></p>
              <p style="color:var(--mn-muted);">Payment: <strong>${esc(a.paymentStatus || (Number(a.totalPaid || 0) >= Number(a.consultationFee || 0) ? 'Succeeded / Full Paid' : 'Pending'))}</strong> (Rs. ${Number(a.totalPaid || 0)} / Rs. ${Number(a.consultationFee || 0)})</p>
            </div>
          `).join('') : '<p style="font-size:13px; color:var(--mn-muted);">Appointments Scheduled: <strong>0</strong> (no bookings made yet).</p>'}
        </div>

        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <h4 style="font-size:15px;">Lab Tests (${s.totalLabTests}), Reports (${s.readyReportsCount}) &amp; Payment Log (${state.payments.length})</h4>
          </div>
          ${state.labReports.map((r) => `
            <div style="border:1px solid var(--mn-border); border-radius:6px; padding:10px; margin-bottom:8px; font-size:12px;">
              <div style="display:flex; justify-content:space-between;">
                <strong>Lab Report: ${esc(r.testName || r.title)}</strong>
                <span class="badge badge-success">${esc(r.status || 'Success / Ready')}</span>
              </div>
              <p style="color:var(--mn-muted); margin-top:4px;">${esc(r.summary || r.findings || 'Verified by MediNest Lab')}</p>
              ${r.reportUrl && /^https?:\/\//i.test(r.reportUrl) ? `<a href="${esc(r.reportUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--mn-primary); font-weight:600;">Download / View Report</a>` : ''}
            </div>
          `).join('')}
          ${s.pendingLab.map((b) => `
            <div style="border:1px solid var(--mn-border); border-radius:6px; padding:10px; margin-bottom:8px; font-size:12px;">
              <div style="display:flex; justify-content:space-between;">
                <strong>Lab Test: ${esc(b.testName)}</strong>
                <span class="badge badge-warn">${esc(b.status)}</span>
              </div>
              <p style="color:var(--mn-muted); margin-top:4px;">Scheduled Date: ${esc(b.scheduledDate)} | ${b.homeSampleCollection ? 'Home Sample Collection' : 'Hospital Lab'}</p>
            </div>
          `).join('')}
          ${state.payments.map((p) => `
            <div style="border:1px solid var(--mn-border); border-radius:6px; padding:10px; margin-bottom:8px; font-size:12px;">
              <div style="display:flex; justify-content:space-between;">
                <strong>Payment ${esc(p.paymentId)}</strong>
                <span class="badge ${['Verified', 'Paid', 'Succeeded', 'Completed'].includes(p.status) ? 'badge-success' : ['Cancelled', 'Failed', 'Rejected', 'Refunded'].includes(p.status) ? 'badge-danger' : 'badge-warn'}">${esc(p.status)}</span>
              </div>
              <p style="color:var(--mn-muted); margin-top:4px;">Amount: Rs. ${Number(p.amount || 0)} | Method: ${esc(p.method || 'UPI')} | Apt: ${esc(p.appointmentId || 'N/A')}</p>
            </div>
          `).join('')}
          ${pendingInvoices.map((inv) => `
            <div style="border:1px solid var(--mn-border); border-radius:6px; padding:10px; margin-bottom:8px; font-size:12px;">
              <div style="display:flex; justify-content:space-between;">
                <strong>Pending Invoice (${esc(inv.invoiceId || inv.invoiceNumber || '')})</strong>
                <span class="badge badge-warn">${esc(inv.status)}</span>
              </div>
              <p style="color:var(--mn-muted); margin-top:4px;">Due: Rs. ${Number(inv.amountDue ?? ((inv.totalAmount || inv.consultationFee || 0) - (inv.amountPaid || inv.totalPaid || 0)))}</p>
            </div>
          `).join('')}
          ${s.openComplaints.map((c) => `
            <div style="border:1px solid var(--mn-border); border-radius:6px; padding:10px; margin-bottom:8px; font-size:12px;">
              <div style="display:flex; justify-content:space-between;">
                <strong>Pending Request: ${esc(c.category)}</strong>
                <span class="badge badge-warn">${esc(c.status)}</span>
              </div>
              <p style="color:var(--mn-muted); margin-top:4px;">${esc(c.description)}</p>
            </div>
          `).join('')}
          ${!state.labReports.length && !s.pendingLab.length && !state.payments.length && !pendingInvoices.length && !s.openComplaints.length ? '<p style="font-size:13px; color:var(--mn-muted);">Lab Tests: <strong>0</strong> | Lab Reports: <strong>0</strong> | Payments: <strong>0</strong> | Pending Requests: <strong>0</strong>.</p>' : ''}
        </div>
      </div>

      <form id="pat-prof-form" class="card" style="max-width:600px; display:flex; flex-direction:column; gap:10px;">
        <h3 style="font-size:17px;">Edit Personal Profile (${esc(patient.patientId)})</h3>
        <label style="font-size:12px; font-weight:600;">Full Name</label>
        <input type="text" id="pp-name" class="input" value="${esc(patient.fullName)}" required />
        <label style="font-size:12px; font-weight:600;">Mobile Number</label>
        <input type="tel" id="pp-mobile" class="input" value="${esc(patient.mobile)}" required />
        <label style="font-size:12px; font-weight:600;">Residential Address</label>
        <input type="text" id="pp-addr" class="input" value="${esc(patient.address)}" required />
        <button type="submit" class="btn btn-primary btn-sm">Update Profile</button>
      </form>
    `;
    $('prof-go-book')?.addEventListener('click', () => { activeTab = 'book'; renderNav(); renderView(); });
    $('prof-go-lab')?.addEventListener('click', () => { activeTab = 'lab'; renderNav(); renderView(); });
    $('prof-go-apts')?.addEventListener('click', () => { activeTab = 'appointments'; renderNav(); renderView(); });
    $('pat-prof-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fullName = $('pp-name').value.trim();
      const mobile = $('pp-mobile').value.trim();
      const address = $('pp-addr').value.trim();
      await updateDoc(doc(db, 'patients', patient.patientId), {
        fullName, mobile, address, updatedAt: new Date().toISOString(),
      });
      patient = { ...patient, fullName, mobile, address };
      $('pat-name-lbl').textContent = fullName;
      showToast('Profile updated. Past appointments keep original snapshot.', 'success');
      renderView();
    });
    return;
  }

  if (activeTab === 'notifications') {
    root.innerHTML = `
      <div class="card">
        <h3 style="font-size:17px; margin-bottom:12px;">My Notifications (${state.notifications.length})</h3>
        ${state.notifications.length ? state.notifications.map((n) => `
          <div style="border:1px solid var(--mn-border); border-radius:6px; padding:10px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center; gap:10px;">
            <div>
              <strong style="font-size:13px;">${esc(n.title)}</strong>
              <p style="font-size:12px; color:var(--mn-muted);">${esc(n.message)}</p>
              <span style="font-size:11px; color:var(--mn-muted);">${esc((n.createdAt || '').slice(0, 16).replace('T', ' '))}</span>
            </div>
            ${n.read ? '<span class="badge badge-success">Read</span>' : `<button type="button" class="btn btn-secondary btn-sm mark-notif-read" data-nid="${esc(n.notificationId)}">Mark Read</button>`}
          </div>
        `).join('') : '<p style="font-size:13px; color:var(--mn-muted);">No notifications yet. Appointment confirmations, report releases, and admin updates appear here.</p>'}
      </div>
    `;
    root.querySelectorAll('.mark-notif-read').forEach((b) =>
      b.addEventListener('click', async () => {
        await updateDoc(doc(db, 'notifications', b.dataset.nid), { read: true });
        await loadPatientData();
        renderView();
      })
    );
    return;
  }

  if (activeTab === 'settings') {
    root.innerHTML = `
      <div class="card" style="max-width:500px; display:flex; flex-direction:column; gap:14px;">
        <h3 style="font-size:17px;">Language &amp; Accessibility</h3>
        <select id="ps-lang" class="input">
          <option value="en">English</option>
          <option value="bn">Bengali (বাংলা)</option>
          <option value="hi">Hindi (हिन्दी)</option>
        </select>
        <button type="button" id="ps-large" class="btn btn-secondary btn-sm">Toggle Large Text Mode</button>
        <button type="button" id="ps-contrast" class="btn btn-secondary btn-sm">Toggle High Contrast Mode</button>
      </div>
    `;
    $('ps-lang').value = getLang();
    $('ps-lang').addEventListener('change', (e) => setLang(e.target.value));
    $('ps-large').addEventListener('click', toggleLargeText);
    $('ps-contrast').addEventListener('click', toggleHighContrast);
    return;
  }

  root.innerHTML = `
    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(290px, 1fr)); gap:16px;">
      <form id="pat-cmp-form" class="card" style="display:flex; flex-direction:column; gap:10px;">
        <h3 style="font-size:17px;">Submit Feedback / Request / Complaint</h3>
        <select id="pc-cat" class="input">
          <option value="General Service Issue">General Service Issue</option>
          <option value="Waiting Time">Waiting Time</option>
          <option value="Doctor Availability">Doctor Availability</option>
          <option value="Billing Issues">Billing Issues</option>
          <option value="Laboratory Services">Laboratory Services</option>
          <option value="Staff Behaviour">Staff Behaviour</option>
        </select>
        <textarea id="pc-desc" class="input" rows="4" placeholder="Describe your feedback, complaint, or assistance request..." required></textarea>
        <button type="submit" class="btn btn-primary btn-sm">Submit Request</button>
      </form>
      <div class="card">
        <h3 style="font-size:17px; margin-bottom:10px;">My Submitted Requests (${state.complaints.length})</h3>
        ${state.complaints.length ? state.complaints.map((c) => `
          <div style="border:1px solid var(--mn-border); border-radius:6px; padding:10px; margin-bottom:8px; font-size:12px;">
            <div style="display:flex; justify-content:space-between;">
              <strong>${esc(c.category)}</strong>
              <span class="badge ${c.status === 'Resolved' || c.status === 'Closed' ? 'badge-success' : 'badge-warn'}">${esc(c.status)}</span>
            </div>
            <p style="margin-top:4px; color:var(--mn-muted);">${esc(c.description)}</p>
            ${c.resolutionNotes ? `<p style="margin-top:4px;"><strong>Admin Response:</strong> ${esc(c.resolutionNotes)}</p>` : ''}
          </div>
        `).join('') : '<p style="font-size:13px; color:var(--mn-muted);">No requests or complaints submitted yet.</p>'}
      </div>
    </div>
  `;
  $('pat-cmp-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const complaintId = makeRecordId('MN-CMP');
    const now = new Date().toISOString();
    await setDoc(doc(db, 'complaints', complaintId), {
      complaintId,
      patientId: patient.patientId,
      patientUid: auth.currentUser?.uid || patient.authUid || '',
      patientName: patient.fullName,
      category: $('pc-cat').value,
      description: $('pc-desc').value.trim(),
      status: 'Submitted',
      createdAt: now,
      updatedAt: now,
    });
    showToast('Request submitted to Hospital Administration.', 'success');
    await loadPatientData();
    renderView();
  });
}

$('pat-logout-btn').addEventListener('click', () => signOut(auth));
$('pat-menu-btn').addEventListener('click', () => $('pat-sidebar').classList.toggle('open'));

onAuthStateChanged(auth, async (fbUser) => {
  if (!fbUser) {
    window.location.href = '../login.html';
    return;
  }
  const res = await hydrateUserAndProfile(fbUser);
  if (res.needsOnboarding) {
    window.location.href = '../login.html';
    return;
  }
  if (res.userRecord?.role !== 'patient' || !res.profile) {
    $('pat-loading').textContent = `Signed in as ${res.userRecord?.role}. Use the /${res.userRecord?.role} portal.`;
    return;
  }
  patient = res.profile;
  $('pat-id-badge').textContent = patient.patientId;
  $('pat-name-lbl').textContent = patient.fullName;
  $('pat-loading').classList.add('hidden');
  $('pat-app').classList.remove('hidden');
  await loadPatientData();
  renderNav();
  renderView();
});
