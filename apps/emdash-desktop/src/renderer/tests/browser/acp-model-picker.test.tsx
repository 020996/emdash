import {
  providerConfigOptionSchema,
  type ProviderConfigOption,
} from '@emdash/core/runtimes/acp/api/client';
import '@emdash/ui/style.css';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { AcpModelPicker } from '@core/features/conversations/browser/acp/acp-model-picker';
import '@renderer/index.css';

const model = {
  id: 'model',
  category: 'model',
  name: 'Model',
  type: 'select',
  currentValue: 'default',
  options: [
    { value: 'default', name: 'Default (recommended)', description: 'Opus 5.5' },
    { value: 'fable', name: 'Fable 5.2' },
  ],
} satisfies ProviderConfigOption;
const effort = {
  id: 'effort',
  category: 'thought_level',
  name: 'Effort',
  type: 'select',
  currentValue: 'xhigh',
  options: [
    { value: 'high', name: 'High' },
    { value: 'xhigh', name: 'Xhigh' },
  ],
} satisfies ProviderConfigOption;
const ultracode = {
  id: 'ultracode',
  category: 'model_config',
  name: 'Ultracode',
  type: 'boolean',
  currentValue: false,
} satisfies ProviderConfigOption;

let container: HTMLDivElement;
let root: Root;

