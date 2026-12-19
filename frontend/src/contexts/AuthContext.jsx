import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db as firestoreDb, googleProvider, isFirebaseConfigured } from '../config/firebase.js';
import { api, getApiError } from '../services/api.js';

export const MAIN_ADMIN_UID = 'WNgUy2JHXkTP0zVOOU5hxJVD4RD3';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [userRecord, setUserRecord] = useState(null);
  const [profile, setProfile] = useState(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const hydrateFromFirestoreFallback = useCallback(async (fbUser) => {
    if (!firestoreDb || !fbUser) return null;
    const userRef = doc(firestoreDb, 'users', fbUser.uid);
    let userSnap = await getDoc(userRef);

    // Bootstrap Main Admin UID if first sign-in on static host
    if (!userSnap.exists() && fbUser.uid === MAIN_ADMIN_UID) {
      const now = new Date().toISOString();
      const adminId = 'MN-ADM-MAIN-01';
      await setDoc(doc(firestoreDb, 'admins', adminId), {
        adminId,
        uid: fbUser.uid,
        branchId: 'main-branch',
        name: 'MediNest Main Admin',
        email: fbUser.email || 'arghadeepg619@gmail.com',
        isMainAdmin: true,
        permissions: ['all'],
        status: 'active',
        createdAt: now,
      });
      await setDoc(userRef, {
        uid: fbUser.uid,
        email: fbUser.email || 'arghadeepg619@gmail.com',
        role: 'admin',
        adminId,
        isMainAdmin: true,
        permissions: ['all'],
        status: 'active',
        preferredLanguage: 'en',
        branchId: 'main-branch',
        createdAt: now,
        updatedAt: now,
      });
      userSnap = await getDoc(userRef);
    }

    if (!userSnap.exists()) {
      return { needsOnboarding: true, user: null, profile: null };
    }

    const u = userSnap.data();
    let prof = null;
    if (u.role === 'patient' && u.patientId) {
      const pSnap = await getDoc(doc(firestoreDb, 'patients', u.patientId));
      prof = pSnap.exists() ? pSnap.data() : null;
    } else if (u.role === 'doctor' && u.doctorId) {
      const dSnap = await getDoc(doc(firestoreDb, 'doctors', u.doctorId));
      prof = dSnap.exists() ? dSnap.data() : null;
    } else if (u.role === 'receptionist' && u.receptionistId) {
      const rSnap = await getDoc(doc(firestoreDb, 'receptionists', u.receptionistId));
      prof = rSnap.exists() ? rSnap.data() : null;
    } else if (u.role === 'admin' && u.adminId) {
      const aSnap = await getDoc(doc(firestoreDb, 'admins', u.adminId));
      prof = aSnap.exists() ? aSnap.data() : null;
    } else if (u.staffId) {
      const sSnap = await getDoc(doc(firestoreDb, 'staff', u.staffId));
      prof = sSnap.exists() ? sSnap.data() : null;
    }

    return { needsOnboarding: false, user: u, profile: prof };
  }, []);

  const refreshMe = useCallback(
    async (fbUser) => {
      const active = fbUser || auth?.currentUser;
      if (!active) {
        setUserRecord(null);
        setProfile(null);
        setNeedsOnboarding(false);
        return null;
      }
      try {
        const { data } = await api.get('/auth/me');
        setUserRecord(data.user || null);
        setProfile(data.profile || null);
        setNeedsOnboarding(Boolean(data.needsOnboarding));
        setAuthError('');
        return data;
      } catch (err) {
        // Resilient Firestore direct hydration when Node backend is offline or unconfigured
        try {
          const fbData = await hydrateFromFirestoreFallback(active);
          if (fbData) {
            setUserRecord(fbData.user);
            setProfile(fbData.profile);
            setNeedsOnboarding(fbData.needsOnboarding);
            setAuthError('');
            return fbData;
          }
        } catch (fsErr) {
          setAuthError(fsErr.message || getApiError(err, 'Unable to verify session.'));
          return null;
        }
        setAuthError(getApiError(err, 'Unable to verify session with MediNest server.'));
        return null;
      }
    },
    [hydrateFromFirestoreFallback]
  );

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return () => {};
    }
    getRedirectResult(auth).catch(() => {});
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        await refreshMe(fbUser);
      } else {
        setUserRecord(null);
        setProfile(null);
        setNeedsOnboarding(false);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [refreshMe]);

  const loginWithGoogle = async () => {
    if (!auth || !googleProvider) {
      throw new Error('Firebase Authentication is not configured.');
    }
    setAuthError('');
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const data = await refreshMe(result.user);
      return { firebaseUser: result.user, ...data };
    } catch (err) {
      if (err?.code === 'auth/popup-blocked') {
        await signInWithRedirect(auth, googleProvider);
        return { redirected: true };
      }
      if (err?.code === 'auth/unauthorized-domain') {
        throw new Error(
          `Domain '${window.location.hostname}' is not authorized in Firebase Console -> Authentication -> Settings -> Authorized domains.`
        );
      }
      if (err?.code === 'auth/operation-not-allowed') {
        throw new Error(
          'Google Sign-In provider is not enabled yet in Firebase Console -> Authentication -> Sign-in method -> Google.'
        );
      }
      throw err;
    }
  };

  const loginWithEmail = async (email, password) => {
    if (!auth) {
      throw new Error('Firebase Authentication is not configured.');
    }
    setAuthError('');
    const result = await signInWithEmailAndPassword(auth, email.trim(), password);
    const data = await refreshMe(result.user);
    return { firebaseUser: result.user, ...data };
  };

  const logout = async () => {
    if (auth) await signOut(auth);
    setFirebaseUser(null);
    setUserRecord(null);
    setProfile(null);
    setNeedsOnboarding(false);
  };

  const hasAdminPermission = (perm) => {
    if (!userRecord || userRecord.role !== 'admin') return false;
    if (userRecord.isMainAdmin || userRecord.uid === MAIN_ADMIN_UID) return true;
    return Array.isArray(userRecord.permissions) && userRecord.permissions.includes(perm);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userRecord,
        profile,
        needsOnboarding,
        loading,
        authError,
        loginWithGoogle,
        loginWithEmail,
        logout,
        refreshMe,
        hasAdminPermission,
        role: userRecord?.role || null,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
