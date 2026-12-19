import {
  auth,
  db,
  onAuthStateChanged,
  collection,
  getDocs,
  getDoc,
  doc,
  setDoc,
  query,
  where,
  makeRecordId,
  showToast,
} from './firebase-init.js';
import {
  DEFAULT_HOSPITAL,
  STARTER_DEPARTMENTS,
  STARTER_DOCTORS,
  STARTER_LAB_TESTS,
  doctorSlug,
} from './catalog-data.js';
import { esc } from './imgbb-parser.js';
import { applySavedA11y, toggleLargeText, getLang, setLang } from './i18n.js';

applySavedA11y();

let departments = [...STARTER_DEPARTMENTS];
let doctors = [...STARTER_DOCTORS];
let labTests = [...STARTER_LAB_TESTS];

const $ = (id) => document.getElementById(id);

function bindHeaderControls() {
  const menuBtn = $('mobile-menu-toggle');
  const mobileMenu = $('mobile-menu');
  if (menuBtn && mobileMenu) {
    menuBtn.addEventListener('click', () => mobileMenu.classList.toggle('hidden'));
    mobileMenu.classList.add('open');
  }

  const a11yBtn = $('a11y-large-btn');
  if (a11yBtn) {
    a11yBtn.addEventListener('click', () => {
      const active = toggleLargeText();
      showToast(active ? 'Large text enabled.' : 'Standard text size restored.');
    });
  }

  const langSelect = $('lang-select');
  if (langSelect) {
    langSelect.value = getLang();
    langSelect.addEventListener('change', (e) => {
      setLang(e.target.value);
      showToast(`Language preference saved (${e.target.value.toUpperCase()}).`);
    });
  }

  onAuthStateChanged(auth, (fbUser) => {
    const loginBtn = $('hdr-login-btn');
    if (loginBtn && fbUser) {
      loginBtn.textContent = 'My Patient Portal';
      loginBtn.href = './patient/index.html';
    }
  });
}

function renderFlowSelectors() {
  const deptSel = $('flow-dept-select');
  const docSel = $('flow-doc-select');
  if (!deptSel || !docSel) return;

  deptSel.innerHTML = departments
    .map((d) => `<option value="${esc(d.departmentId)}">${esc(d.name)}</option>`)
    .join('');

  const updateDoctorsForDept = () => {
    const deptId = deptSel.value;
    const deptObj = departments.find((d) => d.departmentId === deptId);
    let matches = doctors.filter((doc) => doc.departmentId === deptId || doc.departmentName === deptObj?.name);
    if (matches.length === 0) matches = doctors;

    docSel.innerHTML = matches
      .map((doc) => `<option value="${esc(doc.doctorId)}">${esc(doc.name)} (${esc(doc.departmentName)}) - Rs. ${doc.consultationFee}</option>`)
      .join('');
    updateDocPreview();
  };

  const updateDocPreview = () => {
    const selected = doctors.find((d) => d.doctorId === docSel.value) || doctors[0];
    if (!selected) return;
    const slug = doctorSlug(selected);
    $('flow-doc-name').textContent = `${selected.name} (${selected.qualification})`;
    $('flow-doc-meta').textContent = `${selected.departmentName} | Fee: Rs. ${selected.consultationFee} | ${selected.consultationDurationMinutes} min/patient (${selected.patientsPerHour} patients/hr)`;
    $('flow-doc-go').href = `./doctor/${slug}/index.html?id=${encodeURIComponent(selected.doctorId)}`;
  };

  deptSel.addEventListener('change', updateDoctorsForDept);
  docSel.addEventListener('change', updateDocPreview);
  updateDoctorsForDept();
}

