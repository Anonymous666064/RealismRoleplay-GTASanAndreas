import { afterEach, expect, test, vi } from 'vitest';
import { StaticWorldProvider } from '../src/assets/StaticWorldProvider';

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage?: (event: MessageEvent) => void;
  onerror?: (event: Event) => void;
  onmessageerror?: (event: Event) => void;
  postMessage = vi.fn();
  terminate = vi.fn();

  constructor() { FakeWorker.instances.push(this); }
  receive(data: unknown) { this.onmessage?.(new MessageEvent('message', { data })); }
}

afterEach(() => {
  FakeWorker.instances.length = 0;
  vi.unstubAllGlobals();
});

test('a dead world worker settles transfers and restarts without reinitializing gameplay state', () => {
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('location', { href: 'https://example.test/game/' });
  const onMessage = vi.fn();
  const provider = new StaticWorldProvider('world/', onMessage, { chunkCacheBytes: 128 });
  const region = { x: 0, y: 0, radius: 10 };
  try {
    const [first] = FakeWorker.instances;
    first.receive({ type: 'ready' });
    provider.request(1, region);
    first.receive({ type: 'terrain', followId: 1 });
    provider.request(2, region);
    provider.request(3, region);
    provider.request(-1, region);
    first.onerror?.(new Event('error', { cancelable: true }));
    expect(first.terminate).toHaveBeenCalledOnce();
    expect(onMessage.mock.calls.map(([message]) => [message.type, message.followId])).toEqual([
      ['ready', undefined], ['terrain', 1], ['error', -1], ['error', 3],
    ]);
    expect(onMessage.mock.calls[2][0].permanentObjectsInterrupted).toBe(true);

    provider.request(4, region);
    const second = FakeWorker.instances[1];
    expect(second.postMessage.mock.calls.map(([message]) => message)).toEqual([
      { action: 'initialize', base: 'https://example.test/game/world/', chunkCacheBytes: 128 },
      { action: 'region', id: 4, region, resident: undefined },
    ]);
    first.receive({ type: 'terrain', followId: 3 });
    second.receive({ type: 'ready' });
    second.receive({ type: 'terrain', followId: 4 });
    expect(onMessage.mock.calls.slice(4)).toEqual([[{ type: 'terrain', followId: 4 }]]);
  } finally { provider.dispose(); }
});
