// bootGuard.js — H2 fix: wait for the environment (esp. JWT_SECRET) with
// bounded retry/backoff instead of crash-looping at cold start.
//
// At container boot, procmgr starts services concurrently with the env
// materializer that writes .env. The old guard exited immediately when the
// secret was missing; procmgr's retry budget then ran out and the service
// stayed STOPPED (observed: preview 502 for an entire idle period).
//
// waitForEnv() polls process.env (re-read from disk by dotenv at each attempt)
// until every required variable is present, up to MAX_ATTEMPTS with linear
// backoff. Hard-exits only when the budget is genuinely exhausted.
const fs = require('fs');
const path = require('path');

const REQUIRED_KEYS = ['JWT_SECRET'];

const MAX_ATTEMPTS = 30;
const DELAY_MS = 2000; // 30 × 2s = up to 60s total, exponential-ish is overkill
const ENV_FILE = path.resolve(__dirname, '../../.env');

function sleep(ms) {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

function reloadEnvFromFile(envFile = ENV_FILE) {
  // Re-parse .env without overriding already-set process.env values.
  if (!fs.existsSync(envFile)) return false;
  try {
    const dotenv = require('dotenv');
    dotenv.config({ path: envFile, override: false });
    return true;
  } catch (_) {
    return false;
  }
}

function missingKeys() {
  return REQUIRED_KEYS.filter((k) => !process.env[k]);
}

// Exported for unit tests.
function _internals() {
  return { REQUIRED_KEYS, MAX_ATTEMPTS, DELAY_MS, reloadEnvFromFile, missingKeys, sleep };
}

async function waitForEnv({ log = console.log, attempts = MAX_ATTEMPTS, delayMs = DELAY_MS, envFile } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const missing = missingKeys();
    if (missing.length === 0) {
      if (attempt > 1) log(`[boot] environment ready after ${attempt} attempt(s)`);
      return true;
    }
    log(`[boot] waiting for environment (${missing.join(', ')}) — attempt ${attempt}/${attempts}`);
    reloadEnvFromFile(envFile);
    if (attempt < attempts) await sleep(delayMs);
  }
  return false;
}

module.exports = { waitForEnv, _internals };
