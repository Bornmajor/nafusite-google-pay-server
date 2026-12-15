# Nafusite payments server

A small Node service that takes a Google Pay payment token from the Nafusite Android app, charges it through a
payment gateway and marks the order as paid in Firebase. The app never decides the price or the paid status.

## Run it

1. `npm install`
2. Copy `.env.example` to `.env` and fill it in (see below).
3. Put the Firebase service account key at `secrets/firebase-service-account.json` (Firebase console, Project
   settings, Service accounts, Generate new private key). **Never commit it or share it.**
4. `npm run check:firebase` should print `Database OK` and `Auth OK`.
5. `npm run dev` starts the server on `http://localhost:3000`.
6. With the phone on USB, `adb reverse tcp:3000 tcp:3000` lets the app reach it as `localhost:3000`.

`npm test` runs the tests. They use fakes, so they need no Firebase and no network.

## Settings (`.env`)

| Name | Meaning |
|---|---|
| `PORT` | Port to listen on, default 3000 |
| `FIREBASE_DATABASE_URL` | Realtime Database address, `https://<project-id>-default-rtdb.firebaseio.com` for the default database |
| `GOOGLE_APPLICATION_CREDENTIALS` | Path to the service account key file |
| `GATEWAY` | Payment gateway to use. Only `fake` exists for now: it approves every token except one containing the word `decline` |

## API

### `GET /health`
Returns `{ "ok": true }`.

### `POST /payments/google-pay`
Headers: `Authorization: Bearer <Firebase ID token>`, `Content-Type: application/json`.

Body: `{ "orderId": "<id>", "token": "<Google Pay token string>" }`. Anything else in the body, such as an amount or a
user id, is ignored. The user comes from the login token and the amount from the order in the database.

| Status | Body | Meaning |
|---|---|---|
| 200 | `{ "status": "PAID", "reference": "...", "alreadyPaid": false }` | Paid. `alreadyPaid` is true when it was paid earlier or by a second tap |
| 400 | `{ "error": "..." }` | The order id, token or JSON was not valid |
| 401 | `{ "error": "Please sign in again." }` | Missing or invalid login token |
| 402 | `{ "error": "..." }` | The card was declined; the order stays pending so another card can be tried |
| 404 | `{ "error": "..." }` | No such order, or it belongs to someone else |
| 409 | `{ "error": "..." }` | The order cannot be paid (cancelled, broken total) or changed while paying and the charge was refunded |
| 500 | `{ "error": "..." }` | Charged but could not be completed or refunded: logged as `CRITICAL`, needs a manual refund |
| 502 | `{ "error": "..." }` | The payment service could not be reached; safe to try again |

Every `error` is written in plain words and can be shown to the customer as it is.

## What it writes to Firebase on success

- `orders/{id}`: `status` becomes `PAID`, `payment.status` becomes `PAID`, `payment.reference` is the gateway's receipt,
  `updatedAt` is set. This happens in a transaction, so an order cancelled or paid in the meantime is never overwritten.
- `notifications/{uid}/{newId}`: a "Payment received" message of type `order` with the `orderId`, which shows in the
  app's inbox.

## Not done yet

- A real gateway (a second file next to `src/gateways/fake.js` with the same `charge` and `refund`).
- Webhooks for payments confirmed after the app has closed.
- Rate limiting, deployment and HTTPS (needed before anything leaves the developer's computer).
