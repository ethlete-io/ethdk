export type DesignMcpLine = { client: string; command: string };

export type DesignMcpSetup = { entry: string; checkout: string; plugin?: string | null };

const quote = (value: string) => (/[\s"'\\]/.test(value) ? `"${value.replaceAll('"', '\\"')}"` : value);

const slugOf = (checkout: string) =>
  (checkout.split(/[\\/]/).filter(Boolean).pop() ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * The lines that add Studio's design MCP for one checkout to Claude Code, Codex and Cursor. With the
 * Claude plugin marketplace `plugin`, the Claude line installs the plugin (MCP and design hooks) instead.
 */
export const designMcpLines = ({ entry, checkout, plugin = null }: DesignMcpSetup): DesignMcpLine[] => {
  const args = [entry, 'design', 'mcp', '--checkout', checkout];
  const server = `node ${args.map(quote).join(' ')}`;
  const slug = slugOf(checkout);
  const cursor = { mcpServers: { 'ethlete-design': { command: 'node', args } } };

  return [
    {
      client: 'Claude Code',
      command: plugin
        ? `cd ${quote(checkout)} && claude plugin install ethlete-studio --marketplace ${quote(plugin)} --scope local`
        : `cd ${quote(checkout)} && claude mcp add --transport stdio ethlete-design -- ${server}`,
    },
    { client: 'Codex', command: `codex mcp add ethlete-design${slug ? `-${slug}` : ''} -- ${server}` },
    { client: 'Cursor', command: JSON.stringify(cursor, null, 2) },
  ];
};
