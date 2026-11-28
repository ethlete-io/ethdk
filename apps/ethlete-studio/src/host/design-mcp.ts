import { Observable } from 'rxjs';
import { invokeHost$ } from './invoke';

/** Emits the design tool entry an MCP client runs, or `null` when this build ships none. */
export const designMcpEntry$ = (): Observable<string | null> => invokeHost$<string | null>('design_mcp_entry');
