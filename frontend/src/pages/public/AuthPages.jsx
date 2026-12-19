import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { doc, setDoc } from 'firebase/firestore';
import { ShieldCheck, LogIn, UserPlus, CheckSquare } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useApp } from '../../contexts/AppContext.jsx';
import { db as firestoreDb } from '../../config/firebase.js';
import { api, getApiError } from '../../services/api.js';

export function LoginPage() {
  const { loginWithGoogle, userRecord, needsOnboarding } = useAuth();
  const { notify } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const redirectTarget = location.state?.redirectTo;

  const routeAfterLogin = (data) => {
    if (data?.redirected) return;
    if (data?.needsOnboarding) {
      navigate('/register', { replace: true });
      return;
    }
    const role = data?.user?.role;
    if (redirectTarget && role === 'patient') {
      navigate(redirectTarget, { replace: true });
      return;
    }
    if (role === 'admin') navigate('/admin', { replace: true });
    else if (role === 'doctor') navigate('/doctor', { replace: true });
    else if (role === 'receptionist') navigate('/receptionist', { replace: true });
    else if (['lab', 'pharmacy', 'billing', 'nursing'].includes(role)) navigate(`/${role}`, { replace: true });
    else navigate('/patient', { replace: true });
  };

  const handleGoogleSignIn = async () => {
    if (!termsAccepted || !privacyAccepted) {
      notify('Please accept both the Terms and Conditions and Privacy Policy first.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const data = await loginWithGoogle();
      if (!data?.redirected) {
        notify('Signed in with Google.', 'success');
        routeAfterLogin(data);
      }
    } catch (err) {
      notify(getApiError(err, 'Google sign-in failed.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (needsOnboarding) {
    navigate('/register');
    return null;
  }

  if (userRecord) {
    const dest =
      userRecord.role === 'admin'
        ? '/admin'
        : userRecord.role === 'doctor'
          ? '/doctor'
          : userRecord.role === 'receptionist'
            ? '/receptionist'
            : ['lab', 'pharmacy', 'billing', 'nursing'].includes(userRecord.role)
              ? `/${userRecord.role}`
              : '/patient';
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="card-surface p-8 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-success" />
          <h1 className="mt-3 text-xl font-bold text-ink">Already Signed In</h1>
          <p className="mt-1 text-sm text-ink-muted">Signed in as {userRecord.email} ({userRecord.role})</p>
          <Link to={dest} className="btn-primary mt-5 w-full">
            Go to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-12 sm:px-6">
      <div className="card-surface p-6 sm:p-8">
        <div className="space-y-5">
          <div>
            <h1 className="text-2xl font-extrabold text-ink">Patient Google Sign-In</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Accept both policies below to continue with Google and access appointment booking, live queues, and medical records.
            </p>
          </div>

          <div className="space-y-3 rounded-lg border border-line bg-canvas p-4 text-sm">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-line text-primary focus:ring-primary"
              />
              <span>
                I have read and accept the{' '}
                <Link to="/terms-and-conditions" target="_blank" className="font-semibold text-primary-deep underline">
                  Terms and Conditions
                </Link>
                .
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={privacyAccepted}
                onChange={(e) => setPrivacyAccepted(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-line text-primary focus:ring-primary"
              />
              <span>
                I have read and accept the{' '}
                <Link to="/privacy-policy" target="_blank" className="font-semibold text-primary-deep underline">
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
          </div>

          <button
            type="button"
            disabled={!termsAccepted || !privacyAccepted || submitting}
            onClick={handleGoogleSignIn}
            className="btn-primary w-full py-3"
          >
            <LogIn className="h-4 w-4" />
            {submitting ? 'Connecting to Google...' : 'Continue with Google'}
          </button>
          <p className="text-center text-xs text-ink-muted">
            Returning Google accounts reconnect automatically to their existing Patient ID.
          </p>
        </div>
      </div>
    </div>
  );
}

export function RegisterOnboardPage() {
  const { firebaseUser, needsOnboarding, userRecord, refreshMe } = useAuth();
  const { notify } = useApp();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    fullName: firebaseUser?.displayName || '',
    mobile: '',
    dob: '',
    gender: 'Male',
    address: '',
    emergencyContact: '',
    bloodGroup: '',
    allergiesText: '',
    contactEmail: firebaseUser?.email || '',
    preferredLanguage: 'en',
  });
  const [saving, setSaving] = useState(false);

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="card-surface p-8">
          <UserPlus className="mx-auto h-10 w-10 text-primary-deep" />
          <h1 className="mt-3 text-xl font-bold text-ink">Google Sign-In Required</h1>
          <p className="mt-2 text-sm text-ink-muted">Please sign in with Google first to create your Patient ID.</p>
          <Link to="/login" className="btn-primary mt-5 w-full">
            Go to Login
          </Link>
        </div>
      </div>
    );
  }

  if (!needsOnboarding && userRecord) {
    navigate('/patient', { replace: true });
    return null;
  }

  const submitOnboarding = async (e) => {
    e.preventDefault();
    setSaving(true);
    const allergies = form.allergiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      await api.post('/auth/patient-onboard', {
        fullName: form.fullName,
        mobile: form.mobile,
        dob: form.dob,
        gender: form.gender,
        address: form.address,
        emergencyContact: form.emergencyContact,
        bloodGroup: form.bloodGroup,
        allergies,
        contactEmail: form.contactEmail,
        preferredLanguage: form.preferredLanguage,
        termsAccepted: true,
        privacyAccepted: true,
      });
    } catch {
      // Fallback directly to Firestore when running statically without Node server
      if (!firestoreDb) {
        notify('Unable to complete patient onboarding.', 'error');
        setSaving(false);
        return;
      }
      const year = new Date().getFullYear();
      const rand = Math.random().toString(16).slice(2, 8).toUpperCase();
      const patientId = `MN-PAT-${year}-${rand}`;
      const now = new Date().toISOString();
      const birthYear = Number(String(form.dob).slice(0, 4));
      const age = !Number.isNaN(birthYear) && birthYear > 1900 ? Math.max(0, year - birthYear) : 0;

      await setDoc(doc(firestoreDb, 'patients', patientId), {
        patientId,
        uid: firebaseUser.uid,
        branchId: 'main-branch',
        fullName: form.fullName,
        googleName: firebaseUser.displayName || form.fullName,
        authEmail: firebaseUser.email || '',
        contactEmail: form.contactEmail || firebaseUser.email || '',
        mobile: form.mobile,
        dob: form.dob,
        age,
        gender: form.gender,
        address: form.address,
        emergencyContact: form.emergencyContact,
        bloodGroup: form.bloodGroup || '',
        allergies,
        photoUrl: '',
        qrToken: `MEDINEST:PATIENT:${patientId}`,
        preferredLanguage: form.preferredLanguage,
        termsAcceptedAt: now,
        privacyAcceptedAt: now,
        registrationSource: 'google_online',
        recordStatus: 'active',
        createdAt: now,
        updatedAt: now,
      });

      await setDoc(doc(firestoreDb, 'users', firebaseUser.uid), {
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        role: 'patient',
        patientId,
        preferredLanguage: form.preferredLanguage,
        status: 'active',
        branchId: 'main-branch',
        createdAt: now,
        updatedAt: now,
      });
    }

    await refreshMe(firebaseUser);
    notify('Patient registration completed. Your Patient ID and QR Code are ready.', 'success');
    navigate('/patient', { replace: true });
    setSaving(false);
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <div className="card-surface p-6 sm:p-8">
        <div className="flex items-center gap-2 text-primary-deep">
          <CheckSquare className="h-5 w-5" />
          <h1 className="text-2xl font-extrabold text-ink">Complete Your Patient Profile</h1>
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          Signed in as <strong>{firebaseUser.email}</strong>. Complete your profile to receive your unique Patient ID and QR Code.
        </p>

        <form onSubmit={submitOnboarding} className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Full Name</label>
            <input type="text" className="input-field" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Mobile Number</label>
            <input type="tel" className="input-field" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} required />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Date of Birth</label>
            <input type="date" className="input-field" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} required />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Gender</label>
            <select className="input-field" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
              <option value="Prefer not to say">Prefer not to say</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Blood Group</label>
            <input type="text" placeholder="e.g. O+" className="input-field" value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Emergency Contact</label>
            <input type="text" placeholder="Name & Phone" className="input-field" value={form.emergencyContact} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} required />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-ink">Residential Address</label>
            <input type="text" className="input-field" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} required />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Known Allergies (comma separated)</label>
            <input type="text" placeholder="Penicillin, Dust" className="input-field" value={form.allergiesText} onChange={(e) => setForm({ ...form, allergiesText: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Preferred Language</label>
            <select className="input-field" value={form.preferredLanguage} onChange={(e) => setForm({ ...form, preferredLanguage: e.target.value })}>
              <option value="en">English</option>
              <option value="bn">Bengali (বাংলা)</option>
              <option value="hi">Hindi (हिन्दी)</option>
            </select>
          </div>
          <div className="pt-2 sm:col-span-2">
            <button type="submit" disabled={saving} className="btn-primary w-full py-3">
              {saving ? 'Creating Patient Record...' : 'Generate My Patient ID & QR Code'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
