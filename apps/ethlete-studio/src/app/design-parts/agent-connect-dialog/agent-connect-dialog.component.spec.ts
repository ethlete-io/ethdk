import { inputBinding, outputBinding, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { injectOverlayManager, provideOverlay } from '@ethlete/components';
import { AgentConnectDialogComponent } from './agent-connect-dialog.component';

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

const open = async (setup: { entry: string | null; checkout: string; plugin?: string | null }) => {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideOverlay()] });

  const closed = vi.fn();
  const copied = vi.fn();
  const ref = TestBed.runInInjectionContext(() =>
    injectOverlayManager().open(AgentConnectDialogComponent, {
      role: 'dialog',
      ariaLabel: 'Agent verbinden',
      bindings: [
        inputBinding('entry', () => setup.entry),
        inputBinding('checkout', () => setup.checkout),
        inputBinding('plugin', () => setup.plugin ?? null),
        outputBinding('close', closed),
        outputBinding('copy', copied),
      ],
    }),
  );

  await vi.waitFor(() =>
    expect(document.querySelector('[role="dialog"] button[aria-label="Schließen"]')).not.toBeNull(),
  );

  const dialog = document.querySelector<HTMLElement>('[role="dialog"]');

  return { ref, closed, copied, dialog, text: dialog?.textContent?.replace(/\s+/g, ' ') ?? '' };
};

describe('AgentConnectDialogComponent', () => {
  afterEach(() => document.querySelectorAll('.et-overlay-runtime-root').forEach((node) => node.remove()));

  it('shows one code block with a copy button per agent for a Windows checkout', async () => {
    const { ref, dialog, text } = await open({ entry: 'C:\\Studio\\cli.mjs', checkout: 'D:\\Work\\Billing App' });
    const blocks = [...(dialog?.querySelectorAll<HTMLElement>('[data-agent-mcp-line]') ?? [])];

    expect(text).toContain('für Billing App.');
    expect(blocks.map((block) => block.dataset['agentMcpLine'])).toEqual(['Claude Code', 'Codex', 'Cursor']);
    expect(blocks.map((block) => block.querySelectorAll('button[etCopyButton][aria-label="Kopieren"]').length)).toEqual(
      [1, 1, 1],
    );
    expect(blocks.map((block) => block.querySelector('button[etCopyButton]')?.getAttribute('data-variant'))).toEqual([
      'tonal',
      'tonal',
      'tonal',
    ]);
    expect(blocks[1]?.querySelector('pre')?.textContent).toContain('codex mcp add ethlete-design-billing-app');
    expect(blocks[2]?.textContent).toContain('In .cursor/mcp.json des Projekts eintragen.');

    ref.close();
    await settle();
  });

  it('shows only the hint when the build ships no design tool', async () => {
    const { ref, dialog, text } = await open({ entry: null, checkout: '/srv/repo' });

    expect(text).toContain('Dieser Build bringt kein Design-Tool mit.');
    expect(dialog?.querySelector('[data-agent-mcp-line]')).toBeNull();

    ref.close();
    await settle();
  });

  it('emits close from the close button', async () => {
    const { ref, closed, dialog } = await open({ entry: '/x/cli.mjs', checkout: '/srv/repo' });

    dialog?.querySelector<HTMLButtonElement>('button[aria-label="Schließen"]')?.click();

    expect(closed).toHaveBeenCalledTimes(1);

    ref.close();
    await settle();
  });

  it('emits copy with the command of the clicked block', async () => {
    const { ref, copied, dialog } = await open({ entry: '/x/cli.mjs', checkout: '/srv/repo' });

    dialog?.querySelector<HTMLButtonElement>('[data-agent-mcp-line="Codex"] button[etCopyButton]')?.click();

    expect(copied).toHaveBeenCalledTimes(1);
    expect(copied.mock.calls[0]?.[0]).toContain('codex mcp add');

    ref.close();
    await settle();
  });
});
