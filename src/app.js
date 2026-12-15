// Import Express, the library that gives us a web server toolkit
import express from 'express';
// The routes that take payments
import { paymentsRouter } from './paymentsRoute.js';
// Our own error type with a status and a customer-friendly message
import { PaymentError } from './errors.js';

// A function that builds and returns our web application.
// db, auth and gateway are handed in from outside (real ones in server.js, fakes in tests).
// now is a function returning the time in milliseconds, which tests replace with a fixed time.
// The "= {}" lets tests that need nothing (like the health test) call createApp() with no arguments.
export function createApp({ db, auth, gateway, now = Date.now } = {}) {
  // Create the Express application object that everything below is attached to
  const app = express();

  // Turn on JSON reading: when the phone sends JSON, it becomes available as req.body.
  // The 50kb limit is far above a Google Pay token and stops anyone sending huge bodies.
  app.use(express.json({ limit: '50kb' }));

  // Handle GET requests to /health. req is the incoming request, res is our reply.
  app.get('/health', (req, res) => {
    // Send back JSON saying we are alive (status 200 OK is the default)
    res.json({ ok: true });
  });

  // Everything under /payments is handled by the payments router
  app.use('/payments', paymentsRouter({ db, auth, gateway, now }));

  // This runs for any path nothing above matched, so unknown URLs get a clear answer
  app.use((req, res) => {
    // Reply with status 404 (not found) and a JSON body the app can read
    res.status(404).json({ error: 'Not found' });
  });

  // An error handler: Express recognises it by its four parameters (err, req, res, next)
  app.use((err, req, res, next) => {
    // A payment that cannot go ahead: answer with its own status and plain-words message
    if (err instanceof PaymentError) {
      return res.status(err.status).json({ error: err.message });
    }
    // The request body was not valid JSON: that is the caller's mistake, not ours
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'The request was not valid JSON.' });
    }
    // The request body was too big
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'The request was too large.' });
    }
    // Anything else is our bug: print the real error in this terminal so you can debug it
    console.error(err);
    // Tell the caller only that something failed, never the details, which could leak internals
    res.status(500).json({ error: 'Something went wrong' });
  });

  // Hand the finished app back to whoever called createApp()
  return app;
}
