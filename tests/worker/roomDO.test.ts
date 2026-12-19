import { describe, it, expect } from 'vitest';
import type { CooldownState } from '../../shared/cooldown';
import { RoomDO } from '../../worker/roomDO';
import type { Env } from '../../worker/index';

describe('worker/roomDO', () => {
  it('awaits shared cooldown hydration across concurrent cold-start fetch calls', async () => {
    const savedState: CooldownState = {
      seq: 5,
      lastPlayedSeq: { s1: 1, s2: 2, s3: 3, s4: 4, s5: 5 },
    };

    let storageGetCalls = 0;
    const mockCtx = {
      storage: {
        get: async () => {
          storageGetCalls += 1;
          await new Promise((resolve) => setTimeout(resolve, 25));
          return savedState;
        },
        put: async () => {},
        setAlarm: async () => {},
        deleteAlarm: async () => {},
      },
    } as unknown as DurableObjectState;

    const mockEnv = {
      ASSETS: { fetch: async () => new Response('[]', { status: 200 }) },
    } as unknown as Env;

    const roomDO = new RoomDO(mockCtx, mockEnv);

    // Fire two concurrent non-WS requests on a cold Durable Object
    const [res1, res2] = await Promise.all([
      roomDO.fetch(new Request('https://example.com/api/room?code=RACE')),
      roomDO.fetch(new Request('https://example.com/api/room?code=RACE')),
    ]);

    const snap1 = (await res1.json()) as { roomPlayedCount?: number };
    const snap2 = (await res2.json()) as { roomPlayedCount?: number };

    expect(storageGetCalls).toBe(1);
    expect(snap1.roomPlayedCount).toBe(5);
    expect(snap2.roomPlayedCount).toBe(5);
  });
});
