// Builds the "who is calling?" check that runs before any protected route.
// The phone sends the customer's Firebase login token in the Authorization header:
//   Authorization: Bearer <token>
// We ask Firebase to verify it; if it is genuine we learn the customer's user id (uid).
// "auth" is the Firebase Auth client (a fake one in tests).
export function requireUser(auth) {
  // Express middleware is a function with three parameters: request, response, next
  return async (req, res, next) => {
    // Read the Authorization header; use an empty text if the phone did not send one
    const header = req.get('Authorization') || '';
    // Pull the token out of "Bearer <token>"; match() returns null if the header has another shape
    const match = header.match(/^Bearer (.+)$/);

    // No token at all: the caller is not signed in
    if (!match) {
      // 401 means "not authenticated"; the message is written for the customer to read
      return res.status(401).json({ error: 'Please sign in again.' });
    }

    try {
      // Ask Firebase to check the token's signature and expiry; it throws if the token is fake or old
      const decoded = await auth.verifyIdToken(match[1]);
      // Remember who this is on the request so the route can use it (never trust a user id from the body)
      req.userId = decoded.uid;
      // Hand over to the next step, which is the route itself
      next();
    } catch {
      // We do not log the token or the reason: a bad token is normal and must never be written to logs
      res.status(401).json({ error: 'Please sign in again.' });
    }
  };
}
