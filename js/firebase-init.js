import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/11.3.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
} from 'https://www.gstatic.com/firebasejs/11.3.0/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  runTransaction,
} from 'https://www.gstatic.com/firebasejs/11.3.0/firebase-firestore.js';

export const MAIN_ADMIN_UID = 'WNgUy2JHXkTP0zVOOU5hxJVD4RD3';
export const MAIN_ADMIN_EMAIL = 'arghadeepg619@gmail.com';

export const firebaseConfig = {
  apiKey: 'AIzaSyAScc_GkEygpmqOJqEZzSj5WJIGpiO_wKc',
  authDomain: 'medinext-b01ab.firebaseapp.com',
  databaseURL: 'https://medinext-b01ab-default-rtdb.firebaseio.com',
  projectId: 'medinext-b01ab',
  storageBucket: 'medinext-b01ab.firebasestorage.app',
  messagingSenderId: '674103310952',
  appId: '1:674103310952:web:40b1c7980da328933359dd',
  measurementId: 'G-0ZSZ4MLZHV',
};

const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function makeRecordId(prefix) {
  const year = new Date().getFullYear();
  const hex = Math.random().toString(16).slice(2, 8).toUpperCase();
  return `MN-${prefix}-${year}-${hex}`;
}

export function showToast(message, type = 'info') {
  let box = document.getElementById('mn-toast-box');
  if (!box) {
    box = document.createElement('div');
    box.id = 'mn-toast-box';
    box.className = 'toast-box';
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  el.className = `toast-item ${type === 'error' ? 'notice-error' : type === 'success' ? 'notice-banner' : ''}`;
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => el.remove(), 4500);
}

export async function signInPatientWithGoogle() {
  try {
    const res = await signInWithPopup(auth, googleProvider);
    return res.user;
  } catch (err) {
    if (err?.code === 'auth/popup-blocked') {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    if (err?.code === 'auth/unauthorized-domain') {
      throw new Error(
        `Authorize domain '${window.location.hostname}' under Firebase Console -> Authentication -> Settings -> Authorized domains.`
      );
    }
    if (err?.code === 'auth/operation-not-allowed') {
      throw new Error('Enable Google sign-in under Firebase Console -> Authentication -> Sign-in method -> Google.');
    }
    throw err;
  }
}

export async function completeRedirectIfAny() {
  try {
    const res = await getRedirectResult(auth);
    return res?.user || null;
  } catch {
    return null;
  }
}

export async function hydrateUserAndProfile(fbUser) {
  if (!fbUser) return { userRecord: null, profile: null, needsOnboarding: false };
  const userRef = doc(db, 'users', fbUser.uid);
  let userSnap = await getDoc(userRef);

  // Auto-bootstrap Main Admin UID when logging into /admin
  if (!userSnap.exists() && fbUser.uid === MAIN_ADMIN_UID) {
    const now = new Date().toISOString();
    const adminId = 'MN-ADM-MAIN-01';
    await setDoc(doc(db, 'admins', adminId), {
      adminId,
      uid: fbUser.uid,
      branchId: 'main-branch',
      name: 'MediNest Main Admin',
      email: fbUser.email || MAIN_ADMIN_EMAIL,
      isMainAdmin: true,
      permissions: ['all'],
      status: 'active',
      createdAt: now,
    });
    await setDoc(userRef, {
      uid: fbUser.uid,
      email: fbUser.email || MAIN_ADMIN_EMAIL,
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
    return { userRecord: null, profile: null, needsOnboarding: true };
  }

  const userRecord = userSnap.data();
  let profile = null;
  if (userRecord.role === 'patient' && userRecord.patientId) {
    const s = await getDoc(doc(db, 'patients', userRecord.patientId));
    profile = s.exists() ? s.data() : null;
  } else if (userRecord.role === 'doctor' && userRecord.doctorId) {
    const s = await getDoc(doc(db, 'doctors', userRecord.doctorId));
    profile = s.exists() ? s.data() : null;
  } else if (userRecord.role === 'receptionist' && userRecord.receptionistId) {
    const s = await getDoc(doc(db, 'receptionists', userRecord.receptionistId));
    profile = s.exists() ? s.data() : null;
  } else if (userRecord.role === 'admin' && userRecord.adminId) {
    const s = await getDoc(doc(db, 'admins', userRecord.adminId));
    profile = s.exists() ? s.data() : null;
  } else if (userRecord.staffId) {
    const s = await getDoc(doc(db, 'staff', userRecord.staffId));
    profile = s.exists() ? s.data() : null;
  }

  return { userRecord, profile, needsOnboarding: false };
}

/**
 * Create a new Firebase Auth Email/Password user using a secondary app instance
 * so the logged-in Main Admin stays signed in.
 */
export async function provisionStaffFirebaseAuth(email, password) {
  const provApp = getApps().find((a) => a.name === 'MediNestProvisioner') || initializeApp(firebaseConfig, 'MediNestProvisioner');
  const provAuth = getAuth(provApp);
  const cred = await createUserWithEmailAndPassword(provAuth, email.trim(), password);
  const uid = cred.user.uid;
  await signOut(provAuth);
  return uid;
}

export async function writeAudit(userId, userRole, action, recordType, recordId, newValue = null) {
  try {
    const auditId = makeRecordId('AUD');
    await setDoc(doc(db, 'auditLogs', auditId), {
      auditId,
      userId,
      userRole,
      action,
      recordType,
      recordId,
      newValue,
      timestamp: new Date().toISOString(),
    });
  } catch {
    // Non-blocking audit helper
  }
}

export {
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  runTransaction,
};
