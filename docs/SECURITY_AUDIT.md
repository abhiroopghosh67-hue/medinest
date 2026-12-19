# MediNest Security Audit & Verification Checklist

## 1. Secrets & Environment Protection
- `.gitignore` excludes `.env`, `.env.*`, `frontend/.env`, `backend/.env`, and `*firebase-adminsdk*.json` / `serviceAccountKey*.json`.
- Frontend `VITE_FIREBASE_*` contains only public Firebase Web App config (protected by Authorized Domains & Firestore Rules).
- Firebase Admin SDK private keys, SMTP credentials, WhatsApp API tokens, and Razorpay secrets live strictly in `backend/.env` and are never sent to the browser.

## 2. Authentication & Role-Based Access Control (RBAC)
- Backend `requireAuth` verifies Firebase ID tokens with revocation check (`verifyIdToken(token, true)`) and reads the authoritative `users/{uid}` document from Firestore.
- Role escalation via frontend request payloads is impossible; `firestore.rules` blocks all client-side writes to `users`, `admins`, `appointments`, `payments`, `prescriptions`, `medicalRecords`, and `auditLogs`.
- Public registration is strictly limited to Patients via Google Sign-In after accepting Terms and Conditions and Privacy Policy.
- Restricted Admins are gated by `requireAdminPermission(permission)` on the backend and permission-filtered navigation on the frontend.

## 3. Input Validation, Sanitization & XSS Protection
- All Express routes sanitize string payloads (`sanitizePayload`) and validate shapes with **Zod**.
- IMGBB HTML embed codes and BBCode snippets are parsed via `parseImgbbOrImageUrl` to extract only validated `https://` image URLs. Raw HTML/JS is never executed or rendered via `dangerouslySetInnerHTML`.
- No plain-text passwords are stored anywhere in Firestore; Firebase Authentication handles password hashing and session tokens.

## 4. API Hardening, Headers & Rate Limiting
- `helmet()` security headers + `hpp()` parameter pollution protection + `compression()` + `1mb` JSON payload limit.
- Strict CORS origin allowlist (`env.corsOrigins`).
- `express-rate-limit` on `/api`, `/api/auth/patient-onboard`, `/api/public/contact`, and `/api/public/emergency-callback`.
- Production error handler hides internal stack traces and debug details when `NODE_ENV=production`.
- `netlify.toml` and `vercel.json` enforce `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security`, and `Content-Security-Policy`.
