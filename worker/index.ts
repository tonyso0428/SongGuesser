import { handlePreviewLookup } from './preview';

export interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace;
}

export class RoomDO {
  constructor(private ctx: DurableObjectState, private env: Env) {}

  async fetch(_request: Request): Promise<Response> {
    return new Response('RoomDO placeholder', { status: 200 });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/health') {
      return Response.json({ ok: true, service: 'jp-song-guesser' });
    }
    const previewMatch = url.pathname.match(/^\/api\/preview\/([^/]+)$/);
    if (previewMatch && request.method === 'GET') {
      return handlePreviewLookup(previewMatch[1], request);
    }
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not Found', { status: 404 });
  },
};
