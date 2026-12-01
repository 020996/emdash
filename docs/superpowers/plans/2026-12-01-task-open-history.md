# Task Open History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Opening an existing task restores only busy agent tabs; an empty pane lists the task's conversations to resume.

**Architecture:** `PaneLayoutStore.hydrate` gains a tab filter applied to the stored snapshot before panes rebuild, so dropped agent tabs never initialize. `TaskComposition` filters by agent status and seeds the initial conversation only for tasks without a stored layout. `PaneEmptyState` replaces "Open file" with the conversation list.

**Tech Stack:** TypeScript, MobX, React, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-task-open-history-design.md`

## Global Constraints

- Busy statuses kept on restore: `working`, `awaiting-input`. Agent tab kinds: `conversation`, `acp-chat`.
- List order: last interaction, newest first (same as `sidebar-conversations-list.tsx`).
- Opening from the list uses `preview: false`.
- No new settings; switching tasks inside one app session is unchanged.

## Review Focus

- All tabs of a stored layout are idle agent tabs: pane comes up empty, no seed, one pane group.
- Filter removes the stored active tab: the pane falls back to its first remaining tab.
- A split layout where one group loses all its tabs: that group is dropped, the other keeps its tabs.
- Task with zero conversations: empty state shows only "New conversation".
- New task (no stored layout): initial conversation still opens.

---

### Task 1: Filter tabs on hydrate

**Files:**
- Modify: `apps/emdash-desktop/src/core/primitives/workbench-shell/browser/tabs/pane-layout-store.ts` (`hydrate`)
- Test: `apps/emdash-desktop/src/core/primitives/workbench-shell/browser/tabs/pane-layout-hydrate.test.ts`

**Interfaces:**
- Produces: `hydrate(keepTab?: (tab: PersistedTabDescriptor) => boolean): Promise<boolean>`; resolves `true` whenever a stored layout with groups existed, even if filtering emptied it. Rejected tabs are removed from each group, groups left with no tabs are dropped, and when no group remains the store keeps its fresh empty pane.

- [ ] Tests: `drops rejected tabs before they initialize` (initialize spy not called for rejected kind), `drops groups the filter empties`, `keeps a fresh empty pane and resolves true when every tab is rejected`.
- [ ] Run, see fail; implement; run, see pass.

### Task 2: Restore only busy agent tabs, seed only new tasks

**Files:**
- Modify: `apps/emdash-desktop/src/core/features/workbench/api/browser/task-composition.ts` (`hydrateAndSeedPaneLayout`)

**Interfaces:**
- Consumes: Task 1 `hydrate(keepTab)`; `ConversationStore.status: AgentStatus`.
- Keep predicate: non-agent kinds kept; agent kinds kept only if `conversations.get(tab.conversationId)?.status` is busy. Seed runs only when `hydrate` resolved `false`.

- [ ] Typecheck; existing task-composition tests pass.

### Task 3: Empty state lists conversations

**Files:**
- Modify: `apps/emdash-desktop/src/core/features/tasks/browser/pane-empty-state.tsx`

- [ ] Remove "Open file" action; render rows for `useConversations().conversations` sorted by `lastInteractedAt` desc, each with `ConversationAgentIcon` and `formatConversationTitleForDisplay` title; click/Enter opens `conversationTabKind(type)` with `{ conversationId }`, `preview: false` in the current pane. Arrow keys cover "New conversation" plus rows; list scrolls when long.
- [ ] Typecheck, lint, run app in dev and open an old task.
