import { z } from 'zod';

export const patientOnboardingSchema = z.object({
  fullName: z.string().min(2).max(120),
  mobile: z.string().min(8).max(20),
  dob: z.string().min(4).max(20),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']),
  address: z.string().min(3).max(400),
  emergencyContact: z.string().min(5).max(120),
  bloodGroup: z.string().max(10).optional().default(''),
  allergies: z.array(z.string().max(80)).optional().default([]),
  contactEmail: z.string().email().optional().or(z.literal('')),
  termsAccepted: z.literal(true),
  privacyAccepted: z.literal(true),
  preferredLanguage: z.enum(['en', 'bn', 'hi']).optional().default('en'),
});

export const patientProfileUpdateSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  mobile: z.string().min(8).max(20).optional(),
  contactEmail: z.string().email().optional().or(z.literal('')),
  address: z.string().min(3).max(400).optional(),
  dob: z.string().min(4).max(20).optional(),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']).optional(),
  emergencyContact: z.string().min(5).max(120).optional(),
  bloodGroup: z.string().max(10).optional(),
  allergies: z.array(z.string().max(80)).optional(),
  preferredLanguage: z.enum(['en', 'bn', 'hi']).optional(),
});

export const createDoctorSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(8).max(72),
  qualification: z.string().min(2).max(160),
  specialization: z.string().min(2).max(160),
  departmentId: z.string().min(2).max(80),
  experienceYears: z.coerce.number().min(0).max(70),
  consultationFee: z.coerce.number().min(0).max(100000),
  mobile: z.string().min(8).max(20),
  bio: z.string().max(2000).optional().default(''),
  consultationDurationMinutes: z.coerce.number().int().min(5).max(60),
  availableDays: z.array(z.string()).min(1),
  sessions: z
    .array(
      z.object({
        label: z.string().min(1).max(40),
        start: z.string().regex(/^\d{2}:\d{2}$/),
        end: z.string().regex(/^\d{2}:\d{2}$/),
      })
    )
    .min(1),
  photoInput: z.string().max(2000).optional().default(''),
  photoTitle: z.string().max(120).optional().default(''),
  status: z.enum(['active', 'inactive']).optional().default('active'),
});

export const appointmentReserveSchema = z.object({
  doctorId: z.string().min(2).max(100),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slotStart: z.string().regex(/^\d{2}:\d{2}$/),
  patientId: z.string().min(2).max(100).optional(), // Optional for patient self-booking; required for receptionist
  notes: z.string().max(500).optional().default(''),
});

export const paymentSubmitSchema = z.object({
  appointmentId: z.string().min(3).max(100),
  stage: z.enum(['advance_50', 'balance_50', 'full_100']),
  amount: z.coerce.number().positive(),
  method: z.enum(['UPI_MANUAL', 'CASH', 'UPI_OFFLINE']),
  utrNumber: z.string().min(4).max(100).optional().default(''),
});

export const prescriptionSchema = z.object({
  appointmentId: z.string().min(3).max(100),
  patientId: z.string().min(3).max(100),
  diagnosis: z.string().min(2).max(500),
  symptoms: z.string().max(1000).optional().default(''),
  clinicalNotes: z.string().max(2000).optional().default(''),
  medicines: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        dosage: z.string().min(1).max(80),
        frequency: z.string().min(1).max(80),
        duration: z.string().min(1).max(80),
        instructions: z.string().max(200).optional().default(''),
      })
    )
    .min(1),
  advice: z.string().max(1000).optional().default(''),
  followUpDate: z.string().max(20).optional().default(''),
  allergies: z.array(z.string().max(80)).optional(),
});

export const mediaAssetSchema = z.object({
  title: z.string().min(1).max(120),
  category: z.enum(['doctor', 'department', 'service', 'banner', 'general']).default('general'),
  rawInput: z.string().min(5).max(3000),
  enabled: z.boolean().optional().default(true),
});
