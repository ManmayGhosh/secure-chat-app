# Secure Chat App

A real-time web chat application with JWT authentication, built with Node.js, Express, Socket.IO, and MongoDB — designed to run in Docker.


**[Live demo](https://secure-chat-app-5yn3.onrender.com)**
---

## Quick Start (Docker)

```bash
# 1. Generate strong secrets into a .env file
./scripts/generate-secrets.sh

# 2. Review .env — especially CORS_ORIGIN if not running on localhost
nano .env

# 3. Build and start
docker compose up --build -d

# 4. Check health
curl http://localhost:3000/health

# 5. Open the app
open http://localhost:3000
```

MongoDB data persists in a named Docker volume (`mongo-data`) and is **not** exposed to the host — only the app container can reach it over the internal Docker network.

## Project Structure

```
secure-chat-app/
├── src/
│   ├── config/       # env validation, DB connection (with retry)
│   ├── models/       # User, Message (Mongoose schemas)
│   ├── controllers/  # auth business logic
│   ├── routes/       # /api/auth, /api/messages
│   ├── middleware/   # JWT auth guard, validators, error handler
│   ├── sockets/       # Socket.IO auth + chat event handlers
│   ├── utils/        # JWT signing, logger
│   ├── app.js         # Express app + security middleware stack
│   └── server.js      # entry point, graceful shutdown
├── public/            # frontend (vanilla JS, no build step)
├── Dockerfile          # multi-stage, non-root, healthcheck
├── docker-compose.yml  # app + MongoDB, isolated network
└── scripts/generate-secrets.sh
```

## Security Measures

**Authentication**
- Passwords hashed with bcrypt (cost factor 12), never stored/logged in plaintext
- Short-lived JWT access tokens (15 min) kept in memory on the client only
- Refresh tokens (7 day) delivered as `httpOnly`, `sameSite=strict` cookies — never readable by JavaScript
- Refresh tokens stored server-side only as SHA-256 hashes, with rotation on every use
- Account lockout after 5 failed login attempts (15 min lock)
- Generic error messages to prevent account enumeration

**Transport / Input**
- Helmet with a real Content-Security-Policy (not wide-open defaults)
- CORS locked to configured origin(s) only
- `express-mongo-sanitize` and `hpp` block NoSQL injection and parameter pollution
- `express-validator` enforces strict input rules on registration/login
- All chat message content stripped of HTML server-side (`xss` library) and rendered client-side via `textContent`, never `innerHTML`
- Request body size capped at 20KB; Socket.IO payloads capped at 100KB
- Global + auth-route-specific rate limiting

**Infrastructure**
- Multi-stage Docker build, final image runs as a non-root user
- Secrets injected only via `.env` at runtime — never baked into the image or committed (`.gitignore` + `.dockerignore` both exclude `.env`)
- MongoDB not exposed to the host network, requires authentication
- Container-level `no-new-privileges`, health checks on both services
- Boots in production only if secrets don't match the placeholder defaults


Secure Real-Time Web Chat Application | Node.js, Express, Socket.IO, MongoDB, JWT, Docker    Aug 2026 – Present
-  Architected a full-stack chat platform with JWT access/refresh token rotation, bcrypt password
   hashing, and httpOnly cookie sessions to prevent token theft via XSS
-  Hardened the API against NoSQL injection, XSS, and CSRF using request sanitization, strict CSP
   headers, and automatic account lockout after 5 failed login attempts
-  Built a WebSocket layer (Socket.IO) with rooms, live typing indicators, and per-session rate
   limiting (20 msgs/10s); containerized with a multi-stage, non-root Docker build and deployed to
   production via Render + MongoDB Atlas