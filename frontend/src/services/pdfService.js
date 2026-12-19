import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function downloadPrescriptionPdf(rx, hospital = {}) {
  const doc = new jsPDF();
  const hName = hospital.hospitalName || 'MediNest Hospital';
  const hAddr = hospital.address || 'MediNest Healthcare Campus';
  const hPhone = hospital.phone || '';

  // Header
  doc.setFillColor(29, 95, 91);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(hName, 14, 14);
  doc.setFontSize(9);
  doc.text(`${hAddr} | Contact: ${hPhone}`, 14, 21);
  doc.text(`Prescription ID: ${rx.prescriptionId} | Date: ${rx.prescriptionDate || (rx.createdAt || '').slice(0, 10)}`, 14, 27);

  // Doctor & Patient Meta
  doc.setTextColor(23, 44, 53);
  doc.setFontSize(11);
  doc.text(`Dr. ${rx.doctorName}`, 14, 42);
  doc.setFontSize(9);
  doc.setTextColor(101, 119, 124);
  doc.text(`${rx.doctorQualification || ''} | ${rx.doctorSpecialization || ''} (${rx.departmentName || ''})`, 14, 47);

  doc.setTextColor(23, 44, 53);
  doc.setFontSize(10);
  doc.text(`Patient: ${rx.patientName} (${rx.patientId})`, 14, 57);
  doc.text(`Appointment ID: ${rx.appointmentId}`, 130, 57);

  doc.setDrawColor(228, 234, 232);
  doc.line(14, 61, 196, 61);

  // Diagnosis & Symptoms
  doc.setFontSize(10);
  doc.text(`Diagnosis: ${rx.diagnosis || '-'}`, 14, 69);
  if (rx.symptoms) {
    doc.setFontSize(9);
    doc.text(`Clinical Notes / Symptoms: ${rx.symptoms}`, 14, 75, { maxWidth: 182 });
  }

  // Medicine Table
  const rows = (rx.medicines || []).map((m, idx) => [
    idx + 1,
    m.name,
    m.dosage,
    m.frequency,
    m.duration,
    m.instructions || '-',
  ]);

  autoTable(doc, {
    startY: rx.symptoms ? 84 : 76,
    head: [['#', 'Medicine', 'Dosage', 'Frequency', 'Duration', 'Instructions']],
    body: rows,
    headStyles: { fillColor: [53, 133, 151], textColor: 255 },
    styles: { fontSize: 9, cellPadding: 3 },
  });

  let finalY = (doc.lastAutoTable?.finalY || 120) + 10;
  if (rx.advice) {
    doc.setFontSize(9.5);
    doc.text(`Advice: ${rx.advice}`, 14, finalY, { maxWidth: 182 });
    finalY += 10;
  }
  if (rx.followUpDate) {
    doc.text(`Follow-up Date: ${rx.followUpDate}`, 14, finalY);
    finalY += 10;
  }

  // Manual Physical Signature Line (No fabricated digital signature)
  const sigY = Math.max(finalY + 18, 245);
  doc.setDrawColor(101, 119, 124);
  doc.line(130, sigY, 196, sigY);
  doc.setFontSize(9);
  doc.text(`Doctor Signature (Manual Pen Sign)`, 134, sigY + 5);
  doc.text(`Dr. ${rx.doctorName}`, 134, sigY + 10);

  doc.save(`MediNest-Prescription-${rx.prescriptionId}.pdf`);
}

