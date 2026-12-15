// Import Express, the library that gives us a web server toolkit
import express from 'express';

// A function that builds and returns our web application.
// Later we will pass the database and the payment gateway in here so tests can swap in fakes.
// The "= {}" lets tests that need nothing (like the health test) call createApp() with no arguments.
export function createApp({ db, auth } = {}) {
  // Create the Express application object that everything below is attached to
  const app = express();

  // Turn on JSON reading: when the phone sends JSON, it becomes available as req.body
  app.use(express.json());

  // Handle GET requests to /health. req is the incoming request, res is our reply.
  app.get('/health', (req, res) => {
    // Send back JSON saying we are alive (status 200 OK is the default)
    res.json({ ok: true });
  });

  // This runs for any path nothing above matched, so unknown URLs get a clear answer
  app.use((req, res) => {
    // Reply with status 404 (not found) and a JSON body the app can read
    res.status(404).json({ error: 'Not found' });
  });

  // An error handler: Express recognises it by its four parameters (err, req, res, next)
  app.use((err, req, res, next) => {
    // Print the real error in this terminal so you can debug it
    console.error(err);
    // Tell the caller only that something failed, never the details, which could leak internals
    res.status(500).json({ error: 'Something went wrong' });
  });

  // Hand the finished app back to whoever called createApp()
  return app;
}