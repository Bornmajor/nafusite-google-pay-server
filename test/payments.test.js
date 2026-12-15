// test() defines one test; assert checks results strictly
import { test } from 'node:test';
import assert from 'node:assert/strict';
// The helpers: a fake Auth, and a function that starts our real app on a free port
import { createFakeAuth, withApp } from '../testkit/fakes.js';
// The fake database
import { createFakeDb } from '../testkit/fakeDb.js';
// A sample order and a gateway that records its calls
import { sampleOrder, createSpyGateway } from '../testkit/payments.js';

// Builds everything one test needs: a database holding order o1 (and any extras), a spy gateway,
// and the fake Auth that knows two customers (u1 and u2).
function setup({ order = sampleOrder(), gateway = createSpyGateway(), extraOrders = {} } = {}) {
  // The database starts with order o1 plus any extra orders the test adds
  const db = createFakeDb({ orders: { o1: order, ...extraOrders } });
  // Two valid tokens: token-u1 belongs to user u1, token-u2 to user u2
  const auth = createFakeAuth({ 'token-u1': 'u1', 'token-u2': 'u2' });
  // The pieces the app needs; now() is fixed so times can be checked exactly
  return { db, gateway, deps: { db, auth, gateway, now: () => 5000 } };
}

// Sends POST /payments/google-pay like the phone would
function pay(base, body, token = 'token-u1') {
  return fetch(`${base}/payments/google-pay`, {
    // POST with a JSON body
    method: 'POST',
    // Say it is JSON, and send the login token unless the test passes null
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    // The body as text
    body: JSON.stringify(body),
  });
}

// ---- The happy path ----------------------------------------------------------------

test('paying a pending order charges the stored total and marks it paid', async () => {
  const { db, gateway, deps } = setup();
  await withApp(deps, async (base) => {
    // The phone sends a fake "amount: 1" to try to pay less; the server must ignore it
    const res = await pay(base, { orderId: 'o1', token: 'good-token', amount: 1 });

    // The request succeeded and says what happened
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'PAID', reference: 'ref-1', alreadyPaid: false });

    // The gateway was charged exactly once, with the total from the database (6500), not the phone's 1
    assert.equal(gateway.calls.charge.length, 1);
    assert.equal(gateway.calls.charge[0].amount, 6500);
    assert.equal(gateway.calls.charge[0].currency, 'KES');
    assert.equal(gateway.calls.charge[0].orderId, 'o1');

    // The order in the database is now paid, with the receipt and the update time
    const order = db.read('orders/o1');
    assert.equal(order.status, 'PAID');
    assert.equal(order.payment.status, 'PAID');
    assert.equal(order.payment.reference, 'ref-1');
    assert.equal(order.updatedAt, 5000);
    // Nothing else on the order changed
    assert.equal(order.total, 6500);
    assert.equal(order.payment.method, 'GOOGLE_PAY');
  });
});

test('a successful payment puts a "Payment received" message in the customer inbox', async () => {
  const { db, deps } = setup();
  await withApp(deps, async (base) => {
    await pay(base, { orderId: 'o1', token: 'good-token' });

    // There is exactly one message under u1's notifications
    const inbox = Object.values(db.read('notifications/u1'));
    assert.equal(inbox.length, 1);
    // It has the shape the Android app reads
    assert.deepEqual(inbox[0], {
      title: 'Payment received',
      body: 'We received KES 6,500 for your order. We are getting it ready.',
      createdAt: 5000,
      read: false,
      type: 'order',
      orderId: 'o1',
    });
  });
});

test('a notification problem does not undo a successful payment', async (t) => {
  // Silence the expected error line in the test output
  t.mock.method(console, 'error', () => {});
  const { db, deps } = setup();
  // Make saving the inbox message fail
  db.failPush = true;
  await withApp(deps, async (base) => {
    const res = await pay(base, { orderId: 'o1', token: 'good-token' });

    // The customer still gets a success and the order is paid
    assert.equal(res.status, 200);
    assert.equal(db.read('orders/o1').status, 'PAID');
  });
});

// ---- Who may pay -------------------------------------------------------------------

test('a request without a login token is refused and nothing is charged', async () => {
  const { gateway, deps } = setup();
  await withApp(deps, async (base) => {
    // Send no Authorization header
    const res = await pay(base, { orderId: 'o1', token: 'good-token' }, null);
    assert.equal(res.status, 401);
    assert.equal(gateway.calls.charge.length, 0);
  });
});

