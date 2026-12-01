import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTabRegistry } from './core/tab-provider-registry';
import { PaneLayoutStore } from './pane-layout-store';
import type { PaneLayoutSnapshotDocument, PaneLayoutSnapshotMemento } from './persistence';

const layouts: PaneLayoutStore[] = [];

afterEach(() => {
  for (const layout of layouts.splice(0)) layout.dispose();
});

function provider(kind: string, initialize: (id: string) => void) {
  return {
    kind,
    resourceKey: (state: { id: string }) => state.id,
    initialize: (entry: { state: { id: string } }) => {
      initialize(entry.state.id);
      return { dispose() {} };
    },
    dispose() {},
    TabBarItem: () => null,
    TabBarItemDragPreview: () => null,
    TabContent: () => null,
  };
}

function setup(document: PaneLayoutSnapshotDocument) {
  const initFile = vi.fn();
  const initAgent = vi.fn();
  const registry = createTabRegistry([provider('file', initFile), provider('agent', initAgent)]);
  const memento: PaneLayoutSnapshotMemento = {
    ready: Promise.resolve(),
    hasStoredValue: true,
    read: () => document,
    autoPersist: () => () => {},
  };
  const layout = new PaneLayoutStore(registry, { viewId: 'test-view' }, memento);
  layouts.push(layout);
  return { layout, initFile, initAgent };
}

const tab = (kind: string, id: string) => ({ kind, tabId: `${kind}-${id}`, isPreview: false, id });
const rejectAgents = (desc: { kind: string }) => desc.kind !== 'agent';

describe('PaneLayoutStore.hydrate with a tab filter', () => {
  it('drops rejected tabs before they initialize', async () => {
    const { layout, initFile, initAgent } = setup({
      version: '1',
      activeGroupId: 'g1',
      groups: [
        {
          groupId: 'g1',
          tabManager: { tabs: [tab('agent', 'a'), tab('file', 'f')], activeTabId: 'agent-a' },
        },
      ],
    });

    await expect(layout.hydrate(rejectAgents)).resolves.toBe(true);

    expect(initAgent).not.toHaveBeenCalled();
    expect(initFile).toHaveBeenCalledWith('f');
    expect(layout.focusedPane.tabOrder).toEqual(['file-f']);
    expect(layout.focusedPane.resolvedActiveTabId).toBe('file-f');
  });

  it('drops groups the filter empties', async () => {
    const { layout } = setup({
      version: '1',
      activeGroupId: 'g1',
      groups: [
        { groupId: 'g1', tabManager: { tabs: [tab('agent', 'a')] } },
        { groupId: 'g2', tabManager: { tabs: [tab('file', 'f')] } },
      ],
    });

    await layout.hydrate(rejectAgents);

    expect(layout.groups.map((group) => group.paneId)).toEqual(['g2']);
    expect(layout.focusedPane.tabOrder).toEqual(['file-f']);
  });

  it('keeps a fresh empty pane and resolves true when every tab is rejected', async () => {
    const { layout, initAgent } = setup({
      version: '1',
      activeGroupId: 'g1',
      groups: [{ groupId: 'g1', tabManager: { tabs: [tab('agent', 'a')] } }],
    });

    await expect(layout.hydrate(rejectAgents)).resolves.toBe(true);

    expect(initAgent).not.toHaveBeenCalled();
    expect(layout.groups).toHaveLength(1);
    expect(layout.focusedPane.tabOrder).toEqual([]);
  });
});
