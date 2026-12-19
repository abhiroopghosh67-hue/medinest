const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function toMinutes(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}

function fromMinutes(total) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function format12h(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function generateLocalDoctorSlots(doctor, date) {
  if (!doctor || !date) return { slots: [], totalSlots: 0, availableSlotsCount: 0, patientsPerHour: 4 };
  const duration = Number(doctor.consultationDurationMinutes || 15);
  const patientsPerHour = Math.floor(60 / duration);
  const d = new Date(`${date}T00:00:00`);
  const dayName = DAY_NAMES[d.getDay()];
  const workingDays = doctor.availableDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  if (!workingDays.includes(dayName)) {
    return { date, dayName, patientsPerHour, totalSlots: 0, availableSlotsCount: 0, slots: [], isDayOff: true };
  }

  const sessions = doctor.sessions || [
    { label: 'Morning', start: '10:00', end: '13:00' },
    { label: 'Evening', start: '17:00', end: '20:00' },
  ];

  const slots = [];
  for (const session of sessions) {
    if (!session.start || !session.end) continue;
    const sMin = toMinutes(session.start);
    const eMin = toMinutes(session.end);
    for (let cursor = sMin; cursor + duration <= eMin; cursor += duration) {
      const slotStart = fromMinutes(cursor);
      const slotEnd = fromMinutes(cursor + duration);
      slots.push({
        slotStart,
        slotEnd,
        label: `${format12h(slotStart)} - ${format12h(slotEnd)}`,
        session: session.label || 'Session',
        available: true,
        reason: 'Available',
      });
    }
  }

  return {
    date,
    dayName,
    patientsPerHour,
    totalSlots: slots.length,
    availableSlotsCount: slots.length,
    slots,
    isDayOff: false,
  };
}
