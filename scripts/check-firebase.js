// Import the function that connects to Firebase
import { initFirebase } from '../src/firebase.js';

// If Firebase cannot be reached (usually a wrong database address), give up after 15 seconds
// instead of waiting forever
const TIMEOUT = setTimeout(() => {
  // Explain the most likely cause
  console.error('Firebase check timed out: check FIREBASE_DATABASE_URL in .env');
  // End the script and mark it as failed
  process.exit(1);
}, 15000);

try {
  // Connect using the key and database address from .env
  const { db, auth } = initFirebase();

  // Read one path from the database; this proves the address and key work.
  // The Admin SDK ignores security rules, so it can read anything.
  const snapshot = await db.ref('config/delivery').get();
  // Report whether the delivery settings exist (they only need to be reachable)
  console.log(snapshot.exists() ? 'Database OK: config/delivery found' : 'Database OK: connected, config/delivery is not set');

  // Ask Auth for one user; this proves the key may use the Auth side too (we print no user details)
  await auth.listUsers(1);
  // Report success
  console.log('Auth OK');
} catch (error) {
  // Print what failed so you can fix it, and mark the script as failed
  console.error('Firebase check failed:', error.message);
  process.exit(1);
}

// Stop the timeout timer, since we got here in time
clearTimeout(TIMEOUT);

// The database connection stays open and would keep this script alive, so end it explicitly
process.exit(0);
