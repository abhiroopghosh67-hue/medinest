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
  writeAudit,
} from '../../js/firebase-init.js';
import { esc, parseImgbbInput } from '../../js/imgbb-parser.js';

const $ = (id) => document.getElementById(id);

const LAB_STATUSES = [
  'Requested',
  'Scheduled',
  'Sample Collected',
  'Processing',
  'Verification Pending',
  'Completed',
  'Cancelled',
];

let staffRecord = null;
let statusFilter = 'All';
let selectedBookingId = '';
let state = { bookings: [], reports: [], patients: [] };

$('stf-login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('stf-login-err').classList.add('hidden');
  try {
    await signInWithEmailAndPassword(auth, $('stf-email').value.trim(), $('stf-pass').value);
  } catch (err) {
    $('stf-login-err').textContent = err.message || 'Login failed.';
    $('stf-login-err').classList.remove('hidden');
  }
});

$('stf-logout-btn').addEventListener('click', () => signOut(auth));

async function loadLabData() {
  const [bS, rS, pS] = await Promise.all([
    getDocs(collection(db, 'labBookings')),
    getDocs(collection(db, 'labReports')),
    getDocs(collection(db, 'patients')).catch(() => ({ docs: [] })),
  ]);
  state.bookings = bS.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  state.reports = rS.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  state.patients = pS.docs.map((d) => d.data());
}

