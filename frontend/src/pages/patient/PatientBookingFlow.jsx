import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, CreditCard, Clock } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { useApp } from '../../contexts/AppContext.jsx';
import { api, getApiError } from '../../services/api.js';
import { generateLocalDoctorSlots } from '../../utils/slotEngine.js';
import { EmptyState, PageLoader } from '../../components/Skeletons.jsx';

export function PatientBookingFlow({
  patient,
  initialDoctorId = '',
  initialDate = '',
  initialSlot = '',
  onBooked,
}) {
  const { departments, doctors, hospitalSettings, websiteSettings, notify } = useApp();

  const [deptId, setDeptId] = useState('');
  const [doctorId, setDoctorId] = useState(initialDoctorId);
  const [date, setDate] = useState(initialDate || new Date().toISOString().slice(0, 10));
  const [slotStart, setSlotStart] = useState(initialSlot);
  const [notes, setNotes] = useState('');

  const [slotData, setSlotData] = useState(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [reserving, setReserving] = useState(false);

  const [reservedApt, setReservedApt] = useState(null);
  const [payStage, setPayStage] = useState('advance_50'); // 'advance_50' | 'full_100'
  const [utrNumber, setUtrNumber] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  const selectedDoctor = doctors.find((d) => d.doctorId === doctorId);
  const filteredDoctors = deptId ? doctors.filter((d) => d.departmentId === deptId) : doctors;

  useEffect(() => {
    if (!doctorId || !date) return;
    setLoadingSlots(true);
    api
      .get(`/public/doctors/${doctorId}/slots?date=${date}`)
      .then(({ data }) => setSlotData(data))
      .catch(() => {
        if (selectedDoctor) setSlotData(generateLocalDoctorSlots(selectedDoctor, date));
      })
      .finally(() => setLoadingSlots(false));
  }, [doctorId, date, selectedDoctor]);

  if (websiteSettings.maintenanceMode) {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-6 text-amber-950">
        <h3 className="text-base font-bold">Booking Paused for Maintenance</h3>
        <p className="mt-1 text-sm">{websiteSettings.maintenanceMessage}</p>
      </div>
    );
  }

  const handleReserveSlot = async () => {
    if (!doctorId || !date || !slotStart) {
      notify('Select a doctor, date, and available time slot.', 'error');
      return;
    }
    setReserving(true);
    try {
      const { data } = await api.post('/appointments/reserve', {
        doctorId,
        date,
        slotStart,
        notes,
      });
      setReservedApt(data.appointment);
      notify('Slot reserved for 1 hour. Submit payment reference to proceed.', 'success');
    } catch (err) {
      notify(getApiError(err, 'Could not reserve slot.'), 'error');
    } finally {
      setReserving(false);
    }
  };

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!reservedApt) return;
    const amount =
      payStage === 'full_100'
        ? reservedApt.consultationFee
        : reservedApt.advanceRequired;
    setSubmittingPay(true);
    try {
      await api.post('/payments/submit', {
        appointmentId: reservedApt.appointmentId,
        stage: payStage,
        amount,
        method: 'UPI_MANUAL',
        utrNumber,
      });
      notify('Payment UTR submitted for Admin verification.', 'success');
      setReservedApt(null);
      setUtrNumber('');
      setSlotStart('');
      if (onBooked) onBooked();
    } catch (err) {
      notify(getApiError(err, 'Payment submission failed.'), 'error');
    } finally {
      setSubmittingPay(false);
    }
  };

  if (reservedApt) {
    const payAmount = payStage === 'full_100' ? reservedApt.consultationFee : reservedApt.advanceRequired;
    const upiId = hospitalSettings.upiId || 'arghade4102h@slc';
    const upiUri = `upi://pay?${new URLSearchParams({
      pa: upiId,
      pn: hospitalSettings.upiName || 'MediNest Hospital',
      am: Number(payAmount || 0).toFixed(2),
      cu: 'INR',
      tn: `MediNest ${reservedApt.appointmentId}`,
    }).toString()}`;
    const bookingVerifyUrl = `${window.location.origin}/booking.html?id=${encodeURIComponent(reservedApt.appointmentId)}`;

    return (
      <div className="card-surface mx-auto max-w-2xl space-y-5 p-6">
        <div className="flex items-center gap-2 text-primary-deep">
          <CheckCircle2 className="h-6 w-6 text-success" />
          <h2 className="text-xl font-bold text-ink">Slot Reserved for 1 Hour</h2>
        </div>
        <div className="rounded-lg border border-line bg-canvas p-4 text-sm space-y-1">
          <p>Appointment ID: <strong>{reservedApt.appointmentId}</strong></p>
          <p>Doctor: <strong>{reservedApt.doctorName}</strong> ({reservedApt.departmentName})</p>
          <p>Date & Slot: <strong>{reservedApt.date} | {reservedApt.slotLabel}</strong></p>
          <p>Consultation Fee: <strong>Rs. {reservedApt.consultationFee}</strong> (50% Advance: Rs. {reservedApt.advanceRequired})</p>
        </div>

        <div className="grid gap-4 rounded-lg border border-mint-strong bg-mint/40 p-4 text-sm sm:grid-cols-2">
          <div className="flex flex-col items-center rounded-lg border border-line bg-white p-4 text-center">
            <p className="text-xs font-bold text-primary-deep">Scan UPI QR (Auto-fills Rs. {payAmount})</p>
            <div className="my-3 rounded-lg border border-line p-2">
              <QRCodeCanvas value={upiUri} size={160} level="M" />
            </div>
            <p className="text-xs text-ink">UPI ID: <strong>{upiId}</strong></p>
            <p className="mt-1 text-[11px] text-ink-muted">Exact due amount is embedded in QR.</p>
          </div>
          <div className="flex flex-col items-center rounded-lg border border-line bg-white p-4 text-center">
            <p className="text-xs font-bold text-primary-deep">Unique Booking QR Pass</p>
            <div className="my-3 rounded-lg border border-line p-2">
              <QRCodeCanvas value={bookingVerifyUrl} size={160} level="M" />
            </div>
            <p className="text-[11px] text-ink-muted">Scan to view booked patient, service, and total paid.</p>
          </div>
        </div>

        <form onSubmit={handlePaymentSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Payment Option</label>
            <select className="input-field" value={payStage} onChange={(e) => setPayStage(e.target.value)}>
              <option value="advance_50">50% Advance Payment (Rs. {reservedApt.advanceRequired}) - Secures Booking</option>
              <option value="full_100">100% Full Payment (Rs. {reservedApt.consultationFee}) - Unlocks Live Queue</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">
              Enter UPI UTR / Transaction Reference Number (Paying Rs. {payAmount})
            </label>
            <input
              type="text"
              className="input-field"
              placeholder="e.g., 435612987654"
              value={utrNumber}
              onChange={(e) => setUtrNumber(e.target.value)}
              required
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={submittingPay} className="btn-primary">
              <CreditCard className="h-4 w-4" />
              {submittingPay ? 'Submitting...' : 'Submit Payment Reference'}
            </button>
            <button type="button" onClick={() => { setReservedApt(null); if (onBooked) onBooked(); }} className="btn-secondary">
              Pay Later (Within 1 Hour)
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="card-surface p-6">
        <h2 className="text-lg font-bold text-ink">Book New Appointment</h2>
        <p className="mt-1 text-xs text-ink-muted">
          Patient: <strong>{patient?.fullName}</strong> ({patient?.patientId}) | Slots are held for 1 hour upon selection.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">1. Department</label>
            <select
              className="input-field"
              value={deptId}
              onChange={(e) => {
                setDeptId(e.target.value);
                setDoctorId('');
                setSlotStart('');
              }}
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.departmentId} value={d.departmentId}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">2. Doctor</label>
            <select
              className="input-field"
              value={doctorId}
              onChange={(e) => {
                setDoctorId(e.target.value);
                setSlotStart('');
              }}
            >
              <option value="">Select Doctor</option>
              {filteredDoctors.map((doc) => (
                <option key={doc.doctorId} value={doc.doctorId}>
                  {doc.name} (Rs. {doc.consultationFee})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">3. Appointment Date</label>
            <div className="relative">
              <input
                type="date"
                min={new Date().toISOString().slice(0, 10)}
                className="input-field"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setSlotStart('');
                }}
              />
            </div>
          </div>
        </div>

        {selectedDoctor ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-line bg-canvas p-4 text-xs">
            <div>
              <p className="text-sm font-bold text-ink">{selectedDoctor.name}</p>
              <p className="text-ink-muted">{selectedDoctor.qualification} | {selectedDoctor.specialization}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <span className="rounded-md bg-mint px-2.5 py-1 font-bold text-primary-deep">
                Fee: Rs. {selectedDoctor.consultationFee}
              </span>
              <span className="rounded-md border border-line bg-white px-2.5 py-1 font-semibold">
                50% Advance: Rs. {Math.ceil(selectedDoctor.consultationFee * 0.5)}
              </span>
              <span className="rounded-md border border-line bg-white px-2.5 py-1 font-semibold">
                {selectedDoctor.consultationDurationMinutes} min/slot
              </span>
            </div>
          </div>
        ) : null}
      </div>

      {doctorId ? (
        <div className="card-surface p-6">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold text-ink">
              <Clock className="h-4 w-4 text-primary-deep" />
              4. Select Available Time Slot
            </h3>
            {slotData ? (
              <span className="text-xs font-semibold text-ink-muted">
                {slotData.availableSlotsCount || 0} of {slotData.totalSlots || 0} slots open
              </span>
            ) : null}
          </div>

          <div className="mt-4">
            {loadingSlots ? (
              <PageLoader label="Calculating doctor slots..." />
            ) : !slotData || slotData.slots.length === 0 ? (
              <EmptyState title="No slots available on this date" description="Try selecting another working day." />
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                {slotData.slots.map((slot) => {
                  const chosen = slotStart === slot.slotStart;
                  return (
                    <button
                      key={slot.slotStart}
                      type="button"
                      disabled={!slot.available}
                      onClick={() => setSlotStart(slot.slotStart)}
                      className={`rounded-lg border p-3 text-left text-xs transition-colors ${
                        !slot.available
                          ? 'cursor-not-allowed border-line bg-slate-50 text-ink-muted opacity-55'
                          : chosen
                            ? 'border-primary bg-primary text-white'
                            : 'border-mint-strong bg-mint/40 hover:bg-mint text-ink'
                      }`}
                    >
                      <p className="font-bold">{slot.label}</p>
                      <p className="mt-0.5 text-[11px] opacity-90">{slot.available ? slot.session : slot.reason}</p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {slotStart ? (
            <div className="mt-5 space-y-4 border-t border-line pt-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">Reason / Symptoms Note (Optional)</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="Brief note for doctor"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
              <button type="button" disabled={reserving} onClick={handleReserveSlot} className="btn-primary">
                <Calendar className="h-4 w-4" />
                {reserving ? 'Reserving Slot...' : `Reserve ${slotStart} Slot & Continue to Payment`}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
