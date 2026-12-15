// Test helpers for the payment tests: a sample order and a gateway that records how it was used.

// An order as the Android app saves it. overrides lets a test change a field, e.g. { status: 'CANCELLED' }.
export function sampleOrder(overrides = {}) {
  return {
    // The customer who owns the order
    userId: 'u1',
    // Waiting for payment
    status: 'PENDING_PAYMENT',
    // What was bought
    items: [
      { productId: 'p1', name: 'Gold ring', imageUrl: '', unitPrice: 2500, quantity: 2 },
      { productId: 'p2', name: 'Silver chain', imageUrl: '', unitPrice: 1200, quantity: 1 },
    ],
    // Money, in whole Kenyan shillings: 6200 + 300 = 6500
    subtotal: 6200,
    deliveryFee: 300,
    total: 6500,
    // Where it goes (not used by payments, but part of a real order)
    address: { label: 'Home', recipientName: 'Amina Otieno', phone: '+254712345678', county: 'Nairobi', area: 'Kilimani', additionalInfo: '' },
    // Not paid yet
    payment: { method: 'GOOGLE_PAY', status: 'PENDING' },
    // Times in milliseconds
    createdAt: 1000,
    updatedAt: 2000,
    // Any changes the test wants
    ...overrides,
  };
}

// A gateway that records every call so tests can check what was charged or refunded.
//   chargeResult - what charge() returns (default: approved with reference 'ref-1')
//   chargeError  - if set, charge() throws it, like a network failure
//   refundResult - what refund() returns (default: ok)
export function createSpyGateway({ chargeResult, chargeError, refundResult } = {}) {
  // Lists of the calls made, for assertions
  const calls = { charge: [], refund: [] };
  return {
    calls,
    // Record the charge, then fail or answer as configured
    async charge(args) {
      calls.charge.push(args);
      if (chargeError) throw chargeError;
      return chargeResult ?? { ok: true, reference: 'ref-1' };
    },
    // Record the refund, then answer as configured
    async refund(args) {
      calls.refund.push(args);
      return refundResult ?? { ok: true };
    },
  };
}
