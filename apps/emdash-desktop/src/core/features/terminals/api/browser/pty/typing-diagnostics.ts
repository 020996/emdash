import { log } from '@core/primitives/logging/browser/logger';

// TEMPORARY diagnostics for "terminal does not take typing for ~30 s". Remove once found.

const LONG_TASK_MS = 1_000;
const REPORT_EVERY_MS = 5_000;

function describe(element: Element | null): string {
  if (!element) return 'none';
  const classes = typeof element.className === 'string' ? element.className : '';
  const role = element.getAttribute('role');
  return `${element.tagName.toLowerCase()}${role ? `[role=${role}]` : ''}.${classes
    .split(/\s+/)
    .slice(0, 4)
    .join('.')}`;
}

function takesText(element: Element | null): boolean {
  if (!element) return false;
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) return true;
  return element instanceof HTMLElement && element.isContentEditable;
}

/** Logs typing that no text field receives, and renderer stalls that delay key handling. */
export function installTypingDiagnostics(): void {
  let lastReport = 0;
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.key.length !== 1) return;
      const active = document.activeElement;
      if (takesText(active)) return;
      const now = performance.now();
      if (now - lastReport < REPORT_EVERY_MS) return;
      lastReport = now;
      log.warn('typing-diag: key typed with no text field focused', {
        active: describe(active),
        target: describe(event.target instanceof Element ? event.target : null),
        hasFocus: document.hasFocus(),
      });
    },
    { capture: true }
  );

  if (typeof PerformanceObserver === 'undefined') return;
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.duration < LONG_TASK_MS) continue;
        log.warn('typing-diag: renderer was blocked', { durationMs: Math.round(entry.duration) });
      }
    }).observe({ type: 'longtask', buffered: false });
  } catch {
    // longtask entries are unsupported here.
  }
}

const SLOW_MS = 1_000;

/** Logs a terminal step (connect, sending keys) that took long enough to feel like lost typing. */
export function logIfSlow(what: string, startedAt: number, fields: Record<string, unknown>): void {
  const ms = Math.round(performance.now() - startedAt);
  if (ms >= SLOW_MS) log.warn(`typing-diag: ${what} took ${ms} ms`, fields);
}

let lastNotReadyReport = 0;

/** Logs (at most every 5 s) keys typed into a terminal whose session is not ready. */
export function logKeyWhileNotReady(fields: Record<string, unknown>): void {
  const now = performance.now();
  if (now - lastNotReadyReport < REPORT_EVERY_MS) return;
  lastNotReadyReport = now;
  log.warn('typing-diag: key typed while the terminal session was not ready', fields);
}
