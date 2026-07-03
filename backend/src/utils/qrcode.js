const QRCode = require('qrcode');

// Encodes the booking reference (not the full booking object) so the QR
// stays small and scannable; the reference is looked up server-side at
// check-in time to fetch live booking status.
async function generateBookingQr(bookingRef) {
  const dataUrl = await QRCode.toDataURL(bookingRef, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 300,
  });
  return dataUrl; // base64 data URL, storable directly and embeddable in <img src="">
}

module.exports = { generateBookingQr };
