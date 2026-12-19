import {
  auth,
  db,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  hydrateUserAndProfile,
  provisionStaffFirebaseAuth,
  writeAudit,
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  makeRecordId,
  showToast,
} from '../../js/firebase-init.js';
import { STARTER_DEPARTMENTS, STARTER_DOCTORS, STARTER_LAB_TESTS, doctorSlug } from '../../js/catalog-data.js';
import { calculatePatientsPerHour } from '../../js/slot-engine.js';
import { esc, parseImgbbInput } from '../../js/imgbb-parser.js';
import { exportToExcel } from '../../js/pdf-utils.js';

const ALL_PERMS = [
  'patients', 'doctors', 'receptionists', 'departments', 'services',
  'appointments', 'payments', 'schedules', 'reports', 'auditLogs',
  'backups', 'website', 'settings',
];

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', perm: null },
  { id: 'doctors', label: 'Doctor Management', perm: 'doctors' },
  { id: 'receptionists', label: 'Receptionist & Staff', perm: 'receptionists' },
  { id: 'admins', label: 'Admin Access Rights', perm: 'admins' },
  { id: 'departments', label: 'Departments (24)', perm: 'departments' },
  { id: 'patients', label: 'Patients', perm: 'patients' },
  { id: 'appointments', label: 'Appointments', perm: 'appointments' },
  { id: 'payments', label: 'Payment Verification', perm: 'payments' },
  { id: 'leaves', label: 'Doctor Leave Requests', perm: 'schedules' },
  { id: 'media', label: 'IMGBB Media Manager', perm: null },
  { id: 'reports', label: 'Reports & Excel', perm: 'reports' },
  { id: 'audit', label: 'Audit Logs', perm: 'auditLogs' },
  { id: 'backups', label: 'Backup & Export', perm: 'backups' },
  { id: 'settings', label: 'Hospital & Website Settings', perm: 'settings' },
];

const $ = (id) => document.getElementById(id);
let currentUserRecord = null;
let activeTab = 'dashboard';
let state = {
  patients: [], doctors: [], receptionists: [], admins: [], staff: [],
  departments: [], appointments: [], payments: [], leaves: [], media: [], auditLogs: [],
  hospitalSettings: {}, websiteSettings: {},
};

const hasPerm = (perm) => {
  if (!currentUserRecord || currentUserRecord.role !== 'admin') return false;
  if (currentUserRecord.isMainAdmin) return true;
  if (!perm) return true;
  return Array.isArray(currentUserRecord.permissions) && currentUserRecord.permissions.includes(perm);
};

async function loadAdminData() {
  const [pS, dS, rS, aS, stS, depS, aptS, payS, lvS, medS, audS] = await Promise.all([
    getDocs(collection(db, 'patients')),
    getDocs(collection(db, 'doctors')),
    getDocs(collection(db, 'receptionists')),
    getDocs(collection(db, 'admins')),
    getDocs(collection(db, 'staff')),
    getDocs(collection(db, 'departments')),
    getDocs(collection(db, 'appointments')),
    getDocs(collection(db, 'payments')),
    getDocs(collection(db, 'leaveRequests')),
    getDocs(collection(db, 'mediaAssets')),
    getDocs(collection(db, 'auditLogs')),
  ]);

  state.patients = pS.docs.map((x) => x.data());
  state.doctors = dS.docs.map((x) => x.data());
  state.receptionists = rS.docs.map((x) => x.data());
  state.admins = aS.docs.map((x) => x.data());
  state.staff = stS.docs.map((x) => x.data());
  state.departments = depS.docs.map((x) => x.data());
  state.appointments = aptS.docs.map((x) => x.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  state.payments = payS.docs.map((x) => x.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  state.leaves = lvS.docs.map((x) => x.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  state.media = medS.docs.map((x) => x.data()).filter((m) => m.recordStatus !== 'deleted');
  state.auditLogs = audS.docs.map((x) => x.data()).sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || '')).slice(0, 100);
}

function renderNav() {
  const nav = $('adm-nav');
  const visible = NAV_ITEMS.filter((n) => (n.perm === 'admins' ? currentUserRecord?.isMainAdmin : hasPerm(n.perm)));
  nav.innerHTML = visible
    .map(
      (n) =>
        `<button type="button" data-tab="${n.id}" class="${activeTab === n.id ? 'active' : ''}">${esc(n.label)}</button>`
    )
    .join('');

  nav.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.getAttribute('data-tab');
      $('adm-page-title').textContent = btn.textContent;
      $('adm-sidebar').classList.remove('open');
      renderNav();
      renderView();
    });
  });
}