export function downloadInvoicePdf(invoice, hospital = {}) {
  const doc = new jsPDF();
  const hName = hospital.hospitalName || 'MediNest Hospital';
  const hAddr = hospital.address || 'MediNest Healthcare Campus';
  const hPhone = hospital.phone || '';

  doc.setFillColor(29, 95, 91);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(`${hName} - Tax / Consultation Invoice`, 14, 14);
  doc.setFontSize(9);
  doc.text(`${hAddr} | Contact: ${hPhone}`, 14, 21);
  doc.text(`Invoice #: ${invoice.invoiceNumber} | Date: ${(invoice.createdAt || '').slice(0, 10)}`, 14, 27);

  doc.setTextColor(23, 44, 53);
  doc.setFontSize(10);
  doc.text(`Patient Name: ${invoice.patientNameSnapshot || '-'}`, 14, 44);
  doc.text(`Patient ID: ${invoice.patientId}`, 14, 50);
  doc.text(`Appointment ID: ${invoice.appointmentId}`, 120, 44);
  doc.text(`Doctor: ${invoice.doctorName} (${invoice.departmentName || ''})`, 120, 50);
  doc.text(`Appointment Slot: ${invoice.appointmentDate} | ${invoice.slotLabel}`, 14, 56);

  autoTable(doc, {
    startY: 66,
    head: [['Description', 'Amount (INR)']],
    body: [
      ['Consultation Fee', `Rs. ${invoice.consultationFee}`],
      ['Advance Paid', `Rs. ${invoice.advancePaid || 0}`],
      ['Total Paid', `Rs. ${invoice.totalPaid || 0}`],
      ['Remaining Balance', `Rs. ${invoice.remainingAmount ?? Math.max(0, invoice.consultationFee - (invoice.totalPaid || 0))}`],
      ['Payment Status', invoice.paymentStatus || 'Unpaid'],
      ['Payment References (UTR/Ref)', (invoice.paymentReferences || []).join(', ') || 'None'],
    ],
    headStyles: { fillColor: [53, 133, 151], textColor: 255 },
    styles: { fontSize: 10, cellPadding: 4 },
  });

  const y = (doc.lastAutoTable?.finalY || 130) + 14;
  doc.setFontSize(8.5);
  doc.setTextColor(101, 119, 124);
  doc.text('This is a system-generated hospital billing receipt from MediNest.', 14, y);

  doc.save(`MediNest-Invoice-${invoice.invoiceNumber}.pdf`);
}

export function downloadSummaryReportPdf(title, columns, rows, filename = 'medinest-report.pdf') {
  const doc = new jsPDF({ orientation: columns.length > 5 ? 'landscape' : 'portrait' });
  doc.setFillColor(29, 95, 91);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(`MediNest Hospital - ${title}`, 14, 15);

  autoTable(doc, {
    startY: 32,
    head: [columns],
    body: rows,
    headStyles: { fillColor: [53, 133, 151], textColor: 255 },
    styles: { fontSize: 8.5, cellPadding: 2.5 },
  });

  doc.save(filename);
}

export function downloadDischargeSummaryPdf(discharge, hospital = {}) {
  const doc = new jsPDF();
  const hName = hospital.hospitalName || 'MediNest Hospital';
  const hAddr = hospital.address || 'MediNest Healthcare Campus';
  const hPhone = hospital.phone || '+91 9330186436';

  doc.setFillColor(29, 95, 91);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text(`${hName} - Discharge Summary`, 14, 14);
  doc.setFontSize(9);
  doc.text(`${hAddr} | Contact: ${hPhone}`, 14, 21);
  doc.text(`Discharge ID: ${discharge.dischargeId} | Date: ${(discharge.dischargedAt || '').slice(0, 10)}`, 14, 27);

  doc.setTextColor(23, 44, 53);
  doc.setFontSize(10);
  doc.text(`Patient: ${discharge.patientName} (${discharge.patientId})`, 14, 44);
  doc.text(`Admission ID: ${discharge.admissionId}`, 130, 44);
  doc.text(`Attending Doctor: ${discharge.doctorName}`, 14, 51);
  doc.text(`Doctor Approval: ${discharge.doctorApproved ? 'Approved' : 'Pending'}`, 130, 51);

  autoTable(doc, {
    startY: 60,
    head: [['Clinical Section', 'Summary Details']],
    body: [
      ['Final Diagnosis', discharge.finalDiagnosis || '-'],
      ['Treatment Summary', discharge.treatmentSummary || '-'],
      ['Medication Instructions', discharge.medicationInstructions || '-'],
      ['Follow-up Recommendations', discharge.followUpRecommendations || '-'],
      ['Final Bill Amount', `Rs. ${discharge.finalBillAmount || 0}`],
    ],
    headStyles: { fillColor: [53, 133, 151], textColor: 255 },
    styles: { fontSize: 9.5, cellPadding: 4 },
  });

  doc.save(`MediNest-Discharge-${discharge.dischargeId}.pdf`);
}

