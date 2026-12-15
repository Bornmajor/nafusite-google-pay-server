// readFileSync reads a whole file from disk in one go; we use it to load the key file
import { readFileSync } from 'node:fs';
// initializeApp connects this program to a Firebase project; cert() wraps the service account key
import { initializeApp, cert } from 'firebase-admin/app';
// getDatabase gives us the Realtime Database client of that project
import { getDatabase } from 'firebase-admin/database';
// getAuth gives us the client that can check the login tokens the app sends
import { getAuth } from 'firebase-admin/auth';

// Connects to Firebase and returns the two clients the server needs: the database and auth
export function initFirebase() {
  // Where the key file is, taken from the .env file
  const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  // The address of the Realtime Database, taken from the .env file
  const databaseURL = process.env.FIREBASE_DATABASE_URL;

  // Stop early with a clear message if the key path is missing, instead of a confusing error later
  if (!keyPath) throw new Error('GOOGLE_APPLICATION_CREDENTIALS is not set in .env');
  // Same check for the database address
  if (!databaseURL) throw new Error('FIREBASE_DATABASE_URL is not set in .env');

  // Will hold the key once it is read
  let serviceAccount;
  try {
    // Read the key file and turn its JSON text into an object
    serviceAccount = JSON.parse(readFileSync(keyPath, 'utf8'));
  } catch {
    // We do not print the original error because it could echo part of the secret file
    throw new Error(`Cannot read the key file at ${keyPath}. Check the path and that it is the JSON downloaded from Firebase.`);
  }

  // Connect to the project as an administrator; both clients below share this connection
  const app = initializeApp({ credential: cert(serviceAccount), databaseURL });

  // Return the database client and the auth client, both tied to that project
  return { db: getDatabase(app), auth: getAuth(app) };
}