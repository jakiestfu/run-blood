export async function fetchSource(url: URL, filename: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const response = await fetch(url, { signal }).catch(() => {
    signal?.throwIfAborted();
    throw Error(`Could not fetch ${filename}. Check the URL and CORS settings.`);
  });
  if (!response.ok) throw Error(`Could not fetch ${filename} (HTTP ${response.status}).`);
  return response.text();
}
