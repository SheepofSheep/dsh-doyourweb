const feeds = new WeakMap();

export function watchActivity(service, sessionId, listener) {
  const sessions = feeds.get(service) || new Map();
  feeds.set(service, sessions);
  let feed = sessions.get(sessionId);
  if (!feed) {
    const listeners = new Set();
    let timer, pending = false;
    const poll = async () => {
      clearTimeout(timer);
      if (pending || globalThis.document?.hidden || !listeners.size) return;
      pending = true;
      try {
        const result = await service().activity({ sessionId });
        if (result.ok && result.value.revision !== feed.value?.revision) {
          feed.value = result.value;
          for (const notify of listeners) notify(feed.value);
        }
      } catch {
        // The host can disconnect while reloading. Retry on the next tick.
      } finally {
        pending = false;
        if (listeners.size && !globalThis.document?.hidden) {
          timer = setTimeout(poll, feed.value?.active.length ? 350 : 1200);
          timer.unref?.();
        }
      }
    };
    feed = { listeners, poll, close() {
      clearTimeout(timer);
      globalThis.document?.removeEventListener?.("visibilitychange", poll);
      sessions.delete(sessionId);
    } };
    sessions.set(sessionId, feed);
    globalThis.document?.addEventListener?.("visibilitychange", poll);
  }
  feed.listeners.add(listener);
  if (feed.value) listener(feed.value);
  if (feed.listeners.size === 1) void feed.poll();
  return () => {
    feed.listeners.delete(listener);
    if (!feed.listeners.size) feed.close();
  };
}
