// Import the function that builds our application
import { createApp } from './app.js';

// Read the port from the .env file (PORT=3000); fall back to 3000 if it is missing.
// Environment values are always text, so Number() turns it into a number.
const port = Number(process.env.PORT) || 3000;

// Build the application
const app = createApp();

// Start listening for requests. '127.0.0.1' means only this computer can reach the server,
// which is what we want in development. The phone reaches it through adb reverse.
app.listen(port, '127.0.0.1', () => {
  // This runs once the server is ready; print where to find it
  console.log(`Server listening on http://localhost:${port}`);
});