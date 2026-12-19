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

## 2. Provision the Main Admin Account & Catalog

1. Your Main Admin account (`arghadeepg619@gmail.com`, UID `WNgUy2JHXkTP0zVOOU5hxJVD4RD3`) is recognized automatically by both [firestore.rules](file:///c:/Users/SANGITA%20MONDAL/OneDrive/Desktop/medinestt/firestore.rules) and [auth.js](file:///c:/Users/SANGITA%20MONDAL/OneDrive/Desktop/medinestt/backend/src/middleware/auth.js).
2. Navigate directly to `/admin` (never shown on the Patient `/login` page) and sign in with your Email ID and Password.
3. Inside the Admin Dashboard, click **Sync 24 Departments & 10 Doctors** to save all 24 hospital departments and 10 doctors (including Dr. Arbind Kumar, Dr. Abhirup Ghosh, Dr. Kanika Ghosh, and 7 more) to Cloud Firestore.
4. Creating Doctors, Receptionists, Restricted Admins, or Department Staff from `/admin` automatically creates their user in Firebase Authentication (Email/Password) and saves their role record in Firestore.
5. Optionally, when running the Node.js backend with a Service Account key in `backend/.env`, you can run:
   ```bash
   npm --prefix backend run seed:admin
   npm --prefix backend run seed:demo
   ```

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
