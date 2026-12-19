import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  Stethoscope,
  Building2,
  PhoneCall,
  Clock,
  ShieldCheck,
  FileText,
  QrCode,
  ArrowRight,
  MapPin,
  Mail,
  Send,
  Siren,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext.jsx';
import { api, getApiError } from '../../services/api.js';
import { CardGridSkeleton, EmptyState } from '../../components/Skeletons.jsx';

export function HomePage() {
  const { hospitalSettings, websiteSettings, departments, doctors, services, catalogLoading, notify } = useApp();
  const [contactForm, setContactForm] = useState({ name: '', username: '', email: '', phone: '', subject: '', message: '' });
  const [sendingContact, setSendingContact] = useState(false);
  const [lastWaUrl, setLastWaUrl] = useState('');

  const handleContactSubmit = async (e) => {
    e.preventDefault();
    setSendingContact(true);
    const waDigits = String(hospitalSettings.whatsappNumber || '919330186436').replace(/[^\d]/g, '') || '919330186436';
    const waText = [
      'New MediNest Inquiry:',
      `Name: ${contactForm.name}`,
      contactForm.username ? `Username: ${contactForm.username}` : null,
      `Email: ${contactForm.email}`,
      `Mobile: ${contactForm.phone}`,
      `Subject: ${contactForm.subject}`,
      `Message: ${contactForm.message}`,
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
          name: contactForm.name,
          username: contactForm.username,
          email: contactForm.email,
          mobile: contactForm.phone,
          subject: contactForm.subject,
          message: contactForm.message,
        }),
      });
      if (!resp.ok) throw new Error('Formspree submission failed.');
      api.post('/public/contact', contactForm).catch(() => {});
      notify('Your inquiry has been submitted to Formspree & WhatsApp (+91 9330186436).', 'success');
      setContactForm({ name: '', username: '', email: '', phone: '', subject: '', message: '' });
    } catch (err) {
      notify(getApiError(err, 'Unable to submit message.'), 'error');
    } finally {
      setSendingContact(false);
    }
  };

  const steps = [
    { step: '01', title: 'Select Department', desc: 'Choose the clinical specialty suited to your consultation.' },
    { step: '02', title: 'Choose Doctor', desc: 'Review qualifications, consultation duration, and exact fees.' },
    { step: '03', title: 'Select Date & Slot', desc: 'Pick an available time slot generated from doctor schedules.' },
    { step: '04', title: 'Complete Payment', desc: 'Reserve with 50% advance; complete 100% to unlock live queue access.' },
    { step: '05', title: 'Confirmation & QR ID', desc: 'Receive your Appointment ID, Patient ID, and scannable QR code.' },
    { step: '06', title: 'Track Live Queue', desc: 'Monitor current serving token and estimated waiting time.' },
  ];

  return (
    <div>
      {/* A. Hero Section */}
      <section className="border-b border-line bg-card">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:py-16">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-lg border border-mint-strong bg-mint px-3 py-1.5 text-xs font-semibold text-primary-deep">
              <ShieldCheck className="h-4 w-4" />
              <span>One Patient. One Platform. Complete Healthcare Management</span>
            </div>
            <h1 className="mt-4 text-3xl font-extrabold leading-tight text-ink sm:text-4xl lg:text-5xl">
              {websiteSettings.heroTitle}
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-muted">
              {websiteSettings.heroSubtitle}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/doctors" className="btn-primary px-5 py-3">
                <CalendarCheck className="h-4 w-4" />
                Book Appointment
              </Link>
              <Link to="/doctors" className="btn-secondary px-5 py-3">
                <Stethoscope className="h-4 w-4" />
                Find Doctor
              </Link>
              <Link to="/emergency" className="btn-secondary border-red-200 text-danger hover:bg-red-50 px-5 py-3">
                <Siren className="h-4 w-4" />
                Emergency Desk
              </Link>
            </div>
            <div className="mt-8 grid gap-4 border-t border-line pt-6 sm:grid-cols-3">
              <div className="flex items-center gap-2.5 text-sm text-ink-muted">
                <QrCode className="h-5 w-5 text-primary-deep" />
                <span>Unique Patient QR Identification</span>
              </div>
              <div className="flex items-center gap-2.5 text-sm text-ink-muted">
                <FileText className="h-5 w-5 text-primary-deep" />
                <span>Digital Prescriptions & Invoices</span>
              </div>
              <div className="flex items-center gap-2.5 text-sm text-ink-muted">
                <Clock className="h-5 w-5 text-primary-deep" />
                <span>Verified Slot & Queue Tracking</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="card-surface overflow-hidden bg-canvas p-6">
              {websiteSettings.heroImageUrl ? (
                <img
                  src={websiteSettings.heroImageUrl}
                  alt={hospitalSettings.hospitalName}
                  className="h-72 w-full rounded-lg object-cover"
                />
              ) : (
                <div className="flex flex-col items-center justify-center rounded-lg border border-line bg-white p-8 text-center">
                  <img src="/logo.png" alt="MediNest Brand" className="h-48 w-48 object-contain" />
                  <p className="mt-3 text-sm font-semibold text-primary-deep">
                    {hospitalSettings.hospitalName}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">{hospitalSettings.openingHours}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* B. Quick Information Section (Real Database Data Only) */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="card-surface p-5">
            <Building2 className="h-5 w-5 text-primary-deep" />
            <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">Active Departments</p>
            <p className="mt-1 text-2xl font-extrabold text-ink">{departments.length}</p>
          </div>
          <div className="card-surface p-5">
            <Stethoscope className="h-5 w-5 text-primary-deep" />
            <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">Active Doctors</p>
            <p className="mt-1 text-2xl font-extrabold text-ink">{doctors.length}</p>
          </div>
          <div className="card-surface p-5">
            <PhoneCall className="h-5 w-5 text-primary-deep" />
            <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">Hospital Contact</p>
            <p className="mt-1 text-sm font-bold text-ink">{hospitalSettings.phone}</p>
          </div>
          <div className="card-surface border-red-200 bg-red-50/40 p-5">
            <Siren className="h-5 w-5 text-danger" />
            <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-danger">Emergency Contact</p>
            <p className="mt-1 text-sm font-bold text-ink">{hospitalSettings.emergencyPhone}</p>
          </div>
          <div className="card-surface p-5">
            <Clock className="h-5 w-5 text-primary-deep" />
            <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">Working Hours</p>
            <p className="mt-1 text-sm font-bold text-ink">{hospitalSettings.openingHours}</p>
          </div>
        </div>
      </section>

      {/* C. About Hospital */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="card-surface grid gap-8 p-6 lg:grid-cols-3 lg:p-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">About MediNest</p>
            <h2 className="mt-2 text-2xl font-bold text-ink">Transparent Clinical Operations</h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">{websiteSettings.aboutText}</p>
          </div>
          <div className="rounded-lg border border-line bg-canvas p-5">
            <h3 className="text-base font-bold text-ink">Our Mission</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">{websiteSettings.mission}</p>
          </div>
          <div className="rounded-lg border border-line bg-mint/50 p-5">
            <h3 className="text-base font-bold text-ink">Our Vision</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">{websiteSettings.vision}</p>
          </div>
        </div>
      </section>

      {/* D. Departments Section */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">Clinical Specialties</p>
            <h2 className="mt-1 text-2xl font-bold text-ink">Hospital Departments</h2>
          </div>
          <Link to="/departments" className="btn-secondary text-xs">
            View All <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {catalogLoading ? (
          <CardGridSkeleton count={3} />
        ) : departments.length === 0 ? (
          <EmptyState
            title="Departments will appear here"
            description="Admin can configure active clinical departments from the Admin Panel."
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {departments.slice(0, 6).map((dept) => {
              const deptDocs = doctors.filter((d) => d.departmentId === dept.departmentId);
              return (
                <div key={dept.departmentId} className="card-surface flex flex-col justify-between p-5">
                  <div>
                    {dept.imageUrl ? (
                      <img src={dept.imageUrl} alt={dept.name} loading="lazy" className="mb-4 h-36 w-full rounded-lg object-cover" />
                    ) : null}
                    <h3 className="text-lg font-bold text-ink">{dept.name}</h3>
                    <p className="mt-2 text-sm text-ink-muted">{dept.description}</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
                    <span className="text-xs font-semibold text-primary-deep">
                      {deptDocs.length} Available Doctor{deptDocs.length === 1 ? '' : 's'}
                    </span>
                    <Link to={`/doctors?department=${dept.departmentId}`} className="btn-secondary px-3 py-1.5 text-xs">
                      View Department
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* E. Find Doctors Section */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">Medical Specialists</p>
            <h2 className="mt-1 text-2xl font-bold text-ink">Find Doctors</h2>
          </div>
          <Link to="/doctors" className="btn-secondary text-xs">
            All Doctors <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {catalogLoading ? (
          <CardGridSkeleton count={3} />
        ) : doctors.length === 0 ? (
          <EmptyState
            title="No doctors published yet"
            description="Once Admin provisions doctors and consultation schedules, they will appear automatically here."
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {doctors.slice(0, 6).map((doc) => (
              <div key={doc.doctorId} className="card-surface flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start gap-4">
                    {doc.photoUrl ? (
                      <img src={doc.photoUrl} alt={doc.name} loading="lazy" className="h-16 w-16 rounded-lg border border-line object-cover" />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-mint text-primary-deep">
                        <Stethoscope className="h-7 w-7" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-bold text-ink">{doc.name}</h3>
                      <p className="text-xs font-semibold text-primary">{doc.specialization}</p>
                      <p className="text-xs text-ink-muted">{doc.qualification}</p>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg bg-canvas p-3 text-xs">
                    <div>
                      <span className="text-ink-muted">Experience:</span>{' '}
                      <strong className="text-ink">{doc.experienceYears} yrs</strong>
                    </div>
                    <div>
                      <span className="text-ink-muted">Fee:</span>{' '}
                      <strong className="text-ink">Rs. {doc.consultationFee}</strong>
                    </div>
                    <div className="col-span-2">
                      <span className="text-ink-muted">Slot Capacity:</span>{' '}
                      <strong className="text-ink">
                        {doc.consultationDurationMinutes} min/patient ({doc.patientsPerHour || Math.floor(60 / (doc.consultationDurationMinutes || 15))} patients/hr)
                      </strong>
                    </div>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Link to={`/doctors/${doc.doctorId}`} className="btn-secondary px-3 py-2 text-xs">
                    View Profile
                  </Link>
                  <Link to={`/doctors/${doc.doctorId}`} className="btn-primary px-3 py-2 text-xs">
                    Book Slot
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* F. Hospital Services */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">Diagnostics & Care</p>
            <h2 className="mt-1 text-2xl font-bold text-ink">Hospital Services</h2>
          </div>
          <Link to="/services" className="btn-secondary text-xs">
            Explore Services <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {services.length === 0 ? (
          <EmptyState
            title="Hospital services ready for configuration"
            description="Admin can publish outpatient, laboratory, and diagnostic service pricing from the Services module."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {services.slice(0, 8).map((svc) => (
              <div key={svc.serviceId} className="card-surface p-5">
                {svc.imageUrl ? (
                  <img src={svc.imageUrl} alt={svc.name} loading="lazy" className="mb-3 h-32 w-full rounded-lg object-cover" />
                ) : null}
                <h3 className="text-base font-bold text-ink">{svc.name}</h3>
                <p className="mt-1 text-xs text-ink-muted">{svc.description}</p>
                <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs">
                  <span className="font-bold text-primary-deep">Rs. {svc.price}</span>
                  <span className="font-semibold text-success">{svc.available ? 'Available' : 'Unavailable'}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* G. Appointment Process */}
      <section className="border-y border-line bg-card py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mb-8">
            <p className="text-xs font-bold uppercase tracking-wider text-primary">How It Works</p>
            <h2 className="mt-1 text-2xl font-bold text-ink">Structured Appointment & Queue Workflow</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {steps.map((s) => (
              <div key={s.step} className="rounded-xl border border-line bg-canvas p-5">
                <span className="inline-block rounded-md bg-mint px-2.5 py-1 text-xs font-extrabold text-primary-deep">
                  Step {s.step}
                </span>
                <h3 className="mt-3 text-base font-bold text-ink">{s.title}</h3>
                <p className="mt-1.5 text-sm text-ink-muted">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* H. Emergency Information */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="rounded-xl border border-red-200 bg-red-50/60 p-6 lg:p-8">
          <div className="grid items-center gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <div className="flex items-center gap-2 text-danger">
                <Siren className="h-5 w-5" />
                <span className="text-xs font-bold uppercase tracking-wider">24x7 Emergency Assistance</span>
              </div>
              <h2 className="mt-2 text-2xl font-bold text-ink">Emergency & Ambulance Contact</h2>
              <p className="mt-2 text-sm text-ink-muted">{websiteSettings.emergencyInstructions}</p>
              <p className="mt-2 text-sm font-medium text-ink">Address: {hospitalSettings.address}</p>
            </div>
            <div className="space-y-2 rounded-lg border border-red-200 bg-white p-5">
              <p className="text-xs font-semibold text-ink-muted">Emergency Desk</p>
              <p className="text-lg font-extrabold text-danger">{hospitalSettings.emergencyPhone}</p>
              <p className="pt-2 text-xs font-semibold text-ink-muted">Ambulance Contact</p>
              <p className="text-base font-bold text-ink">{hospitalSettings.ambulancePhone}</p>
              <Link to="/emergency" className="btn-danger mt-3 w-full text-xs">
                Open Emergency Information
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* I. Contact Section */}
      <section className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="card-surface p-6">
            <h2 className="text-2xl font-bold text-ink">Contact MediNest</h2>
            <div className="mt-4 space-y-3 text-sm text-ink-muted">
              <p className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary-deep" />
                <span>{hospitalSettings.address}</span>
              </p>
              <p className="flex items-center gap-2.5">
                <PhoneCall className="h-4 w-4 shrink-0 text-primary-deep" />
                <span>{hospitalSettings.phone}</span>
              </p>
              <p className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 shrink-0 text-primary-deep" />
                <span>{hospitalSettings.email}</span>
              </p>
            </div>
            <div className="mt-5 overflow-hidden rounded-lg border border-line">
              <iframe
                title="MediNest Location Map"
                src={hospitalSettings.googleMapsEmbedUrl}
                className="h-64 w-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </div>

          <form onSubmit={handleContactSubmit} className="card-surface space-y-4 p-6">
            <h3 className="text-lg font-bold text-ink">Send an Inquiry</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">Full Name</label>
                <input
                  type="text"
                  name="name"
                  className="input-field"
                  value={contactForm.name}
                  onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">Username (Optional)</label>
                <input
                  type="text"
                  name="username"
                  className="input-field"
                  value={contactForm.username}
                  onChange={(e) => setContactForm({ ...contactForm, username: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-ink">Email Address</label>
              <input
                type="email"
                name="email"
                className="input-field"
                value={contactForm.email}
                onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                required
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">Phone Number</label>
                <input
                  type="tel"
                  className="input-field"
                  value={contactForm.phone}
                  onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">Subject</label>
                <input
                  type="text"
                  className="input-field"
                  value={contactForm.subject}
                  onChange={(e) => setContactForm({ ...contactForm, subject: e.target.value })}
                  required
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-ink">Message</label>
              <textarea
                rows={4}
                className="input-field"
                value={contactForm.message}
                onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                required
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={sendingContact} className="btn-primary">
                <Send className="h-4 w-4" />
                {sendingContact ? 'Sending...' : 'Send Message (Email & WhatsApp)'}
              </button>
              {lastWaUrl ? (
                <a href={lastWaUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary text-xs">
                  Open in WhatsApp (+91 9330186436)
                </a>
              ) : null}
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
