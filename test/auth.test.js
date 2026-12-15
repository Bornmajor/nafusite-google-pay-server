// test() defines one test; assert checks results strictly
import { test } from 'node:test';
import assert from 'node:assert/strict';
// Express, to build a tiny app that only has one protected route for these tests
import express from 'express';
// once() waits for the server to be ready
import { once } from 'node:events';
// The middleware under test and the fake Auth client
import { requireUser } from '../src/auth.js';
import { createFakeAuth } from '../testkit/fakes.js';

// Starts a tiny app with one route behind requireUser, calls check(baseUrl), then shuts down
async function withProtectedRoute(check) {
  // A fake Auth that knows exactly one valid token, belonging to user u1
  const auth = createFakeAuth({ 'good-token': 'u1' });
  // A tiny Express app
  const app = express();
  // The protected route: it answers with the user id the middleware found
  app.get('/whoami', requireUser(auth), (req, res) => res.json({ userId: req.userId }));
  // Start on a free port
  const server = app.listen(0, '127.0.0.1');
  // Wait until it is listening
  await once(server, 'listening');
  try {
    // Run the checks
    await check(`http://127.0.0.1:${server.address().port}`);
  } finally {
    // Always close the server
    server.close();
  }
}

// A request with a valid token reaches the route and the route sees the right user
test('a valid token lets the request through and identifies the user', async () => {
  await withProtectedRoute(async (base) => {
    // Call the route with the good token
    const res = await fetch(`${base}/whoami`, { headers: { Authorization: 'Bearer good-token' } });
    // Allowed
    assert.equal(res.status, 200);
    // The route received the user id from the token
    assert.deepEqual(await res.json(), { userId: 'u1' });
  });
});

// A request with no Authorization header is refused
test('a request without a token is refused with 401', async () => {
  await withProtectedRoute(async (base) => {
    // Call the route with no header
    const res = await fetch(`${base}/whoami`);
    // Refused as not signed in
    assert.equal(res.status, 401);
    // The message is the plain-words one the app will show
    assert.deepEqual(await res.json(), { error: 'Please sign in again.' });
  });
});

// A forged or expired token is refused
test('a token Firebase does not accept is refused with 401', async () => {
  await withProtectedRoute(async (base) => {
    // Call the route with a token the fake does not know
    const res = await fetch(`${base}/whoami`, { headers: { Authorization: 'Bearer forged' } });
    // Refused
    assert.equal(res.status, 401);
  });
});

// A header that is not in the "Bearer <token>" shape is refused
test('an Authorization header that is not Bearer is refused with 401', async () => {
  await withProtectedRoute(async (base) => {
    // Use the "Basic" scheme, which we do not accept
    const res = await fetch(`${base}/whoami`, { headers: { Authorization: 'Basic good-token' } });
    // Refused
    assert.equal(res.status, 401);
  });
});
