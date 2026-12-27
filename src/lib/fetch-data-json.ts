import { DataLoadError } from "@lib/data-load-error";

/** Versioned slate JSON can use normal browser HTTP cache; index must stay fresh. */
export function dataJsonUsesNoStore(file: string): boolean {
  const leaf = file.includes("/") ? file.slice(file.lastIndexOf("/") + 1) : file;
  return leaf === "index.json";
}

export async function fetchVersionedDataJson<T>(
  dataBase: string,
  file: string,
  version: string,
  fetchImpl: typeof fetch = fetch
): Promise<T> {
  const url = `${dataBase}${file}?v=${encodeURIComponent(version)}`;
  const res = await fetchImpl(url, {
    cache: dataJsonUsesNoStore(file) ? "no-store" : "default",
  });
  if (!res.ok) {
    const kind = res.status === 404 ? "missing" : "network";
    throw new DataLoadError(kind);
  }
  return res.json() as Promise<T>;
}