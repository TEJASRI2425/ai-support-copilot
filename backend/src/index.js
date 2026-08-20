// index.js — entrypoint: boots the app on PORT (default 8000).
const createApp = require('./server');

// Fail fast and loudly if the session secret is missing — better than every
// login silently 500ing after a materialization with an empty JWT_SECRET.
if (!process.env.JWT_SECRET) {
  console.error('[backend] FATAL: JWT_SECRET is not set. Refusing to start.');
  process.exit(1);
}

const app = createApp();
const port = Number(process.env.PORT || 8000);

app.listen(port, '0.0.0.0', () => {
  console.log(`[backend] listening on :${port} (env=${process.env.NODE_ENV || 'development'})`);
});
