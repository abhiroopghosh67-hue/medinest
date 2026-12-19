import React, { useState } from 'react';
import { Lock, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useApp } from '../contexts/AppContext.jsx';
import { getApiError } from '../services/api.js';

const ROLE_META = {
  admin: {
    title: 'MediNest Admin Portal Login',
    subtitle: 'Authorized Hospital Administrators only. Enter your Admin Email ID and Password.',
  },
  doctor: {
    title: 'Doctor Portal Login',
    subtitle: 'Sign in with your Admin-provisioned Doctor Email ID and Password.',
  },
  receptionist: {
    title: 'Receptionist Desk Login',
    subtitle: 'Sign in with your Receptionist Email ID and Password.',
  },
  lab: {
    title: 'Laboratory Staff Login',
    subtitle: 'Sign in with your Laboratory Staff Email ID and Password.',
  },
  pharmacy: {
    title: 'Pharmacy Staff Login',
    subtitle: 'Sign in with your Pharmacy Staff Email ID and Password.',
  },
  billing: {
    title: 'Billing Department Login',
    subtitle: 'Sign in with your Billing Staff Email ID and Password.',
  },
  nursing: {
    title: 'Nursing Station Login',
    subtitle: 'Sign in with your Nursing Staff Email ID and Password.',
  },
};

export function RoleLoginGate({ expectedRole, wrongRoleMessage = '' }) {
  const { loginWithEmail, userRecord, firebaseUser, logout } = useAuth();
  const { notify } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const meta = ROLE_META[expectedRole] || {
    title: 'Authorized Staff Portal',
    subtitle: 'Enter your official Email ID and Password.',
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const data = await loginWithEmail(email, password);
      if (!data?.user || data.user.role !== expectedRole) {
        setErrorMsg(`This account (${data?.user?.role || 'unassigned'}) does not have ${expectedRole} portal access.`);
        await logout();
        return;
      }
      notify(`Signed in to ${expectedRole} portal.`, 'success');
    } catch (err) {
      setErrorMsg(getApiError(err, 'Invalid email ID or password.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <div className="card-surface w-full max-w-md p-8">
        <div className="flex items-center gap-3 border-b border-line pb-4">
          <img src="/favicon-32x32.png" alt="MediNest" className="h-9 w-9 rounded-lg border border-line object-contain" />
          <div>
            <h1 className="text-lg font-extrabold text-ink">{meta.title}</h1>
            <p className="text-xs text-ink-muted">MediNest Healthcare Platform</p>
          </div>
        </div>

        {wrongRoleMessage && firebaseUser ? (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-900">
            <p className="font-bold">Access Restricted</p>
            <p className="mt-1">{wrongRoleMessage}</p>
            <button type="button" onClick={logout} className="btn-secondary mt-3 w-full text-xs">
              <LogOut className="h-3.5 w-3.5" /> Sign Out Current Account ({userRecord?.email})
            </button>
          </div>
        ) : null}

        <p className="mt-4 text-xs text-ink-muted">{meta.subtitle}</p>

        {errorMsg ? (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-danger">
            {errorMsg}
          </div>
        ) : null}

        <form onSubmit={handleLogin} className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Email ID</label>
            <input
              type="email"
              className="input-field"
              placeholder="name@hospital.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Password</label>
            <input
              type="password"
              className="input-field"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5 text-sm">
            <Lock className="h-4 w-4" />
            {submitting ? 'Verifying Credentials...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-ink-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-primary-deep" />
          <span>Protected by Firebase Authentication & Role-Based Access Control</span>
        </div>
      </div>
    </div>
  );
}
