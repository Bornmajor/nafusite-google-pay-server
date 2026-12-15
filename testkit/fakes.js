// Shared fakes for the tests, so no test ever touches real Firebase or a real payment gateway.

// 'node:events' once() waits for an event; 'node:assert' is not needed here
import { once } from 'node:events';
// The function that builds our real application, which the tests start on a free port
import { createApp } from '../src/app.js';

// A fake Firebase Auth. tokens maps a token text to the user id it belongs to,
// e.g. { 'token-u1': 'u1' }. Any other token is rejected, like a forged or expired one.
export function createFakeAuth(tokens = {}) {
  return {
    // Same name and shape as the real client's method
    async verifyIdToken(token) {
      // Unknown token: throw, as Firebase does
      if (!(token in tokens)) throw new Error('invalid token');
      // Known token: return the same shape Firebase returns (we only use uid)
      return { uid: tokens[token] };
    },
  };
}

// Starts our real app on a free port, runs check(baseUrl), and always shuts the server down.
// deps are the fakes to give the app (db, auth, gateway, now).
export async function withApp(deps, check) {
  // Port 0 means "pick any free port", so tests never clash with each other or the real server
  const server = createApp(deps).listen(0, '127.0.0.1');
  // Wait until the server is really listening
  await once(server, 'listening');
  try {
    // Run the test body against the address the system chose
    await check(`http://127.0.0.1:${server.address().port}`);
  } finally {
    // Close even when the check failed, so the test run can end
    server.close();
  }
}
