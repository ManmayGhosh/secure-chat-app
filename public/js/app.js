(() => {
  'use strict';

  // ---- State ----
  // Access token lives ONLY in memory (a JS variable). It is never written to
  // localStorage/sessionStorage, so it cannot be stolen by an XSS payload
  // reading browser storage. The refresh token lives in an httpOnly cookie
  // set by the server, which JS can't read at all.
  let accessToken = null;
  let currentUser = null;
  let socket = null;
  let typingTimeout = null;

  const $ = (sel) => document.querySelector(sel);

  const authView = $('#auth-view');
  const chatView = $('#chat-view');
  const loginForm = $('#login-form');
  const registerForm = $('#register-form');
  const loginError = $('#login-error');
  const registerError = $('#register-error');
  const messagesEl = $('#messages');
  const messageForm = $('#message-form');
  const messageInput = $('#message-input');
  const typingIndicator = $('#typing-indicator');
  const currentUsernameEl = $('#current-username');
  const currentRoomEl = $('#current-room');

  // ---- Tabs ----
  $('#tab-login').addEventListener('click', () => switchTab('login'));
  $('#tab-register').addEventListener('click', () => switchTab('register'));

  function switchTab(which) {
    const isLogin = which === 'login';
    $('#tab-login').classList.toggle('active', isLogin);
    $('#tab-register').classList.toggle('active', !isLogin);
    loginForm.classList.toggle('hidden', !isLogin);
    registerForm.classList.toggle('hidden', isLogin);
    loginError.textContent = '';
    registerError.textContent = '';
  }

  // ---- API helper ----
  async function api(path, options = {}) {
    const res = await fetch(`/api${path}`, {
      ...options,
      credentials: 'include', // send/receive the httpOnly refresh cookie
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(options.headers || {}),
      },
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(data.error || 'Request failed');
    }
    return data;
  }

  // ---- Register ----
  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    registerError.textContent = '';
    try {
      await api('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username: $('#register-username').value.trim(),
          email: $('#register-email').value.trim(),
          password: $('#register-password').value,
        }),
      });
      // Auto-login flow after successful registration
      $('#login-email').value = $('#register-email').value;
      $('#login-password').value = $('#register-password').value;
      switchTab('login');
      await doLogin();
    } catch (err) {
      registerError.textContent = err.message;
    }
  });

  // ---- Login ----
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.textContent = '';
    try {
      await doLogin();
    } catch (err) {
      loginError.textContent = err.message;
    }
  });

  async function doLogin() {
    const data = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: $('#login-email').value.trim(),
        password: $('#login-password').value,
      }),
    });
    accessToken = data.accessToken;
    currentUser = data.user;
    enterChat();
  }

  // ---- Logout ----
  $('#logout-btn').addEventListener('click', async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch (_) {
      /* ignore */
    }
    accessToken = null;
    currentUser = null;
    if (socket) socket.disconnect();
    messagesEl.innerHTML = '';
    chatView.classList.add('hidden');
    authView.classList.remove('hidden');
    loginForm.reset();
  });

  // ---- Silent refresh on load (in case an httpOnly refresh cookie exists) ----
  async function tryRestoreSession() {
    try {
      const data = await api('/auth/refresh', { method: 'POST' });
      accessToken = data.accessToken;
      currentUser = data.user;
      enterChat();
    } catch (_) {
      // No valid session — show auth view (default state)
    }
  }

  // ---- Enter chat UI ----
  function enterChat() {
    authView.classList.add('hidden');
    chatView.classList.remove('hidden');
    currentUsernameEl.textContent = currentUser.username;
    connectSocket();
  }

  // ---- Socket.IO ----
  function connectSocket() {
    socket = io({
      auth: { token: accessToken }, // token sent via handshake payload, not URL
    });

    socket.on('connected', ({ room }) => {
      currentRoomEl.textContent = room;
    });

    socket.on('room_history', (history) => {
      messagesEl.innerHTML = '';
      history.forEach(renderMessage);
      scrollToBottom();
    });

    socket.on('chat_message', (msg) => {
      renderMessage(msg);
      scrollToBottom();
    });

    socket.on('typing', ({ username }) => {
      if (username !== currentUser.username) {
        typingIndicator.textContent = `${username} is typing...`;
      }
    });

    socket.on('stop_typing', () => {
      typingIndicator.textContent = '';
    });

    socket.on('user_joined', ({ username }) => {
      renderSystemNote(`${username} joined the room`);
    });

    socket.on('user_left', ({ username }) => {
      renderSystemNote(`${username} left the room`);
    });

    socket.on('error_message', ({ error }) => {
      renderSystemNote(`Error: ${error}`);
    });

    socket.on('connect_error', (err) => {
      renderSystemNote(`Connection error: ${err.message}`);
    });
  }

  // ---- Sending messages ----
  messageForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const content = messageInput.value.trim();
    if (!content || !socket) return;
    socket.emit('chat_message', { content });
    messageInput.value = '';
    socket.emit('stop_typing');
  });

  messageInput.addEventListener('input', () => {
    if (!socket) return;
    socket.emit('typing');
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => socket.emit('stop_typing'), 1500);
  });

  // ---- Rendering (XSS-safe: always textContent, never innerHTML for user data) ----
  function renderMessage(msg) {
    const wrapper = document.createElement('div');
    wrapper.className = 'msg' + (msg.senderUsername === currentUser.username ? ' own' : '');

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `${msg.senderUsername} • ${formatTime(msg.createdAt)}`;

    const content = document.createElement('div');
    content.className = 'content';
    content.textContent = msg.content; // textContent -> never interpreted as HTML

    wrapper.appendChild(meta);
    wrapper.appendChild(content);
    messagesEl.appendChild(wrapper);
  }

  function renderSystemNote(text) {
    const note = document.createElement('div');
    note.className = 'meta';
    note.style.textAlign = 'center';
    note.textContent = text;
    messagesEl.appendChild(note);
    scrollToBottom();
  }

  function formatTime(iso) {
    try {
      return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (_) {
      return '';
    }
  }

  function scrollToBottom() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  // ---- Init ----
  tryRestoreSession();
})();
