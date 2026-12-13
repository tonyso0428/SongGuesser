interface ITunesLookupItem {
  trackId?: number;
  previewUrl?: string;
  artworkUrl100?: string;
}

async function queryStorefront(
  trackId: string,
  country: 'jp' | 'tw',
  fetchFn: typeof fetch
): Promise<{ previewUrl: string; artworkUrl: string } | null> {
  const url = `https://itunes.apple.com/lookup?id=${trackId}&country=${country}`;
  const res = await fetchFn(url);
  if (!res.ok) return null;
  const data = (await res.json()) as { results?: ITunesLookupItem[] };
  const item = data.results?.find((r) => Boolean(r.previewUrl));
  if (!item?.previewUrl) return null;
  return {
    previewUrl: item.previewUrl,
    artworkUrl: (item.artworkUrl100 ?? '').replace(/100x100bb\.jpg$/i, '300x300bb.jpg'),
  };
}

export async function handlePreviewLookup(
  trackId: string,
  request: Request,
  fetchFn: typeof fetch = fetch
): Promise<Response> {
  if (!/^\d+$/.test(trackId)) {
    return Response.json({ error: 'Invalid trackId' }, { status: 400 });
  }

  const cache = typeof caches !== 'undefined' && 'default' in caches
    ? (caches as unknown as { default: Cache }).default
    : null;

  const cacheKey = new Request(request.url, { method: 'GET' });
  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }

  let found = await queryStorefront(trackId, 'jp', fetchFn);
  if (!found) {
    found = await queryStorefront(trackId, 'tw', fetchFn);
  }

  if (!found) {
    return Response.json({ error: 'Preview not found' }, { status: 404 });
  }

  const response = new Response(JSON.stringify(found), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=21600',
    },
  });

  if (cache) {
    await cache.put(cacheKey, response.clone());
  }

  return response;
}
