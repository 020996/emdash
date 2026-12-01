import { reaction } from 'mobx';
import type { ConversationStore } from '@core/features/conversations/api/browser/conversation-manager';
import { conversationRegistry } from '@core/features/conversations/api/browser/stores/conversation-registry';
import { getConversationSessionManager } from '@core/features/conversations/browser/stores/conversation-session-manager';
import { setTelemetryConversationScope } from '@core/primitives/telemetry/browser/telemetry-scope';
import type {
  TabHandle,
  TabResource,
} from '@core/primitives/workbench-shell/browser/tabs/core/tab-provider';

/**
 * Domain resource for a single open conversation tab.
 *
 * Wraps ConversationStore, wires up:
 *  - Auto-close when the conversation is deleted from the registry.
 *  - Telemetry scope and mark-seen in onActivate().
 *
 * The PTY session is acquired from ConversationSessionManager the first time
 * the tab is shown, not when it is restored, so opening a task does not start
 * agents whose tabs stay hidden. It is released on dispose.
 */
export class ConversationTabResource implements TabResource {
  readonly store: ConversationStore;
  private readonly _taskId: string;
  private readonly _disposers: (() => void)[];
  private _sessionAcquired = false;

  constructor(store: ConversationStore, taskId: string, handle: TabHandle) {
    this.store = store;
    this._taskId = taskId;
    const conversationId = store.data.id;

    this._disposers = [
      // Auto-close this tab when the conversation is deleted.
      reaction(
        () => conversationRegistry.get(taskId)?.conversations.has(conversationId) ?? false,
        (exists) => {
          if (!exists) void handle.close();
        }
      ),
    ];
  }

  dispose(): void {
    for (const d of this._disposers) d();
    if (!this._sessionAcquired) return;
    this._sessionAcquired = false;
    getConversationSessionManager(this._taskId).release(this.store.data.id);
  }

  onClose(): void {
    if (!this.store.seen) this.store.markSeen();
  }

  onActivate(): void {
    setTelemetryConversationScope(this.store.data.id);
    if (!this.store.seen) {
      this.store.markSeen();
    }
    if (!this._sessionAcquired) {
      this._sessionAcquired = true;
      getConversationSessionManager(this._taskId).acquire(this.store.data.id);
    }
    if (this.store.data.type === 'acp') return;

    if (!conversationRegistry.get(this._taskId)) return;
    // The host's ensure operation reattaches a surviving process or resumes a
    // lost one. Cached runtime observations can lag behind process exit.
    getConversationSessionManager(this._taskId).retryHydration(this.store.data.id);
  }

  rename(name: string): void {
    void conversationRegistry.get(this._taskId)?.renameConversation(this.store.data.id, name);
  }
}
