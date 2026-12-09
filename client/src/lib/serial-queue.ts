/**
 * Small serial task queue.
 *
 * Preference updates are read-modify-write operations on the server (the PUT
 * route loads the existing row, merges the submitted fields and writes the
 * row back). If two updates run concurrently, they can race — most visibly on
 * the very first save, where both requests see “no row” and both try to INSERT
 * into a UNIQUE user_id column, making one request fail.
 *
 * Queueing writes per user ensures the second request reads the row written by
 * the first. It also preserves the user's latest intent when they change
 * several settings quickly.
 */
const tails = new Map<string, Promise<unknown>>();

export function enqueueSerial<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = tails.get(key) ?? Promise.resolve();
  const run = previous.then(task, task);
  const tail = run.then(
    () => undefined,
    () => undefined,
  );
  tails.set(key, tail);
  tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key);
  });
  return run;
}
