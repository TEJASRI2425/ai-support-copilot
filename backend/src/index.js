// index.js — entrypoint: boots the app on PORT (default 8000).
// H2: waits for the environment (JWT_SECRET materializes asynchronously at
// container boot) with retry/backoff via bootGuard BEFORE requiring the app.
// Only exits after the wait budget is exhausted — no more crash-looping into
// a procmgr STOPPED state.
const { waitForEnv } = require('./config/bootGuard');

const port = Number(process.env.PORT || 8000);

async function main() {
  const ok = await waitForEnv({ log: console.log });
  if (!ok) {
    console.error('[backend] FATAL: required environment (JWT_SECRET) never materialized after 60s. Giving up.');
    process.exit(1);
  }

  const createApp = require('./server');
  const app = createApp();

  app.listen(port, '0.0.0.0', () => {
    console.log(`[backend] listening on :${port} (env=${process.env.NODE_ENV || 'development'})`);
  });
}

main();