beforeAll(() => {
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  container = document.createElement('div');
  container.style.cssText = 'position:fixed;bottom:16px;left:16px';
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

it('explains unavailable speed on keyboard focus without enabling the toggle', async () => {
  const reason = 'Fast mode is unavailable for this account';
  const fast = { ...ultracode, id: 'fast', name: 'Fast mode', description: reason };
  await act(async () => root.render(<AcpModelPicker options={[model, fast]} />));
  await act(async () => page.getByRole('button', { name: 'Default (recommended)' }).click());
  await expect.element(page.getByRole('combobox', { name: 'Search models' })).toHaveFocus();
  await act(async () => userEvent.keyboard('{Tab}'));
  await expect.element(page.getByRole('tooltip')).toHaveTextContent(reason);
  expect(document.activeElement).toHaveAccessibleDescription(reason);
  const toggle = page.getByRole('button', { name: 'Fast mode' });
  await expect.element(toggle).toBeDisabled();
  await act(async () => userEvent.keyboard('{Enter}'));
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
});

it('allows model list wheel scrolling to continue into the picker on short screens', async () => {
  await page.viewport(700, 500);
  container.style.left = '240px';
  const options = Array.from({ length: 15 }, (_, i) => ({
    name: `Model ${i + 1}`,
    value: String(i + 1),
  }));
  await act(async () =>
    root.render(
      <AcpModelPicker
        options={[{ ...model, options, currentValue: '1' }, effort, ultracode]}
        onChange={vi.fn()}
      />
    )
  );
  await act(async () => page.getByRole('button', { name: 'Model 1' }).click());
  const list = page.getByRole('listbox', { name: 'Model' }).element();
  const viewport = list.closest('.scroll-fade__viewport')!;
  expect(viewport.scrollHeight).toBeGreaterThan(viewport.clientHeight);
  expect(getComputedStyle(viewport).overscrollBehaviorY).toBe('auto');
  const picker = page.getByRole('dialog', { name: 'Model settings' }).element();
  const pickerBody = picker.querySelector('.overflow-y-auto')!;
  expect(getComputedStyle(pickerBody).overflowY).toBe('auto');
});

it('preserves order and filtering across mixed grouped and ungrouped choices', async () => {
  const mixed = providerConfigOptionSchema.parse({
    ...model,
    options: [
      model.options[0],
      { group: 'more', name: 'More', options: [model.options[1]] },
      { value: 'extra', name: 'Extra' },
    ],
  });
  const change = vi.fn();
  await act(async () => root.render(<AcpModelPicker options={[mixed]} onChange={change} />));
  await act(async () => page.getByRole('button', { name: 'Default (recommended)' }).click());
  expect(
    page
      .getByRole('option')
      .elements()
      .map((el) => el.getAttribute('aria-label'))
  ).toEqual(['Default (recommended)', 'Fable 5.2', 'Extra']);
  await expect
    .element(page.getByRole('group', { name: 'More' }).getByText('Fable 5.2'))
    .toBeVisible();
  await act(async () => page.getByRole('combobox', { name: 'Search models' }).fill('extra'));
  await act(async () => userEvent.keyboard('{Enter}'));
  expect(change).toHaveBeenLastCalledWith('model', 'extra');
});

it('distinguishes an empty group from a search with no matches', async () => {
  const empty = { ...model, options: [{ group: 'main', name: 'Main', options: [] }] };
  await act(async () => root.render(<AcpModelPicker options={[empty]} onChange={vi.fn()} />));
  await act(async () => page.getByRole('button', { name: 'Model' }).click());
  await expect.element(page.getByText('No models available')).toBeVisible();
});

it('explains empty settings on hover and enables the picker when choices arrive', async () => {
  const render = (options: ProviderConfigOption[], loading = false) =>
    act(async () => root.render(<AcpModelPicker options={options} loading={loading} />));
  await render([], true);
  const empty = page.getByRole('group', { name: 'Model settings' });
  await act(async () => empty.hover());
  const hint = page.getByRole('tooltip');
  await expect.element(hint).toHaveTextContent('Loading model settings');
  await render([]);
  await expect.element(hint).toHaveTextContent('No model settings available');
  await render([model]);
  await expect.element(page.getByRole('button', { name: 'Default (recommended)' })).toBeEnabled();
});

// This fork keeps every select on the composer toolbar; only the model list and the on/off
// toggles (Fast, Ultracode) live in the model popover.
it('puts every select on the toolbar and keeps toggles in the model popover', async () => {
  const change = vi.fn();
  const fast = { ...ultracode, id: 'fast-mode', category: 'speed', name: 'Fast mode' };
  const access = {
    id: 'mode',
    category: 'mode',
    name: 'Mode',
    type: 'select',
    currentValue: 'default',
    options: [
      { value: 'default', name: 'Default' },
      { value: 'bypassPermissions', name: 'Bypass permissions' },
    ],
  } satisfies ProviderConfigOption;
  const agent = {
    id: 'agent',
    name: 'Agent',
    type: 'select',
    currentValue: 'default',
    options: [
      { value: 'default', name: 'Default' },
      { value: 'plan', name: 'Plan' },
    ],
  } satisfies ProviderConfigOption;
  await act(async () =>
    root.render(
      <AcpModelPicker options={[model, effort, access, agent, fast, ultracode]} onChange={change} />
    )
  );
  await expect
    .element(page.getByRole('combobox', { name: 'Effort' }))
    .toHaveTextContent('Effort: Extra High');
  await expect.element(page.getByRole('combobox', { name: 'Access mode' })).toBeVisible();
  await expect.element(page.getByRole('combobox', { name: 'Agent' })).toBeVisible();
  await expect.element(page.getByRole('button', { name: 'Fast mode' })).not.toBeInTheDocument();

  await act(async () => page.getByRole('combobox', { name: 'Effort' }).click());
  await act(async () => page.getByRole('option', { name: 'High', exact: true }).click());
  expect(change).toHaveBeenLastCalledWith('effort', 'high');

  await act(async () => page.getByRole('combobox', { name: 'Access mode' }).click());
  await act(async () => page.getByRole('option', { name: 'Bypass permissions' }).click());
  expect(change).toHaveBeenLastCalledWith('mode', 'bypassPermissions');

  await act(async () => page.getByRole('button', { name: 'Default (recommended)' }).click());
  await expect.element(page.getByRole('button', { name: 'Fast mode' })).toBeVisible();
  await act(async () => page.getByRole('button', { name: 'Ultracode' }).click());
  expect(change).toHaveBeenLastCalledWith('ultracode', true);
});

it('shows the toggles on the toolbar when there is no model list', async () => {
  await act(async () => root.render(<AcpModelPicker options={[effort, ultracode]} />));
  await expect.element(page.getByRole('button', { name: 'Ultracode' })).toBeVisible();
  await expect.element(page.getByRole('combobox', { name: 'Effort' })).toBeVisible();
});
