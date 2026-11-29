import { DestroyRef, inject, inputBinding, outputBinding } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { dialogOverlayStrategy, injectOverlayManager, OverlayConfig, OverlayRef } from '@ethlete/components';
import { catchError, forkJoin, Observable, of, tap } from 'rxjs';
import { designClaudePlugin$, designMcpEntry$ } from '../../host/design-mcp';
import { studioDialogConfigOf } from '../design-parts/studio-menu/studio-menu-dialogs';
import { AGENT_MCP_DIALOG_LABELS } from '../i18n/shell-labels';
import { AgentConnectDialogComponent } from '../design-parts/agent-connect-dialog/agent-connect-dialog.component';

export const agentConnectDialogConfig = (): OverlayConfig => ({
  ...studioDialogConfigOf(AGENT_MCP_DIALOG_LABELS.title),
  strategies: dialogOverlayStrategy({ width: '56rem', maxWidth: 'calc(100% - var(--space-6))' }),
});

/** Opens the dialog with the lines that add Studio's design MCP for a checkout to an agent. */
export const injectAgentMcpDialog = () => {
  const overlay = injectOverlayManager();
  const destroyRef = inject(DestroyRef);

  // eslint-disable-next-line ethlete/no-silent-catch-error -- without a host the dialog says the build ships no design tool
  const orNull = (host$: Observable<string | null>) => host$.pipe(catchError(() => of(null)));

  return (checkout: string) =>
    forkJoin([orNull(designMcpEntry$()), orNull(designClaudePlugin$())])
      .pipe(
        tap(([entry, plugin]) => {
          const ref: OverlayRef<object> = overlay.open(AgentConnectDialogComponent, {
            ...agentConnectDialogConfig(),
            bindings: [
              inputBinding('entry', () => entry),
              inputBinding('checkout', () => checkout),
              inputBinding('plugin', () => plugin),
              outputBinding('close', () => ref.close()),
            ],
          });
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe();
};
