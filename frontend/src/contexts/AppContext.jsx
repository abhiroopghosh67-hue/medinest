import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db as firestoreDb, isFirebaseConfigured } from '../config/firebase.js';
import { api } from '../services/api.js';
import { useAuth } from './AuthContext.jsx';
import { useTranslator } from '../i18n/translations.js';
import { STARTER_DEPARTMENTS, STARTER_DOCTORS } from '../config/catalogSeedData.js';

const AppContext = createContext(null);

const FALLBACK_HOSPITAL = {
  hospitalName: 'MediNest Hospital',
  tagline: 'Care that feels like home',
  address: 'MediNest Healthcare Campus, Sector 5, Kolkata, India',
  phone: '+91 9330186436',
  emergencyPhone: '+91 9330186436',
  ambulancePhone: '+91 9330186436',
  email: 'abhiroopghosh67@gmail.com',
  whatsappNumber: '919330186436',
  workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  openingHours: '08:00 AM - 09:00 PM (Emergency 24x7)',
  googleMapsEmbedUrl: 'https://maps.google.com/maps?q=Kolkata&t=&z=13&ie=UTF8&iwloc=&output=embed',
  upiId: 'arghade4102h@slc',
  upiName: 'MediNest Hospital',
  upiQrUrl: '',
  paymentInstructions:
    'Pay 50% advance via UPI to reserve your appointment slot, then submit the 12-digit UTR reference number. Remaining 50% must be paid and verified to unlock your live queue position.',
  razorpayEnabled: false,
  storageConfigured: false,
};

const FALLBACK_WEBSITE = {
  heroTitle: 'Structured Healthcare Delivery for Every Patient',
  heroSubtitle:
    'Book verified specialist appointments, track your live consultation queue, and access digital prescriptions and invoices in one secure platform.',
  heroImageUrl: '',
  aboutText:
    'MediNest connects patients, doctors, and hospital reception desks on one transparent platform. Every appointment, payment, queue token, and prescription follows verified clinical workflows.',
  mission: 'Deliver accessible, transparent, and timely outpatient and inpatient care without administrative friction.',
  vision: 'One Patient. One Platform. Complete Healthcare Management.',
  maintenanceMode: false,
  maintenanceMessage:
    'MediNest online booking is temporarily undergoing scheduled maintenance. Emergency services remain operational.',
  enabledLanguages: ['en', 'bn', 'hi'],
  emergencyInstructions:
    'For life-threatening emergencies, call our 24x7 emergency desk immediately or arrive directly at the Ground Floor Emergency Trauma Bay.',
};

export function AppProvider({ children }) {
  const { userRecord } = useAuth();
  const [language, setLanguageState] = useState(() => localStorage.getItem('medinest_lang') || 'en');
  const [largeText, setLargeText] = useState(() => localStorage.getItem('medinest_a11y_large') === 'true');
  const [highContrast, setHighContrast] = useState(() => localStorage.getItem('medinest_a11y_contrast') === 'true');
  const [hospitalSettings, setHospitalSettings] = useState(FALLBACK_HOSPITAL);
  const [websiteSettings, setWebsiteSettings] = useState(FALLBACK_WEBSITE);
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [services, setServices] = useState([]);
  const [labServices, setLabServices] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [backendOffline, setBackendOffline] = useState(false);
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    document.documentElement.classList.toggle('a11y-large-text', largeText);
    localStorage.setItem('medinest_a11y_large', String(largeText));
  }, [largeText]);

  useEffect(() => {
    document.documentElement.classList.toggle('a11y-high-contrast', highContrast);
    localStorage.setItem('medinest_a11y_contrast', String(highContrast));
  }, [highContrast]);

  useEffect(() => {
    if (userRecord?.preferredLanguage) {
      setLanguageState(userRecord.preferredLanguage);
      localStorage.setItem('medinest_lang', userRecord.preferredLanguage);
    }
  }, [userRecord?.preferredLanguage]);

  const notify = useCallback((message, type = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const setLanguage = async (lang) => {
    setLanguageState(lang);
    localStorage.setItem('medinest_lang', lang);
    if (userRecord) {
      try {
        await api.post('/auth/language', { language: lang });
      } catch {
        // Ignore silent sync errors
      }
    }
  };

  const refreshPublicCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const { data } = await api.get('/public/bootstrap');
      setHospitalSettings({ ...FALLBACK_HOSPITAL, ...(data.hospitalSettings || {}) });
      setWebsiteSettings({ ...FALLBACK_WEBSITE, ...(data.websiteSettings || {}) });
      setDepartments(data.departments?.length ? data.departments : STARTER_DEPARTMENTS);
      setDoctors(data.doctors?.length ? data.doctors : STARTER_DOCTORS);
      setServices(data.services || []);
      setLabServices(data.labServices || []);
      setBackendOffline(false);
    } catch {
      setBackendOffline(true);
      // Resilient Firestore read-only fallback for public catalog when deployed statically
      if (isFirebaseConfigured && firestoreDb) {
        try {
          const [hSnap, wSnap, dSnap, docSnap, sSnap] = await Promise.all([
            getDoc(doc(firestoreDb, 'hospitalSettings', 'main')),
            getDoc(doc(firestoreDb, 'websiteSettings', 'main')),
            getDocs(query(collection(firestoreDb, 'departments'), where('status', '==', 'active'))),
            getDocs(query(collection(firestoreDb, 'doctors'), where('status', '==', 'active'))),
            getDocs(query(collection(firestoreDb, 'services'), where('status', '==', 'active'))),
          ]);
          if (hSnap.exists()) setHospitalSettings({ ...FALLBACK_HOSPITAL, ...hSnap.data() });
          if (wSnap.exists()) setWebsiteSettings({ ...FALLBACK_WEBSITE, ...wSnap.data() });
          const fsDepts = dSnap.docs.map((d) => d.data());
          const fsDocs = docSnap.docs.map((d) => d.data());
          setDepartments(fsDepts.length ? fsDepts : STARTER_DEPARTMENTS);
          setDoctors(fsDocs.length ? fsDocs : STARTER_DOCTORS);
          setServices(sSnap.docs.map((d) => d.data()));
        } catch {
          setDepartments(STARTER_DEPARTMENTS);
          setDoctors(STARTER_DOCTORS);
        }
      } else {
        setDepartments(STARTER_DEPARTMENTS);
        setDoctors(STARTER_DOCTORS);
      }
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshPublicCatalog();
  }, [refreshPublicCatalog]);

  const t = useTranslator(language);

  return (
    <AppContext.Provider
      value={{
        language,
        setLanguage,
        largeText,
        setLargeText,
        highContrast,
        setHighContrast,
        t,
        hospitalSettings,
        websiteSettings,
        departments,
        doctors,
        services,
        labServices,
        catalogLoading,
        backendOffline,
        refreshPublicCatalog,
        notify,
        toasts,
        dismissToast: (id) => setToasts((prev) => prev.filter((x) => x.id !== id)),
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  return useContext(AppContext);
}
