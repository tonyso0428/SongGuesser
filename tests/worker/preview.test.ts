import { describe, it, expect, vi } from 'vitest';
import { handlePreviewLookup } from '../../worker/preview';

describe('worker/preview', () => {
  it('returns 400 for non-numeric trackId', async () => {
    const res = await handlePreviewLookup('abc-invalid', new Request('http://localhost/api/preview/abc-invalid'));
    expect(res.status).toBe(400);
  });

  it('fetches jp storefront first and falls back to tw storefront', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ resultCount: 0, results: [] }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            resultCount: 1,
            results: [
              {
                trackId: 12345,
                previewUrl: 'https://audio-ssl.itunes.apple.com/fresh.m4a',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/100x100bb.jpg',
              },
            ],
          }),
          { status: 200 }
        )
      );

    const res = await handlePreviewLookup('12345', new Request('http://localhost/api/preview/12345'), fetchMock);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { previewUrl: string; artworkUrl: string };
    expect(body.previewUrl).toBe('https://audio-ssl.itunes.apple.com/fresh.m4a');
    expect(body.artworkUrl).toBe('https://is1-ssl.mzstatic.com/300x300bb.jpg');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns 404 when neither jp nor tw storefront returns a preview', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => new Response(JSON.stringify({ resultCount: 0, results: [] }), { status: 200 }));

    const res = await handlePreviewLookup('99999', new Request('http://localhost/api/preview/99999'), fetchMock);
    expect(res.status).toBe(404);
  });
});
