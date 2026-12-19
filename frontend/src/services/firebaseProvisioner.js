import { initializeApp, getApps } from 'firebase/app';
import { createUserWithEmailAndPassword, getAuth, signOut } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { db as firestoreDb } from '../config/firebase.js';

function getProvisionAuth() {
  const config = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  };
  const existing = getApps().find((a) => a.name === 'MediNestProvisioner');
  const app = existing || initializeApp(config, 'MediNestProvisioner');
  return getAuth(app);
}

function makeId(prefix) {
  const year = new Date().getFullYear();
  const hex = Math.random().toString(16).slice(2, 8).toUpperCase();
  return `MN-${prefix}-${year}-${hex}`;
}

/**
 * Automatically creates an Email/Password Firebase Authentication user without logging out the Admin,
 * then writes the authoritative Firestore role record + profile document.
 */
export async function provisionAuthAndRoleViaFirestore({
  role,
  email,
  password,
  profileDocBuilder,
  collectionName,
  idPrefix,
  extraUserFields = {},
}) {
  if (!firestoreDb) {
    throw new Error('Cloud Firestore is not initialized.');
  }

  const provAuth = getProvisionAuth();
  const cred = await createUserWithEmailAndPassword(provAuth, email.trim(), password);
  const newUid = cred.user.uid;
  await signOut(provAuth);

  const entityId = makeId(idPrefix);
  const now = new Date().toISOString();
  const profileDoc = profileDocBuilder({ entityId, uid: newUid, now });

  const idFieldMap = {
    doctor: { doctorId: entityId },
    receptionist: { receptionistId: entityId },
    admin: { adminId: entityId },
    lab: { staffId: entityId },
    pharmacy: { staffId: entityId },
    billing: { staffId: entityId },
    nursing: { staffId: entityId },
  };

  await setDoc(doc(firestoreDb, collectionName, entityId), profileDoc);
  await setDoc(doc(firestoreDb, 'users', newUid), {
    uid: newUid,
    email: email.trim(),
    role,
    ...(idFieldMap[role] || {}),
    ...extraUserFields,
    status: 'active',
    preferredLanguage: 'en',
    branchId: 'main-branch',
    createdAt: now,
    updatedAt: now,
  });

  return { entityId, uid: newUid, profileDoc };
}
