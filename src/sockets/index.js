const { Server } = require('socket.io');
const config = require('../config/env');
const socketAuth = require('./socketAuth');
const registerChatHandlers = require('./chatHandler');

function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: config.corsOrigin,
      credentials: true,
    },
    // Reasonable payload cap to prevent abuse via oversized frames
    maxHttpBufferSize: 1e5, // 100 KB
  });

  io.use(socketAuth);

  io.on('connection', (socket) => {
    registerChatHandlers(io, socket);
  });

  return io;
}

module.exports = initSocket;
