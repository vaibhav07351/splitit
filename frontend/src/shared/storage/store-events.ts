/**
 * "Local data changed" notifications. Writers call notifyStoreChanged after saving; screens
 * subscribe (through useStoreReload) and re-read. Every subscribe returns its unsubscribe.
 */
type Listener = () => void;

const listeners = new Set<Listener>();

export function subscribeStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyStoreChanged(): void {
  listeners.forEach((listener) => listener());
}
