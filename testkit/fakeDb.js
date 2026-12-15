// A tiny in-memory stand-in for the Firebase Realtime Database, with just the calls our server uses:
// ref(path).get(), ref(path).transaction(fn) and ref(path).push().set(value).

// initial is the starting data, as a plain object like { orders: { o1: {...} } }
export function createFakeDb(initial = {}) {
  // The whole "database" is one object; structuredClone copies it so tests cannot change their own input
  const root = structuredClone(initial);

  // Turns "orders/o1/status" into ['orders', 'o1', 'status']
  const parts = (path) => path.split('/').filter(Boolean);

  // Reads the value at a path, or null when nothing is there (like Firebase)
  function read(path) {
    // Start at the top
    let node = root;
    // Walk down one path part at a time
    for (const part of parts(path)) {
      // If we hit something that is not an object, the path does not exist
      if (node === null || typeof node !== 'object') return null;
      // Step into the child
      node = node[part];
    }
    // undefined means missing; return a copy so callers cannot change our data by accident
    return node === undefined ? null : structuredClone(node);
  }

  // Writes a value at a path, creating parent objects as needed; null deletes
  function write(path, value) {
    // Split the path
    const names = parts(path);
    // Start at the top
    let node = root;
    // Walk to the parent of the last part, creating missing objects on the way
    for (const name of names.slice(0, -1)) {
      if (node[name] === null || typeof node[name] !== 'object') node[name] = {};
      node = node[name];
    }
    // The last part is the key we are setting
    const last = names.at(-1);
    // Writing null removes the key, like Firebase
    if (value === null) delete node[last];
    // Otherwise store a copy
    else node[last] = structuredClone(value);
  }

  // Wraps a value in the small snapshot shape Firebase returns: exists() and val()
  const snapshotOf = (value) => ({
    exists: () => value !== null,
    val: () => structuredClone(value),
  });

  // Counts pushed messages so each push gets its own key
  let pushCount = 0;

  // The fake database object
  const db = {
    // Test controls -------------------------------------------------------------
    // If set, this function runs just before every transaction, to simulate the data changing in the meantime
    beforeTransaction: null,
    // If true, saving a pushed message fails, to test that a notification problem cannot break a payment
    failPush: false,
    // Direct access for tests to look at, or change, the data
    read,
    write,

    // The part that mimics Firebase ----------------------------------------------
    ref(path) {
      return {
        // Read the value once
        async get() {
          return snapshotOf(read(path));
        },
        // Run update(current): return a value to save it, or undefined to abort
        async transaction(update) {
          // Let a test change the data "while we were busy"
          if (db.beforeTransaction) db.beforeTransaction(db);
          // The value as it is right now
          const current = read(path);
          // Ask the update function what to do
          const next = update(current);
          // undefined means abort: nothing is written and we report the current value
          if (next === undefined) return { committed: false, snapshot: snapshotOf(current) };
          // Otherwise save the new value
          write(path, next);
          // Report success with the value now stored
          return { committed: true, snapshot: snapshotOf(read(path)) };
        },
        // Create a child with a new unique key, saved later with set()
        push() {
          // Next number
          pushCount += 1;
          // A unique key for this message
          const key = `push${pushCount}`;
          return {
            key,
            // Save the value under notifications/<user>/<key>
            async set(value) {
              // Simulate a failing write when a test asks for it
              if (db.failPush) throw new Error('write failed');
              write(`${path}/${key}`, value);
            },
          };
        },
      };
    },
  };

  // Hand back the finished fake
  return db;
}
