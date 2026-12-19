import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePatientsPerHour, generateDailySlots } from '../src/utils/slotEngine.js';
import { parseImgbbOrImageUrl, sanitizeText } from '../src/utils/sanitize.js';

test('Consultation duration calculates exact patients per hour', () => {
  assert.equal(calculatePatientsPerHour(5), 12);
  assert.equal(calculatePatientsPerHour(10), 6);
  assert.equal(calculatePatientsPerHour(15), 4);
  assert.equal(calculatePatientsPerHour(20), 3);
  assert.equal(calculatePatientsPerHour(30), 2);
});

test('Automatic slot generator creates non-overlapping slots and respects approved leave & active locks', () => {
  const result = generateDailySlots({
    date: '2026-12-21', // Monday
    workingDays: ['Monday', 'Wednesday'],
    sessions: [
      { label: 'Morning', start: '10:00', end: '11:00' },
      { label: 'Evening', start: '17:00', end: '18:00' },
    ],
    consultationDurationMinutes: 15,
    approvedLeaves: [
      { status: 'Approved', leaveDate: '2026-12-21', startTime: '17:00', endTime: '17:30' },
    ],
    existingAppointments: [
      { date: '2026-12-21', slotStart: '10:15', status: 'Confirmed' },
      // Expired reservation should be released automatically
      { date: '2026-12-21', slotStart: '10:30', status: 'Slot Reserved', reservedUntilMs: 1000 },
    ],
    nowMs: 5000,
  });

  assert.equal(result.patientsPerHour, 4);
  assert.equal(result.totalSlots, 8);
  const slot1015 = result.slots.find((s) => s.slotStart === '10:15');
  const slot1030 = result.slots.find((s) => s.slotStart === '10:30');
  const slot1700 = result.slots.find((s) => s.slotStart === '17:00');
  const slot1730 = result.slots.find((s) => s.slotStart === '17:30');

  assert.equal(slot1015.available, false);
  assert.equal(slot1030.available, true);
  assert.equal(slot1700.available, false);
  assert.equal(slot1730.available, true);
});

test('IMGBB HTML embed and BBCode parser extracts safe HTTPS URLs and rejects XSS', () => {
  const htmlRes = parseImgbbOrImageUrl('<a href="https://ibb.co/xyz"><img src="https://i.ibb.co/abc123/doctor.jpg" alt="doc" border="0"></a>');
  assert.equal(htmlRes.imageUrl, 'https://i.ibb.co/abc123/doctor.jpg');
  assert.equal(htmlRes.sourceType, 'imgbb_html');

  const bbRes = parseImgbbOrImageUrl('[url=https://ibb.co/xyz][img]https://i.ibb.co/abc123/dept.png[/img][/url]');
  assert.equal(bbRes.imageUrl, 'https://i.ibb.co/abc123/dept.png');
  assert.equal(bbRes.sourceType, 'imgbb_bbcode');

  assert.throws(() => parseImgbbOrImageUrl('<img src="javascript:alert(1)">'));
  assert.throws(() => parseImgbbOrImageUrl('http://insecure.example.com/img.png'));
});

test('Sanitize text strips HTML and script injection vectors', () => {
  assert.equal(sanitizeText('<script>alert(1)</script>John Doe'), 'alert(1)John Doe');
  assert.equal(sanitizeText('Hello onclick=hack()'), 'Hello hack()');
});
