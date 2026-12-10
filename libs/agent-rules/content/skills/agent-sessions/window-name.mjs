const roleNames = new Set(['doc', 'builder', 'designer']);
const namedRole = (name) => (roleNames.has(name) ? name : undefined);
const sessionRole = (session) => namedRole(session?.split(/[-@]/)[0]);

export const handoffRoleOf = (prompt) => prompt.match(/^\/handoff\s+resume\s+(builder|doc-agent)-/)?.[1] ?? null;

const promptRole = (prompt) => {
  const handoff = handoffRoleOf(prompt);
  if (handoff) return handoff === 'doc-agent' ? 'doc' : handoff;
  return prompt.match(/^\/(doc|builder)-agent(?:\s|$)/)?.[1] ?? prompt.match(/^\/handoff\s+resume\s+(designer)-/)?.[1];
};

export const windowNameOf = ({ role, prompt = '', current, savedRole, session }) =>
  namedRole(role) ??
  promptRole(prompt) ??
  (role === 'none' ? (sessionRole(session) ?? session) : undefined) ??
  namedRole(current) ??
  namedRole(savedRole) ??
  sessionRole(session);

export const windowNameArgs = (target, name) =>
  name
    ? [
        ['rename-window', '-t', target, name],
        ['set-option', '-w', '-t', target, 'automatic-rename', 'off'],
      ]
    : [];
