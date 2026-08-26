const User = require('../models/User');
const {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
} = require('../utils/token');
const logger = require('../utils/logger');

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_TIME_MS = 15 * 60 * 1000; // 15 minutes

const REFRESH_COOKIE_NAME = 'refreshToken';
const isProd = process.env.NODE_ENV === 'production';

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true, // not accessible to JS -> mitigates XSS token theft
    secure: isProd, // HTTPS only in production
    sameSite: 'strict', // mitigates CSRF
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: '/api/auth', // only sent to auth endpoints
  });
}

async function register(req, res, next) {
  try {
    const { username, email, password } = req.body;

    const existing = await User.findOne({ $or: [{ email }, { username }] });
    if (existing) {
      // Same generic message regardless of which field collided —
      // avoids leaking which emails/usernames are registered.
      return res.status(409).json({ error: 'Username or email already in use' });
    }

    const user = await User.create({ username, email, password });

    logger.info(`New user registered: ${user.username}`);
    return res.status(201).json({ user: user.toSafeJSON() });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select(
      '+password +failedLoginAttempts +lockUntil'
    );

    // Generic error for both "no such user" and "wrong password" -> prevents
    // account enumeration via error message differences.
    const genericError = () => res.status(401).json({ error: 'Invalid email or password' });

    if (!user) return genericError();

    if (user.isLocked) {
      const minutesLeft = Math.ceil((user.lockUntil - Date.now()) / 60000);
      return res.status(423).json({ error: `Account locked. Try again in ${minutesLeft} minute(s).` });
    }

    const validPassword = await user.comparePassword(password);

    if (!validPassword) {
      user.failedLoginAttempts += 1;
      if (user.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
        user.lockUntil = new Date(Date.now() + LOCK_TIME_MS);
        user.failedLoginAttempts = 0;
        logger.warn(`Account locked due to failed attempts: ${user.email}`);
      }
      await user.save();
      return genericError();
    }

    // Successful login: reset lockout counters
    user.failedLoginAttempts = 0;
    user.lockUntil = undefined;
    user.lastLoginAt = new Date();

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);

    user.refreshTokens.push({
      tokenHash: hashToken(refreshToken),
      userAgent: req.headers['user-agent'] || 'unknown',
    });

    // Cap stored sessions per user to avoid unbounded growth
    if (user.refreshTokens.length > 10) {
      user.refreshTokens = user.refreshTokens.slice(-10);
    }

    await user.save();

    setRefreshCookie(res, refreshToken);

    return res.json({ accessToken, user: user.toSafeJSON() });
  } catch (err) {
    return next(err);
  }
}

async function refresh(req, res, next) {
  try {
    const token = req.cookies[REFRESH_COOKIE_NAME];
    if (!token) return res.status(401).json({ error: 'No refresh token provided' });

    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch (err) {
      return res.status(401).json({ error: 'Invalid or expired refresh token' });
    }

    const tokenHash = hashToken(token);
    const user = await User.findOne({
      _id: payload.sub,
      'refreshTokens.tokenHash': tokenHash,
    }).select('+refreshTokens.tokenHash');

    if (!user) {
      // Token not found in DB -> was revoked, rotated already, or forged.
      return res.status(401).json({ error: 'Refresh token not recognized' });
    }

    // Rotate: remove old refresh token, issue a new one
    user.refreshTokens = user.refreshTokens.filter((rt) => rt.tokenHash !== tokenHash);

    const newRefreshToken = signRefreshToken(user);
    user.refreshTokens.push({
      tokenHash: hashToken(newRefreshToken),
      userAgent: req.headers['user-agent'] || 'unknown',
    });
    await user.save();

    setRefreshCookie(res, newRefreshToken);

    const accessToken = signAccessToken(user);
    return res.json({ accessToken, user: user.toSafeJSON() });
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    const token = req.cookies[REFRESH_COOKIE_NAME];
    if (token) {
      const tokenHash = hashToken(token);
      await User.updateOne(
        { 'refreshTokens.tokenHash': tokenHash },
        { $pull: { refreshTokens: { tokenHash } } }
      );
    }
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}

async function me(req, res, next) {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    return res.json({ user: user.toSafeJSON() });
  } catch (err) {
    return next(err);
  }
}

module.exports = { register, login, refresh, logout, me };
