import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConversationStore } from '@core/features/conversations/api/browser/conversation-manager';
import { ConversationTabResource } from './conversation-tab-resource';

const registryGet = vi.hoisted(() => vi.fn());
const setTelemetryConversationScope = vi.hoisted(() => vi.fn());
const retryHydration = vi.hoisted(() => vi.fn());
const acquire = vi.hoisted(() => vi.fn());
const release = vi.hoisted(() => vi.fn());

vi.mock('@core/features/conversations/api/browser/stores/conversation-registry', () => ({
  conversationRegistry: { get: registryGet },
}));

vi.mock('@core/primitives/telemetry/browser/telemetry-scope', () => ({
  setTelemetryConversationScope,
}));

vi.mock('@core/features/conversations/browser/stores/conversation-session-manager', () => ({
  getConversationSessionManager: () => ({ retryHydration, acquire, release }),
}));

describe('ConversationTabResource activation', () => {
  const isSessionActive = vi.fn();

  beforeEach(() => {
    registryGet.mockReset();
    setTelemetryConversationScope.mockReset();
    retryHydration.mockReset();
    acquire.mockReset();
    release.mockReset();
    isSessionActive.mockReset();
    registryGet.mockReturnValue({
      conversations: new Map([['conversation-1', {}]]),
      isSessionActive,
    });
  });

  it('rehydrates an inactive TUI conversation when its tab is selected', () => {
    isSessionActive.mockReturnValue(false);
    const resource = new ConversationTabResource(tuiStore(), 'task-1', tabHandle());

    resource.onActivate();

    expect(retryHydration).toHaveBeenCalledWith('conversation-1');
    resource.dispose();
  });

  it('checks the host even when a stale observation still says the session is active', () => {
    isSessionActive.mockReturnValue(true);
    const resource = new ConversationTabResource(tuiStore(), 'task-1', tabHandle());

    resource.onActivate();

    expect(retryHydration).toHaveBeenCalledWith('conversation-1');
    resource.dispose();
  });

  it('leaves ACP conversation recovery to the ACP store', () => {
    isSessionActive.mockReturnValue(false);
    const resource = new ConversationTabResource(acpStore(), 'task-1', tabHandle());

    resource.onActivate();

    expect(retryHydration).not.toHaveBeenCalled();
    resource.dispose();
  });

  it('does not start the agent session until the tab is first shown', () => {
    const resource = new ConversationTabResource(tuiStore(), 'task-1', tabHandle());
    expect(acquire).not.toHaveBeenCalled();

    resource.onActivate();
    resource.onActivate();

    expect(acquire).toHaveBeenCalledOnce();
    expect(acquire).toHaveBeenCalledWith('conversation-1');
    resource.dispose();
  });

  it('releases the agent session on dispose only if the tab started it', () => {
    const neverShown = new ConversationTabResource(tuiStore(), 'task-1', tabHandle());
    neverShown.dispose();
    expect(release).not.toHaveBeenCalled();

    const shown = new ConversationTabResource(tuiStore(), 'task-1', tabHandle());
    shown.onActivate();
    shown.dispose();
    shown.dispose();
    expect(release).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledWith('conversation-1');
  });

  it('keeps cleanup separate from acknowledgement on user close', () => {
    const store = tuiStore();
    store.seen = false;
    const resource = new ConversationTabResource(store, 'task-1', tabHandle());

    resource.dispose();
    expect(store.markSeen).not.toHaveBeenCalled();

    resource.onClose();
    expect(store.markSeen).toHaveBeenCalledOnce();
  });
});

function tuiStore(): ConversationStore {
  return {
    data: { id: 'conversation-1', type: 'pty' },
    seen: true,
    markSeen: vi.fn(),
  } as unknown as ConversationStore;
}

function acpStore(): ConversationStore {
  return {
    data: { id: 'conversation-1', type: 'acp' },
    seen: true,
    markSeen: vi.fn(),
  } as unknown as ConversationStore;
}

function tabHandle() {
  return { close: vi.fn() } as never;
}
