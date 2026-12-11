import { DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { Tooltip } from '@emdash/ui/react/primitives';
import { observable, runInAction } from 'mobx';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { PtySession } from '@core/features/terminals/api/browser/pty/pty-session';
import type * as hostClientModule from '@core/primitives/desktop-host/browser/host-client';
import { TerminalsPanel } from './terminal-panel';

// The real panel, tab bar, PtyPane and xterm. The "PTY" records what each session is sent.
const mocks = vi.hoisted(() => ({ taskView: null as unknown, terminals: null as unknown }));

vi.mock('@core/services/settings/api/client', () => ({
  getAppSettingsClient: async () => ({ get: async () => ({}) }),
}));
vi.mock('@core/primitives/desktop-host/browser/host-client', async (importOriginal) => ({
  ...(await importOriginal<typeof hostClientModule>()),
  getHostClient: async () => ({ events: { subscribe: async () => () => {} } }),
}));
vi.mock('@core/features/editor/contributions/browser/problems/problems-panel', () => ({
  ProblemsPanel: () => null,
  useTaskProblems: () => [],
}));
vi.mock('@core/features/tasks/api/browser/hooks/use-is-active-task', () => ({
  useIsActiveTask: () => true,
}));
vi.mock('@core/features/tasks/contributions/browser/task-view-context', () => ({
  useTaskViewContext: () => ({ projectId: 'project-1', taskId: 'task-1' }),
}));
vi.mock('@core/features/terminals/api/browser/use-terminal-shell-availability', () => ({
  useTerminalShellAvailability: () => ({ data: [], isError: false, isFetching: false }),
}));
vi.mock('@core/features/terminals/api/browser/pty/use-terminal-search', () => ({
  useTerminalSearch: () => ({ isSearchOpen: false, searchInputRef: { current: null } }),
}));
vi.mock('@core/features/terminals/contributions/browser/pty/terminal-search-overlay', () => ({
  TerminalSearchOverlay: () => null,
}));
vi.mock('@core/features/workbench/api/browser/tabs/use-pane-scope', () => ({
  usePaneScope: () => ({ attachRef: () => {}, instance: undefined, isFocused: true }),
}));
vi.mock('@core/features/workbench/api/browser/task-composition-context', () => ({
  useTaskComposition: () => mocks.taskView,
  useTerminals: () => mocks.terminals,
  useWorkspace: () => ({ get: () => null, sshConnectionId: null }),
  useWorkspaceId: () => 'workspace-1',
}));
vi.mock('@core/features/workspaces/contributions/browser/workspace-stores', () => ({
  lifecycleScriptsStoreToken: Symbol('lifecycle-scripts'),
  workspacesScopedStoreContributions: [],
}));
vi.mock('@core/manifests/browser/project-availability-ui', () => ({
  projectAvailabilityUi: {
    getLiveActionDisabledReason: () => null,
    LiveActionGuard: ({ children }: { children: React.ReactNode }) => children,
  },
}));
vi.mock('@core/primitives/keybindings/browser/shortcut', () => ({ BoundShortcut: () => null }));
vi.mock('@core/primitives/view-scopes/react', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ViewScopeInstanceProvider: ({ children }: { children: React.ReactNode }) => children,
}));

/** The app's Tailwind build is not loaded here; these are the layout utilities the pane relies on. */
const LAYOUT_CSS = `
  .flex { display: flex; } .flex-col { flex-direction: column; } .flex-1 { flex: 1 1 0%; }
  .h-full { height: 100%; } .w-full { width: 100%; } .min-h-0 { min-height: 0; }
  .h-9 { height: 36px; } .shrink-0 { flex-shrink: 0; }
  .relative { position: relative; } .absolute { position: absolute; }
`;

/** The drawer inside the same drag sensors as the task's main column. */
function Drawer() {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  return (
    <Tooltip.Provider>
      <DndContext sensors={sensors}>
        <TerminalsPanel />
      </DndContext>
    </Tooltip.Provider>
  );
}

describe('typing after clicking a terminal drawer tab', () => {
  let host: HTMLDivElement;
  let chat: HTMLTextAreaElement;
  let style: HTMLStyleElement;
  let root: Root;
  let sent: Record<string, string>;
  const renameTerminal = vi.fn();

  beforeEach(async () => {
    sent = { one: '', two: '' };
    const sessions = new Map(
      ['one', 'two'].map((id) => [
        id,
        new PtySession(`session-${id}`, undefined, undefined, undefined, {
          connect: () => () => {},
          sendInput: (data) => (sent[id] += data),
        }),
      ])
    );
    const state = observable({ activeTabId: 'one', focusedRegion: 'main' });
    mocks.terminals = { hostAccess: null, sessions, renameTerminal };
    mocks.taskView = {
      terminalTabs: {
        tabs: ['one', 'two'].map((id) => ({ data: { id, name: id }, isBusy: false })),
        get activeTabId() {
          return state.activeTabId;
        },
        setActiveTab: (id: string) => runInAction(() => (state.activeTabId = id)),
        splitGroup: (id: string) => [id],
      },
      get terminalDrawerActiveItem() {
        return { kind: 'terminal', id: state.activeTabId };
      },
      get focusedRegion() {
        return state.focusedRegion;
      },
      isTerminalDrawerOpen: true,
      paneLayout: { groups: [] },
      setFocusedRegion: (region: string) => runInAction(() => (state.focusedRegion = region)),
      setTerminalDrawerActiveItem: vi.fn(),
    };
    for (const session of sessions.values()) await session.connect();

    style = document.createElement('style');
    style.textContent = LAYOUT_CSS;
    chat = document.createElement('textarea');
    chat.onfocus = () => runInAction(() => (state.focusedRegion = 'main'));
    host = document.createElement('div');
    Object.assign(host.style, { width: '800px', height: '400px' });
    document.head.append(style);
    document.body.append(chat, host);
    root = createRoot(host);
    root.render(<Drawer />);
    await expect.poll(() => host.querySelector('.xterm-helper-textarea')).not.toBeNull();
  });

  afterEach(() => {
    root.unmount();
    host.remove();
    chat.remove();
    style.remove();
  });

  const clickTab = (name: string) => page.getByRole('tab', { name, exact: true }).click();

  /** Types once the click's focus changes have settled, as a person would. */
  async function type(text: string) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await userEvent.keyboard(text);
  }

  it('types into the terminal when its body is clicked', async () => {
    await userEvent.click(host.querySelector('.xterm-screen')!);
    await type('ls');
    expect(sent).toEqual({ one: 'ls', two: '' });
  });

  it('types into the open terminal when its tab is clicked from the chat', async () => {
    await userEvent.click(chat);
    await clickTab('one');
    await type('ls');
    expect(sent).toEqual({ one: 'ls', two: '' });
  });

  it('keeps typing into the open terminal when its tab is clicked again', async () => {
    host.querySelector<HTMLTextAreaElement>('.xterm-helper-textarea')!.focus();
    await clickTab('one');
    await type('ls');
    expect(sent).toEqual({ one: 'ls', two: '' });
  });

  it('types into another terminal when its tab is clicked', async () => {
    await userEvent.click(chat);
    await clickTab('two');
    await type('ls');
    expect(sent).toEqual({ one: '', two: 'ls' });
  });

  it('still renames a terminal by double-clicking its tab', async () => {
    await page.getByRole('tab', { name: 'one', exact: true }).dblClick();
    await type('build{Enter}');
    expect(renameTerminal).toHaveBeenCalledExactlyOnceWith('one', 'build');
    expect(sent).toEqual({ one: '', two: '' });
  });
});
