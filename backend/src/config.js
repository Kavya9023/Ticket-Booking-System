require('dotenv').config();

module.exports = {
  port: process.env.PORT || 5000,
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  seatHoldTtlMinutes: Number(process.env.SEAT_HOLD_TTL_MINUTES || 10),
  waitlistOfferTtlMinutes: Number(process.env.WAITLIST_OFFER_TTL_MINUTES || 15),
  smtp: {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 465),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  },
  emailFrom: process.env.EMAIL_FROM,
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
};
