import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Stethoscope,
  Clock,
  Calendar,
  Siren,
  MapPin,
  PhoneCall,
  Mail,
  Send,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext.jsx';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { api, getApiError } from '../../services/api.js';
import { generateLocalDoctorSlots } from '../../utils/slotEngine.js';
import { EmptyState, PageLoader } from '../../components/Skeletons.jsx';

export function AboutPage() {
  const { hospitalSettings, websiteSettings } = useApp();
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-12 sm:px-6">
      <div className="card-surface p-8">
        <p className="text-xs font-bold uppercase tracking-wider text-primary">About Us</p>
        <h1 className="mt-2 text-3xl font-extrabold text-ink">{hospitalSettings.hospitalName}</h1>
        <p className="mt-4 text-base leading-relaxed text-ink-muted">{websiteSettings.aboutText}</p>
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <div className="rounded-lg border border-line bg-canvas p-5">
            <h2 className="text-lg font-bold text-ink">Mission</h2>
            <p className="mt-2 text-sm text-ink-muted">{websiteSettings.mission}</p>
          </div>
          <div className="rounded-lg border border-line bg-mint/50 p-5">
            <h2 className="text-lg font-bold text-ink">Vision</h2>
            <p className="mt-2 text-sm text-ink-muted">{websiteSettings.vision}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function DepartmentsPage() {
  const { departments, doctors, catalogLoading } = useApp();
  if (catalogLoading) return <PageLoader label="Loading departments..." />;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold text-ink">Our Departments</h1>
      <p className="mt-2 text-sm text-ink-muted">Explore active clinical specialties and assigned medical specialists.</p>
      <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {departments.length === 0 ? (
          <div className="sm:col-span-2 lg:col-span-3">
            <EmptyState title="No departments found" description="Departments configured by Admin will appear here." />
          </div>
        ) : (
          departments.map((d) => {
            const deptDoctors = doctors.filter((doc) => doc.departmentId === d.departmentId || doc.departmentName === d.name);
            return (
              <div key={d.departmentId} className="card-surface flex flex-col justify-between p-6">
                <div>
                  {d.imageUrl ? (
                    <img src={d.imageUrl} alt={d.name} className="mb-4 h-40 w-full rounded-lg object-cover" />
                  ) : null}
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-xl font-bold text-ink">{d.name}</h2>
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                      {d.status || 'active'}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-ink-muted">{d.description}</p>
                  <div className="mt-3 space-y-1 rounded-lg bg-canvas p-3 text-xs text-ink-muted">
                    <p>Department Head: <strong className="text-ink">{d.departmentHead || 'To be assigned'}</strong></p>
                    <p>Assigned Doctors: <strong className="text-ink">{deptDoctors.length > 0 ? deptDoctors.map((x) => x.name).join(', ') : 'Assigned via Admin'}</strong></p>
                    {Array.isArray(d.availableServices) && d.availableServices.length > 0 ? (
                      <p>Services: <strong className="text-ink">{d.availableServices.join(', ')}</strong></p>
                    ) : null}
                    <p>Hours: <strong className="text-ink">{d.operatingHours || 'Standard Hospital Hours'}</strong></p>
                    <p>Contact: <strong className="text-ink">{d.contact || '+91 9330186436'}</strong></p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
                  <span className="text-xs font-semibold text-primary-deep">{deptDoctors.length} Doctor(s)</span>
                  <Link to={`/doctors?department=${d.departmentId}`} className="btn-primary px-3 py-1.5 text-xs">
                    Browse Doctors
                  </Link>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function DoctorsPage() {
  const { doctors, departments, catalogLoading } = useApp();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState(searchParams.get('department') || '');

  if (catalogLoading) return <PageLoader label="Loading doctors directory..." />;

  const filtered = doctors.filter((doc) => {
    const matchDept = !deptFilter || doc.departmentId === deptFilter;
    const q = search.toLowerCase();
    const matchQ =
      !q ||
      (doc.name || '').toLowerCase().includes(q) ||
      (doc.specialization || '').toLowerCase().includes(q) ||
      (doc.departmentName || '').toLowerCase().includes(q);
    return matchDept && matchQ;
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-ink">Find Doctors</h1>
          <p className="mt-1 text-sm text-ink-muted">Select a specialist to view real-time available appointment slots.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            placeholder="Search doctor or specialty..."
            className="input-field w-60"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className="input-field w-52" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.departmentId} value={d.departmentId}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.length === 0 ? (
          <div className="sm:col-span-2 lg:col-span-3">
            <EmptyState title="No matching doctors" description="Try clearing the search or department filter." />
          </div>
        ) : (
          filtered.map((doc) => (
            <div key={doc.doctorId} className="card-surface flex flex-col justify-between p-6">
              <div>
                <div className="flex items-start gap-4">
                  {doc.photoUrl ? (
                    <img src={doc.photoUrl} alt={doc.name} className="h-16 w-16 rounded-lg border border-line object-cover" />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-mint text-primary-deep">
                      <Stethoscope className="h-7 w-7" />
                    </div>
                  )}
                  <div>
                    <h2 className="text-lg font-bold text-ink">{doc.name}</h2>
                    <p className="text-xs font-semibold text-primary">{doc.specialization}</p>
                    <p className="text-xs text-ink-muted">{doc.qualification}</p>
                  </div>
                </div>
                <p className="mt-3 text-xs text-ink-muted">{doc.bio || 'Clinical specialist at MediNest Hospital.'}</p>
                <div className="mt-4 space-y-1 rounded-lg bg-canvas p-3 text-xs">
                  <p>Department: <strong>{doc.departmentName || doc.departmentId}</strong></p>
                  <p>Consultation Fee: <strong>Rs. {doc.consultationFee}</strong> (50% advance: Rs. {Math.ceil(doc.consultationFee * 0.5)})</p>
                  <p>Duration: <strong>{doc.consultationDurationMinutes} min/patient</strong> ({doc.patientsPerHour || Math.floor(60 / (doc.consultationDurationMinutes || 15))}/hr)</p>
                </div>
              </div>
              <Link to={`/doctors/${doc.doctorId}`} className="btn-primary mt-4 w-full text-xs">
                View Profile & Available Slots
              </Link>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function DoctorDetailsPage() {
  const { doctorId } = useParams();
  const navigate = useNavigate();
  const { doctors, websiteSettings, notify } = useApp();
  const { userRecord } = useAuth();
  const doctor = doctors.find((d) => d.doctorId === doctorId);

  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [slotData, setSlotData] = useState(null);
  const [loadingSlots, setLoadingSlots] = useState(false);

  useEffect(() => {
    if (!doctorId) return;
    setLoadingSlots(true);
    api
      .get(`/public/doctors/${doctorId}/slots?date=${selectedDate}`)
      .then(({ data }) => setSlotData(data))
      .catch(() => {
        if (doctor) {
          setSlotData(generateLocalDoctorSlots(doctor, selectedDate));
        }
      })
      .finally(() => setLoadingSlots(false));
  }, [doctorId, selectedDate, doctor]);

  if (!doctor) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <EmptyState
          title="Doctor not found"
          description="The requested doctor profile is unavailable or inactive."
          action={<Link to="/doctors" className="btn-secondary">Back to Doctors</Link>}
        />
      </div>
    );
  }

  const handleBookSlot = (slotStart) => {
    if (websiteSettings.maintenanceMode) {
      notify(websiteSettings.maintenanceMessage, 'error');
      return;
    }
    if (!userRecord) {
      navigate('/login', { state: { redirectTo: `/patient?tab=book&doctorId=${doctorId}&date=${selectedDate}&slot=${slotStart}` } });
      return;
    }
    if (userRecord.role === 'patient') {
      navigate(`/patient?tab=book&doctorId=${doctorId}&date=${selectedDate}&slot=${slotStart}`);
    } else if (userRecord.role === 'receptionist') {
      navigate(`/receptionist?tab=book&doctorId=${doctorId}&date=${selectedDate}&slot=${slotStart}`);
    } else {
      notify('Please sign in with a Patient or Receptionist account to book appointments.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <Link to="/doctors" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-deep hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Doctor Directory
      </Link>

      <div className="card-surface p-6 lg:p-8">
        <div className="flex flex-wrap items-start gap-6">
          {doctor.photoUrl ? (
            <img src={doctor.photoUrl} alt={doctor.name} className="h-28 w-28 rounded-xl border border-line object-cover" />
          ) : (
            <div className="flex h-28 w-28 items-center justify-center rounded-xl bg-mint text-primary-deep">
              <Stethoscope className="h-12 w-12" />
            </div>
          )}
          <div className="flex-1">
            <h1 className="text-2xl font-extrabold text-ink">{doctor.name}</h1>
            <p className="text-sm font-semibold text-primary">{doctor.specialization} | {doctor.departmentName}</p>
            <p className="mt-1 text-sm text-ink-muted">{doctor.qualification} ({doctor.experienceYears} years experience)</p>
            <p className="mt-3 text-sm text-ink-muted">{doctor.bio}</p>
            <div className="mt-4 flex flex-wrap gap-3 text-xs">
              <span className="rounded-md bg-mint px-3 py-1.5 font-bold text-primary-deep">
                Consultation Fee: Rs. {doctor.consultationFee}
              </span>
              <span className="rounded-md border border-line bg-canvas px-3 py-1.5 font-semibold text-ink">
                {doctor.consultationDurationMinutes} mins/patient ({doctor.patientsPerHour} patients/hr)
              </span>
              <span className="rounded-md border border-line bg-canvas px-3 py-1.5 font-semibold text-ink">
                Days: {(doctor.availableDays || []).join(', ')}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="card-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
          <div>
            <h2 className="text-lg font-bold text-ink">Available Appointment Slots</h2>
            <p className="text-xs text-ink-muted">
              Selected slot is held for 1 hour. 50% advance secures booking; 100% payment unlocks your live queue position.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-primary-deep" />
            <input
              type="date"
              min={new Date().toISOString().slice(0, 10)}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="input-field w-auto"
            />
          </div>
        </div>

        <div className="mt-5">
          {loadingSlots ? (
            <PageLoader label="Generating available slots..." />
          ) : !slotData || slotData.slots.length === 0 ? (
            <EmptyState
              title="No slots on this date"
              description={slotData?.isDayOff ? 'The doctor is off or date is blocked.' : 'Select another working day.'}
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-3 md:grid-cols-4">
              {slotData.slots.map((slot) => (
                <button
                  key={slot.slotStart}
                  type="button"
                  disabled={!slot.available}
                  onClick={() => handleBookSlot(slot.slotStart)}
                  className={`rounded-lg border p-3 text-left text-xs transition-colors ${
                    slot.available
                      ? 'border-mint-strong bg-mint/40 hover:bg-mint text-ink'
                      : 'cursor-not-allowed border-line bg-slate-50 text-ink-muted opacity-60'
                  }`}
                >
                  <p className="font-bold">{slot.label}</p>
                  <p className="mt-1 text-[11px]">{slot.available ? `${slot.session} - Available` : slot.reason}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ServicesPage() {
  const { services, labServices, catalogLoading } = useApp();
  if (catalogLoading) return <PageLoader label="Loading hospital services..." />;

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-3xl font-extrabold text-ink">Hospital Services</h1>
        <p className="mt-2 text-sm text-ink-muted">Clinical and diagnostic services configured by MediNest administration.</p>
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {services.length === 0 ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <EmptyState title="No services configured yet" description="Admin can add hospital services from the Admin Panel." />
            </div>
          ) : (
            services.map((s) => (
              <div key={s.serviceId} className="card-surface p-5">
                {s.imageUrl ? <img src={s.imageUrl} alt={s.name} className="mb-3 h-36 w-full rounded-lg object-cover" /> : null}
                <h2 className="text-lg font-bold text-ink">{s.name}</h2>
                <p className="text-xs font-semibold text-primary">{s.category}</p>
                <p className="mt-2 text-sm text-ink-muted">{s.description}</p>
                <p className="mt-4 text-sm font-bold text-primary-deep">Fee: Rs. {s.price}</p>
              </div>
            ))
          )}
        </div>
      </div>

      {labServices.length > 0 ? (
        <div>
          <h2 className="text-2xl font-bold text-ink">Laboratory Services</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {labServices.map((lab) => (
              <div key={lab.labServiceId} className="card-surface p-5">
                <h3 className="text-base font-bold text-ink">{lab.name}</h3>
                <p className="text-xs text-ink-muted">{lab.category} | Turnaround: {lab.turnaroundTime}</p>
                <p className="mt-3 text-sm font-bold text-primary-deep">Rs. {lab.price}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function EmergencyPage() {
  const { hospitalSettings, websiteSettings, notify } = useApp();
  const [form, setForm] = useState({ patientName: '', phone: '', location: '', notes: '' });
  const [submitting, setSubmitting] = useState(false);

  const submitEmergency = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const { data } = await api.post('/public/emergency-callback', form);
      notify(data.message, 'success');
      setForm({ patientName: '', phone: '', location: '', notes: '' });
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <div className="rounded-xl border border-red-200 bg-red-50/70 p-8">
        <div className="flex items-center gap-2 text-danger">
          <Siren className="h-6 w-6" />
          <h1 className="text-2xl font-extrabold text-ink">Emergency Information</h1>
        </div>
        <p className="mt-3 text-sm text-ink-muted">{websiteSettings.emergencyInstructions}</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-red-200 bg-white p-4">
            <p className="text-xs font-semibold text-ink-muted">Hospital Emergency Desk</p>
            <p className="mt-1 text-lg font-extrabold text-danger">{hospitalSettings.emergencyPhone}</p>
          </div>
          <div className="rounded-lg border border-red-200 bg-white p-4">
            <p className="text-xs font-semibold text-ink-muted">Ambulance Contact</p>
            <p className="mt-1 text-lg font-extrabold text-ink">{hospitalSettings.ambulancePhone}</p>
          </div>
          <div className="rounded-lg border border-line bg-white p-4">
            <p className="text-xs font-semibold text-ink-muted">Hospital Address</p>
            <p className="mt-1 text-sm font-semibold text-ink">{hospitalSettings.address}</p>
          </div>
        </div>
      </div>

      <form onSubmit={submitEmergency} className="card-surface space-y-4 p-6">
        <h2 className="text-lg font-bold text-ink">Request Emergency Callback from Triage Desk</h2>
        <p className="text-xs text-ink-muted">
          This logs a priority callback ticket for our reception desk. For life-threatening cases, call the emergency phone directly.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <input
            type="text"
            placeholder="Patient Name"
            className="input-field"
            value={form.patientName}
            onChange={(e) => setForm({ ...form, patientName: e.target.value })}
            required
          />
          <input
            type="tel"
            placeholder="Contact Mobile Number"
            className="input-field"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            required
          />
        </div>
        <input
          type="text"
          placeholder="Current Location / Landmark"
          className="input-field"
          value={form.location}
          onChange={(e) => setForm({ ...form, location: e.target.value })}
          required
        />
        <textarea
          rows={3}
          placeholder="Symptoms or emergency details"
          className="input-field"
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
        />
        <button type="submit" disabled={submitting} className="btn-danger">
          {submitting ? 'Submitting...' : 'Log Emergency Callback Request'}
        </button>
      </form>
    </div>
  );
}

export function ContactPage() {
  const { hospitalSettings, notify } = useApp();
  const [form, setForm] = useState({ name: '', username: '', email: '', phone: '', subject: '', message: '' });
  const [loading, setLoading] = useState(false);
  const [lastWaUrl, setLastWaUrl] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    const waDigits = String(hospitalSettings.whatsappNumber || '919330186436').replace(/[^\d]/g, '') || '919330186436';
    const waText = [
      'New MediNest Inquiry:',
      `Name: ${form.name}`,
      form.username ? `Username: ${form.username}` : null,
      `Email: ${form.email}`,
      `Mobile: ${form.phone}`,
      `Subject: ${form.subject}`,
      `Message: ${form.message}`,
    ]
      .filter(Boolean)
      .join('\n');
    const waUrl = `https://wa.me/${waDigits}?text=${encodeURIComponent(waText)}`;
    setLastWaUrl(waUrl);
    window.open(waUrl, '_blank', 'noopener,noreferrer');

    try {
      const resp = await fetch('https://formspree.io/f/xljnwzny', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          username: form.username,
          email: form.email,
          mobile: form.phone,
          subject: form.subject,
          message: form.message,
        }),
      });
      if (!resp.ok) throw new Error('Formspree submission failed.');
      api.post('/public/contact', form).catch(() => {});
      notify('Message sent to Formspree & WhatsApp (+91 9330186436).', 'success');
      setForm({ name: '', username: '', email: '', phone: '', subject: '', message: '' });
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold text-ink">Contact Us</h1>
      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <div className="card-surface space-y-4 p-6">
          <p className="flex items-start gap-3 text-sm"><MapPin className="mt-0.5 h-4 w-4 text-primary-deep" />{hospitalSettings.address}</p>
          <p className="flex items-center gap-3 text-sm"><PhoneCall className="h-4 w-4 text-primary-deep" />{hospitalSettings.phone}</p>
          <p className="flex items-center gap-3 text-sm"><Mail className="h-4 w-4 text-primary-deep" />{hospitalSettings.email}</p>
          <iframe
            title="Hospital Map"
            src={hospitalSettings.googleMapsEmbedUrl}
            className="h-72 w-full rounded-lg border border-line"
            loading="lazy"
          />
        </div>
        <form onSubmit={submit} className="card-surface space-y-4 p-6">
          <h2 className="text-lg font-bold text-ink">Write to Us</h2>
          <input type="text" name="name" placeholder="Your Name" className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <input type="text" name="username" placeholder="Username (Optional)" className="input-field" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          <input type="email" name="email" placeholder="Your Email" className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <input type="tel" name="mobile" placeholder="Mobile Number" className="input-field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
          <input type="text" name="subject" placeholder="Subject" className="input-field" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required />
          <textarea name="message" rows={4} placeholder="Message" className="input-field" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required />
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={loading} className="btn-primary">
              <Send className="h-4 w-4" />
              {loading ? 'Sending...' : 'Submit Inquiry (Email & WhatsApp)'}
            </button>
            {lastWaUrl ? (
              <a href={lastWaUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary text-xs">
                Open in WhatsApp (+91 9330186436)
              </a>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}

export function PrivacyPolicyPage() {
  const { hospitalSettings } = useApp();
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <div className="card-surface space-y-5 p-8">
        <div className="flex items-center gap-2 text-primary-deep">
          <ShieldCheck className="h-6 w-6" />
          <h1 className="text-3xl font-extrabold text-ink">Privacy Policy</h1>
        </div>
        <p className="text-xs text-ink-muted">Effective Date: {new Date().getFullYear()} | {hospitalSettings.hospitalName}</p>
        <section className="space-y-2 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-base font-bold text-ink">1. Information We Collect</h2>
          <p>
            MediNest collects personal identification details (name, contact number, date of birth, address, emergency contact)
            and clinical records (appointments, prescriptions, laboratory reports, and billing records) strictly for providing
            healthcare and hospital administration services.
          </p>
        </section>
        <section className="space-y-2 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-base font-bold text-ink">2. Role-Based Access & Medical Confidentiality</h2>
          <p>
            Patients only access their own records. Doctors only access medical histories of patients assigned to them.
            Receptionists do not have access to private clinical notes or full medical history. QR codes contain only a patient
            reference identifier and require authenticated hospital staff login to resolve.
          </p>
        </section>
        <section className="space-y-2 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-base font-bold text-ink">3. Data Retention & Contact</h2>
          <p>
            In-app notifications expire automatically after 30 days. Prescriptions and invoices are retained securely for
            clinical continuity and audit compliance. For privacy inquiries, contact {hospitalSettings.email}.
          </p>
        </section>
      </div>
    </div>
  );
}

export function TermsPage() {
  const { hospitalSettings } = useApp();
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <div className="card-surface space-y-5 p-8">
        <h1 className="text-3xl font-extrabold text-ink">Terms and Conditions</h1>
        <p className="text-xs text-ink-muted">Last Updated: {new Date().getFullYear()} | {hospitalSettings.hospitalName}</p>
        <section className="space-y-2 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-base font-bold text-ink">1. Appointment Booking & 1-Hour Slot Hold</h2>
          <p>
            Selected appointment slots are temporarily reserved for one hour. If the required 50% advance payment is not
            submitted within one hour, the slot is automatically released.
          </p>
        </section>
        <section className="space-y-2 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-base font-bold text-ink">2. Full Payment Requirement for Live Queue Access</h2>
          <p>
            A verified 50% advance payment secures the appointment booking. However, 100% of the consultation fee must be paid
            and verified before a patient enters the active consultation queue or can be called by the doctor.
          </p>
        </section>
        <section className="space-y-2 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-base font-bold text-ink">3. Cancellation & Refund Policy</h2>
          <p>
            Patients may cancel an appointment at least 24 hours before the scheduled slot time. Approved refunds follow a
            90% refund and 10% deduction policy, processed manually by Administration within 7 to 14 business days.
          </p>
        </section>
      </div>
    </div>
  );
}
