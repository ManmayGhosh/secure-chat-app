const xss = require('xss');
const Message = require('../models/Message');
const logger = require('../utils/logger');

const DEFAULT_ROOM = 'general';
const MAX_MESSAGE_LENGTH = 2000;

// Simple in-memory sliding-window limiter per socket to stop message flooding.
// (For multi-instance deployments behind a load balancer, swap this for a
// Redis-backed limiter — noted in the scaling section later.)
const MESSAGE_WINDOW_MS = 10 * 1000;
const MESSAGE_LIMIT = 20;
const messageTimestamps = new Map(); // socketId -> [timestamps]

function isRateLimited(socketId) {
  const now = Date.now();
  const timestamps = (messageTimestamps.get(socketId) || []).filter(
    (t) => now - t < MESSAGE_WINDOW_MS
  );
  timestamps.push(now);
  messageTimestamps.set(socketId, timestamps);
  return timestamps.length > MESSAGE_LIMIT;
}

function sanitize(input) {
  // Strip all HTML/script content — messages are rendered as plain text
  // client-side anyway, this is defense in depth.
  return xss(input, { whiteList: {}, stripIgnoreTag: true, stripIgnoreTagBody: ['script'] });
}

function registerChatHandlers(io, socket) {
  logger.info(`Socket connected: ${socket.user.username} (${socket.id})`);

  // Track current room per socket to support switching later
  socket.data.room = DEFAULT_ROOM;
  socket.join(DEFAULT_ROOM);

  socket.emit('connected', { username: socket.user.username, room: DEFAULT_ROOM });

  socket.on('join_room', async (roomRaw) => {
    try {
      const room = sanitize(String(roomRaw || DEFAULT_ROOM)).slice(0, 100) || DEFAULT_ROOM;

      socket.leave(socket.data.room);
      socket.join(room);
      socket.data.room = room;

      const history = await Message.find({ room, deleted: false })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();

      socket.emit('room_history', history.reverse());
      socket.to(room).emit('user_joined', { username: socket.user.username });
    } catch (err) {
      logger.error(`join_room error: ${err.message}`);
      socket.emit('error_message', { error: 'Could not join room' });
    }
  });

  socket.on('chat_message', async (payload) => {
    try {
      if (isRateLimited(socket.id)) {
        socket.emit('error_message', { error: 'You are sending messages too fast. Slow down.' });
        return;
      }

      const rawContent = typeof payload === 'string' ? payload : payload?.content;

      if (!rawContent || typeof rawContent !== 'string' || !rawContent.trim()) {
        socket.emit('error_message', { error: 'Message cannot be empty' });
        return;
      }

      if (rawContent.length > MAX_MESSAGE_LENGTH) {
        socket.emit('error_message', { error: 'Message too long' });
        return;
      }

      const content = sanitize(rawContent.trim());
      const room = socket.data.room || DEFAULT_ROOM;

      const message = await Message.create({
        room,
        sender: socket.user.id,
        senderUsername: socket.user.username,
        content,
      });

      io.to(room).emit('chat_message', message.toSafeJSON());
    } catch (err) {
      logger.error(`chat_message error: ${err.message}`);
      socket.emit('error_message', { error: 'Failed to send message' });
    }
  });

  socket.on('typing', () => {
    socket.to(socket.data.room).emit('typing', { username: socket.user.username });
  });

  socket.on('stop_typing', () => {
    socket.to(socket.data.room).emit('stop_typing', { username: socket.user.username });
  });

  socket.on('disconnect', () => {
    messageTimestamps.delete(socket.id);
    socket.to(socket.data.room).emit('user_left', { username: socket.user.username });
    logger.info(`Socket disconnected: ${socket.user.username} (${socket.id})`);
  });
}

module.exports = registerChatHandlers;
