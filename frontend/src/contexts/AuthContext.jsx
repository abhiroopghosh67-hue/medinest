import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured } from '../config/firebase.js';
import { api, getApiError } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [userRecord, setUserRecord] = useState(null);
  const [profile, setProfile] = useState(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const refreshMe = useCallback(async (fbUser) => {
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
      setAuthError(getApiError(err, 'Unable to verify session with MediNest server.'));
      return null;
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return () => {};
    }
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
    const result = await signInWithPopup(auth, googleProvider);
    const data = await refreshMe(result.user);
    return { firebaseUser: result.user, ...data };
  };

  const loginWithEmail = async (email, password) => {
    if (!auth) {
      throw new Error('Firebase Authentication is not configured.');
    }
    setAuthError('');
    const result = await signInWithEmailAndPassword(auth, email, password);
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
    if (userRecord.isMainAdmin) return true;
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
