// Router groups related routes so app.js can mount them under one path
import { Router } from 'express';
// The "who is calling?" check
import { requireUser } from './auth.js';
// The payment logic itself
import { payOrder } from './payments.js';

// Builds the /payments routes. The dependencies are passed in so tests can fake them.
export function paymentsRouter({ db, auth, gateway, now }) {
  // A new empty router
  const router = Router();

  // POST /payments/google-pay  with JSON { orderId, token }.
  // requireUser runs first: without a valid login token the request never reaches payOrder.
  router.post('/google-pay', requireUser(auth), async (req, res) => {
    // Read only the two fields we expect; "?? {}" avoids a crash when the body is missing.
    // Any "amount" or "userId" the phone might add is deliberately ignored.
    const { orderId, token } = req.body ?? {};
    // Pay the order for the verified user and wait for the result
    const result = await payOrder({ db, gateway, now, userId: req.userId, orderId, token });
    // Send the result back as JSON (status 200). Errors thrown above go to the error handler in app.js.
    res.json(result);
  });

  // Give the router back to app.js
  return router;
}