test("paying someone else's order looks like the order does not exist", async () => {
  const { db, gateway, deps } = setup();
  await withApp(deps, async (base) => {
    // User u2 tries to pay u1's order
    const res = await pay(base, { orderId: 'o1', token: 'good-token' }, 'token-u2');

    // The answer is "not found", the same as for a missing order, so nobody can probe other people's orders
    assert.equal(res.status, 404);
    assert.equal(gateway.calls.charge.length, 0);
    // The order is untouched
    assert.equal(db.read('orders/o1').status, 'PENDING_PAYMENT');
  });
});

test('an order that does not exist is a 404', async () => {
  const { gateway, deps } = setup();
  await withApp(deps, async (base) => {
    const res = await pay(base, { orderId: 'missing', token: 'good-token' });
    assert.equal(res.status, 404);
    assert.equal(gateway.calls.charge.length, 0);
  });
});

// ---- Bad requests ------------------------------------------------------------------

test('an order id that tries to escape the orders path is refused', async () => {
  const { gateway, deps } = setup();
  await withApp(deps, async (base) => {
    // Try paths a hacker might send
    for (const orderId of ['../users', 'a/b', 'o1.x', '', 42, null]) {
      const res = await pay(base, { orderId, token: 'good-token' });
      assert.equal(res.status, 400, `orderId ${JSON.stringify(orderId)} should be refused`);
    }
    assert.equal(gateway.calls.charge.length, 0);
  });
});

test('a missing or empty payment token is refused', async () => {
  const { gateway, deps } = setup();
  await withApp(deps, async (base) => {
    // No token field, an empty one, and one that is not text
    for (const body of [{ orderId: 'o1' }, { orderId: 'o1', token: '' }, { orderId: 'o1', token: 123 }]) {
      const res = await pay(base, body);
      assert.equal(res.status, 400);
    }
    assert.equal(gateway.calls.charge.length, 0);
  });
});

