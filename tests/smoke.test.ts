import { describe, it, expect } from 'vitest';
import worker, { RoomDO } from '../worker/index';

describe('scaffold smoke test', () => {
  it('exports RoomDO and responds ok on /api/health', async () => {
    expect(typeof RoomDO).toBe('function');
    const res = await worker.fetch(new Request('http://localhost/api/health'), {
      ASSETS: { fetch: async () => new Response('not found', { status: 404 }) } as unknown as Fetcher,
      ROOMS: {} as DurableObjectNamespace,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });
});
