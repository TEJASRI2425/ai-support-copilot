// bootGuard.test.js — H2 acceptance: waitForEnv retries instead of crash-looping.
const { waitForEnv, _internals } = require('../src/config/bootGuard');

const { DELAY_MS } = _internals();

describe('bootGuard (H2)', () => {
  const originalSecret = process.env.JWT_SECRET;

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  test('returns immediately when the secret is already present', async () => {
    process.env.JWT_SECRET = 'present';
    const t0 = Date.now();
    const ok = await waitForEnv({ attempts: 5, delayMs: DELAY_MS });
    expect(ok).toBe(true);
    expect(Date.now() - t0).toBeLessThan(1000); // no waiting happened
  });

  test('retries and picks up the secret once it appears', async () => {
    delete process.env.JWT_SECRET;
    let calls = 0;
    const ok = await waitForEnv({
      attempts: 3,
      delayMs: 10,
      // Simulate the materializer writing the secret just after attempt 1.
      log: () => {
        calls += 1;
        if (calls === 1) process.env.JWT_SECRET = 'late-but-real';
      },
    });
    expect(ok).toBe(true);
    expect(calls).toBeGreaterThanOrEqual(1);
  });

  test('gives up cleanly (returns false) after exhausting attempts — caller decides to exit', async () => {
    delete process.env.JWT_SECRET;
    // Point at a nonexistent env file so the real .env can't satisfy the check.
    const ok = await waitForEnv({ attempts: 3, delayMs: 5, log: () => {}, envFile: '/nonexistent/.env' });
    expect(ok).toBe(false);
  });

  test('bounds total wait time to attempts × delay', async () => {
    delete process.env.JWT_SECRET;
    const t0 = Date.now();
    await waitForEnv({ attempts: 4, delayMs: 15, log: () => {}, envFile: '/nonexistent/.env' });
    const elapsed = Date.now() - t0;
    expect(elapsed).toBeLessThan(4 * 15 + 150); // 3 sleeps + tolerance
  });
});
