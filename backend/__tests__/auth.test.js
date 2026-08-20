// auth.test.js — Phase 2 access matrix + login flows.
process.env.NODE_ENV = 'test';
require('dotenv').config();

const request = require('supertest');
const createApp = require('../src/server');

const app = createApp();

const ADMIN = { email: 'priya.raman@copilot.example', password: 'Copilot#2026' };
const ENGINEER = { email: 'marcus.chen@copilot.example', password: 'Copilot#2026' };
const ENGINEER2 = { email: 'dana.okafor@copilot.example', password: 'Copilot#2026' };

const CSRF = 'XMLHttpRequest';

beforeAll(async () => {
  // Reset DB to seed state so suites don't pollute each other (shared database).
  const { execSync } = require('child_process');
  execSync('npx knex seed:run --env test', { cwd: __dirname + '/..', stdio: 'ignore' });
});

afterAll(async () => {
  const db = require('../src/config/db');
  await db.destroy();
});

async function login(creds) {
  const res = await request(app)
    .post('/api/auth/login')
    .set('X-Requested-With', CSRF)
    .send(creds);
  expect(res.status).toBe(200);
  return res.headers['set-cookie'];
}

async function loginExpectFail(creds) {
  return request(app)
    .post('/api/auth/login')
    .set('X-Requested-With', CSRF)
    .send(creds);
}

// Login/logout/session ----