function renderLabPortal() {
  const pendingCount = state.bookings.filter((b) => !['Completed', 'Cancelled'].includes(b.status)).length;
  const completedCount = state.bookings.filter((b) => b.status === 'Completed').length;
  const homeCount = state.bookings.filter((b) => b.homeSampleCollection && b.status !== 'Completed').length;

  const filtered = statusFilter === 'All'
    ? state.bookings
    : state.bookings.filter((b) => b.status === statusFilter);

  const selectedBooking = state.bookings.find((b) => b.labBookingId === selectedBookingId) || null;

  $('stf-content').innerHTML = `
    <div class="grid-4" style="margin-bottom:18px;">
      <div class="card"><p class="label">Total Lab Requests</p><p style="font-size:22px; font-weight:800;">${state.bookings.length}</p></div>
      <div class="card"><p class="label">Pending / In Queue</p><p style="font-size:22px; font-weight:800;">${pendingCount}</p></div>
      <div class="card"><p class="label">Home Sample Pending</p><p style="font-size:22px; font-weight:800;">${homeCount}</p></div>
      <div class="card"><p class="label">Published Reports</p><p style="font-size:22px; font-weight:800;">${state.reports.length}</p><p style="font-size:11px; color:var(--mn-muted);">${completedCount} completed tests</p></div>
    </div>

    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:16px; margin-bottom:20px;">
      <form id="lab-report-form" class="card" style="display:flex; flex-direction:column; gap:10px;">
        <h3 style="font-size:17px;">Upload &amp; Verify Diagnostic Report</h3>
        <p style="font-size:12px; color:var(--mn-muted);">Uploading a report marks the linked test Completed and publishes it directly to the Patient Profile &amp; Doctor Panel.</p>
        <label style="font-size:12px; font-weight:600;">Select Lab Request (Optional)</label>
        <select id="lr-booking" class="input">
          <option value="">-- Direct Patient Report --</option>
          ${state.bookings.filter((b) => b.status !== 'Cancelled').map((b) => `
            <option value="${esc(b.labBookingId)}" ${selectedBookingId === b.labBookingId ? 'selected' : ''}>
              ${esc(b.labBookingId)} | ${esc(b.patientName)} (${esc(b.patientId)}) - ${esc(b.testName)} [${esc(b.status)}]
            </option>
          `).join('')}
        </select>
        <label style="font-size:12px; font-weight:600;">Patient ID</label>
        <input type="text" id="lr-pid" class="input" placeholder="Patient ID (e.g. MN-PAT-...)" value="${esc(selectedBooking?.patientId || '')}" required />
        <label style="font-size:12px; font-weight:600;">Test / Report Name</label>
        <input type="text" id="lr-title" class="input" placeholder="e.g. Complete Blood Count (CBC)" value="${esc(selectedBooking?.testName || '')}" required />
        <label style="font-size:12px; font-weight:600;">Clinical Findings &amp; Observations</label>
        <textarea id="lr-summary" class="input" rows="3" placeholder="Hemoglobin, WBC count, impression, reference values..." required></textarea>
        <label style="font-size:12px; font-weight:600;">Report File URL / IMGBB HTML / BBCode</label>
        <input type="text" id="lr-url" class="input" placeholder="https://... or IMGBB [img]...[/img] / &lt;img src=...&gt;" />
        <label style="font-size:12px; font-weight:600;">Verification Status</label>
        <select id="lr-status" class="input">
          <option value="Completed">Verified &amp; Completed</option>
          <option value="Verification Pending">Verification Pending</option>
        </select>
        <button type="submit" class="btn btn-primary btn-sm">Save &amp; Publish Report</button>
      </form>

      <div class="card">
        <h3 style="font-size:17px; margin-bottom:10px;">Recently Published Reports (${state.reports.length})</h3>
        ${state.reports.length ? state.reports.slice(0, 12).map((r) => `
          <div style="border:1px solid var(--mn-border); border-radius:6px; padding:10px; margin-bottom:8px; font-size:12px;">
            <div style="display:flex; justify-content:space-between; gap:8px;">
              <strong>${esc(r.testName || r.title)}</strong>
              <span class="badge ${r.status === 'Completed' ? 'badge-success' : 'badge-warn'}">${esc(r.status)}</span>
            </div>
            <p style="color:var(--mn-muted); margin-top:3px;">Patient: <strong>${esc(r.patientName || r.patientId)}</strong> (${esc(r.patientId)}) | Report: ${esc(r.reportId)}</p>
            <p style="margin-top:4px;">${esc(r.summary || r.findings || '')}</p>
            ${r.reportUrl && /^https:\/\//i.test(r.reportUrl) ? `<a href="${esc(r.reportUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--mn-primary); font-weight:600;">Open Uploaded Report</a>` : ''}
          </div>
        `).join('') : '<p style="font-size:13px; color:var(--mn-muted);">No diagnostic reports uploaded yet.</p>'}
      </div>
    </div>

    <div class="card">
      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; margin-bottom:12px;">
        <h3 style="font-size:17px;">Diagnostic Test Queue (${filtered.length})</h3>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          ${['All', ...LAB_STATUSES].map((st) => `
            <button type="button" class="btn ${statusFilter === st ? 'btn-primary' : 'btn-secondary'} btn-sm lab-filter-btn" data-st="${esc(st)}">${esc(st)}</button>
          `).join('')}
        </div>
      </div>
      ${filtered.length ? `
        <div class="table-wrap">
          <table class="mn-table">
            <thead>
              <tr>
                <th>Request ID</th>
                <th>Patient</th>
                <th>Test &amp; Date</th>
                <th>Source / Collection</th>
                <th>Status Control</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((b) => `
                <tr>
                  <td><code>${esc(b.labBookingId)}</code></td>
                  <td><strong>${esc(b.patientName)}</strong><br/><span style="font-size:11px; color:var(--mn-muted);">${esc(b.patientId)}</span></td>
                  <td><strong>${esc(b.testName)}</strong><br/><span style="font-size:11px; color:var(--mn-muted);">${esc(b.scheduledDate)} | ${Number(b.price || 0)} INR</span></td>
                  <td>${b.homeSampleCollection ? 'Home Sample' : 'Hospital Lab'}<br/><span style="font-size:11px; color:var(--mn-muted);">By: ${esc(b.requestedByName || b.requestedByRole || 'Patient')}</span></td>
                  <td>
                    <select class="input lab-status-sel" data-id="${esc(b.labBookingId)}" style="min-width:160px;">
                      ${LAB_STATUSES.map((s) => `<option value="${esc(s)}" ${b.status === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
                    </select>
                  </td>
                  <td style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-primary btn-sm lab-save-status" data-id="${esc(b.labBookingId)}">Save</button>
                    <button type="button" class="btn btn-secondary btn-sm lab-pick-report" data-id="${esc(b.labBookingId)}">Upload Report</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : '<p style="font-size:13px; color:var(--mn-muted);">No lab requests match this filter.</p>'}
    </div>
  `;

  $('stf-content').querySelectorAll('.lab-filter-btn').forEach((btn) =>
    btn.addEventListener('click', () => {
      statusFilter = btn.dataset.st;
      renderLabPortal();
    })
  );

  $('lr-booking').addEventListener('change', (e) => {
    selectedBookingId = e.target.value;
    const match = state.bookings.find((b) => b.labBookingId === selectedBookingId);
    if (match) {
      $('lr-pid').value = match.patientId || '';
      $('lr-title').value = match.testName || '';
    }
  });

  $('stf-content').querySelectorAll('.lab-pick-report').forEach((btn) =>
    btn.addEventListener('click', () => {
      selectedBookingId = btn.dataset.id;
      const match = state.bookings.find((b) => b.labBookingId === selectedBookingId);
      $('lr-booking').value = selectedBookingId;
      if (match) {
        $('lr-pid').value = match.patientId || '';
        $('lr-title').value = match.testName || '';
      }
      $('lr-summary').focus();
    })
  );

  $('stf-content').querySelectorAll('.lab-save-status').forEach((btn) =>
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const sel = $('stf-content').querySelector(`.lab-status-sel[data-id="${CSS.escape(id)}"]`);
      const nextStatus = sel?.value;
      const booking = state.bookings.find((b) => b.labBookingId === id);
      if (!booking || !nextStatus) return;

      await updateDoc(doc(db, 'labBookings', id), {
        status: nextStatus,
        updatedAt: new Date().toISOString(),
        updatedByUid: auth.currentUser?.uid || '',
      });
      if (booking.patientUid) {
        const nid = makeRecordId('MN-NTF');
        await setDoc(doc(db, 'notifications', nid), {
          notificationId: nid,
          userUid: booking.patientUid,
          title: `Lab Test Update: ${booking.testName}`,
          message: `Status updated to ${nextStatus} for request ${id}.`,
          category: 'lab',
          read: false,
          createdAt: new Date().toISOString(),
        });
      }
      await writeAudit(auth.currentUser?.uid || '', staffRecord?.role || 'lab', 'LAB_STATUS_UPDATED', 'labBookings', id, { status: nextStatus });
      showToast(`Lab request ${id} updated to ${nextStatus}.`, 'success');
      await loadLabData();
      renderLabPortal();
    })
  );

  $('lab-report-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const bookingId = $('lr-booking').value.trim();
    const patientId = $('lr-pid').value.trim();
    const testName = $('lr-title').value.trim();
    const summary = $('lr-summary').value.trim();
    const status = $('lr-status').value;
    const rawUrl = $('lr-url').value.trim();

    let reportUrl = '';
    if (rawUrl) {
      const parsed = parseImgbbInput(rawUrl);
      if (!parsed.valid) {
        showToast(parsed.error, 'error');
        return;
      }
      reportUrl = parsed.imageUrl;
    }

    const linkedBooking = state.bookings.find((b) => b.labBookingId === bookingId);
    const linkedPatient = state.patients.find((p) => p.patientId === patientId);
    const patientUid = linkedBooking?.patientUid || linkedPatient?.authUid || '';
    const patientName = linkedBooking?.patientName || linkedPatient?.fullName || patientId;

    const reportId = makeRecordId('MN-REP');
    const now = new Date().toISOString();
    await setDoc(doc(db, 'labReports', reportId), {
      reportId,
      labBookingId: bookingId || null,
      patientId,
      patientUid,
      patientName,
      testName,
      title: testName,
      summary,
      findings: summary,
      reportUrl,
      status,
      verifiedByUid: auth.currentUser?.uid || '',
      verifiedByName: staffRecord?.fullName || staffRecord?.email || 'MediNest Lab',
      createdAt: now,
      updatedAt: now,
    });

    if (bookingId) {
      await updateDoc(doc(db, 'labBookings', bookingId), {
        status: status === 'Completed' ? 'Completed' : 'Verification Pending',
        reportId,
        updatedAt: now,
      });
    }

    if (patientUid) {
      const nid = makeRecordId('MN-NTF');
      await setDoc(doc(db, 'notifications', nid), {
        notificationId: nid,
        userUid: patientUid,
        title: `Lab Report Published: ${testName}`,
        message: `Your diagnostic report (${reportId}) is now available in your Patient Profile and Lab Reports tab.`,
        category: 'lab_report',
        read: false,
        createdAt: now,
      });
    }

    await writeAudit(auth.currentUser?.uid || '', staffRecord?.role || 'lab', 'LAB_REPORT_PUBLISHED', 'labReports', reportId, { patientId, bookingId, status });
    selectedBookingId = '';
    showToast(`Lab report ${reportId} published successfully.`, 'success');
    await loadLabData();
    renderLabPortal();
  });
}

onAuthStateChanged(auth, async (fbUser) => {
  if (!fbUser) {
    $('stf-login-screen').classList.remove('hidden');
    $('stf-app').classList.add('hidden');
    return;
  }
  const res = await hydrateUserAndProfile(fbUser);
  if (!['lab', 'admin'].includes(res.userRecord?.role)) {
    $('stf-login-err').textContent = 'Access denied. Authorized lab account required.';
    $('stf-login-err').classList.remove('hidden');
    await signOut(auth);
    return;
  }
  staffRecord = res.userRecord;
  $('stf-login-screen').classList.add('hidden');
  $('stf-app').classList.remove('hidden');
  await loadLabData();
  renderLabPortal();
});
