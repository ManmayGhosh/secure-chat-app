require('dotenv').config();

// Fail fast if critical secrets are missing — never run with silent defaults in prod
const required = [
  'MONGO_URI',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'COOKIE_SECRET',
];

const missing = required.filter((key) => !process.env[key]);

if (missing.length > 0) {
  // eslint-disable-next-line no-console
  console.error(`Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

if (
  process.env.NODE_ENV === 'production' &&
  (process.env.JWT_ACCESS_SECRET.includes('change_this') ||
    process.env.JWT_REFRESH_SECRET.includes('change_this') ||
    process.env.COOKIE_SECRET.includes('change_this'))
) {
  // eslint-disable-next-line no-console
  console.error('Refusing to start in production with default/placeholder secrets.');
  process.exit(1);
}

module.exports = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT, 10) || 3000,
  mongoUri: process.env.MONGO_URI,
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    accessExpires: process.env.JWT_ACCESS_EXPIRES || '15m',
    refreshExpires: process.env.JWT_REFRESH_EXPIRES || '7d',
  },
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:3000').split(','),
  cookieSecret: process.env.COOKIE_SECRET,
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 60000,
    max: parseInt(process.env.RATE_LIMIT_MAX, 10) || 100,
  },
};
