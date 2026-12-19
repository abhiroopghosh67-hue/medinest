export const HOSPITAL_UPI_ID = 'arghade4102h@slc';
export const HOSPITAL_UPI_NAME = 'MediNest Hospital';

export function buildUpiUri({ upiId = HOSPITAL_UPI_ID, payeeName = HOSPITAL_UPI_NAME, amount, note = 'MediNest Consultation' }) {
  const cleanAmt = Number(amount || 0).toFixed(2);
  const params = new URLSearchParams({
    pa: upiId,
    pn: payeeName,
    am: cleanAmt,
    cu: 'INR',
    tn: note,
  });
  return `upi://pay?${params.toString()}`;
}

export async function renderQrCanvas(canvasEl, text, width = 180) {
  if (!canvasEl || !text) return;
  const QRCode = await import('https://esm.sh/qrcode@1.5.4');
  await QRCode.toCanvas(canvasEl, text, { width, margin: 2 });
}
