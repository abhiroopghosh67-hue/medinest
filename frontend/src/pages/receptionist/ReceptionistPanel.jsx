import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  LayoutDashboard,
  UserPlus,
  Search,
  UserCheck,
  CalendarPlus,
  CalendarDays,
  CreditCard,
  ClipboardCheck,
  ListOrdered,
  QrCode,
  BedDouble,
  Bell,
  Image,
  AlertTriangle,
  Printer,
} from 'lucide-react';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { QRCodeCanvas } from 'qrcode.react';
import { DashboardShell } from '../../layouts/DashboardShell.jsx';
import { useApp } from '../../contexts/AppContext.jsx';
import { api, getApiError } from '../../services/api.js';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import { CardGridSkeleton, EmptyState, ErrorState } from '../../components/Skeletons.jsx';
import { ImgbbMediaManager } from '../../components/ImgbbMediaManager.jsx';

export function ReceptionistPanel() {
  const [searchParams] = useSearchParams();
  const { doctors, departments, notify } = useApp();
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'dashboard');
  const [dash, setDash] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Registration & Duplicate Detection
  const [regForm, setRegForm] = useState({
    fullName: '',
    mobile: '',
    dob: '',
    gender: 'Male',
    address: '',
    email: '',
    emergencyContact: '',
    bloodGroup: '',
  });
  const [duplicateMatches, setDuplicateMatches] = useState([]);
  const [confirmedDistinct, setConfirmedDistinct] = useState(false);
  const [createdPatient, setCreatedPatient] = useState(null);

  // Patient Search & Details (Restricted: NO Medical History)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [selectedPatientBundle, setSelectedPatientBundle] = useState(null);

  // Offline Booking
  const [bookForm, setBookForm] = useState({
    patientId: '',
    doctorId: searchParams.get('doctorId') || '',
    date: searchParams.get('date') || new Date().toISOString().slice(0, 10),
    slotStart: searchParams.get('slot') || '',
  });
  const [slots, setSlots] = useState([]);

  // Offline Payment
  const [payForm, setPayForm] = useState({
    appointmentId: '',
    amount: '',
    method: 'CASH',
    stage: 'full_100',
    utrNumber: '',
  });

  // QR Scanner
  const [qrInput, setQrInput] = useState('');
  const [qrResult, setQrResult] = useState(null);
  const scannerRef = useRef(null);

  // Admissions
  const [admData, setAdmData] = useState({ admissions: [], beds: [] });
  const [admForm, setAdmForm] = useState({ patientId: '', doctorId: '', bedId: '', reason: '' });

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dRes, sRes, aRes] = await Promise.all([
        api.get('/receptionist/dashboard'),
        api.get('/receptionist/patients/search'),
        api.get('/receptionist/admissions'),
      ]);
      setDash(dRes.data);
      setSearchResults(sRes.data.patients || []);
      setAdmData(aRes.data);
    } catch (err) {
      setError(getApiError(err, 'Failed to load Receptionist dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!bookForm.doctorId || !bookForm.date) return;
    api
      .get(`/public/doctors/${bookForm.doctorId}/slots?date=${bookForm.date}`)
      .then(({ data }) => setSlots(data.slots || []))
      .catch(() => setSlots([]));
  }, [bookForm.doctorId, bookForm.date]);

  const verifyQrCode = useCallback(
    async (rawQr) => {
      if (!rawQr?.trim()) return;
      try {
        const { data } = await api.post('/receptionist/qr/scan', { qrData: rawQr.trim() });
        setQrResult(data);
        notify(`Verified Patient QR: ${data.patient.fullName}`, 'success');
      } catch (err) {
        notify(getApiError(err, 'Invalid Patient QR code.'), 'error');
      }
    },
    [notify]
  );

  useEffect(() => {
    if (activeTab !== 'qr') return () => {};
    let scanner = null;
    try {
      scanner = new Html5QrcodeScanner('medinest-qr-reader', { fps: 10, qrbox: 220 }, false);
      scanner.render(
        (decodedText) => {
          verifyQrCode(decodedText);
        },
        () => {}
      );
      scannerRef.current = scanner;
    } catch {
      // Camera unavailable on device; manual input remains usable
    }
    return () => {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(() => {});
      }
    };
  }, [activeTab, verifyQrCode]);

  const checkDuplicates = async () => {
    try {
      const { data } = await api.post('/receptionist/patients/check-duplicate', {
        mobile: regForm.mobile,
        fullName: regForm.fullName,
      });
      setDuplicateMatches(data.matches || []);
      if (data.matches?.length > 0) {
        notify('Existing patient(s) found with matching name or mobile. Verify before creating a new record.', 'info');
      } else {
        notify('No duplicate records found.', 'success');
      }
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleRegisterPatient = async (e) => {
    e.preventDefault();
    try {
      if (duplicateMatches.length === 0) {
        const dupRes = await api.post('/receptionist/patients/check-duplicate', {
          mobile: regForm.mobile,
          fullName: regForm.fullName,
        });
        if (dupRes.data.matches?.length > 0 && !confirmedDistinct) {
          setDuplicateMatches(dupRes.data.matches);
          notify('Potential duplicate detected. Select existing patient or confirm distinct family member.', 'error');
          return;
        }
      }

      const { data } = await api.post('/receptionist/patients', {
        ...regForm,
        confirmedDistinctFamilyMember: confirmedDistinct,
      });
      setCreatedPatient(data.patient);
      setDuplicateMatches([]);
      setConfirmedDistinct(false);
      notify(`Registered Patient ${data.patient.patientId}`, 'success');
      await loadDashboard();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleSearch = async (e) => {
    e?.preventDefault();
    try {
      const { data } = await api.get(`/receptionist/patients/search?q=${encodeURIComponent(searchQuery)}`);
      setSearchResults(data.patients || []);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const openPatientDetails = async (patientId) => {
    try {
      const { data } = await api.get(`/receptionist/patients/${patientId}`);
      setSelectedPatientBundle(data);
      setActiveTab('patient-details');
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleOfflineBooking = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/appointments/reserve', bookForm);
      notify(`Reserved ${data.appointment.appointmentId}. Record Cash/UPI payment below.`, 'success');
      setPayForm({
        appointmentId: data.appointment.appointmentId,
        amount: String(data.appointment.consultationFee),
        method: 'CASH',
        stage: 'full_100',
        utrNumber: '',
      });
      await loadDashboard();
      setActiveTab('payments');
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    try {
      await api.post('/payments/submit', {
        ...payForm,
        amount: Number(payForm.amount),
      });
      notify('Offline payment recorded and verified.', 'success');
      setPayForm({ appointmentId: '', amount: '', method: 'CASH', stage: 'full_100', utrNumber: '' });
      await loadDashboard();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleCheckIn = async (appointmentId) => {
    try {
      const { data } = await api.post(`/receptionist/appointments/${appointmentId}/checkin-token`);
      notify(`Checked in! Token #${data.appointment.tokenNumber} assigned.`, 'success');
      await loadDashboard();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'register', label: 'Patient Registration', icon: UserPlus },
    { id: 'search', label: 'Patient Search', icon: Search },
    { id: 'patient-details', label: 'Patient Details', icon: UserCheck },
    { id: 'book', label: 'Appointment Booking', icon: CalendarPlus },
    { id: 'appointments', label: 'Appointment Management', icon: CalendarDays },
    { id: 'payments', label: 'Payment Entry', icon: CreditCard },
    { id: 'checkin', label: 'Check-in Management', icon: ClipboardCheck },
    { id: 'queue', label: 'Queue Management', icon: ListOrdered },
    { id: 'qr', label: 'Patient QR Scanner', icon: QrCode },
    { id: 'admissions', label: 'Admission Registration', icon: BedDouble },
    { id: 'media', label: 'IMGBB Media Upload', icon: Image },
    { id: 'notifications', label: 'Notifications', icon: Bell },
  ];

  const todayApts = dash?.todayAppointments || [];

  return (
    <DashboardShell
      title={navItems.find((i) => i.id === activeTab)?.label || 'Receptionist Panel'}
      roleLabel="Receptionist Desk"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
    >
      {loading && !dash ? (
        <CardGridSkeleton count={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadDashboard} />
      ) : (
        <>
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
                {[
                  { label: "Today's Registrations", val: dash.stats.todayRegistrations },
                  { label: "Today's Appointments", val: dash.stats.todayAppointments },
                  { label: 'Pending Check-ins', val: dash.stats.pendingCheckins },
                  { label: 'Confirmed', val: dash.stats.confirmedAppointments },
                  { label: 'Waiting', val: dash.stats.patientsWaiting },
                  { label: 'Tokens Generated', val: dash.stats.tokensGenerated },
                  { label: 'Payment Entries', val: dash.stats.todayPaymentEntries },
                ].map((c) => (
                  <div key={c.label} className="card-surface p-4">
                    <p className="text-xs font-semibold text-ink-muted">{c.label}</p>
                    <p className="mt-2 text-2xl font-extrabold text-ink">{c.val}</p>
                  </div>
                ))}
              </div>

              <div className="card-surface p-5">
                <h2 className="text-base font-bold text-ink">Today&apos;s Front-Desk Queue & Check-Ins</h2>
                {todayApts.length === 0 ? (
                  <p className="mt-3 text-sm text-ink-muted">No appointments scheduled for today.</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {todayApts.map((apt) => (
                      <div key={apt.appointmentId} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-canvas p-3 text-xs">
                        <div>
                          <span className="font-bold text-ink">{apt.patientSnapshot?.fullName || apt.patientName}</span> ({apt.patientId}) | {apt.doctorName} | {apt.slotLabel}
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={apt.status} />
                          <StatusBadge status={apt.paymentStatus} />
                          {!apt.tokenNumber && apt.status !== 'Cancelled' ? (
                            <button type="button" onClick={() => handleCheckIn(apt.appointmentId)} className="btn-primary px-2.5 py-1 text-xs">
                              Check In & Token
                            </button>
                          ) : apt.tokenNumber ? (
                            <span className="rounded bg-mint px-2 py-1 font-bold text-primary-deep">Token #{apt.tokenNumber}</span>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'register' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form onSubmit={handleRegisterPatient} className="card-surface space-y-4 p-6">
                <h2 className="text-lg font-bold text-ink">Offline Patient Registration</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input type="text" placeholder="Full Name" className="input-field" value={regForm.fullName} onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })} required />
                  <input type="tel" placeholder="Mobile Number" className="input-field" value={regForm.mobile} onChange={(e) => setRegForm({ ...regForm, mobile: e.target.value })} required />
                  <input type="date" className="input-field" value={regForm.dob} onChange={(e) => setRegForm({ ...regForm, dob: e.target.value })} required />
                  <select className="input-field" value={regForm.gender} onChange={(e) => setRegForm({ ...regForm, gender: e.target.value })}>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                  <input type="text" placeholder="Blood Group" className="input-field" value={regForm.bloodGroup} onChange={(e) => setRegForm({ ...regForm, bloodGroup: e.target.value })} />
                  <input type="email" placeholder="Email (Optional)" className="input-field" value={regForm.email} onChange={(e) => setRegForm({ ...regForm, email: e.target.value })} />
                  <input type="text" placeholder="Emergency Contact" className="input-field sm:col-span-2" value={regForm.emergencyContact} onChange={(e) => setRegForm({ ...regForm, emergencyContact: e.target.value })} required />
                  <input type="text" placeholder="Residential Address" className="input-field sm:col-span-2" value={regForm.address} onChange={(e) => setRegForm({ ...regForm, address: e.target.value })} required />
                </div>

                {duplicateMatches.length > 0 ? (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs">
                    <div className="flex items-center gap-2 font-bold text-amber-900">
                      <AlertTriangle className="h-4 w-4" />
                      <span>Duplicate Detection Warning</span>
                    </div>
                    <div className="mt-2 space-y-1.5">
                      {duplicateMatches.map((m) => (
                        <div key={m.patientId} className="flex items-center justify-between rounded bg-white p-2">
                          <span><strong>{m.fullName}</strong> ({m.patientId}) | {m.mobile}</span>
                          <button type="button" onClick={() => openPatientDetails(m.patientId)} className="font-semibold text-primary-deep underline">
                            Select Existing
                          </button>
                        </div>
                      ))}
                    </div>
                    <label className="mt-3 flex items-center gap-2 font-semibold text-amber-950">
                      <input type="checkbox" checked={confirmedDistinct} onChange={(e) => setConfirmedDistinct(e.target.checked)} />
                      Verified distinct family member sharing the same mobile number
                    </label>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={checkDuplicates} className="btn-secondary text-xs">
                    Check Duplicates
                  </button>
                  <button type="submit" className="btn-primary text-xs">
                    Register & Generate Patient ID / QR
                  </button>
                </div>
              </form>

              {createdPatient ? (
                <div className="card-surface p-6 text-center">
                  <h3 className="text-lg font-bold text-ink">Registration Complete</h3>
                  <p className="text-sm font-bold text-primary-deep">{createdPatient.patientId}</p>
                  <p className="text-sm">{createdPatient.fullName} | {createdPatient.mobile}</p>
                  <div className="my-5 inline-block rounded-lg border border-line bg-white p-4">
                    <QRCodeCanvas value={createdPatient.qrToken} size={160} />
                  </div>
                  <div className="no-print flex justify-center gap-2">
                    <button type="button" onClick={() => window.print()} className="btn-secondary text-xs">
                      <Printer className="h-4 w-4" /> Print Registration & QR
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBookForm({ ...bookForm, patientId: createdPatient.patientId });
                        setActiveTab('book');
                      }}
                      className="btn-primary text-xs"
                    >
                      Book Appointment
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {activeTab === 'search' && (
            <div className="space-y-4">
              <form onSubmit={handleSearch} className="card-surface flex flex-wrap gap-3 p-4">
                <input
                  type="text"
                  placeholder="Search by Patient ID, Name, or Mobile..."
                  className="input-field max-w-md"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <button type="submit" className="btn-primary text-xs">Search Patients</button>
              </form>

              <div className="space-y-2">
                {searchResults.map((p) => (
                  <div key={p.patientId} className="card-surface flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{p.fullName} ({p.patientId})</p>
                      <p className="text-xs text-ink-muted">Mobile: {p.mobile} | Gender: {p.gender} | Age: {p.age}</p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => openPatientDetails(p.patientId)} className="btn-secondary px-3 py-1.5 text-xs">
                        Details
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBookForm({ ...bookForm, patientId: p.patientId });
                          setActiveTab('book');
                        }}
                        className="btn-primary px-3 py-1.5 text-xs"
                      >
                        Book Slot
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'patient-details' && (
            selectedPatientBundle ? (
              <div className="space-y-5">
                <div className="card-surface p-5">
                  <h2 className="text-lg font-bold text-ink">{selectedPatientBundle.patient.fullName} ({selectedPatientBundle.patient.patientId})</h2>
                  <p className="text-xs text-ink-muted">
                    Mobile: {selectedPatientBundle.patient.mobile} | Address: {selectedPatientBundle.patient.address}
                  </p>
                  <p className="mt-2 rounded bg-canvas p-2 text-xs text-ink-muted">
                    Privacy Guard: Receptionist access excludes private clinical notes and full medical history.
                  </p>
                </div>
                <div className="card-surface p-5">
                  <h3 className="text-base font-bold text-ink">Appointment & Payment History</h3>
                  <div className="mt-3 space-y-2 text-xs">
                    {selectedPatientBundle.appointments.map((a) => (
                      <div key={a.appointmentId} className="flex flex-wrap items-center justify-between border-b border-line pb-2">
                        <span>{a.appointmentId} | {a.doctorName} | {a.date} {a.slotLabel}</span>
                        <div className="flex gap-2">
                          <StatusBadge status={a.status} />
                          <StatusBadge status={a.paymentStatus} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <EmptyState title="Select a patient from Search or QR Scanner" />
            )
          )}

          {activeTab === 'book' && (
            <form onSubmit={handleOfflineBooking} className="card-surface max-w-3xl space-y-4 p-6">
              <h2 className="text-lg font-bold text-ink">Receptionist Appointment Booking</h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Patient ID</label>
                  <input type="text" placeholder="MN-PAT-..." className="input-field" value={bookForm.patientId} onChange={(e) => setBookForm({ ...bookForm, patientId: e.target.value })} required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Doctor</label>
                  <select className="input-field" value={bookForm.doctorId} onChange={(e) => setBookForm({ ...bookForm, doctorId: e.target.value, slotStart: '' })} required>
                    <option value="">Select Doctor</option>
                    {doctors.map((d) => (
                      <option key={d.doctorId} value={d.doctorId}>{d.name} (Rs. {d.consultationFee})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Date</label>
                  <input type="date" className="input-field" value={bookForm.date} onChange={(e) => setBookForm({ ...bookForm, date: e.target.value, slotStart: '' })} required />
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-4">
                {slots.map((s) => (
                  <button
                    key={s.slotStart}
                    type="button"
                    disabled={!s.available}
                    onClick={() => setBookForm({ ...bookForm, slotStart: s.slotStart })}
                    className={`rounded-lg border p-2.5 text-left text-xs ${
                      !s.available ? 'opacity-50 bg-slate-50' : bookForm.slotStart === s.slotStart ? 'bg-primary text-white border-primary' : 'bg-mint/40 border-mint-strong'
                    }`}
                  >
                    <p className="font-bold">{s.label}</p>
                  </button>
                ))}
              </div>
              <button type="submit" disabled={!bookForm.slotStart} className="btn-primary text-xs">
                Reserve Slot & Proceed to Payment Entry
              </button>
            </form>
          )}

          {(activeTab === 'appointments' || activeTab === 'checkin' || activeTab === 'queue') && (
            <div className="space-y-3">
              {todayApts.length === 0 ? (
                <EmptyState title="No appointments for today" />
              ) : (
                todayApts.map((apt) => (
                  <div key={apt.appointmentId} className="card-surface flex flex-wrap items-center justify-between gap-4 p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{apt.appointmentId} - {apt.patientSnapshot?.fullName || apt.patientName}</p>
                      <p className="text-xs text-ink-muted">{apt.doctorName} | {apt.slotLabel} | Paid: Rs. {apt.totalPaid} / Rs. {apt.consultationFee}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={apt.status} />
                      <StatusBadge status={apt.paymentStatus} />
                      {!apt.fullPaymentVerified ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPayForm({
                              appointmentId: apt.appointmentId,
                              amount: String(Math.max(0, apt.consultationFee - (apt.totalPaid || 0))),
                              method: 'CASH',
                              stage: (apt.totalPaid || 0) === 0 ? 'full_100' : 'balance_50',
                              utrNumber: '',
                            });
                            setActiveTab('payments');
                          }}
                          className="btn-secondary px-2.5 py-1 text-xs"
                        >
                          Collect Balance
                        </button>
                      ) : null}
                      {!apt.tokenNumber && apt.status !== 'Cancelled' ? (
                        <button type="button" onClick={() => handleCheckIn(apt.appointmentId)} className="btn-primary px-2.5 py-1 text-xs">
                          Check-In & Token
                        </button>
                      ) : apt.tokenNumber ? (
                        <span className="rounded-md bg-mint px-2.5 py-1 text-xs font-bold text-primary-deep">Token #{apt.tokenNumber}</span>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'payments' && (
            <form onSubmit={handleRecordPayment} className="card-surface max-w-xl space-y-4 p-6">
              <h2 className="text-lg font-bold text-ink">Record Offline Payment (Cash / UPI)</h2>
              <input type="text" placeholder="Appointment ID (MN-APT-...)" className="input-field" value={payForm.appointmentId} onChange={(e) => setPayForm({ ...payForm, appointmentId: e.target.value })} required />
              <div className="grid grid-cols-2 gap-3">
                <select className="input-field" value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                  <option value="CASH">Cash</option>
                  <option value="UPI_OFFLINE">Offline UPI</option>
                </select>
                <select className="input-field" value={payForm.stage} onChange={(e) => setPayForm({ ...payForm, stage: e.target.value })}>
                  <option value="full_100">Full 100% Payment</option>
                  <option value="advance_50">50% Advance</option>
                  <option value="balance_50">Remaining 50% Balance</option>
                </select>
              </div>
              <input type="number" placeholder="Amount (INR)" className="input-field" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} required />
              {payForm.method === 'UPI_OFFLINE' ? (
                <input type="text" placeholder="UPI Reference / UTR" className="input-field" value={payForm.utrNumber} onChange={(e) => setPayForm({ ...payForm, utrNumber: e.target.value })} required />
              ) : null}
              <button type="submit" className="btn-primary text-xs">Record & Verify Payment</button>
            </form>
          )}

          {activeTab === 'qr' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="card-surface space-y-4 p-5">
                <h2 className="text-base font-bold text-ink">Authenticated Patient QR Scanner</h2>
                <div id="medinest-qr-reader" className="overflow-hidden rounded-lg border border-line bg-canvas p-2" />
                <div className="flex gap-2">
                  <input type="text" placeholder="Or paste QR / Patient ID (MN-PAT-...)" className="input-field" value={qrInput} onChange={(e) => setQrInput(e.target.value)} />
                  <button type="button" onClick={() => verifyQrCode(qrInput)} className="btn-primary text-xs">Scan</button>
                </div>
              </div>
              <div className="card-surface p-5">
                <h3 className="text-base font-bold text-ink">Scanned Patient Summary</h3>
                {!qrResult ? (
                  <p className="mt-3 text-sm text-ink-muted">Scan a valid MediNest Patient QR code to load permitted demographics and appointments.</p>
                ) : (
                  <div className="mt-3 space-y-3 text-sm">
                    <p className="font-bold text-primary-deep">{qrResult.patient.fullName} ({qrResult.patient.patientId})</p>
                    <p className="text-xs text-ink-muted">Mobile: {qrResult.patient.mobile} | Gender: {qrResult.patient.gender}</p>
                    <div className="space-y-1.5 border-t border-line pt-3 text-xs">
                      {qrResult.appointments.map((a) => (
                        <div key={a.appointmentId} className="flex justify-between">
                          <span>{a.appointmentId} - {a.doctorName} ({a.date})</span>
                          <StatusBadge status={a.status} />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'admissions' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.post('/receptionist/admissions', admForm);
                    notify('Patient admission registered.', 'success');
                    setAdmForm({ patientId: '', doctorId: '', bedId: '', reason: '' });
                    await loadDashboard();
                  } catch (err) {
                    notify(getApiError(err), 'error');
                  }
                }}
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-base font-bold text-ink">Register Hospital Admission</h2>
                <input type="text" placeholder="Patient ID" className="input-field" value={admForm.patientId} onChange={(e) => setAdmForm({ ...admForm, patientId: e.target.value })} required />
                <select className="input-field" value={admForm.doctorId} onChange={(e) => setAdmForm({ ...admForm, doctorId: e.target.value })} required>
                  <option value="">Assign Admitting Doctor</option>
                  {doctors.map((d) => <option key={d.doctorId} value={d.doctorId}>{d.name}</option>)}
                </select>
                <select className="input-field" value={admForm.bedId} onChange={(e) => setAdmForm({ ...admForm, bedId: e.target.value })}>
                  <option value="">No Bed Assigned Yet</option>
                  {admData.beds.filter((b) => b.status === 'Available').map((b) => (
                    <option key={b.bedId} value={b.bedId}>{b.wardName} - Bed {b.bedNumber}</option>
                  ))}
                </select>
                <textarea rows={3} placeholder="Admission Reason" className="input-field" value={admForm.reason} onChange={(e) => setAdmForm({ ...admForm, reason: e.target.value })} required />
                <button type="submit" className="btn-primary text-xs">Register Admission</button>
              </form>

              <div className="space-y-3">
                {admData.admissions.length === 0 ? (
                  <EmptyState title="No admissions recorded" />
                ) : (
                  admData.admissions.map((adm) => (
                    <div key={adm.admissionId} className="card-surface p-4 text-sm">
                      <div className="flex justify-between">
                        <span className="font-bold">{adm.patientName} ({adm.patientId})</span>
                        <StatusBadge status={adm.status} />
                      </div>
                      <p className="text-xs text-ink-muted">Doctor: {adm.doctorName} | {adm.reason}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'media' && <ImgbbMediaManager compact />}

          {activeTab === 'notifications' && (
            <EmptyState title="Receptionist desk synced" description="New check-ins and offline payments appear immediately in the dashboard." />
          )}
        </>
      )}
    </DashboardShell>
  );
}
