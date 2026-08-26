const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const compression = require('compression');
const mongoSanitize = require('express-mongo-sanitize');
const hpp = require('hpp');
const rateLimit = require('express-rate-limit');
const path = require('path');

const config = require('./config/env');
const authRoutes = require('./routes/auth');
const messageRoutes = require('./routes/messages');
const { errorHandler, notFound } = require('./middleware/errorHandler');

const app = express();

// Behind a reverse proxy (nginx/Docker) — needed for correct client IPs & secure cookies
app.set('trust proxy', 1);

// ---- Security headers ----
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", ...config.corsOrigin],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: [],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

// ---- CORS ----
app.use(
  cors({
    origin: config.corsOrigin,
    credentials: true,
  })
);

// ---- Body parsing (with size limit to prevent large-payload DoS) ----
app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: true, limit: '20kb' }));
app.use(cookieParser(config.cookieSecret));

// ---- Sanitization ----
app.use(mongoSanitize()); // strips $ and . operators from user input (NoSQL injection)
app.use(hpp()); // prevents HTTP parameter pollution

app.use(compression());

// ---- Global rate limiting (in addition to stricter per-route limits) ----
app.use(
  rateLimit({
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.max,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// ---- Static frontend ----
app.use(express.static(path.join(__dirname, '..', 'public')));

// ---- API routes ----
app.use('/api/auth', authRoutes);
app.use('/api/messages', messageRoutes);

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
