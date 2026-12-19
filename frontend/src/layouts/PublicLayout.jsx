import React, { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  Menu,
  X,
  PhoneCall,
  AlertTriangle,
  Globe,
  MessageSquare,
  CalendarPlus,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { AiHealthAssistant } from '../components/AiHealthAssistant.jsx';

export function PublicLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { hospitalSettings, websiteSettings, departments, language, setLanguage, t } = useApp();
  const { userRecord } = useAuth();

  const dashboardPath = userRecord
    ? userRecord.role === 'admin'
      ? '/admin'
      : userRecord.role === 'doctor'
        ? '/doctor'
        : userRecord.role === 'receptionist'
          ? '/receptionist'
          : '/patient'
    : '/login';

  const navLinks = [
    { to: '/', label: t('nav.home') },
    { to: '/about', label: t('nav.about') },
    { to: '/departments', label: t('nav.departments') },
    { to: '/doctors', label: t('nav.doctors') },
    { to: '/services', label: t('nav.services') },
    { to: '/emergency', label: t('nav.emergency') },
    { to: '/contact', label: t('nav.contact') },
  ];

  const emergencyDialHref = `tel:${String(hospitalSettings.emergencyPhone || hospitalSettings.phone || '+919330186436').replace(/[^\d+]/g, '')}`;
  const whatsappClean = String(hospitalSettings.whatsappNumber || '').replace(/[^\d]/g, '');
  const whatsappUrl = whatsappClean
    ? `https://wa.me/${whatsappClean}?text=${encodeURIComponent('Hello MediNest Hospital, I would like assistance with an appointment.')}`
    : null;

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      {/* Maintenance Notice Banner */}
      {websiteSettings.maintenanceMode ? (
        <div className="border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-center text-sm font-medium text-amber-950">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
            <span>{websiteSettings.maintenanceMessage}</span>
          </div>
        </div>
      ) : null}

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-line bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <img src="/logo.png" alt="MediNest Logo" className="h-10 w-10 rounded-lg object-cover border border-line" />
            <div className="leading-tight">
              <span className="block text-base font-extrabold text-primary-deep">
                {hospitalSettings.hospitalName || t('brand')}
              </span>
              <span className="block text-[11px] font-medium text-ink-muted">
                {hospitalSettings.tagline || t('tagline')}
              </span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-5 lg:flex">
            {navLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `text-sm font-medium transition-colors ${
                    isActive ? 'font-semibold text-primary-deep' : 'text-ink-muted hover:text-ink'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Actions */}
          <div className="hidden items-center gap-2.5 lg:flex">
            <div className="flex items-center gap-1 rounded-lg border border-line bg-canvas px-2 py-1.5">
              <Globe className="h-3.5 w-3.5 text-primary-deep" />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                aria-label="Language"
                className="bg-transparent text-xs font-semibold text-ink focus:outline-none"
              >
                <option value="en">EN</option>
                <option value="bn">বাংলা</option>
                <option value="hi">हिन्दी</option>
              </select>
            </div>
            <Link to={dashboardPath} className="btn-secondary px-3.5 py-2 text-xs">
              <UserCheck className="h-4 w-4" />
              {userRecord ? 'My Dashboard' : t('nav.login')}
            </Link>
            <Link
              to={userRecord?.role === 'patient' ? '/patient?tab=book' : '/doctors'}
              className="btn-primary px-3.5 py-2 text-xs"
            >
              <CalendarPlus className="h-4 w-4" />
              {t('nav.book')}
            </Link>
          </div>

          {/* Mobile Hamburger */}
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="rounded-lg border border-line p-2 text-ink lg:hidden"
            aria-label="Toggle Menu"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {menuOpen ? (
          <div className="border-t border-line bg-card px-4 py-4 lg:hidden">
            <div className="flex flex-col gap-2">
              {navLinks.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-2 text-sm font-medium ${
                      isActive ? 'bg-mint text-primary-deep font-semibold' : 'text-ink-muted hover:bg-canvas'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <div className="mt-2 flex items-center justify-between border-t border-line pt-3">
                <span className="text-xs font-semibold text-ink-muted">{t('common.language')}</span>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs font-semibold"
                >
                  <option value="en">English</option>
                  <option value="bn">বাংলা</option>
                  <option value="hi">हिन्दी</option>
                </select>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Link to={dashboardPath} onClick={() => setMenuOpen(false)} className="btn-secondary text-xs">
                  {userRecord ? 'Dashboard' : t('nav.login')}
                </Link>
                <Link to="/doctors" onClick={() => setMenuOpen(false)} className="btn-primary text-xs">
                  {t('nav.book')}
                </Link>
              </div>
            </div>
          </div>
        ) : null}
      </header>

      {/* Main Content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* AI Healthcare Information Assistant */}
      <AiHealthAssistant />

      {/* Emergency SOS Phone Dialer Button (Above WhatsApp) */}
      <a
        href={emergencyDialHref}
        aria-label="Emergency SOS Call +91 9330186436"
        title="Emergency SOS Call (+91 9330186436)"
        className="fixed bottom-[76px] right-5 z-30 flex h-12 w-12 flex-col items-center justify-center rounded-xl border border-red-800 bg-red-600 text-white shadow-card transition-transform duration-150 hover:-translate-y-0.5 hover:bg-red-700 active:scale-95"
      >
        <PhoneCall className="h-4 w-4" aria-hidden="true" />
        <span className="mt-0.5 text-[9px] font-extrabold leading-none tracking-wider">SOS</span>
      </a>

      {/* WhatsApp Quick Support Button (Icon Only) */}
      {whatsappUrl ? (
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat on WhatsApp"
          title="Chat on WhatsApp"
          className="fixed bottom-5 right-5 z-30 flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-700 bg-[#25D366] text-white shadow-card transition-transform duration-150 hover:-translate-y-0.5 hover:bg-success active:scale-95"
        >
          <svg viewBox="0 0 32 32" className="h-6 w-6 fill-current" aria-hidden="true">
            <path d="M16.04 2.67C8.68 2.67 2.7 8.65 2.7 16c0 2.35.61 4.64 1.78 6.67L2.6 29.4l6.9-1.81a13.26 13.26 0 0 0 6.54 1.71h.01c7.36 0 13.34-5.98 13.34-13.33 0-3.56-1.39-6.91-3.91-9.43A13.24 13.24 0 0 0 16.04 2.67zm7.76 18.92c-.33.93-1.91 1.78-2.64 1.89-.68.1-1.54.14-2.49-.16-.58-.18-1.32-.43-2.26-.84-3.98-1.72-6.58-5.73-6.78-6-.2-.26-1.62-2.16-1.62-4.12 0-1.96 1.03-2.92 1.39-3.32.36-.4.79-.5 1.06-.5.26 0 .53.01.76.02.24.01.57-.09.89.68.33.79 1.12 2.74 1.22 2.94.1.2.17.43.03.69-.13.27-.2.43-.4.66-.2.23-.42.51-.6.69-.2.2-.41.42-.18.82.23.4 1.03 1.7 2.21 2.75 1.52 1.35 2.8 1.77 3.2 1.97.4.2.63.17.86-.1.23-.26 1-1.16 1.26-1.56.27-.4.53-.33.89-.2.36.13 2.31 1.09 2.71 1.29.4.2.66.3.76.46.1.16.1.96-.23 1.89z" />
          </svg>
        </a>
      ) : null}

      {/* Footer */}
      <footer className="border-t border-line bg-card">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-4">
          <div>
            <div className="flex items-center gap-2.5">
              <img src="/logo.png" alt="MediNest" className="h-10 w-10 rounded-lg border border-line object-cover" />
              <div>
                <p className="text-base font-extrabold text-primary-deep">{hospitalSettings.hospitalName}</p>
                <p className="text-xs text-ink-muted">{hospitalSettings.tagline}</p>
              </div>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              {websiteSettings.vision || 'One Patient. One Platform. Complete Healthcare Management.'}
            </p>
          </div>

          <div>
            <h4 className="text-sm font-bold text-ink">Quick Links</h4>
            <ul className="mt-3 space-y-2 text-sm text-ink-muted">
              <li><Link to="/about" className="hover:text-primary-deep">About Us</Link></li>
              <li><Link to="/doctors" className="hover:text-primary-deep">Find Doctors</Link></li>
              <li><Link to="/services" className="hover:text-primary-deep">Hospital Services</Link></li>
              <li><Link to="/contact" className="hover:text-primary-deep">Contact Us</Link></li>
              <li><Link to="/login" className="hover:text-primary-deep">Staff & Patient Login</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-bold text-ink">Departments</h4>
            <ul className="mt-3 space-y-2 text-sm text-ink-muted">
              {(departments.length > 0
                ? departments.slice(0, 5)
                : [
                    { departmentId: '1', name: 'General Medicine' },
                    { departmentId: '2', name: 'Cardiology' },
                    { departmentId: '3', name: 'Pediatrics' },
                    { departmentId: '4', name: 'Orthopedics' },
                  ]
              ).map((d) => (
                <li key={d.departmentId}>
                  <Link to="/departments" className="hover:text-primary-deep">{d.name}</Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-bold text-ink">Contact & Emergency</h4>
            <div className="mt-3 space-y-2 text-sm text-ink-muted">
              <p>{hospitalSettings.address}</p>
              <p>General: {hospitalSettings.phone}</p>
              <p className="flex items-center gap-1.5 font-semibold text-danger">
                <PhoneCall className="h-4 w-4" />
                Emergency: {hospitalSettings.emergencyPhone}
              </p>
              <p>Email: {hospitalSettings.email}</p>
            </div>
          </div>
        </div>

        <div className="border-t border-line bg-canvas px-4 py-4">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 text-xs text-ink-muted sm:flex-row sm:px-2">
            <p>© {new Date().getFullYear()} {hospitalSettings.hospitalName}. All rights reserved.</p>
            <div className="flex items-center gap-4">
              <Link to="/privacy-policy" className="hover:text-ink">Privacy Policy</Link>
              <Link to="/terms-and-conditions" className="hover:text-ink">Terms & Conditions</Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
