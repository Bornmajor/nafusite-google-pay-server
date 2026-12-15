// The fake gateway used for development and tests
import { createFakeGateway } from './fake.js';

// Picks the payment gateway named in the GATEWAY setting of the .env file.
// Right now only "fake" exists; the real gateway will be added here as another case.
export function createGateway(name) {
  // Choose by name
  switch (name) {
    // The pretend gateway
    case 'fake':
      return createFakeGateway();
    // Anything else is a mistake in .env, so stop at start-up with a clear message
    default:
      throw new Error(`Unknown GATEWAY "${name}". Use "fake" for now.`);
  }
}
