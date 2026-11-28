import { describe, expect, it } from 'vitest';
import { designMcpLines } from './design-mcp-lines';

describe('designMcpLines', () => {
  it('runs the shipped design tool for the open checkout in every client', () => {
    const lines = designMcpLines({
      entry: '/opt/Ethlete Studio/cli-runtime/src/bin.js',
      checkout: '/home/me/dev/tomflix',
    });

    expect(lines.map((line) => line.client)).toEqual(['Claude Code', 'Codex', 'Cursor']);
    expect(lines[0]?.command).toBe(
      'cd /home/me/dev/tomflix && claude mcp add --transport stdio ethlete-design -- node "/opt/Ethlete Studio/cli-runtime/src/bin.js" design mcp --checkout /home/me/dev/tomflix',
    );
    expect(lines[1]?.command).toBe(
      'codex mcp add ethlete-design-tomflix -- node "/opt/Ethlete Studio/cli-runtime/src/bin.js" design mcp --checkout /home/me/dev/tomflix',
    );
    expect(JSON.parse(lines[2]?.command ?? '')).toEqual({
      mcpServers: {
        'ethlete-design': {
          command: 'node',
          args: ['/opt/Ethlete Studio/cli-runtime/src/bin.js', 'design', 'mcp', '--checkout', '/home/me/dev/tomflix'],
        },
      },
    });
  });

  it('quotes a checkout with spaces and names the Codex server after its folder', () => {
    const lines = designMcpLines({ entry: 'C:\\Studio\\cli-runtime\\src\\bin.js', checkout: 'C:\\Users\\me\\My Shop' });

    expect(lines[0]?.command.startsWith('cd "C:\\Users\\me\\My Shop" && ')).toBe(true);
    expect(lines[1]?.command).toBe(
      'codex mcp add ethlete-design-my-shop -- node "C:\\Studio\\cli-runtime\\src\\bin.js" design mcp --checkout "C:\\Users\\me\\My Shop"',
    );
  });

  it('installs the shipped Claude plugin for the checkout when the build ships one', () => {
    const lines = designMcpLines({
      entry: '/opt/Ethlete Studio/cli-runtime/src/bin.js',
      checkout: '/home/me/dev/tomflix',
      plugin: '/opt/Ethlete Studio/claude-plugin',
    });

    expect(lines[0]?.command).toBe(
      'cd /home/me/dev/tomflix && claude plugin install ethlete-studio --marketplace "/opt/Ethlete Studio/claude-plugin" --scope local',
    );
    expect(lines[1]?.command).toBe(
      'codex mcp add ethlete-design-tomflix -- node "/opt/Ethlete Studio/cli-runtime/src/bin.js" design mcp --checkout /home/me/dev/tomflix',
    );
  });
});
