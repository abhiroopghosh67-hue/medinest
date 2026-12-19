import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X, LogOut, Globe, Eye } from 'lucide-react';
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
    </div>
  );
}
