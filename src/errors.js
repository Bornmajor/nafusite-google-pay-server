// An error we throw on purpose when a payment cannot go ahead.
// It carries the HTTP status to answer with and a message written in plain words,
// because the Android app shows that message to the customer as it is.
export class PaymentError extends Error {
  // status is the HTTP code (400, 402, 404, 409, 502...); message is what the customer reads
  constructor(status, message) {
    // Let the normal Error class store the message
    super(message);
    // A name that makes it easy to recognise in logs
    this.name = 'PaymentError';
    // Keep the HTTP status so the error handler can use it
    this.status = status;
  }
}
