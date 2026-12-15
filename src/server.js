// Import the function that builds our application
import { createApp } from './app.js';
// Import the function that connects to Firebase
import { initFirebase } from './firebase.js';
// Import the function that picks the payment gateway named in .env
import { createGateway } from './gateways/index.js';

// Read the port from .env (PORT=3000); fall back to 3000. Environment values are text, so Number() converts it.
const port = Number(process.env.PORT) || 3000;

// Connect to Firebase once, when the server starts, and keep the two clients
const { db, auth } = initFirebase();

// Pick the payment gateway from the GATEWAY setting; default to the pretend one
const gateway = createGateway(process.env.GATEWAY || 'fake');

// Build the application and give it those parts
const app = createApp({ db, auth, gateway });

// Start listening. '127.0.0.1' means only this computer can reach the server directly;
// the phone gets in through adb reverse.
app.listen(port, '127.0.0.1', () => {
  // This runs once the server is ready; print where to find it and which gateway is active
  console.log(`Server listening on http://localhost:${port} (gateway: ${process.env.GATEWAY || 'fake'})`);
});