async function syncStarterCatalog() {
  const now = new Date().toISOString();
  for (const dep of STARTER_DEPARTMENTS) {
    await setDoc(doc(db, 'departments', dep.departmentId), { ...dep, branchId: 'main-branch', createdAt: now, updatedAt: now });
  }
  for (const d of STARTER_DOCTORS) {
    await setDoc(doc(db, 'doctors', d.doctorId), { ...d, uid: '', branchId: 'main-branch', createdAt: now, updatedAt: now });
  }
  for (const l of STARTER_LAB_TESTS) {
    await setDoc(doc(db, 'labServices', l.labServiceId), { ...l, branchId: 'main-branch', createdAt: now });
  }
  showToast('Synced 24 Departments, 10 Doctors (Dr. Arbind, Dr. Abhirup, Dr. Kanika Ghosh, etc.), and 12 Lab Tests.', 'success');
  await loadAdminData();
  renderView();
}

function animateCountUp(el, targetValue, prefix = '') {
  if (!el) return;
  const target = Number(targetValue || 0);
  const start = performance.now();
  const duration = 650;
  const step = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    const val = Math.round(target * eased);
    el.textContent = `${prefix}${val.toLocaleString('en-IN')}`;
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function renderView() {
  const root = $('adm-content');
  if (activeTab === 'dashboard') {
    const rev = state.payments.filter((p) => p.status === 'Approved').reduce((s, p) => s + Number(p.amount || 0), 0);
    const pendingPay = state.payments.filter((p) => p.status === 'Pending Verification').length;
    root.innerHTML = `
      <div class="card" style="background:var(--mn-mint); border-color:var(--mn-mint-strong); display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; margin-bottom:18px;">
        <div>
          <h3 style="font-size:15px;">Initialize 24 Departments &amp; 10 Specialist Doctors</h3>
          <p style="font-size:12px; color:var(--mn-primary-deep);">Populate Cloud Firestore with all 24 hospital departments and 10 doctors (Dr. Arbind Kumar, Dr. Abhirup Ghosh, Dr. Kanika Ghosh, etc.).</p>
        </div>
        <button type="button" id="btn-sync-catalog" class="btn btn-primary btn-sm" data-tip="Saves all 24 departments and 10 doctors to Firestore">Sync 24 Departments &amp; 10 Doctors</button>
      </div>
      <div class="grid-5">
        <div class="card"><p class="label">Patients</p><p class="adm-counter" data-target="${state.patients.length}" style="font-size:26px; font-weight:800; color:var(--mn-primary-deep);">0</p></div>
        <div class="card"><p class="label">Doctors</p><p class="adm-counter" data-target="${state.doctors.length}" style="font-size:26px; font-weight:800; color:var(--mn-primary-deep);">0</p></div>
        <div class="card"><p class="label">Receptionists</p><p class="adm-counter" data-target="${state.receptionists.length}" style="font-size:26px; font-weight:800; color:var(--mn-primary-deep);">0</p></div>
        <div class="card"><p class="label">Pending Payments</p><p class="adm-counter" data-target="${pendingPay}" style="font-size:26px; font-weight:800; color:var(--mn-primary-deep);">0</p></div>
        <div class="card"><p class="label">Verified Revenue</p><p class="adm-counter" data-target="${rev}" data-prefix="Rs. " style="font-size:26px; font-weight:800; color:var(--mn-primary-deep);">Rs. 0</p></div>
      </div>
    `;
    root.querySelectorAll('.adm-counter').forEach((el) => {
      animateCountUp(el, el.getAttribute('data-target'), el.getAttribute('data-prefix') || '');
    });
    $('btn-sync-catalog').addEventListener('click', syncStarterCatalog);
    return;
  }

  if (activeTab === 'doctors') {
    const depts = state.departments.length ? state.departments : STARTER_DEPARTMENTS;
    root.innerHTML = `
      <div class="grid-2">
        <form id="create-doc-form" class="card" style="display:flex; flex-direction:column; gap:10px;">
          <h3 style="font-size:17px;">Create Doctor Account (Auto-adds to Firebase Auth)</h3>
          <input type="text" id="d-name" class="input" placeholder="Doctor Name (e.g. Dr. Arbind Kumar)" required />
          <input type="email" id="d-email" class="input" placeholder="Doctor Login Email" required />
          <input type="password" id="d-pass" class="input" placeholder="Password (min 6 chars)" minlength="6" required />
          <div class="grid-2">
            <input type="text" id="d-qual" class="input" placeholder="Qualification (MBBS, MD)" required />
            <input type="text" id="d-spec" class="input" placeholder="Specialization" required />
          </div>
          <div class="grid-2">
            <select id="d-dept" class="input">${depts.map((d) => `<option value="${esc(d.departmentId)}">${esc(d.name)}</option>`).join('')}</select>
            <input type="number" id="d-fee" class="input" placeholder="Consultation Fee (Rs.)" value="600" required />
          </div>
          <div style="background:var(--mn-mint); padding:10px; border-radius:8px;">
            <label class="label">How many minutes do you need to examine one patient?</label>
            <div style="display:flex; align-items:center; gap:12px;">
              <input type="number" id="d-dur" class="input" style="max-width:110px;" min="5" max="60" value="15" required />
              <span id="d-cap-preview" style="font-size:13px; font-weight:700;">4 patients per hour</span>
            </div>
          </div>
          <div class="grid-2">
            <input type="tel" id="d-mobile" class="input" placeholder="Mobile (+91...)" value="+91 9330186436" required />
            <input type="number" id="d-exp" class="input" placeholder="Experience (Years)" value="8" required />
          </div>
          <input type="text" id="d-photo" class="input" placeholder="Photo URL or IMGBB Embed Code (Optional)" />
          <button type="submit" class="btn btn-primary">Create Doctor in Firebase Auth &amp; Firestore</button>
        </form>

        <div style="display:flex; flex-direction:column; gap:10px;">
          ${state.doctors
            .map(
              (d) => `
              <div class="card" style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
                <div>
                  <p style="font-weight:700;">${esc(d.name)} <span class="badge badge-mint">${esc(d.departmentName)}</span></p>
                  <p style="font-size:12px; color:var(--mn-muted);">${esc(d.email)} | Rs. ${d.consultationFee} | ${d.consultationDurationMinutes}m (${d.patientsPerHour}/hr)</p>
                </div>
                <span class="badge badge-success">${esc(d.status)}</span>
              </div>`
            )
            .join('') || '<div class="card">No doctors saved in Firestore yet. Click Sync or create one.</div>'}
        </div>
      </div>
    `;
    $('d-dur').addEventListener('input', (e) => {
      $('d-cap-preview').textContent = `${calculatePatientsPerHour(e.target.value)} patients per hour`;
    });
    $('create-doc-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const email = $('d-email').value.trim();
        const pass = $('d-pass').value;
        const name = $('d-name').value.trim();
        const deptId = $('d-dept').value;
        const deptObj = depts.find((x) => x.departmentId === deptId);
        let photoUrl = '';
        if ($('d-photo').value.trim()) {
          const parsed = parseImgbbInput($('d-photo').value);
          if (!parsed.valid) throw new Error(parsed.error);
          photoUrl = parsed.imageUrl;
        }
        const uid = await provisionStaffFirebaseAuth(email, pass);
        const doctorId = makeRecordId('DOC');
        const dur = Number($('d-dur').value);
        const now = new Date().toISOString();
        const docData = {
          doctorId, uid, slug: doctorSlug(name), name, email,
          qualification: $('d-qual').value.trim(),
          specialization: $('d-spec').value.trim(),
          departmentId: deptId, departmentName: deptObj?.name || 'General Medicine',
          experienceYears: Number($('d-exp').value), consultationFee: Number($('d-fee').value),
          mobile: $('d-mobile').value.trim(), consultationDurationMinutes: dur,
          patientsPerHour: calculatePatientsPerHour(dur),
          availableDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
          sessions: [{ label: 'Morning', start: '10:00', end: '13:00' }, { label: 'Evening', start: '17:00', end: '20:00' }],
          photoUrl, status: 'active', createdAt: now, updatedAt: now,
        };
        await setDoc(doc(db, 'doctors', doctorId), docData);
        await setDoc(doc(db, 'users', uid), { uid, email, role: 'doctor', doctorId, status: 'active', preferredLanguage: 'en', createdAt: now, updatedAt: now });
        await writeAudit(auth.currentUser.uid, 'admin', 'DOCTOR_CREATED', 'doctor', doctorId, { name, email });
        showToast(`Doctor ${name} created in Firebase Authentication.`, 'success');
        await loadAdminData();
        renderView();
      } catch (err) {
        showToast(err.message || 'Failed to create doctor.', 'error');
      }
    });
    return;
  }

  if (activeTab === 'receptionists') {
    root.innerHTML = `
      <div class="grid-2">
        <form id="create-rec-form" class="card" style="display:flex; flex-direction:column; gap:10px;">
          <h3 style="font-size:17px;">Create Receptionist Account (Auto-adds to Firebase Auth)</h3>
          <input type="text" id="r-name" class="input" placeholder="Full Name" required />
          <input type="email" id="r-email" class="input" placeholder="Email ID" required />
          <input type="password" id="r-pass" class="input" placeholder="Password (min 6 chars)" minlength="6" required />
          <input type="tel" id="r-mobile" class="input" placeholder="Mobile Number" value="+91 9330186436" required />
          <button type="submit" class="btn btn-primary">Create Receptionist Account</button>
        </form>
        <div style="display:flex; flex-direction:column; gap:10px;">
          ${state.receptionists
            .map(
              (r) => `<div class="card" style="display:flex; justify-content:space-between;"><div><p style="font-weight:700;">${esc(r.name)}</p><p style="font-size:12px; color:var(--mn-muted);">${esc(r.email)} | ${esc(r.receptionistId)}</p></div><span class="badge badge-success">${esc(r.status)}</span></div>`
            )
            .join('') || '<div class="card">No receptionists provisioned yet.</div>'}
        </div>
      </div>
    `;
    $('create-rec-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const email = $('r-email').value.trim();
        const uid = await provisionStaffFirebaseAuth(email, $('r-pass').value);
        const receptionistId = makeRecordId('REC');
        const now = new Date().toISOString();
        await setDoc(doc(db, 'receptionists', receptionistId), {
          receptionistId, uid, name: $('r-name').value.trim(), email, mobile: $('r-mobile').value.trim(), status: 'active', createdAt: now,
        });
        await setDoc(doc(db, 'users', uid), { uid, email, role: 'receptionist', receptionistId, status: 'active', preferredLanguage: 'en', createdAt: now, updatedAt: now });
        await writeAudit(auth.currentUser.uid, 'admin', 'RECEPTIONIST_CREATED', 'receptionist', receptionistId, { email });
        showToast('Receptionist account added to Firebase Authentication.', 'success');
        await loadAdminData();
        renderView();
      } catch (err) {
        showToast(err.message || 'Failed to create receptionist.', 'error');
      }
    });
    return;
  }

  if (activeTab === 'admins') {
    root.innerHTML = `
      <div class="grid-2">
        <form id="create-adm-form" class="card" style="display:flex; flex-direction:column; gap:10px;">
          <h3 style="font-size:17px;">Create Restricted Admin &amp; Define Access Rights</h3>
          <input type="text" id="a-name" class="input" placeholder="Admin Name" required />
          <input type="email" id="a-email" class="input" placeholder="Admin Email ID" required />
          <input type="password" id="a-pass" class="input" placeholder="Password (min 6 chars)" minlength="6" required />
          <p class="label" style="margin-top:4px;">Select Permitted Admin Modules:</p>
          <div class="perm-grid">
            ${ALL_PERMS.map((p) => `<label style="display:flex; gap:6px; align-items:center;"><input type="checkbox" class="new-adm-perm" value="${p}" ${['appointments', 'payments'].includes(p) ? 'checked' : ''} /> ${p}</label>`).join('')}
          </div>
          <button type="submit" class="btn btn-primary">Create Restricted Admin</button>
        </form>
        <div style="display:flex; flex-direction:column; gap:10px;">
          ${state.admins
            .map(
              (a) => `
              <div class="card">
                <div style="display:flex; justify-content:space-between;">
                  <strong>${esc(a.name)}</strong>
                  <span class="badge ${a.isMainAdmin ? 'badge-mint' : 'badge-warn'}">${a.isMainAdmin ? 'Main Admin' : 'Restricted Admin'}</span>
                </div>
                <p style="font-size:12px; color:var(--mn-muted); margin-top:4px;">${esc(a.email)}</p>
                ${
                  a.isMainAdmin
                    ? '<p style="font-size:12px; margin-top:6px; color:var(--mn-primary-deep);">Full system permissions enabled.</p>'
                    : `<div class="perm-grid" style="margin-top:8px;">
                        ${ALL_PERMS.map(
                          (p) => `<label style="display:flex; gap:5px; align-items:center;"><input type="checkbox" data-adm-uid="${esc(a.uid)}" data-adm-id="${esc(a.adminId)}" value="${p}" ${(a.permissions || []).includes(p) ? 'checked' : ''} /> ${p}</label>`
                        ).join('')}
                      </div>`
                }
              </div>`
            )
            .join('')}
        </div>
      </div>
    `;
    $('create-adm-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const perms = Array.from(document.querySelectorAll('.new-adm-perm:checked')).map((c) => c.value);
        if (perms.length === 0) throw new Error('Select at least one permission.');
        const email = $('a-email').value.trim();
        const uid = await provisionStaffFirebaseAuth(email, $('a-pass').value);
        const adminId = makeRecordId('ADM');
        const now = new Date().toISOString();
        await setDoc(doc(db, 'admins', adminId), {
          adminId, uid, name: $('a-name').value.trim(), email, isMainAdmin: false, permissions: perms, status: 'active', createdAt: now,
        });
        await setDoc(doc(db, 'users', uid), {
          uid, email, role: 'admin', adminId, isMainAdmin: false, permissions: perms, status: 'active', preferredLanguage: 'en', createdAt: now, updatedAt: now,
        });
        showToast('Restricted Admin created in Firebase Authentication.', 'success');
        await loadAdminData();
        renderView();
      } catch (err) {
        showToast(err.message || 'Failed to create restricted admin.', 'error');
      }
    });
    root.querySelectorAll('input[data-adm-uid]').forEach((chk) => {
      chk.addEventListener('change', async () => {
        const uid = chk.getAttribute('data-adm-uid');
        const adminId = chk.getAttribute('data-adm-id');
        const nextPerms = Array.from(root.querySelectorAll(`input[data-adm-uid="${uid}"]:checked`)).map((x) => x.value);
        await updateDoc(doc(db, 'users', uid), { permissions: nextPerms, updatedAt: new Date().toISOString() });
        await updateDoc(doc(db, 'admins', adminId), { permissions: nextPerms, updatedAt: new Date().toISOString() });
        showToast('Admin access rights updated.', 'success');
      });
    });
    return;
  }

  if (activeTab === 'departments') {
    const depts = state.departments.length ? state.departments : STARTER_DEPARTMENTS;
    root.innerHTML = `<div class="grid-3">${depts
      .map(
        (d) => `<div class="card"><div style="display:flex; justify-content:space-between;"><strong>${esc(d.name)}</strong><span class="badge badge-success">${esc(d.status || 'active')}</span></div><p style="font-size:12px; color:var(--mn-muted); margin-top:6px;">${esc(d.description)}</p><p style="font-size:11px; margin-top:8px;">Head: <strong>${esc(d.departmentHead || '-')}</strong></p></div>`
      )
      .join('')}</div>`;
    return;
  }

  if (activeTab === 'payments') {
    root.innerHTML = state.payments.length
      ? state.payments
          .map(
            (p) => `
            <div class="card" style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; margin-bottom:10px;">
              <div>
                <p style="font-weight:700;">${esc(p.paymentId)} - Rs. ${p.amount} (${esc(p.stage)})</p>
                <p style="font-size:12px; color:var(--mn-muted);">Appointment: ${esc(p.appointmentId)} | UTR: <strong>${esc(p.utrNumber)}</strong></p>
              </div>
              <div style="display:flex; gap:8px; align-items:center;">
                <span class="badge ${p.status === 'Approved' ? 'badge-success' : p.status === 'Rejected' ? 'badge-danger' : 'badge-warn'}">${esc(p.status)}</span>
                ${
                  p.status === 'Pending Verification'
                    ? `<button type="button" data-verify="${esc(p.paymentId)}" data-dec="Approved" class="btn btn-primary btn-sm">Approve</button>
                       <button type="button" data-verify="${esc(p.paymentId)}" data-dec="Rejected" class="btn btn-danger btn-sm">Reject</button>`
                    : ''
                }
              </div>
            </div>`
          )
          .join('')
      : '<div class="card">No payment submissions yet.</div>';

    root.querySelectorAll('[data-verify]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const payId = btn.getAttribute('data-verify');
        const dec = btn.getAttribute('data-dec');
        const payObj = state.payments.find((x) => x.paymentId === payId);
        if (!payObj) return;
        const now = new Date().toISOString();
        await updateDoc(doc(db, 'payments', payId), { status: dec, verifiedBy: auth.currentUser.uid, verifiedAt: now });
        if (dec === 'Approved') {
          const apt = state.appointments.find((a) => a.appointmentId === payObj.appointmentId);
          if (apt) {
            const newTotal = Math.min(Number(apt.consultationFee), Number(apt.totalPaid || 0) + Number(payObj.amount));
            const fullVerified = newTotal >= Number(apt.consultationFee);
            await updateDoc(doc(db, 'appointments', apt.appointmentId), {
              totalPaid: newTotal,
              fullPaymentVerified: fullVerified,
              paymentStatus: fullVerified ? 'Paid (100%)' : 'Partial (50% Verified)',
              status: apt.status === 'Slot Reserved' || apt.status === 'Pending Verification' ? 'Confirmed' : apt.status,
              updatedAt: now,
            });
          }
        }
        showToast(`Payment ${dec}.`, 'success');
        await loadAdminData();
        renderView();
      });
    });
    return;
  }

  if (activeTab === 'media') {
    root.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <h3 style="font-size:17px;">IMGBB HTML Embed / BBCode / HTTPS Image Manager</h3>
        <form id="media-form" style="margin-top:12px; display:flex; flex-direction:column; gap:10px;">
          <div class="grid-2">
            <input type="text" id="m-title" class="input" placeholder="Image Title / Label" required />
            <select id="m-cat" class="input"><option value="general">General</option><option value="doctor">Doctor Photo</option><option value="department">Department</option><option value="banner">Banner</option></select>
          </div>
          <textarea id="m-raw" rows="3" class="input" placeholder='Paste IMGBB HTML (<img src="https://i.ibb.co/...">), BBCode ([img]...[/img]), or HTTPS URL' required></textarea>
          <button type="submit" class="btn btn-primary btn-sm" style="width:fit-content;">Save Image Asset</button>
        </form>
      </div>
      <div class="grid-3">
        ${state.media
          .map(
            (m) => `<div class="card"><img src="${esc(m.imageUrl)}" alt="${esc(m.title)}" style="width:100%; height:140px; object-fit:cover; border-radius:6px;" /><p style="font-weight:700; margin-top:8px;">${esc(m.title)}</p><div style="display:flex; gap:6px; margin-top:8px;"><button type="button" data-toggle-m="${esc(m.assetId)}" class="btn btn-secondary btn-sm">${m.enabled ? 'Disable' : 'Enable'}</button><button type="button" data-del-m="${esc(m.assetId)}" class="btn btn-danger btn-sm">Delete</button></div></div>`
          )
          .join('')}
      </div>
    `;
    $('media-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const parsed = parseImgbbInput($('m-raw').value);
      if (!parsed.valid) return showToast(parsed.error, 'error');
      const assetId = makeRecordId('MED');
      await setDoc(doc(db, 'mediaAssets', assetId), {
        assetId, title: $('m-title').value.trim(), category: $('m-cat').value, imageUrl: parsed.imageUrl, sourceType: parsed.sourceType, enabled: true, recordStatus: 'active', createdAt: new Date().toISOString(),
      });
      showToast('Media asset saved.', 'success');
      await loadAdminData();
      renderView();
    });
    root.querySelectorAll('[data-toggle-m]').forEach((b) =>
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-toggle-m');
        const item = state.media.find((x) => x.assetId === id);
        await updateDoc(doc(db, 'mediaAssets', id), { enabled: !item.enabled });
        await loadAdminData();
        renderView();
      })
    );
    root.querySelectorAll('[data-del-m]').forEach((b) =>
      b.addEventListener('click', async () => {
        await updateDoc(doc(db, 'mediaAssets', b.getAttribute('data-del-m')), { recordStatus: 'deleted', enabled: false });
        await loadAdminData();
        renderView();
      })
    );
    return;
  }

  if (activeTab === 'reports' || activeTab === 'backups') {
    root.innerHTML = `
      <div class="card" style="display:flex; flex-wrap:wrap; gap:10px;">
        <button type="button" id="exp-apt-xlsx" class="btn btn-primary btn-sm">Export Appointments Excel (.xlsx)</button>
        <button type="button" id="exp-pat-xlsx" class="btn btn-secondary btn-sm">Export Patients Excel (.xlsx)</button>
        <button type="button" id="exp-json-bkp" class="btn btn-secondary btn-sm">Download JSON Database Backup</button>
      </div>
    `;
    $('exp-apt-xlsx').addEventListener('click', () => exportToExcel(state.appointments, 'medinest-appointments.xlsx'));
    $('exp-pat-xlsx').addEventListener('click', () => exportToExcel(state.patients, 'medinest-patients.xlsx'));
    $('exp-json-bkp').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...state }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `medinest-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
    });
    return;
  }

  if (activeTab === 'settings') {
    root.innerHTML = `
      <form id="hosp-set-form" class="card" style="max-width:560px; display:flex; flex-direction:column; gap:10px;">
        <h3 style="font-size:17px;">Hospital &amp; Maintenance Settings</h3>
        <input type="text" id="s-name" class="input" placeholder="Hospital Name" value="MediNest Hospital" />
        <input type="text" id="s-phone" class="input" placeholder="Phone" value="+91 9330186436" />
        <input type="email" id="s-email" class="input" placeholder="Email" value="abhiroopghosh67@gmail.com" />
        <input type="text" id="s-upi" class="input" placeholder="UPI ID" value="arghade4102h@slc" />
        <label style="display:flex; gap:8px; align-items:center; font-size:13px;"><input type="checkbox" id="s-maint" /> Enable Public Maintenance Mode</label>
        <button type="submit" class="btn btn-primary btn-sm">Save Settings</button>
      </form>
    `;
    $('hosp-set-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await setDoc(doc(db, 'hospitalSettings', 'main'), {
        hospitalName: $('s-name').value.trim(), phone: $('s-phone').value.trim(), emergencyPhone: $('s-phone').value.trim(),
        email: $('s-email').value.trim(), upiId: $('s-upi').value.trim(), updatedAt: new Date().toISOString(),
      }, { merge: true });
      await setDoc(doc(db, 'websiteSettings', 'main'), { maintenanceMode: $('s-maint').checked, updatedAt: new Date().toISOString() }, { merge: true });
      showToast('Settings saved to Firestore.', 'success');
    });
    return;
  }

  // Fallback list views (patients, appointments, leaves, audit)
  const items = state[activeTab] || state.auditLogs || [];
  root.innerHTML = `<div class="card"><pre style="font-size:12px; white-space:pre-wrap;">${esc(JSON.stringify(items.slice(0, 30), null, 2))}</pre></div>`;
}

