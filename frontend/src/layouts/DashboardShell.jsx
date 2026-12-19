import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X, LogOut, Globe, Eye, PhoneCall } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useApp } from '../contexts/AppContext.jsx';

export function DashboardShell({ title, roleLabel, navItems, activeTab, onSelectTab, children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { logout, userRecord, profile } = useAuth();
  const { language, setLanguage, largeText, setLargeText, highContrast, setHighContrast, hospitalSettings } = useApp();

  const displayName = profile?.fullName || profile?.name || userRecord?.email || 'User';

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* Mobile Backdrop */}
      {sidebarOpen ? (
        <div
          className="fixed inset-0 z-30 bg-ink/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-card transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-4">
          <Link to="/" className="flex items-center gap-2.5">
            <img src="/favicon-32x32.png" alt="MediNest" className="h-8 w-8 rounded-md object-contain" />
            <div>
              <p className="text-sm font-extrabold text-primary-deep">{hospitalSettings.hospitalName || 'MediNest'}</p>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">{roleLabel}</p>
            </div>
          </Link>
          <button type="button" onClick={() => setSidebarOpen(false)} className="rounded-md p-1 text-ink-muted lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                  active
                    ? 'bg-mint text-primary-deep font-semibold'
                    : 'text-ink-muted hover:bg-canvas hover:text-ink'
                }`}
              >
                {Icon ? <Icon className="h-4 w-4 shrink-0" /> : null}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-line p-3">
          <div className="mb-3 rounded-lg bg-canvas px-3 py-2">
            <p className="truncate text-xs font-bold text-ink">{displayName}</p>
            <p className="truncate text-[11px] text-ink-muted">{userRecord?.email}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold text-danger hover:bg-red-50"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex items-center justify-between border-b border-line bg-card/95 px-4 py-3 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-line p-2 text-ink lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-lg font-bold text-ink">{title}</h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLargeText((v) => !v)}
              title="Toggle Large Text Mode"
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                largeText ? 'border-primary bg-mint text-primary-deep' : 'border-line bg-canvas text-ink'
              }`}
            >
              A+
            </button>
            <button
              type="button"
              onClick={() => setHighContrast((v) => !v)}
              title="Toggle High Contrast Mode"
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                highContrast ? 'border-primary bg-mint text-primary-deep' : 'border-line bg-canvas text-ink'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
            </button>
            <div className="flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-2.5 py-1.5">
              <Globe className="h-3.5 w-3.5 text-primary-deep" />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                aria-label="Select Language"
                className="bg-transparent text-xs font-semibold text-ink focus:outline-none"
              >
                <option value="en">English</option>
                <option value="bn">বাংলা</option>
                <option value="hi">हिन्दी</option>
              </select>
            </div>
            <Link to="/" className="btn-secondary hidden px-3 py-1.5 text-xs sm:inline-flex">
              Public Site
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>

      {/* Emergency SOS Phone Dialer Button (Above WhatsApp) */}
      <a
        href={`tel:${String(hospitalSettings.emergencyPhone || hospitalSettings.phone || '+919330186436').replace(/[^\d+]/g, '')}`}
        aria-label="Emergency SOS Call +91 9330186436"
        title="Emergency SOS Call (+91 9330186436)"
        className="no-print fixed bottom-[76px] right-5 z-30 flex h-12 w-12 flex-col items-center justify-center rounded-xl border border-red-800 bg-red-600 text-white shadow-card transition-transform duration-150 hover:-translate-y-0.5 hover:bg-red-700 active:scale-95"
      >
        <PhoneCall className="h-4 w-4" aria-hidden="true" />
        <span className="mt-0.5 text-[9px] font-extrabold leading-none tracking-wider">SOS</span>
      </a>

      {/* WhatsApp Quick Support Button */}
      <a
        href={`https://wa.me/${String(hospitalSettings.whatsappNumber || '919330186436').replace(/[^\d]/g, '')}?text=${encodeURIComponent('Hello MediNest Hospital, I need assistance.')}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat on WhatsApp"
        title="Chat on WhatsApp"
        className="no-print fixed bottom-5 right-5 z-30 flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-700 bg-[#25D366] text-white shadow-card transition-transform duration-150 hover:-translate-y-0.5 hover:bg-success active:scale-95"
      >
        <svg viewBox="0 0 32 32" className="h-6 w-6 fill-current" aria-hidden="true">
          <path d="M16.04 2.67C8.68 2.67 2.7 8.65 2.7 16c0 2.35.61 4.64 1.78 6.67L2.6 29.4l6.9-1.81a13.26 13.26 0 0 0 6.54 1.71h.01c7.36 0 13.34-5.98 13.34-13.33 0-3.56-1.39-6.91-3.91-9.43A13.24 13.24 0 0 0 16.04 2.67zm7.76 18.92c-.33.93-1.91 1.78-2.64 1.89-.68.1-1.54.14-2.49-.16-.58-.18-1.32-.43-2.26-.84-3.98-1.72-6.58-5.73-6.78-6-.2-.26-1.62-2.16-1.62-4.12 0-1.96 1.03-2.92 1.39-3.32.36-.4.79-.5 1.06-.5.26 0 .53.01.76.02.24.01.57-.09.89.68.33.79 1.12 2.74 1.22 2.94.1.2.17.43.03.69-.13.27-.2.43-.4.66-.2.23-.42.51-.6.69-.2.2-.41.42-.18.82.23.4 1.03 1.7 2.21 2.75 1.52 1.35 2.8 1.77 3.2 1.97.4.2.63.17.86-.1.23-.26 1-1.16 1.26-1.56.27-.4.53-.33.89-.2.36.13 2.31 1.09 2.71 1.29.4.2.66.3.76.46.1.16.1.96-.23 1.89z" />
        </svg>
      </a>
    </div>
  );
}
