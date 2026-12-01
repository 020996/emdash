import { RelativeTime } from '@emdash/ui/react/primitives';
import { MessageSquare } from 'lucide-react';
import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { AgentIcon } from '@core/features/agents/contributions/browser/agent-icon';
import { conversationTabKind } from '@core/features/conversations/api/browser/conversation-tab-kind';
import { formatConversationTitleForDisplay } from '@core/features/conversations/api/browser/conversation-title-utils';
import { useTaskViewContext } from '@core/features/tasks/contributions/browser/task-view-context';
import { useConversations } from '@core/features/workbench/api/browser/task-composition-context';
import { useOpenModal } from '@core/manifests/browser/modal-api';
import { EmdashLogo } from '@core/primitives/app-identity/browser/emdash-logo';
import { BoundShortcut } from '@core/primitives/keybindings/browser/shortcut';
import { useArrowKeyNavigation } from '@core/primitives/react-hooks/browser/use-arrow-key-navigation';
import { cn } from '@core/primitives/styling/browser/cn';
import { usePaneContext } from '@core/primitives/workbench-shell/browser/tabs/pane-context';

/** An empty pane offers a new conversation and the task's earlier ones, newest first. */
export const PaneEmptyState = observer(function PaneEmptyState() {
  const { projectId, taskId } = useTaskViewContext();
  const conversations = useConversations();
  const { pane } = usePaneContext();
  const openCreateConversationModal = useOpenModal('createConversationModal');

  const history = Array.from(conversations.conversations.values(), (conversation) => ({
    conversation,
    at: conversation.data.lastInteractedAt
      ? new Date(conversation.data.lastInteractedAt).getTime()
      : 0,
  }))
    .sort((left, right) => right.at - left.at)
    .map(({ conversation }) => conversation);

  const actions = [
    () => {
      void (async () => {
        const outcome = await openCreateConversationModal({ projectId, taskId });
        if (!outcome.success) return;
        const { conversationId, type } = outcome.data;
        if (type === 'acp') {
          pane.open('acp-chat', { conversationId, preview: false });
        } else {
          pane.open('conversation', { conversationId, preview: false });
        }
      })();
    },
    ...history.map(
      (conversation) => () =>
        pane.open(conversationTabKind(conversation.data.type), {
          conversationId: conversation.data.id,
          preview: false,
        })
    ),
  ];

  const { selectedIndex, setSelectedIndex } = useArrowKeyNavigation(actions.length, (index) =>
    actions[index]()
  );

  return (
    <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-3">
      <EmdashLogo height={32} className="text-background-2" />
      <div className="mx-auto mt-10 flex max-h-[50vh] w-full max-w-sm flex-col gap-0.5 overflow-y-auto">
        <PaneEmptyStateAction
          isSelected={selectedIndex === 0}
          onMouseEnter={() => setSelectedIndex(0)}
          onClick={actions[0]}
          icon={<MessageSquare className="size-3.5" />}
          label="New conversation"
          trailing={<BoundShortcut command="task.newConversation" variant="keycaps" />}
        />
        {history.map((conversation, i) => (
          <PaneEmptyStateAction
            key={conversation.data.id}
            isSelected={selectedIndex === i + 1}
            onMouseEnter={() => setSelectedIndex(i + 1)}
            onClick={actions[i + 1]}
            icon={<AgentIcon id={conversation.data.providerId} size={14} className="size-3.5" />}
            label={formatConversationTitleForDisplay(
              conversation.data.providerId,
              conversation.data.title
            )}
            trailing={
              conversation.data.lastInteractedAt ? (
                <RelativeTime
                  value={conversation.data.lastInteractedAt}
                  className="text-xs text-foreground-passive"
                  compact
                />
              ) : null
            }
          />
        ))}
      </div>
    </div>
  );
});

function PaneEmptyStateAction({
  icon,
  label,
  trailing,
  isSelected,
  onClick,
  onMouseEnter,
}: {
  icon: ReactNode;
  label: string;
  trailing: ReactNode;
  isSelected?: boolean;
  onClick: () => void;
  onMouseEnter: () => void;
}) {
  return (
    <button
      data-slot="button"
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      className={cn(
        'flex items-center justify-between  gap-2 text-foreground-muted hover:text-foreground transition-colors hover:bg-background-1 py-2 px-3 rounded-md',
        isSelected && 'bg-background-1 text-foreground'
      )}
    >
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <span className="shrink-0">{icon}</span>
        <span className="truncate">{label}</span>
      </div>
      <span className="shrink-0">{trailing}</span>
    </button>
  );
}
