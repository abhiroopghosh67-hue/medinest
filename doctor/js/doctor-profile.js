import {
  auth,
  db,
  onAuthStateChanged,
  hydrateUserAndProfile,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  query,
  where,
  makeRecordId,
  showToast,
} from '../../js/firebase-init.js';
import { STARTER_DOCTORS, DEFAULT_HOSPITAL } from '../../js/catalog-data.js';
import { generateDailySlots } from '../../js/slot-engine.js';
import { esc } from '../../js/imgbb-parser.js';
import { buildUpiUri, renderQrCanvas, HOSPITAL_UPI_ID } from '../../js/upi-qr.js';

const doctorId = document.body.getAttribute('data-doctor-id') || new URLSearchParams(window.location.search).get('id');
const $ = (id) => document.getElementById(id);

let doctor = STARTER_DOCTORS.find((d) => d.doctorId === doctorId) || STARTER_DOCTORS[0];
let selectedSlot = '';

async function initProfilePage() {
  try {
    if (doctorId) {
      const snap = await getDoc(doc(db, 'doctors', doctorId));
      if (snap.exists()) doctor = snap.data();
    }
  } catch {
    // Keep starter doctor data if Firestore read fails
  }

  $('doc-title').textContent = doctor.name;
  $('doc-spec').textContent = `${doctor.specialization} | ${doctor.departmentName}`;
  $('doc-qual').textContent = `${doctor.qualification} (${doctor.experienceYears} years experience)`;
  $('doc-bio').textContent = doctor.bio || '';
  $('doc-fee').textContent = `Rs. ${doctor.consultationFee}`;
  $('doc-adv').textContent = `Rs. ${Math.ceil(doctor.consultationFee * 0.5)}`;
  $('doc-cap').textContent = `${doctor.consultationDurationMinutes} mins/patient (${doctor.patientsPerHour} patients/hr)`;

  const dateInput = $('slot-date');
  dateInput.min = new Date().toISOString().slice(0, 10);
  dateInput.value = dateInput.min;

  const refreshSlots = async () => {
    const date = dateInput.value;
    let existingAppointments = [];
    let approvedLeaves = [];
    try {
      const [aptS, lvS] = await Promise.all([
        getDocs(query(collection(db, 'appointments'), where('doctorId', '==', doctor.doctorId), where('date', '==', date))),
        getDocs(query(collection(db, 'leaveRequests'), where('doctorId', '==', doctor.doctorId), where('leaveDate', '==', date), where('status', '==', 'Approved'))),
      ]);
      existingAppointments = aptS.docs.map((x) => x.data());
      approvedLeaves = lvS.docs.map((x) => x.data());
    } catch {
      // Fallback to schedule math if unauthenticated read blocked
    }

    const res = generateDailySlots({
      date,
      workingDays: doctor.availableDays,
      sessions: doctor.sessions,
      consultationDurationMinutes: doctor.consultationDurationMinutes,
      approvedLeaves,
      existingAppointments,
    });

    const grid = $('slots-grid');
    if (res.slots.length === 0) {
      grid.innerHTML = '<p style="font-size:13px; color:var(--mn-muted);">No slots available on this day. Select another working day.</p>';
      return;
    }

    grid.innerHTML = res.slots
      .map(
        (s) => `<button type="button" class="slot-btn ${selectedSlot === s.slotStart ? 'selected' : ''}" data-slot="${esc(s.slotStart)}" data-end="${esc(s.slotEnd)}" data-label="${esc(s.label)}" ${s.available ? '' : 'disabled'}><strong>${esc(s.label)}</strong><br><span style="font-size:11px;">${esc(s.available ? s.session : s.reason)}</span></button>`
      )
      .join('');

    grid.querySelectorAll('.slot-btn:not(:disabled)').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedSlot = btn.getAttribute('data-slot');
        grid.querySelectorAll('.slot-btn').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        $('reserve-bar').classList.remove('hidden');
        $('chosen-slot-lbl').textContent = `${date} | ${btn.getAttribute('data-label')}`;
      });
    });
  };

  dateInput.addEventListener('change', () => {
    selectedSlot = '';
    $('reserve-bar').classList.add('hidden');
    refreshSlots();
  });

  await refreshSlots();

  let currentPatient = null;
  onAuthStateChanged(auth, async (fbUser) => {
    if (fbUser) {
      const h = await hydrateUserAndProfile(fbUser);
      if (h.userRecord?.role === 'patient') currentPatient = h.profile;
    }
  });

  $('btn-reserve-slot').addEventListener('click', async () => {
    if (!auth.currentUser || !currentPatient) {
      const next = encodeURIComponent(window.location.href);
      window.location.href = `../../login.html?next=${next}`;
      return;
    }
    const date = dateInput.value;
    const chosenBtn = document.querySelector(`.slot-btn[data-slot="${selectedSlot}"]`);
    const slotEnd = chosenBtn?.getAttribute('data-end') || selectedSlot;
    const slotLabel = chosenBtn?.getAttribute('data-label') || selectedSlot;

    const appointmentId = makeRecordId('APT');
    const invoiceNumber = makeRecordId('INV');
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const fee = Number(doctor.consultationFee || 500);
    const adv = Math.ceil(fee * 0.5);

    await setDoc(doc(db, 'appointments', appointmentId), {
      appointmentId,
      branchId: 'main-branch',
      patientId: currentPatient.patientId,
      patientUid: auth.currentUser.uid,
      patientName: currentPatient.fullName,
      patientSnapshot: {
        patientId: currentPatient.patientId,
        fullName: currentPatient.fullName,
        mobile: currentPatient.mobile,
        age: currentPatient.age,
        gender: currentPatient.gender,
      },
      doctorId: doctor.doctorId,
      doctorUid: doctor.uid || '',
      doctorName: doctor.name,
      departmentId: doctor.departmentId,
      departmentName: doctor.departmentName,
      consultationDurationMinutes: doctor.consultationDurationMinutes || 15,
      date,
      slotStart: selectedSlot,
      slotEnd,
      slotLabel,
      status: 'Slot Reserved',
      paymentStatus: 'Unpaid',
      consultationFee: fee,
      advanceRequired: adv,
      totalPaid: 0,
      fullPaymentVerified: false,
      reservedUntilMs: nowMs + 60 * 60 * 1000,
      invoiceNumber,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    await setDoc(doc(db, 'invoices', invoiceNumber), {
      invoiceNumber,
      appointmentId,
      patientId: currentPatient.patientId,
      patientUid: auth.currentUser.uid,
      patientNameSnapshot: currentPatient.fullName,
      doctorName: doctor.name,
      departmentName: doctor.departmentName,
      appointmentDate: date,
      slotLabel,
      consultationFee: fee,
      advancePaid: 0,
      totalPaid: 0,
      remainingAmount: fee,
      paymentStatus: 'Unpaid',
      createdAt: nowIso,
    });

    $('payment-box').classList.remove('hidden');
    $('pay-apt-id').textContent = appointmentId;
    $('pay-upi-id').textContent = HOSPITAL_UPI_ID;
    $('pay-amt').textContent = `50% Advance: Rs. ${adv} | 100% Full: Rs. ${fee}`;

    const bookingPassUrl = `${window.location.origin}${window.location.pathname.replace(/\/doctor\/[^/]+\/.*$/, '')}/booking.html?id=${encodeURIComponent(appointmentId)}`;
    const updatePaymentQr = async () => {
      const stage = $('pay-stage').value;
      const amount = stage === 'full_100' ? fee : adv;
      const upiUri = buildUpiUri({ upiId: HOSPITAL_UPI_ID, amount, note: `MediNest ${appointmentId}` });
      const qrAmtLabel = $('pay-qr-amount-lbl');
      if (qrAmtLabel) qrAmtLabel.textContent = `Rs. ${amount} (${stage === 'full_100' ? '100% Full Payment' : '50% Advance'})`;
      await renderQrCanvas($('upi-qr-canvas'), upiUri, 185);
      await renderQrCanvas($('booking-qr-canvas'), bookingPassUrl, 165);
    };
    $('pay-stage').addEventListener('change', updatePaymentQr);
    await updatePaymentQr();

    showToast(`Slot reserved for 1 hour (${appointmentId}). Scan UPI QR or submit UTR.`, 'success');

    $('utr-form').onsubmit = async (e) => {
      e.preventDefault();
      const stage = $('pay-stage').value;
      const amount = stage === 'full_100' ? fee : adv;
      const paymentId = makeRecordId('PAY');
      await setDoc(doc(db, 'payments', paymentId), {
        paymentId,
        appointmentId,
        invoiceNumber,
        patientId: currentPatient.patientId,
        patientUid: auth.currentUser.uid,
        stage,
        amount,
        method: 'UPI_MANUAL',
        utrNumber: $('utr-input').value.trim(),
        status: 'Pending Verification',
        createdAt: new Date().toISOString(),
      });
      showToast('Payment UTR submitted! Redirecting to your Patient Portal.', 'success');
      setTimeout(() => (window.location.href = '../../patient/index.html'), 1000);
    };
  });
}

initProfilePage();
