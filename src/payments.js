// Our own error type, which carries an HTTP status and a customer-friendly message
import { PaymentError } from './errors.js';

// An order id may only contain letters, digits, "-" and "_" (up to 128 characters).
// This matters for safety: the id goes into a database path, so text like "../users" must never get through.
const ORDER_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

// A Google Pay token is a few kilobytes; anything far bigger is not a real token
const MAX_TOKEN_LENGTH = 20000;

// Pays one order. This is the heart of the server.
//   db      - the Realtime Database client (a fake in tests)
//   gateway - the payment gateway with charge() and refund() (a fake in tests)
//   now     - a function that returns the time in milliseconds (fixed in tests)
//   userId  - who is paying; it comes from the verified login token, never from the request body
//   orderId, token - what the phone sent
// It returns { status, reference, alreadyPaid } or throws a PaymentError.
export async function payOrder({ db, gateway, now = Date.now, userId, orderId, token }) {
  // 1. Check what the phone sent. A bad order id is refused before it touches the database.
  if (typeof orderId !== 'string' || !ORDER_ID_PATTERN.test(orderId)) {
    throw new PaymentError(400, "We couldn't read that order. Please try again.");
  }
  // The token must be real text of a sensible size
  if (typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
    throw new PaymentError(400, "Google Pay didn't send a payment. Please try again.");
  }

  // 2. Load the order from the database. We trust the database, never the phone, for the price.
  const orderRef = db.ref(`orders/${orderId}`);
  // Read it once
  const order = (await orderRef.get()).val();
  // Missing, or belonging to someone else: answer the same way so nobody can probe for other people's orders
  if (!order || order.userId !== userId) {
    throw new PaymentError(404, "We couldn't find that order.");
  }

  // 3. If it is already paid (for example the customer tapped twice), answer success without charging again
  if (order.payment?.status === 'PAID') {
    return { status: 'PAID', reference: order.payment.reference ?? null, alreadyPaid: true };
  }
  // Only an order waiting for payment can be paid; a cancelled or finished one cannot
  if (order.status !== 'PENDING_PAYMENT') {
    throw new PaymentError(409, "This order can't be paid any more.");
  }

  // 4. The amount to charge is the total stored on the order, in whole Kenyan shillings
  const amount = order.total;
  // A missing or odd total means the order record is broken, so do not charge anything
  if (!Number.isInteger(amount) || amount <= 0) {
    console.error(`Order ${orderId} has an invalid total`);
    throw new PaymentError(409, "We couldn't work out the total for this order. Please contact support.");
  }

  // 5. Charge the Google Pay token through the gateway
  let outcome;
  try {
    // The order id doubles as the gateway's idempotency key, so a retry cannot charge twice
    outcome = await gateway.charge({ token, amount, currency: 'KES', orderId });
  } catch (error) {
    // The gateway failed or timed out. We never log the token, only the reason.
    console.error(`Gateway error while charging order ${orderId}:`, error.message);
    throw new PaymentError(502, "We couldn't reach the payment service. Please try again in a moment.");
  }
  // The card was refused: leave the order waiting so the customer can try another card
  if (!outcome.ok) {
    throw new PaymentError(402, 'Your payment was declined. Please try another card.');
  }
  // The gateway's receipt number for this charge
  const reference = outcome.reference;

  // 6. Mark the order paid inside a transaction. A transaction re-checks the order at the moment of writing,
  //    so if it changed while we were charging (cancelled, or paid by a second tap), we do not overwrite it.
  const result = await orderRef.transaction((current) => {
    // The first run may see nothing yet; returning it unchanged makes Firebase retry with the real value
    if (current === null) return current;
    // Not this customer's order, or no longer waiting for payment: undefined means "abort, change nothing"
    if (current.userId !== userId || current.status !== 'PENDING_PAYMENT') return undefined;
    // Otherwise write the paid order: the new status, payment details and the update time
    return {
      ...current,
      status: 'PAID',
      updatedAt: now(),
      payment: { ...(current.payment || {}), status: 'PAID', reference },
    };
  });

  // 7. Look at what the order really is now. Success means: paid, with OUR reference.
  const final = result.snapshot.val();
  // (A second tap that was charged with the same idempotency key also lands here as success)
  const paidWithOurReference = final?.status === 'PAID' && final.payment?.reference === reference;

  if (!paidWithOurReference) {
    // We took the money but could not mark the order paid: give it back
    try {
      // Ask the gateway for a refund of this charge
      const refund = await gateway.refund({ reference, amount, orderId });
      // A refused refund is treated like a failed one
      if (!refund.ok) throw new Error('refund refused');
    } catch (error) {
      // This is the worst case, so it is logged loudly; someone must refund it by hand
      console.error(`CRITICAL: order ${orderId} was charged (reference ${reference}) but could not be marked paid or refunded. Refund it by hand.`, error.message);
      throw new PaymentError(500, 'Something went wrong with your payment. Please contact support and quote your order number.');
    }
    // The refund worked: tell the customer plainly
    throw new PaymentError(409, 'This order changed while you were paying, so your payment was reversed. Please check your orders.');
  }

  // 8. Tell the customer in their inbox, but only if this request is the one that marked it paid
  if (result.committed) {
    await notifyPaid({ db, userId, orderId, amount, now });
  }

  // 9. Done. alreadyPaid is true when another request got there first.
  return { status: 'PAID', reference, alreadyPaid: !result.committed };
}

// Writes the "Payment received" message into the customer's inbox in the app.
// A failure here must never undo or fail a payment that already succeeded, so it is only logged.
async function notifyPaid({ db, userId, orderId, amount, now }) {
  try {
    // push() makes a new unique message id under notifications/<user>; set() saves the message there
    await db.ref(`notifications/${userId}`).push().set({
      // Headline of the message
      title: 'Payment received',
      // Text of the message, with the amount written like 6,500
      body: `We received KES ${amount.toLocaleString('en-US')} for your order. We are getting it ready.`,
      // When it happened, in milliseconds
      createdAt: now(),
      // Unread, so the app shows the badge
      read: false,
      // The app uses this to show the order icon
      type: 'order',
      // Lets the app open this order when the message is tapped
      orderId,
    });
  } catch (error) {
    // Only log; the payment itself is fine
    console.error('Could not write the payment notification:', error.message);
  }
}
