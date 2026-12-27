const MAX_ENTRIES = 48;

const store = new Map<string, unknown>();
const inflight = new Map<string, Promise<unknown>>();

function cacheKey(file: string, version: string): string {
  return `${file}\0${version}`;
}

function trimStore(): void {
  while (store.size > MAX_ENTRIES) {
    const first = store.keys().next().value;
    if (first != null) store.delete(first);
  }
}

export async function fetchDataJsonCached<T>(
  fetchJson: (file: string, version: string) => Promise<T>,
  file: string,
  version: string
): Promise<T> {
  const key = cacheKey(file, version);
  const hit = store.get(key);
  if (hit !== undefined) return hit as T;

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const promise = fetchJson(file, version)
    .then((data) => {
      inflight.delete(key);
      store.set(key, data);
      trimStore();
      return data;
    })
    .catch((err) => {
      inflight.delete(key);
      throw err;
    });
  inflight.set(key, promise);
  return promise as Promise<T>;
}

export function peekDataJsonCache<T>(file: string, version: string): T | undefined {
  const hit = store.get(cacheKey(file, version));
  return hit !== undefined ? (hit as T) : undefined;
}

export function clearDataJsonCache(): void {
  store.clear();
  inflight.clear();
}

export function dataJsonCacheSizeForTests(): number {
  return store.size;
}

export function dataJsonInflightSizeForTests(): number {
  return inflight.size;
}