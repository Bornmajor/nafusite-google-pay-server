// A pretend payment gateway for development and tests. It never talks to any bank.
// A real gateway (Flutterwave, IntaSend...) will be a second file with the same two functions,
// charge and refund, so nothing else in the server has to change when we switch.
export function createFakeGateway() {
  return {
    // Pretend to charge a Google Pay token.
    // token: the payment token from the phone; amount: whole Kenyan shillings; orderId: our order id
    async charge({ token, amount, orderId }) {
      // A real gateway would reject nonsense amounts too, so the fake does the same
      if (!Number.isInteger(amount) || amount <= 0) throw new Error('Invalid amount');
      // A token containing the word "decline" simulates a card that was refused
      if (token.includes('decline')) return { ok: false, reason: 'declined' };
      // Otherwise approve. The reference depends only on the order id, like a real gateway's
      // idempotency key: charging the same order twice returns the same reference, not a second charge.
      return { ok: true, reference: `fake_${orderId}` };
    },

    // Pretend to give a charge back (used if we charged but could not mark the order paid)
    async refund() {
      // The fake always succeeds
      return { ok: true };
    },
  };
}
