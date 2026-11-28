import QRCode from 'qrcode';

// Bundle at build time. Invitation URLs never leave this browser to generate QR codes.
export function drawQr(canvas, value) {
  return QRCode.toCanvas(canvas, value, { width: 224, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#163c28', light: '#ffffff' } });
}
