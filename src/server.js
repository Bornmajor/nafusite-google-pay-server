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

// Start listening on both "loopback" addresses of this computer: 127.0.0.1 (IPv4) and ::1 (IPv6).
// adb reverse sends the phone's requests to "localhost", which on Windows can mean either one, so we answer on both.
// Both addresses are private to this computer: nothing on the Wi-Fi can reach the server directly.
for (const host of ['127.0.0.1', '::1']) {
  // Start one listener for this address
  const server = app.listen(port, host, () => {
    // This runs once the listener is ready; print where to find it and which gateway is active
    console.log(`Server listening on http://${host.includes(':') ? `[${host}]` : host}:${port} (gateway: ${process.env.GATEWAY || 'fake'})`);
  });
  // If this address is not available on this computer (for example IPv6 is switched off), say so and carry on
  server.on('error', (error) => {
    // Print a short note instead of crashing, because the other address may still work
    console.log(`Not listening on ${host}: ${error.code || error.message}`);
  });
}
