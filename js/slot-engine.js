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

export function formatTime12h(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function calculatePatientsPerHour(durationMinutes) {
  const d = Number(durationMinutes || 15);
  return d > 0 ? Math.floor(60 / d) : 4;
}

export function generateDailySlots({
  date,
  workingDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  sessions = [
    { label: 'Morning', start: '10:00', end: '13:00' },
    { label: 'Evening', start: '17:00', end: '20:00' },
  ],
  consultationDurationMinutes = 15,
  approvedLeaves = [],
  existingAppointments = [],
  nowMs = Date.now(),
}) {
  const duration = Number(consultationDurationMinutes || 15);
  const patientsPerHour = calculatePatientsPerHour(duration);
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) {
    return { date, dayName: '', patientsPerHour, totalSlots: 0, availableSlotsCount: 0, slots: [], isDayOff: true };
  }
  const dayName = DAY_NAMES[d.getDay()];
  if (!workingDays.includes(dayName)) {
    return { date, dayName, patientsPerHour, totalSlots: 0, availableSlotsCount: 0, slots: [], isDayOff: true };
  }

  const leavesForDay = approvedLeaves.filter((lv) => lv.status === 'Approved' && lv.leaveDate === date);
  const occupied = new Set();
  for (const apt of existingAppointments) {
    if (apt.date !== date) continue;
    if (apt.status === 'Cancelled' || apt.status === 'Skipped') continue;
    if (apt.status === 'Slot Reserved' && apt.reservedUntilMs && apt.reservedUntilMs <= nowMs) continue;
    occupied.add(apt.slotStart);
  }

  const slots = [];
  for (const session of sessions) {
    if (!session.start || !session.end) continue;
    const sMin = toMinutes(session.start);
    const eMin = toMinutes(session.end);
    for (let cursor = sMin; cursor + duration <= eMin; cursor += duration) {
      const slotStart = fromMinutes(cursor);
      const slotEnd = fromMinutes(cursor + duration);
      const blockedByLeave = leavesForDay.some((lv) => {
        const ls = toMinutes(lv.startTime || '00:00');
        const le = toMinutes(lv.endTime || '23:59');
        return cursor < le && cursor + duration > ls;
      });
      const booked = occupied.has(slotStart);
      slots.push({
        slotStart,
        slotEnd,
        label: `${formatTime12h(slotStart)} - ${formatTime12h(slotEnd)}`,
        session: session.label || 'Session',
        available: !blockedByLeave && !booked,
        reason: blockedByLeave ? 'Doctor on Approved Leave' : booked ? 'Booked / Reserved' : 'Available',
      });
    }
  }

  return {
    date,
    dayName,
    patientsPerHour,
    totalSlots: slots.length,
    availableSlotsCount: slots.filter((s) => s.available).length,
    slots,
    isDayOff: false,
  };
}
