/** @vitest-environment jsdom */
import { err, ok } from '@emdash/shared';
import { WireError } from '@emdash/wire/rpc';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type PrStore } from '@core/features/source-control/api/browser/stores/pr-store';
import { type GitCheckoutStore } from '../../../stores/git-checkout-store';
import { ChangesViewStore, type ExpandedSections } from '../../stores/changes-view-store';
import { CommitCard } from './commit-card';

const mocks = vi.hoisted(() => ({
  taskView: null as unknown,
  git: null as unknown,
  toastError: vi.fn(),
}));

vi.mock('@emdash/ui/react/primitives', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  toast: { error: mocks.toastError },
}));
vi.mock('@core/features/tasks/contributions/browser/task-view-context', () => ({
  useTaskViewContext: () => ({ projectId: 'project-1', taskId: 'task-1' }),
}));
vi.mock('@core/features/workbench/api/browser/task-composition-context', () => ({
  useTaskComposition: () => mocks.taskView,
  useWorkspace: () => ({ get: () => mocks.git }),
  useWorkspaceId: () => 'workspace-1',
}));
vi.mock('@core/features/source-control/api/browser/stores/source-control-selectors', () => ({
  getGitRepositoryStore: () => undefined,
}));
vi.mock('@core/features/source-control/api/browser/stores/task-source-control-selectors', () => ({
  getTaskGitCheckoutStore: () => undefined,
}));
vi.mock('@core/manifests/browser/modal-api', () => ({
  useOpenModal: () => vi.fn(),
}));

// This fork's card commits with "Commit" and pushes from a separate "Push N commits" button.
const MESSAGE = 'Message (⌘Enter to commit)';

function createGit(
  isPublished: boolean,
  { staged = true, aheadCount = 0 }: { staged?: boolean; aheadCount?: number } = {}
) {
  return {
    isPublished,
    isLoading: false,
    error: undefined,
    aheadCount,
    unstagedFileChanges: staged ? [] : [{ path: 'a.ts' }],
    stagedFileChanges: staged ? [{ path: 'a.ts' }] : [],
    commit: vi.fn(async (_message: string) => ok()),
    stageAllFiles: vi.fn(async () => ok()),
    // A plain push on a branch without an upstream fails like git does.
    push: vi.fn(async () =>
      isPublished
        ? ok({ output: '' })
        : err({ type: 'no_upstream' as const, message: 'The current branch has no upstream.' })
    ),
    publishCurrentBranch: vi.fn(async () => ok({ output: '' })),
  };
}

describe('CommitCard commit and push', () => {
  let git: ReturnType<typeof createGit>;
  let changesView: ChangesViewStore;

  function setup(isPublished: boolean, options?: Parameters<typeof createGit>[1]) {
    git = createGit(isPublished, options);
    let sections: ExpandedSections | undefined;
    changesView = new ChangesViewStore(
      git as unknown as GitCheckoutStore,
      { pullRequests: [] } as unknown as PrStore,
      {
        get value() {
          return sections;
        },
        set: (next) => {
          sections = next;
        },
      }
    );
    mocks.git = git;
    mocks.taskView = {
      diffView: { changesView, effectiveCommitAction: 'commit', setCommitAction: vi.fn() },
      prStore: null,
    };
  }

  // With nothing left to commit, the card shows only the push button.
  async function push() {
    git.stagedFileChanges = [];
    render(createElement(CommitCard));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Push 1 commit/ })));
  }

  async function typeDraftAndCommit() {
    render(createElement(CommitCard));
    fireEvent.change(screen.getByPlaceholderText(MESSAGE), {
      target: { value: 'feat: ship it' },
    });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Commit' })));
  }

  function expectIdleWithDraft() {
    const message = screen.getByPlaceholderText<HTMLInputElement>(MESSAGE);
    expect(message.disabled).toBe(false);
    expect(message.value).toBe('feat: ship it');
  }

  beforeEach(() => {
    mocks.toastError.mockReset();
  });

  afterEach(() => {
    cleanup();
    changesView.dispose();
  });

  it('publishes an unpublished branch instead of pushing it', async () => {
    setup(false, { aheadCount: 1 });
    await push();
    expect(git.publishCurrentBranch).toHaveBeenCalledTimes(1);
    expect(git.push).not.toHaveBeenCalled();
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it('pushes a branch that already tracks a remote', async () => {
    setup(true, { aheadCount: 1 });
    await push();
    expect(git.push).toHaveBeenCalledTimes(1);
    expect(git.publishCurrentBranch).not.toHaveBeenCalled();
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  // The store rejects, instead of returning an error result, when the Wire call itself
  // fails: the call deadline passes or the connection drops.
  describe('when a git call throws', () => {
    it('returns to idle and keeps the draft when the commit throws', async () => {
      setup(true);
      git.commit.mockRejectedValueOnce(
        new WireError('TIMEOUT', "Wire call 'checkout.model.commit' timed out after 30000ms")
      );
      await typeDraftAndCommit();

      expectIdleWithDraft();
      expect(mocks.toastError.mock.calls).toEqual([
        ["Git action failed: Wire call 'checkout.model.commit' timed out after 30000ms"],
      ]);
      expect(git.push).not.toHaveBeenCalled();
    });

    it('returns to idle and reports a push failure when the push throws', async () => {
      setup(true, { aheadCount: 1 });
      git.push.mockRejectedValueOnce(new WireError('DISCONNECTED', 'Wire transport disconnected'));
      await push();

      expect(screen.getByRole('button', { name: /^Push 1 commit/ })).toBeTruthy();
      expect(mocks.toastError.mock.calls).toEqual([
        ['Failed to push: Wire transport disconnected'],
      ]);
    });

    it('returns to idle and keeps the draft when auto-staging throws', async () => {
      setup(true, { staged: false });
      git.stageAllFiles.mockRejectedValueOnce(new Error('Git checkout changes are unavailable'));
      await typeDraftAndCommit();

      expect(git.stageAllFiles).toHaveBeenCalledTimes(1);
      expectIdleWithDraft();
      expect(mocks.toastError.mock.calls).toEqual([
        ['Git action failed: Git checkout changes are unavailable'],
      ]);
      expect(git.commit).not.toHaveBeenCalled();
    });
  });
});