// Auth Gate
$('admin-login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errBox = $('admin-login-err');
  errBox.classList.add('hidden');
  try {
    await signInWithEmailAndPassword(auth, $('adm-email').value.trim(), $('adm-pass').value);
  } catch (err) {
    errBox.textContent = err.message || 'Invalid Admin Email ID or Password.';
    errBox.classList.remove('hidden');
  }
});

$('adm-logout-btn').addEventListener('click', () => signOut(auth));
$('adm-menu-btn').addEventListener('click', () => $('adm-sidebar').classList.toggle('open'));

onAuthStateChanged(auth, async (fbUser) => {
  if (!fbUser) {
    $('admin-login-screen').classList.remove('hidden');
    $('admin-app').classList.add('hidden');
    return;
  }
  const { userRecord } = await hydrateUserAndProfile(fbUser);
  if (!userRecord || userRecord.role !== 'admin') {
    $('admin-login-err').textContent = 'Access denied. Only authorized Admin accounts can enter this portal.';
    $('admin-login-err').classList.remove('hidden');
    await signOut(auth);
    return;
  }
  currentUserRecord = userRecord;
  $('adm-user-email').textContent = userRecord.email;
  $('adm-role-label').textContent = userRecord.isMainAdmin ? 'MAIN ADMIN' : 'RESTRICTED ADMIN';
  $('admin-login-screen').classList.add('hidden');
  $('admin-app').classList.remove('hidden');
  await loadAdminData();
  renderNav();
  renderView();
});