function renderDepartments() {
  const grid = $('departments-grid');
  const filterInput = $('dept-search');
  if (!grid) return;

  const paint = () => {
    const q = (filterInput?.value || '').trim().toLowerCase();
    const list = departments.filter((d) => !q || d.name.toLowerCase().includes(q) || d.description.toLowerCase().includes(q));
    grid.innerHTML = list
      .map((d) => {
        const assigned = doctors.filter((doc) => doc.departmentId === d.departmentId || doc.departmentName === d.name);
        return `
          <div class="card" style="display:flex; flex-direction:column; justify-content:space-between;">
            <div>
              <div style="display:flex; justify-content:space-between; align-items:start; gap:8px;">
                <h3 style="font-size:17px;">${esc(d.name)}</h3>
                <span class="badge badge-success">${esc(d.status || 'active')}</span>
              </div>
              <p style="font-size:13px; color:var(--mn-muted); margin-top:6px;">${esc(d.description)}</p>
              <div style="margin-top:10px; padding:10px; border-radius:8px; background:var(--mn-canvas); font-size:12px;">
                <p>Head: <strong>${esc(d.departmentHead || 'Assigned via Admin')}</strong></p>
                <p>Doctors: <strong>${esc(assigned.map((x) => x.name).join(', ') || 'See Directory')}</strong></p>
                <p>Services: <strong>${esc((d.availableServices || []).join(', ') || 'OPD Consultation')}</strong></p>
                <p>Hours: <strong>${esc(d.operatingHours || '09:00 AM - 08:00 PM')}</strong></p>
                <p>Contact: <strong>${esc(d.contact || DEFAULT_HOSPITAL.phone)}</strong></p>
              </div>
            </div>
            <button type="button" data-dept-pick="${esc(d.departmentId)}" class="btn btn-secondary btn-sm" style="margin-top:12px; width:100%;">
              Select Department &amp; View Doctors
            </button>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-dept-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const deptId = btn.getAttribute('data-dept-pick');
        const sel = $('flow-dept-select');
        if (sel) {
          sel.value = deptId;
          sel.dispatchEvent(new Event('change'));
          document.getElementById('booking-flow')?.scrollIntoView({ behavior: 'smooth' });
        }
      });
    });
  };

  filterInput?.addEventListener('input', paint);
  paint();
}

function renderDoctors() {
  const grid = $('doctors-grid');
  const search = $('doc-search');
  const deptFilter = $('doc-dept-filter');
  if (!grid) return;

  if (deptFilter) {
    deptFilter.innerHTML =
      '<option value="">All Departments</option>' +
      departments.map((d) => `<option value="${esc(d.departmentId)}">${esc(d.name)}</option>`).join('');
  }

  const paint = () => {
    const q = (search?.value || '').trim().toLowerCase();
    const deptId = deptFilter?.value || '';
    const list = doctors.filter((doc) => {
      const matchDept = !deptId || doc.departmentId === deptId;
      const matchQ =
        !q ||
        doc.name.toLowerCase().includes(q) ||
        doc.specialization.toLowerCase().includes(q) ||
        doc.departmentName.toLowerCase().includes(q);
      return matchDept && matchQ;
    });

    grid.innerHTML = list
      .map((doc) => {
        const slug = doctorSlug(doc);
        const imgHtml = doc.photoUrl
          ? `<img src="${esc(doc.photoUrl)}" alt="${esc(doc.name)}" style="width:56px; height:56px; border-radius:8px; object-fit:cover; border:1px solid var(--mn-border);" />`
          : `<div style="width:56px; height:56px; border-radius:8px; background:var(--mn-mint); color:var(--mn-primary-deep); display:flex; align-items:center; justify-content:center; font-weight:800;">DR</div>`;

        return `
          <div class="card" style="display:flex; flex-direction:column; justify-content:space-between;">
            <div>
              <div style="display:flex; gap:12px; align-items:center;">
                ${imgHtml}
                <div>
                  <h3 style="font-size:16px;">${esc(doc.name)}</h3>
                  <p style="font-size:12px; font-weight:600; color:var(--mn-primary);">${esc(doc.departmentName)}</p>
                  <p style="font-size:11px; color:var(--mn-muted);">${esc(doc.qualification)}</p>
                </div>
              </div>
              <p style="font-size:12px; color:var(--mn-muted); margin-top:10px;">${esc(doc.bio || '')}</p>
              <div style="margin-top:10px; padding:10px; border-radius:8px; background:var(--mn-canvas); font-size:12px;">
                <p>Fee: <strong>Rs. ${doc.consultationFee}</strong> (50% Advance: Rs. ${Math.ceil(doc.consultationFee * 0.5)})</p>
                <p>Schedule: <strong>${doc.consultationDurationMinutes} min/patient</strong> (${doc.patientsPerHour || Math.floor(60 / doc.consultationDurationMinutes)} patients/hr)</p>
              </div>
            </div>
            <a href="./doctor/${slug}/index.html?id=${encodeURIComponent(doc.doctorId)}" class="btn btn-primary btn-sm" style="margin-top:14px; width:100%;">
              Open Doctor Folder &amp; Book Slot
            </a>
          </div>
        `;
      })
      .join('');
  };

  search?.addEventListener('input', paint);
  deptFilter?.addEventListener('change', paint);
  paint();
}

function renderServices() {
  const grid = $('services-grid');
  if (!grid) return;
  grid.innerHTML = labTests
    .map(
      (t) => `
      <div class="card">
        <span class="badge badge-mint">${esc(t.category)}</span>
        <h3 style="font-size:15px; margin-top:10px;">${esc(t.name)}</h3>
        <p style="font-size:12px; color:var(--mn-muted); margin-top:4px;">Turnaround: ${esc(t.turnaroundTime)}</p>
        <p style="font-size:15px; font-weight:800; color:var(--mn-primary-deep); margin-top:10px;">Rs. ${t.price}</p>
      </div>
    `
    )
    .join('');
}

async function loadFromFirestore() {
  try {
    const [dSnap, docSnap, lSnap, webSnap, hospSnap] = await Promise.all([
      getDocs(query(collection(db, 'departments'), where('status', '==', 'active'))),
      getDocs(query(collection(db, 'doctors'), where('status', '==', 'active'))),
      getDocs(query(collection(db, 'labServices'), where('enabled', '==', true))),
      getDoc(doc(db, 'websiteSettings', 'main')),
      getDoc(doc(db, 'hospitalSettings', 'main')),
    ]);

    if (!dSnap.empty) departments = dSnap.docs.map((x) => x.data());
    if (!docSnap.empty) doctors = docSnap.docs.map((x) => x.data());
    if (!lSnap.empty) labTests = lSnap.docs.map((x) => x.data());

    if (webSnap.exists()) {
      const w = webSnap.data();
      if (w.heroTitle) $('hero-title').textContent = w.heroTitle;
      if (w.heroSubtitle) $('hero-subtitle').textContent = w.heroSubtitle;
      if (w.aboutText) $('about-text').textContent = w.aboutText;
      if (w.maintenanceMode) {
        const banner = $('maintenance-banner');
        banner.textContent = w.maintenanceMessage || 'MediNest online booking is under maintenance.';
        banner.classList.remove('hidden');
      }
    }

    if (hospSnap.exists()) {
      const h = hospSnap.data();
      if (h.hospitalName) $('hdr-hospital-name').textContent = h.hospitalName;
      if (h.phone) $('stat-phone').textContent = h.phone;
      if (h.emergencyPhone) $('stat-emerg').textContent = h.emergencyPhone;
      if (h.email) $('stat-email').textContent = h.email;
      if (h.openingHours) $('hero-hours').textContent = h.openingHours;
    }
  } catch {
    // Keep starter catalog seamlessly if Firestore rules/init are pending
  }

  $('stat-depts').textContent = String(departments.length);
  $('stat-docs').textContent = String(doctors.length);
  renderFlowSelectors();
  renderDepartments();
  renderDoctors();
  renderServices();
}

function buildWhatsAppInquiryUrl(payload) {
  const lines = [
    'New MediNest Inquiry:',
    `Name: ${payload.name}`,
    payload.username ? `Username: ${payload.username}` : null,
    `Email: ${payload.email}`,
    `Mobile: ${payload.mobile}`,
    `Subject: ${payload.subject}`,
    `Message: ${payload.message}`,
  ].filter(Boolean);
  return `https://wa.me/919330186436?text=${encodeURIComponent(lines.join('\n'))}`;
}

function bindContactForm() {
  const form = $('contact-form');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('cnt-submit-btn');
    const waFallback = $('cnt-wa-fallback');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Sending...';
    }
    const payload = {
      name: $('cnt-name').value.trim(),
      username: $('cnt-username')?.value.trim() || '',
      email: $('cnt-email').value.trim(),
      mobile: $('cnt-phone').value.trim(),
      subject: $('cnt-subject').value.trim(),
      message: $('cnt-message').value.trim(),
    };
    const waUrl = buildWhatsAppInquiryUrl(payload);
    if (waFallback) {
      waFallback.href = waUrl;
      waFallback.classList.remove('hidden');
    }
    window.open(waUrl, '_blank', 'noopener,noreferrer');

    try {
      const resp = await fetch('https://formspree.io/f/xljnwzny', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(errData?.errors?.[0]?.message || 'Formspree submission failed.');
      }

      // Also archive in Firestore best-effort
      try {
        const contactId = makeRecordId('CNT');
        await setDoc(doc(db, 'contactMessages', contactId), {
          contactId,
          ...payload,
          phone: payload.mobile,
          status: 'New',
          createdAt: new Date().toISOString(),
        });
      } catch {
        // Ignore silent Firestore archive error after successful dispatch
      }

      showToast('Inquiry submitted to Formspree & WhatsApp (+91 9330186436).', 'success');
      form.reset();
    } catch (err) {
      showToast(err.message || 'Could not submit inquiry via Formspree.', 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Send Message (Email & WhatsApp)';
      }
    }
  });
}

bindHeaderControls();
bindContactForm();
loadFromFirestore();