describe('POST /api/auth/login', () => {
  it('logs in admin and sets httpOnly session cookie', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', CSRF)
      .send(ADMIN);
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('admin');
    const cookie = res.headers['set-cookie'].join(';');
    expect(cookie).toMatch(/session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it('rejects wrong password with 401 generic message', async () => {
    const res = await loginExpectFail({ ...ADMIN, password: 'wrong' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid email or password');
  });

  it('rejects unknown email with the SAME message (no enumeration)', async () => {
    const res = await loginExpectFail({ email: 'nobody@x.io', password: 'wrong' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid email or password');
  });

  it('rejects missing fields with 400', async () => {
    const res = await request(app).post('/api/auth/login').set('X-Requested-With', CSRF).send({});
    expect(res.status).toBe(400);
  });

  it('rate-limits after 5 failures', async () => {
    const email = 'ratelimit-test@copilot.example';
    for (let i = 0; i < 5; i += 1) {
      const r = await loginExpectFail({ email, password: 'nope' });
      expect(r.status).toBe(401);
    }
    const blocked = await loginExpectFail({ email, password: 'nope' });
    expect(blocked.status).toBe(429);
  });

  it('rejects login without CSRF header', async () => {
    const res = await request(app).post('/api/auth/login').send(ADMIN);
    expect(res.status).toBe(403);
  });
});

describe('POST /api/auth/logout', () => {
  it('clears the session cookie', async () => {
    const cookies = await login(ADMIN);
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF);
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie'].join(';')).toMatch(/session=;/);
  });
});

describe('GET /api/auth/me', () => {
  it('returns session identity', async () => {
    const cookies = await login(ENGINEER);
    const res = await request(app).get('/api/auth/me').set('Cookie', cookies);
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('support_engineer');
    expect(res.body.email).toBe(ENGINEER.email);
    expect(res.body.password_hash).toBeUndefined();
  });

  it('401s when anonymous', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });
});

describe('login timing safety', () => {
  it('runs a bcrypt compare for unknown emails too (dummy hash path)', async () => {
    const t0 = Date.now();
    await loginExpectFail({ email: 'ghost-nobody@copilot.example', password: 'wrong-pass' });
    const unknownMs = Date.now() - t0;
    // Same treatment must apply as for a wrong password on a real account.
    const t1 = Date.now();
    await loginExpectFail({ ...ADMIN, password: 'wrong-pass' });
    const wrongPwMs = Date.now() - t1;
    // Both paths must take bcrypt-comparable time (>50ms at cost 12); the delta
    // between them must be small relative to the cost itself.
    expect(unknownMs).toBeGreaterThan(50);
    expect(wrongPwMs).toBeGreaterThan(50);
    expect(Math.abs(unknownMs - wrongPwMs)).toBeLessThan(150);
  });
});

// Access matrix ----

describe('access matrix — anonymous', () => {
  it('GET /api/health → 200', async () => {
    expect((await request(app).get('/api/health')).status).toBe(200);
  });
  it('GET /api/meta → 200', async () => {
    expect((await request(app).get('/api/meta')).status).toBe(200);
  });
  it('GET /api/tickets → 401', async () => {
    expect((await request(app).get('/api/tickets')).status).toBe(401);
  });
  it('GET /api/tickets/1 → 401', async () => {
    expect((await request(app).get('/api/tickets/1')).status).toBe(401);
  });
  it('GET /api/users → 401', async () => {
    expect((await request(app).get('/api/users')).status).toBe(401);
  });
  it('GET /api/customers → 401', async () => {
    expect((await request(app).get('/api/customers')).status).toBe(401);
  });
  it('GET /api/analytics/snapshots/latest → 401', async () => {
    expect((await request(app).get('/api/analytics/snapshots/latest')).status).toBe(401);
  });
  it('POST /api/tickets → 401', async () => {
    const res = await request(app)
      .post('/api/tickets')
      .set('X-Requested-With', CSRF)
      .send({ subject: 'x', description: 'y', customer_id: 1 });
    expect(res.status).toBe(401);
  });
});

describe('access matrix — support engineer scope', () => {
  let cookies;
  beforeAll(async () => { cookies = await login(ENGINEER); });

  it('GET /api/tickets lists only own + unassigned tickets', async () => {
    const res = await request(app).get('/api/tickets?per_page=100').set('Cookie', cookies);
    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBe(8); // 6 assigned to Marcus + 2 unassigned
    for (const t of res.body.data) {
      expect([2, null]).toContain(t.assignee_id);
    }
  });

  it('GET /api/tickets/5 (assigned to engineer 4) → 404', async () => {
    const res = await request(app).get('/api/tickets/5').set('Cookie', cookies);
    expect(res.status).toBe(404);
  });

  it('GET /api/tickets/1 (own) → 200', async () => {
    const res = await request(app).get('/api/tickets/1').set('Cookie', cookies);
    expect(res.status).toBe(200);
  });

  it('GET /api/tickets/6 (unassigned) → 200', async () => {
    const res = await request(app).get('/api/tickets/6').set('Cookie', cookies);
    expect(res.status).toBe(200);
  });

  it('GET /api/users → 403 (admin only)', async () => {
    const res = await request(app).get('/api/users').set('Cookie', cookies);
    expect(res.status).toBe(403);
  });

  it('GET /api/users/me → 200 (self)', async () => {
    const res = await request(app).get('/api/users/me').set('Cookie', cookies);
    expect(res.status).toBe(200);
    expect(res.body.email).toBe(ENGINEER.email);
  });

  it('GET /api/analytics/snapshots/latest → 403', async () => {
    const res = await request(app).get('/api/analytics/snapshots/latest').set('Cookie', cookies);
    expect(res.status).toBe(403);
  });

  it('GET /api/customers → 200 (read for both roles)', async () => {
    const res = await request(app).get('/api/customers').set('Cookie', cookies);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(6);
  });

  it('PATCH hidden ticket → 404', async () => {
    const res = await request(app)
      .patch('/api/tickets/5')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({ status: 'pending' });
    expect(res.status).toBe(404);
  });

  it('PATCH own ticket status → 200', async () => {
    const res = await request(app)
      .patch('/api/tickets/1')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({ status: 'pending' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('pending');
    // restore
    await request(app)
      .patch('/api/tickets/1')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({ status: 'open' });
  });

  it('PATCH assign to ANOTHER engineer → 403', async () => {
    const res = await request(app)
      .patch('/api/tickets/1')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({ assignee_id: 3 });
    expect(res.status).toBe(403);
  });

  it('PATCH assign to SELF → 200 (claim an unassigned ticket)', async () => {
    const res = await request(app)
      .patch('/api/tickets/6')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({ assignee_id: 2 });
    expect(res.status).toBe(200);
    expect(res.body.assignee_id).toBe(2);
    // restore unassigned
    await request(app)
      .patch('/api/tickets/6')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({ assignee_id: null });
  });

  it('POST comment with author_id ≠ session user → 400', async () => {
    const res = await request(app)
      .post('/api/tickets/1/comments')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({ body: 'x', author_id: 3 });
    expect(res.status).toBe(400);
  });

  it('POST comment as self on own ticket → 201', async () => {
    const res = await request(app)
      .post('/api/tickets/1/comments')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({ body: 'phase2 test comment', author_id: 2, visibility: 'internal' });
    expect(res.status).toBe(201);
  });

  it('POST /api/tickets → 201 (any authenticated user may create)', async () => {
    const res = await request(app)
      .post('/api/tickets')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({ subject: 'engineer created', description: 'd', customer_id: 1, category: 'other' });
    expect(res.status).toBe(201);
  });
});

describe('access matrix — admin', () => {
  let cookies;
  beforeAll(async () => { cookies = await login(ADMIN); });

  it('GET /api/tickets sees ALL 18 tickets', async () => {
    const res = await request(app).get('/api/tickets?per_page=100').set('Cookie', cookies);
    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBeGreaterThanOrEqual(18);
  });

  it('GET /api/tickets/5 (other engineer’s) → 200', async () => {
    const res = await request(app).get('/api/tickets/5').set('Cookie', cookies);
    expect(res.status).toBe(200);
  });

  it('GET /api/users → 200 with no password_hash', async () => {
    const res = await request(app).get('/api/users').set('Cookie', cookies);
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(4);
    for (const u of res.body.data) {
      expect(u.password_hash).toBeUndefined();
    }
  });

  it('GET /api/analytics/snapshots/latest → 200', async () => {
    const res = await request(app).get('/api/analytics/snapshots/latest').set('Cookie', cookies);
    expect(res.status).toBe(200);
    expect(res.body.tickets_created).toBeGreaterThanOrEqual(0);
  });

  it('PATCH reassign to any engineer → 200', async () => {
    const res = await request(app)
      .patch('/api/tickets/5')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({ assignee_id: 2 });
    expect(res.status).toBe(200);
    expect(res.body.assignee_id).toBe(2);
    // restore
    await request(app)
      .patch('/api/tickets/5')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({ assignee_id: 4 });
  });

  it('POST /api/users creates an engineer (admin only)', async () => {
    const res = await request(app)
      .post('/api/users')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({
        name: 'Temp Engineer',
        email: 'temp.engineer@copilot.example',
        password: 'TempPass#77',
        role: 'support_engineer',
      });
    expect(res.status).toBe(201);
    expect(res.body.role).toBe('support_engineer');
    expect(res.body.password_hash).toBeUndefined();

    // duplicate email → 409
    const dup = await request(app)
      .post('/api/users')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({
        name: 'Temp Engineer',
        email: 'temp.engineer@copilot.example',
        password: 'TempPass#77',
      });
    expect(dup.status).toBe(409);

    // cleanup
    const db = require('../src/config/db');
    await db('users').where('email', 'temp.engineer@copilot.example').del();
  });

  it('PATCH own role → 403 (self-demote lockout guard)', async () => {
    const res = await request(app)
      .patch('/api/users/1')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({ role: 'support_engineer' });
    expect(res.status).toBe(403);
  });

  it('PATCH password update hashes and allows re-login', async () => {
    const db = require('../src/config/db');
    const [before] = await db('users').where('id', 2).select('password_hash');
    const res = await request(app)
      .patch('/api/users/2')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({ password: 'NewPass#88' });
    expect(res.status).toBe(200);
    const relogin = await loginExpectFail({ email: ENGINEER.email, password: 'NewPass#88' });
    // careful: rate limiter counts failures; this is a SUCCESS login → 200
    expect(relogin.status).toBe(200);
    // restore password
    await request(app)
      .patch('/api/users/2')
      .set('Cookie', cookies)
      .set('X-Requested-With', CSRF)
      .send({ password: 'Copilot#2026' });
    const [after] = await db('users').where('id', 2).select('password_hash');
    expect(after.password_hash).not.toBe(before.password_hash);
  });
});

describe('CSRF protection', () => {
  it('mutating request without X-Requested-With → 403 even with valid session', async () => {
    const cookies = await login(ADMIN);
    const res = await request(app)
      .post('/api/tickets')
      .set('Cookie', cookies)
      .send({ subject: 'x', description: 'y', customer_id: 1 });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('csrf');
  });
});