test('a body that is not valid JSON is a 400, not a crash', async () => {
  const { deps } = setup();
  await withApp(deps, async (base) => {
    // Send broken JSON text
    const res = await fetch(`${base}/payments/google-pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-u1' },
      body: '{ not json',
    });
    assert.equal(res.status, 400);
  });
});

// ---- Order state -------------------------------------------------------------------

test('paying an order that is already paid succeeds without charging again', async () => {
  const paid = sampleOrder({ status: 'PAID', payment: { method: 'GOOGLE_PAY', status: 'PAID', reference: 'ref-old' } });
  const { gateway, deps } = setup({ order: paid });
  await withApp(deps, async (base) => {
    const res = await pay(base, { orderId: 'o1', token: 'good-token' });

    assert.equal(res.status, 200);
    // It reports the earlier receipt and that nothing new happened
    assert.deepEqual(await res.json(), { status: 'PAID', reference: 'ref-old', alreadyPaid: true });
    assert.equal(gateway.calls.charge.length, 0);
  });
});

test('a cancelled order cannot be paid', async () => {
  const { gateway, deps } = setup({ order: sampleOrder({ status: 'CANCELLED' }) });
  await withApp(deps, async (base) => {
    const res = await pay(base, { orderId: 'o1', token: 'good-token' });
    assert.equal(res.status, 409);
    assert.equal(gateway.calls.charge.length, 0);
  });
});

test('an order with a broken total is not charged', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { gateway, deps } = setup({ order: sampleOrder({ total: 0 }) });
  await withApp(deps, async (base) => {
    const res = await pay(base, { orderId: 'o1', token: 'good-token' });
    assert.equal(res.status, 409);
    assert.equal(gateway.calls.charge.length, 0);
  });
});

// ---- Gateway problems --------------------------------------------------------------

test('a declined card leaves the order waiting so another card can be tried', async () => {
  const gateway = createSpyGateway({ chargeResult: { ok: false, reason: 'declined' } });
  const { db, deps } = setup({ gateway });
  await withApp(deps, async (base) => {
    const res = await pay(base, { orderId: 'o1', token: 'good-token' });

    // 402 means "payment required / failed"; the message is plain words for the customer
    assert.equal(res.status, 402);
    assert.deepEqual(await res.json(), { error: 'Your payment was declined. Please try another card.' });
    // The order is still waiting for payment, with no receipt
    const order = db.read('orders/o1');
    assert.equal(order.status, 'PENDING_PAYMENT');
    assert.equal(order.payment.status, 'PENDING');
    // And no inbox message was written
    assert.equal(db.read('notifications/u1'), null);
  });
});

test('a gateway that cannot be reached gives a try-again message and changes nothing', async (t) => {
  t.mock.method(console, 'error', () => {});
  const gateway = createSpyGateway({ chargeError: new Error('network down') });
  const { db, deps } = setup({ gateway });
  await withApp(deps, async (base) => {
    const res = await pay(base, { orderId: 'o1', token: 'good-token' });

    // 502 means "the service behind us failed"
    assert.equal(res.status, 502);
    assert.equal(db.read('orders/o1').status, 'PENDING_PAYMENT');
  });
});

// ---- Things that change while the charge is happening -------------------------------

test('an order cancelled during the charge is refunded, not marked paid', async () => {
  const { db, gateway, deps } = setup();
  // Just before the server marks the order paid, the customer cancels it
  db.beforeTransaction = (d) => d.write('orders/o1/status', 'CANCELLED');
  await withApp(deps, async (base) => {
    const res = await pay(base, { orderId: 'o1', token: 'good-token' });

    // The customer is told the payment was reversed
    assert.equal(res.status, 409);
    // The money was given back, using the receipt from the charge
    assert.equal(gateway.calls.refund.length, 1);
    assert.equal(gateway.calls.refund[0].reference, 'ref-1');
    assert.equal(gateway.calls.refund[0].amount, 6500);
    // The order stays cancelled and no "payment received" message appears
    assert.equal(db.read('orders/o1').status, 'CANCELLED');
    assert.equal(db.read('notifications/u1'), null);
  });
});

test('a double tap that already paid the order with the same receipt is success, with no refund', async () => {
  const { db, gateway, deps } = setup();
  // Just before our write, the first tap's request finishes and marks the order paid with the same receipt
  db.beforeTransaction = (d) => {
    d.write('orders/o1/status', 'PAID');
    d.write('orders/o1/payment/status', 'PAID');
    d.write('orders/o1/payment/reference', 'ref-1');
  };
  await withApp(deps, async (base) => {
    const res = await pay(base, { orderId: 'o1', token: 'good-token' });

    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'PAID', reference: 'ref-1', alreadyPaid: true });
    // Nothing is refunded and no second inbox message is written
    assert.equal(gateway.calls.refund.length, 0);
    assert.equal(db.read('notifications/u1'), null);
  });
});

test('an order paid during the charge with a different receipt gets our charge refunded', async () => {
  const { db, gateway, deps } = setup();
  // Someone else's charge (different receipt) marks the order paid just before ours
  db.beforeTransaction = (d) => {
    d.write('orders/o1/status', 'PAID');
    d.write('orders/o1/payment/status', 'PAID');
    d.write('orders/o1/payment/reference', 'ref-other');
  };
  await withApp(deps, async (base) => {
    const res = await pay(base, { orderId: 'o1', token: 'good-token' });

    // Ours is the duplicate, so it is refunded
    assert.equal(res.status, 409);
    assert.equal(gateway.calls.refund.length, 1);
    assert.equal(gateway.calls.refund[0].reference, 'ref-1');
    // The earlier payment stays as it was
    assert.equal(db.read('orders/o1').payment.reference, 'ref-other');
  });
});

test('if the refund also fails the server says contact support and logs a loud warning', async (t) => {
  // Capture console.error so we can check the warning was written
  const errors = t.mock.method(console, 'error', () => {});
  const gateway = createSpyGateway({ refundResult: { ok: false } });
  const { db, deps } = setup({ gateway });
  db.beforeTransaction = (d) => d.write('orders/o1/status', 'CANCELLED');
  await withApp(deps, async (base) => {
    const res = await pay(base, { orderId: 'o1', token: 'good-token' });

    // 500: this one needs a human
    assert.equal(res.status, 500);
    // The log line starts with CRITICAL so it stands out
    assert.ok(errors.mock.calls.some((call) => String(call.arguments[0]).startsWith('CRITICAL')));
  });
});
