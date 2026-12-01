# Opening a task shows its conversation history instead of starting Claude

## Intent

Opening an existing task after the app starts restores its agent tabs, and each visible agent tab
starts its agent process (`claude`, or an ACP session). The user often opens a task only to look at
files or use a terminal, and every started agent costs memory and slows the machine. Agents should
start only when the user picks a conversation.

## Goals

- Opening a task restores only agent tabs whose agent is busy (`working` or `awaiting-input`).
  Idle, completed and errored conversation tabs are not restored.
- When the pane is empty, the empty state lists the task's conversations, most recent first.
  Clicking one opens its tab, which resumes the agent session (`--resume`). "New conversation"
  stays; the "Open file" action is removed (⌘K still opens the palette).
- Creating a task starts an agent only when the create-task prompt is non-empty (issue context alone
  does not count); otherwise the new task opens to the empty pane with only "New conversation".
  A task created with a prompt opens its initial conversation, as today.

## Non-goals

- No change to switching between tasks within one app session (tabs stay as the user left them).
- No new setting or toggle.
- No change to how sessions resume; the existing tab open path already resumes.

## Approaches

- **A. Filter agent tabs when the layout is restored (chosen).** Drop idle agent tab descriptors
  from the persisted snapshot before the panes rebuild, so no tab provider starts a session for
  them; list the conversations in the empty state. Small, reuses the sidebar's data, matches the
  requested screen. Cost: positions of the dropped agent tabs are not kept.
- B. Restore agent tabs in a dormant state with a Resume button inside each tab. Keeps layout but
  needs a new tab state in both providers and one click per tab. Rejected by the user.

## Design

- `PaneLayoutStore.hydrate(keepTab?)` takes an optional predicate over persisted tab descriptors.
  Tabs it rejects are removed from the snapshot before `restoreSnapshot`, which is the only point
  before providers initialize (ACP tabs acquire their session in `initialize`). Groups left empty
  are dropped; if every group is empty the layout restores as one empty pane.
- `TaskComposition.hydrateAndSeedPaneLayout` passes a predicate that keeps non-agent tabs and keeps
  `conversation` / `acp-chat` tabs only when the conversation's `status` is `working` or
  `awaiting-input`. The initial-conversation seed runs only when no layout was stored (a new task),
  not when filtering emptied the pane.
- `PaneEmptyState` drops "Open file" and renders the task's conversations under "New
  conversation", ordered by last
  interaction, using the same ordering and open path as the sidebar conversations list
  (`conversation` or `acp-chat` tab, `preview: false`). Arrow-key navigation covers the list too.

## Known limitation

If the app quits abruptly while an agent works, the stored status may still read `working`, so that
tab is restored and its agent resumes. Acceptable.

## Left to the builder

Exact visual styling of the list rows (match `PaneEmptyStateAction`), row cap and overflow
behavior (scroll), and test placement next to existing pane-layout and empty-state tests.
