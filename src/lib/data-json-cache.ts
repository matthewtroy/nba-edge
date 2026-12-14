const store = new Map<string, { version: string; data: unknown }>();

export async function fetchDataJsonCached<T>(
  fetchJson: (file: string, version: string) => Promise<T>,
  file: string,
  version: string
): Promise<T> {
  const hit = store.get(file);
  if (hit && hit.version === version) return hit.data as T;
  const data = await fetchJson(file, version);
  store.set(file, { version, data });
  return data;
}

export function peekDataJsonCache<T>(file: string, version: string): T | undefined {
  const hit = store.get(file);
  if (hit && hit.version === version) return hit.data as T;
  return undefined;
}

export function clearDataJsonCache(): void {
  store.clear();
}