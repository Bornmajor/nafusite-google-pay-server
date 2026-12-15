// test() defines one test; this is Node's built-in test tool
import { test } from 'node:test';
// assert checks results; 'strict' makes comparisons exact (no loose 1 == "1")
import assert from 'node:assert/strict';
// once() lets us wait for an event, here the server being ready
import { once } from 'node:events';
// The function that builds the application we want to test
import { createApp } from '../src/app.js';

// A helper that starts the app on a free port, runs a check, then always shuts it down
async function withServer(check) {
  // Port 0 means "pick any free port", so tests never clash with the real server
  const server = createApp().listen(0, '127.0.0.1');
  // Wait until the server is really listening before using it
  await once(server, 'listening');
  try {
    // Build the base address from the port the system chose, then run the check against it
    await check(`http://127.0.0.1:${server.address().port}`);
  } finally {
    // Close the server even if the check failed, so the test run can end
    server.close();
  }
}

// Test 1: the health endpoint reports that the server is alive
test('GET /health says the server is alive', async () => {
  await withServer(async (base) => {
    // Make a real HTTP request to our own server
    const res = await fetch(`${base}/health`);
    // The status code must be 200 (OK)
    assert.equal(res.status, 200);
    // The body must be exactly { ok: true }
    assert.deepEqual(await res.json(), { ok: true });
  });
});

// Test 2: an unknown path gets a clean 404 instead of a crash
test('an unknown path answers 404 as JSON', async () => {
  await withServer(async (base) => {
    // Ask for a path that does not exist
    const res = await fetch(`${base}/nope`);
    // The status code must be 404 (not found)
    assert.equal(res.status, 404);
    // The body must carry our error text
    assert.deepEqual(await res.json(), { error: 'Not found' });
  });
});