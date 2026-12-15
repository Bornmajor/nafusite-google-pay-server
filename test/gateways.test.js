// test() defines one test; assert checks results strictly
import { test } from 'node:test';
import assert from 'node:assert/strict';
// The function that picks a gateway by name, and the fake gateway itself
import { createGateway } from '../src/gateways/index.js';
import { createFakeGateway } from '../src/gateways/fake.js';

test('createGateway("fake") gives the pretend gateway', async () => {
  // Ask for the fake by name, as server.js does with the GATEWAY setting
  const gateway = createGateway('fake');
  // It must offer both operations the server uses
  assert.equal(typeof gateway.charge, 'function');
  assert.equal(typeof gateway.refund, 'function');
});

test('an unknown gateway name stops the server at start-up with a clear message', () => {
  // A typo in .env must fail loudly, not silently pick something
  assert.throws(() => createGateway('mpesa'), /Unknown GATEWAY "mpesa"/);
});

test('the fake gateway approves a normal token and gives a receipt based on the order', async () => {
  const gateway = createFakeGateway();
  // Charge twice for the same order
  const first = await gateway.charge({ token: 'abc', amount: 6500, orderId: 'o1' });
  const second = await gateway.charge({ token: 'abc', amount: 6500, orderId: 'o1' });
  // Approved, and the same receipt both times, like a real gateway's idempotency
  assert.deepEqual(first, { ok: true, reference: 'fake_o1' });
  assert.deepEqual(second, first);
});

test('the fake gateway declines a token containing "decline"', async () => {
  const gateway = createFakeGateway();
  const result = await gateway.charge({ token: 'please-decline-me', amount: 6500, orderId: 'o1' });
  assert.equal(result.ok, false);
});

test('the fake gateway rejects a nonsense amount', async () => {
  const gateway = createFakeGateway();
  // Zero, a fraction and a non-number are all refused with an error
  for (const amount of [0, -5, 10.5, '6500', undefined]) {
    await assert.rejects(gateway.charge({ token: 'abc', amount, orderId: 'o1' }));
  }
});

test('the fake gateway refunds', async () => {
  const gateway = createFakeGateway();
  assert.deepEqual(await gateway.refund({ reference: 'fake_o1', amount: 6500, orderId: 'o1' }), { ok: true });
});
