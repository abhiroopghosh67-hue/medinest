export async function downloadPrescriptionPdf(rx, hospital = {}) {
  const { jsPDF } = await import('https://esm.sh/jspdf@2.5.2');
  const autoTableMod = await import('https://esm.sh/jspdf-autotable@3.8.4');
  const autoTable = autoTableMod.default || autoTableMod;

  const doc = new jsPDF();
  doc.setFillColor(29, 95, 91);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text(hospital.hospitalName || 'MediNest Hospital', 14, 14);
  doc.setFontSize(9);
  doc.text(`${hospital.address || ''} | Contact: ${hospital.phone || '+91 9330186436'}`, 14, 21);
  doc.text(`Prescription ID: ${rx.prescriptionId} | Date: ${rx.prescriptionDate || (rx.createdAt || '').slice(0, 10)}`, 14, 27);

  doc.setTextColor(23, 44, 53);
  doc.setFontSize(11);
  doc.text(rx.doctorName || 'Doctor', 14, 42);
  doc.setFontSize(9);
  doc.text(`Patient: ${rx.patientName} (${rx.patientId}) | Appointment: ${rx.appointmentId}`, 14, 50);
  doc.text(`Diagnosis: ${rx.diagnosis || '-'}`, 14, 58);

  const rows = (rx.medicines || []).map((m, i) => [i + 1, m.name, m.dosage, m.frequency, m.duration, m.instructions || '-']);
  autoTable(doc, {
    startY: 64,
    head: [['#', 'Medicine', 'Dosage', 'Frequency', 'Duration', 'Instructions']],
    body: rows,
    headStyles: { fillColor: [53, 133, 151], textColor: 255 },
    styles: { fontSize: 9 },
  });

  const sigY = Math.max((doc.lastAutoTable?.finalY || 130) + 22, 245);
  doc.line(130, sigY, 196, sigY);
  doc.setFontSize(9);
  doc.text('Doctor Signature (Manual Pen Sign)', 134, sigY + 5);
  doc.save(`MediNest-Prescription-${rx.prescriptionId}.pdf`);
}

export async function downloadInvoicePdf(inv, hospital = {}) {
  const { jsPDF } = await import('https://esm.sh/jspdf@2.5.2');
  const autoTableMod = await import('https://esm.sh/jspdf-autotable@3.8.4');
  const autoTable = autoTableMod.default || autoTableMod;

  const doc = new jsPDF();
  doc.setFillColor(29, 95, 91);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text(`${hospital.hospitalName || 'MediNest Hospital'} - Invoice`, 14, 14);
  doc.setFontSize(9);
  doc.text(`Invoice #: ${inv.invoiceNumber} | Appointment: ${inv.appointmentId}`, 14, 24);

  doc.setTextColor(23, 44, 53);
  doc.setFontSize(10);
  doc.text(`Patient: ${inv.patientNameSnapshot || inv.patientId}`, 14, 42);
  doc.text(`Doctor: ${inv.doctorName || '-'} | Date: ${inv.appointmentDate || ''}`, 14, 49);

  autoTable(doc, {
    startY: 58,
    head: [['Item', 'Amount (INR)']],
    body: [
      ['Consultation Fee', `Rs. ${inv.consultationFee}`],
      ['Advance Paid', `Rs. ${inv.advancePaid || 0}`],
      ['Total Paid', `Rs. ${inv.totalPaid || 0}`],
      ['Remaining Balance', `Rs. ${inv.remainingAmount ?? Math.max(0, inv.consultationFee - (inv.totalPaid || 0))}`],
      ['Payment Status', inv.paymentStatus || 'Unpaid'],
    ],
    headStyles: { fillColor: [53, 133, 151], textColor: 255 },
  });

  doc.save(`MediNest-Invoice-${inv.invoiceNumber}.pdf`);
}

export async function exportToExcel(rows, filename = 'medinest-report.xlsx') {
  const XLSX = await import('https://esm.sh/xlsx@0.18.5');
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  XLSX.writeFile(wb, filename);
}
