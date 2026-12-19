import admin from 'firebase-admin';
import fs from 'node:fs';
import { env } from './env.js';

let adminApp = null;
let isAdminSdkConfigured = false;
let configMessage = 'Firebase Admin SDK credentials are not configured yet.';

function initFirebaseAdmin() {
  if (admin.apps.length > 0) {
    adminApp = admin.apps[0];
    isAdminSdkConfigured = true;
    configMessage = 'Firebase Admin SDK connected.';
    return;
  }

  try {
    if (env.firebase.credentialsPath && fs.existsSync(env.firebase.credentialsPath)) {
      const serviceAccount = JSON.parse(fs.readFileSync(env.firebase.credentialsPath, 'utf8'));
      adminApp = admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        storageBucket: env.firebase.storageBucket,
      });
      isAdminSdkConfigured = true;
      configMessage = 'Firebase Admin SDK connected via service account file.';
      return;
    }

    if (env.firebase.projectId && env.firebase.clientEmail && env.firebase.privateKey) {
      adminApp = admin.initializeApp({
        credential: admin.credential.cert({
          projectId: env.firebase.projectId,
          clientEmail: env.firebase.clientEmail,
          privateKey: env.firebase.privateKey,
        }),
        storageBucket: env.firebase.storageBucket,
      });
      isAdminSdkConfigured = true;
      configMessage = 'Firebase Admin SDK connected via environment credentials.';
      return;
    }
  } catch (err) {
    configMessage = `Firebase Admin initialization failed: ${err.message}`;
    isAdminSdkConfigured = false;
  }
}

initFirebaseAdmin();

export const getDb = () => {
  if (!isAdminSdkConfigured || !adminApp) {
    const err = new Error(configMessage);
    err.statusCode = 503;
    err.code = 'FIREBASE_ADMIN_UNCONFIGURED';
    throw err;
  }
  return admin.firestore(adminApp);
};

export const getAuthAdmin = () => {
  if (!isAdminSdkConfigured || !adminApp) {
    const err = new Error(configMessage);
    err.statusCode = 503;
    err.code = 'FIREBASE_ADMIN_UNCONFIGURED';
    throw err;
  }
  return admin.auth(adminApp);
};

export const getAdminStatus = () => ({
  configured: isAdminSdkConfigured,
  projectId: env.firebase.projectId,
  message: configMessage,
});

export { admin };
