const { verifyAccessToken } = require('../utils/token');
const logger = require('../utils/logger');

// Runs once per socket connection attempt, before any events are accepted.
function socketAuth(socket, next) {
  try {
    // Client sends the short-lived access token via handshake auth payload,
    // never via query string (avoids it ending up in logs/proxies).
    const token = socket.handshake.auth?.token;

    if (!token) {
      return next(new Error('Authentication token missing'));
    }

    const payload = verifyAccessToken(token);
    socket.user = {
      id: payload.sub,
      username: payload.username,
      role: payload.role,
    };
    return next();
  } catch (err) {
    logger.debug(`Socket auth failure: ${err.message}`);
    return next(new Error('Authentication failed'));
  }
}

module.exports = socketAuth;
