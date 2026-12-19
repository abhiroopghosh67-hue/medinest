export function applySavedA11y() {
  const large = localStorage.getItem('medinest_a11y_large') === 'true';
  const contrast = localStorage.getItem('medinest_a11y_contrast') === 'true';
  document.documentElement.classList.toggle('a11y-large-text', large);
  document.documentElement.classList.toggle('a11y-high-contrast', contrast);
}

export function toggleLargeText() {
  const next = !(localStorage.getItem('medinest_a11y_large') === 'true');
  localStorage.setItem('medinest_a11y_large', String(next));
  applySavedA11y();
  return next;
}

export function toggleHighContrast() {
  const next = !(localStorage.getItem('medinest_a11y_contrast') === 'true');
  localStorage.setItem('medinest_a11y_contrast', String(next));
  applySavedA11y();
  return next;
}

const DICT = {
  en: { book: 'Book Appointment', login: 'Login / My Account', emergency: 'Emergency', findDoctors: 'Find Doctors' },
  bn: { book: 'অ্যাপয়েন্টমেন্ট বুক করুন', login: 'লগইন / অ্যাকাউন্ট', emergency: 'জরুরি সেবা', findDoctors: 'ডাক্তার খুঁজুন' },
  hi: { book: 'अपॉइंटमेंट बुक करें', login: 'लॉगिन / मेरा खाता', emergency: 'आपातकालीन', findDoctors: 'डॉक्टर खोजें' },
};

export function getLang() {
  return localStorage.getItem('medinest_lang') || 'en';
}

export function setLang(lang) {
  localStorage.setItem('medinest_lang', lang);
}

export function tr(key) {
  const lang = getLang();
  return DICT[lang]?.[key] || DICT.en[key] || key;
}
