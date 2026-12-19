import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext.jsx';
import { AppProvider } from './contexts/AppContext.jsx';
import { ToastContainer } from './components/ToastContainer.jsx';
import { ProtectedRoute } from './components/ProtectedRoute.jsx';
import { PublicLayout } from './layouts/PublicLayout.jsx';
import { HomePage } from './pages/public/HomePage.jsx';
import {
  AboutPage,
  DepartmentsPage,
  DoctorsPage,
  DoctorDetailsPage,
  ServicesPage,
  EmergencyPage,
  ContactPage,
  PrivacyPolicyPage,
  TermsPage,
} from './pages/public/PublicPages.jsx';
import { LoginPage, RegisterOnboardPage } from './pages/public/AuthPages.jsx';
import { PatientPanel } from './pages/patient/PatientPanel.jsx';
import { DoctorPanel } from './pages/doctor/DoctorPanel.jsx';
import { ReceptionistPanel } from './pages/receptionist/ReceptionistPanel.jsx';
import { AdminPanel } from './pages/admin/AdminPanel.jsx';
import { LabPanel } from './pages/lab/LabPanel.jsx';
import { PharmacyPanel } from './pages/pharmacy/PharmacyPanel.jsx';
import { BillingPanel } from './pages/billing/BillingPanel.jsx';
import { NursingPanel } from './pages/nursing/NursingPanel.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppProvider>
          <Routes>
            <Route element={<PublicLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/departments" element={<DepartmentsPage />} />
              <Route path="/doctors" element={<DoctorsPage />} />
              <Route path="/doctors/:doctorId" element={<DoctorDetailsPage />} />
              <Route path="/services" element={<ServicesPage />} />
              <Route path="/emergency" element={<EmergencyPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
              <Route path="/terms-and-conditions" element={<TermsPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterOnboardPage />} />
            </Route>

            <Route
              path="/patient/*"
              element={
                <ProtectedRoute allowedRoles={['patient']}>
                  <PatientPanel />
                </ProtectedRoute>
              }
            />
            <Route
              path="/doctor/*"
              element={
                <ProtectedRoute allowedRoles={['doctor']}>
                  <DoctorPanel />
                </ProtectedRoute>
              }
            />
            <Route
              path="/receptionist/*"
              element={
                <ProtectedRoute allowedRoles={['receptionist']}>
                  <ReceptionistPanel />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/*"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminPanel />
                </ProtectedRoute>
              }
            />
            <Route
              path="/lab/*"
              element={
                <ProtectedRoute allowedRoles={['lab']}>
                  <LabPanel />
                </ProtectedRoute>
              }
            />
            <Route
              path="/pharmacy/*"
              element={
                <ProtectedRoute allowedRoles={['pharmacy']}>
                  <PharmacyPanel />
                </ProtectedRoute>
              }
            />
            <Route
              path="/billing/*"
              element={
                <ProtectedRoute allowedRoles={['billing']}>
                  <BillingPanel />
                </ProtectedRoute>
              }
            />
            <Route
              path="/nursing/*"
              element={
                <ProtectedRoute allowedRoles={['nursing']}>
                  <NursingPanel />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <ToastContainer />
        </AppProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
