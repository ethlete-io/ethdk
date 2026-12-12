import type { Register } from 'claude-code';

import { refusalOf } from './guard';

export const register: Register = (on) => {
  on('tool.call', { tool: 'Bash' }, ($, e, next) => {
    const reason = refusalOf(e.command);
    return reason ? { deny: `${$.plugin.name}: ${reason}` } : next(e);
  });
};
