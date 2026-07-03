const nodemailer = require('nodemailer');
const config = require('../config');

const transporter = nodemailer.createTransport({
  host: config.smtp.host,
  port: config.smtp.port,
  secure: config.smtp.secure,
  auth: config.smtp.auth,
});

async function sendMail({ to, subject, html, attachments }) {
  if (!config.smtp.auth.user) {
    console.warn(`[email] SMTP not configured - skipping email to ${to}: ${subject}`);
    return;
  }
  await transporter.sendMail({
    from: config.emailFrom,
    to,
    subject,
    html,
    attachments,
  });
}

async function sendBookingConfirmation({ to, name, event, seats, bookingRef, qrDataUrl }) {
  const base64Data = qrDataUrl.split(',')[1];
  await sendMail({
    to,
    subject: `Booking Confirmed: ${event.title} - ${bookingRef}`,
    html: `
      <h2>You're booked in!</h2>
      <p>Hi ${name}, your booking for <strong>${event.title}</strong> is confirmed.</p>
      <p><strong>Booking Reference:</strong> ${bookingRef}</p>
      <p><strong>Date/Time:</strong> ${event.event_date} ${event.event_time}</p>
      <p><strong>Seats:</strong> ${seats.join(', ')}</p>
      <p>Your QR ticket is attached. Show it at entry.</p>
    `,
    attachments: [
      { filename: `ticket-${bookingRef}.png`, content: base64Data, encoding: 'base64', cid: 'qrcode' },
    ],
  });
}

async function sendWaitlistOffer({ to, name, event, seatLabel, offerLink, expiresInMinutes }) {
  await sendMail({
    to,
    subject: `A seat opened up for ${event.title}!`,
    html: `
      <h2>Good news, ${name}!</h2>
      <p>A seat (${seatLabel}) is now available for <strong>${event.title}</strong> because you were on the waitlist.</p>
      <p>You have <strong>${expiresInMinutes} minutes</strong> to confirm this seat before it's offered to the next person.</p>
      <p><a href="${offerLink}">Click here to complete your booking</a></p>
    `,
  });
}

module.exports = { sendMail, sendBookingConfirmation, sendWaitlistOffer };
