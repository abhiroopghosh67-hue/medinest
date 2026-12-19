const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function toMinutes(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    throw new Error(`Invalid time format: ${hhmm}`);
  }
  return h * 60 + m;
}

export function fromMinutes(totalMins) {
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12h(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Calculate whole-number patients per hour based on doctor consultation duration.
 * 5 min -> 12, 10 min -> 6, 15 min -> 4, 20 min -> 3, 30 min -> 2.
 */
export function calculatePatientsPerHour(durationMinutes) {
  const d = Number(durationMinutes);
  if (!Number.isFinite(d) || d <= 0 || d > 60) {
    throw new Error('Consultation duration must be between 1 and 60 minutes.');
  }
  return Math.floor(60 / d);
}

const ACTIVE_LOCK_STATUSES = new Set([
  'Slot Reserved',
  'Pending Payment',
  'Pending Verification',
  'Pending Approval',
  'Confirmed',
  'Checked In',
  'Waiting',
  'Called',
  'In Consultation',
  'Completed',
]);

/**
 * Automatically generate non-overlapping daily slots from doctor working hours & consultation duration.
 * Respects Admin-approved leaves, blocked dates, and active/non-expired appointment reservations.
 */
export function generateDailySlots({
  date,
  workingDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  sessions = [
    { label: 'Morning', start: '10:00', end: '13:00' },
    { label: 'Evening', start: '17:00', end: '20:00' },
  ],
  consultationDurationMinutes = 15,
  approvedLeaves = [],
  blockedDates = [],
  existingAppointments = [],
  nowMs = Date.now(),
}) {
  const duration = Number(consultationDurationMinutes);
  const patientsPerHour = calculatePatientsPerHour(duration);

  const parsedDate = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsedDate.getTime())) {
    throw new Error('Invalid date format. Expected YYYY-MM-DD.');
  }
  const dayName = DAY_NAMES[parsedDate.getDay()];

  if (!workingDays.includes(dayName) || blockedDates.includes(date)) {
    return {
      date,
      dayName,
      patientsPerHour,
      consultationDurationMinutes: duration,
      totalAvailableMinutes: 0,
      slots: [],
      isDayOff: true,
    };
  }

  // Only Admin-approved leaves close slots
  const approvedLeavesForDay = approvedLeaves.filter(
    (lv) => lv.status === 'Approved' && lv.leaveDate === date
  );

  // Map active slot locks for that date
  const occupiedSlotStarts = new Set();
  for (const apt of existingAppointments) {
    if (apt.date !== date) continue;
    if (apt.status === 'Cancelled' || apt.status === 'Skipped') continue;
    if (apt.status === 'Slot Reserved' && apt.reservedUntilMs && apt.reservedUntilMs <= nowMs) {
      continue; // Expired 1-hour reservation is automatically released
    }
    if (ACTIVE_LOCK_STATUSES.has(apt.status)) {
      occupiedSlotStarts.add(apt.slotStart);
    }
  }

  const slots = [];
  let totalAvailableMinutes = 0;

  for (const session of sessions) {
    if (!session.start || !session.end) continue;
    const startMins = toMinutes(session.start);
    const endMins = toMinutes(session.end);
    if (endMins <= startMins) continue;

    totalAvailableMinutes += endMins - startMins;

    for (let cursor = startMins; cursor + duration <= endMins; cursor += duration) {
      const slotStart = fromMinutes(cursor);
      const slotEnd = fromMinutes(cursor + duration);

      const blockedByLeave = approvedLeavesForDay.some((lv) => {
        const lvStart = toMinutes(lv.startTime || '00:00');
        const lvEnd = toMinutes(lv.endTime || '23:59');
        return cursor < lvEnd && cursor + duration > lvStart;
      });

      const isBooked = occupiedSlotStarts.has(slotStart);

      slots.push({
        slotStart,
        slotEnd,
        label: `${formatTime12h(slotStart)} - ${formatTime12h(slotEnd)}`,
        session: session.label || 'Session',
        available: !blockedByLeave && !isBooked,
        reason: blockedByLeave ? 'Doctor on Approved Leave' : isBooked ? 'Booked / Reserved' : 'Available',
      });
    }
  }

  return {
    date,
    dayName,
    patientsPerHour,
    consultationDurationMinutes: duration,
    totalAvailableMinutes,
    totalSlots: slots.length,
    availableSlotsCount: slots.filter((s) => s.available).length,
    slots,
    isDayOff: false,
  };
}
