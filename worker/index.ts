import { handlePreviewLookup } from './preview';
import { generateRoomCode } from './roomLogic';
import { RoomDO } from './roomDO';

export { RoomDO };

export interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace;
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

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      const code = generateRoomCode();
      return Response.json({ code }, { status: 201 });
    }

    const roomWsMatch = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4})\/ws$/);
    if (roomWsMatch) {
      const code = roomWsMatch[1].toUpperCase();
      const id = env.ROOMS.idFromName(code);
      const stub = env.ROOMS.get(id);
      const forwardUrl = new URL(request.url);
      forwardUrl.searchParams.set('code', code);
      return stub.fetch(new Request(forwardUrl.toString(), request));
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not Found', { status: 404 });
  },
};
