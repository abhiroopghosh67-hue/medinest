# MediNest Setup, Firebase Configuration & Deployment Guide

## 1. Firebase Console Setup (`medinext-b01ab`)

1. **Authentication Providers:**
   - Open Firebase Console -> Project `medinext-b01ab` -> **Authentication -> Sign-in method**.
   - Enable **Google** (for Patient Login).
   - Enable **Email/Password** (for Admin, Doctor, and Receptionist accounts created by Main Admin).
2. **Authorized Domains:**
   - Go to **Authentication -> Settings -> Authorized domains**.
   - Add:
     - `localhost`
     - Your Netlify / Vercel preview domain (e.g., `your-site.netlify.app` or `your-site.vercel.app`)
     - Your custom **Codary** domain (e.g., `codary.in` and `www.codary.in`)
3. **Cloud Firestore & Security Rules:**
   - Initialize Cloud Firestore in Production Mode.
   - Deploy [firestore.rules](file:///c:/Users/SANGITA%20MONDAL/OneDrive/Desktop/medinestt/firestore.rules) and [firestore.indexes.json](file:///c:/Users/SANGITA%20MONDAL/OneDrive/Desktop/medinestt/firestore.indexes.json) using Firebase CLI (`firebase deploy --only firestore`).
4. **Firebase Admin SDK Service Account (Backend Only):**
   - Go to **Project Settings -> Service Accounts -> Generate new private key**.
   - Copy the `project_id`, `client_email`, and `private_key` into `backend/.env` (use [backend/.env.example](file:///c:/Users/SANGITA%20MONDAL/OneDrive/Desktop/medinestt/backend/.env.example) as the template).
   - Never commit `.env` or `serviceAccountKey.json` to GitHub.

## 2. Provision the Main Admin Account & Optional Demo Data

1. Create `backend/.env` from `backend/.env.example` (default Main Admin email: `abhiroopghosh67@gmail.com`, Hospital Phone/WhatsApp: `+91 9330186436`).
2. Set `MAIN_ADMIN_EMAIL`, `MAIN_ADMIN_PASSWORD`, and `MAIN_ADMIN_NAME`.
3. Run:
   ```bash
   npm --prefix backend run seed:admin
   ```
4. Optionally seed clearly labeled demonstration data (`isDemo: true`) across all 8 roles (Patient, Doctor, Receptionist, Admin, Lab, Pharmacy, Billing, Nursing):
   ```bash
   npm --prefix backend run seed:demo
   ```
5. Sign in at `/login` using the **Staff & Admin Portal** tab. Only accounts provisioned in `users/{uid}` can access staff portals.

## 3. Local Development

```bash
npm run install:all
npm run dev:backend
npm run dev:frontend
```

## 4. Production Deployment (GitHub + Netlify / Vercel + Codary Domain)

### Frontend (Static Build -> Netlify or Vercel)
- **Netlify:** Already configured via [netlify.toml](file:///c:/Users/SANGITA%20MONDAL/OneDrive/Desktop/medinestt/netlify.toml) (`base = "frontend"`, `command = "npm run build"`, `publish = "dist"`, SPA redirects + CSP/HSTS headers).
- **Vercel:** Already configured via [vercel.json](file:///c:/Users/SANGITA%20MONDAL/OneDrive/Desktop/medinestt/vercel.json).
- Add all `VITE_FIREBASE_*` and `VITE_API_URL` / `VITE_SOCKET_URL` variables from [frontend/.env.example](file:///c:/Users/SANGITA%20MONDAL/OneDrive/Desktop/medinestt/frontend/.env.example) in your Netlify/Vercel Dashboard.
- Attach your **Codary** custom domain in Netlify/Vercel DNS settings so HTTPS padlock provisions automatically.

### Backend (Node.js + Express + Socket.IO)
- Deploy `backend/` to a Node.js host (Render, Railway, Fly.io, or VPS) with `NODE_ENV=production` and `CORS_ORIGINS=https://codary.in,https://www.codary.in`.
- Set `VITE_API_URL` and `VITE_SOCKET_URL` on Netlify/Vercel to point to your deployed backend URL.
