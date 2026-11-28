# Install the Ethlete Studio Claude plugin

The design hooks `background-design-commands` and `design-live-check` moved out of `@ethlete/agent-rules`
into the `ethlete-studio` Claude Code plugin that Ethlete Studio ships. `ethlete-agents sync` removes the old
hook scripts and their settings entries and keeps the generic `background-commands` hook.

A checkout without a `.ethlete/design` folder needs nothing: delete this task file.

## What to do

1. Open the checkout in Ethlete Studio, press Ctrl+K and run **Agent verbinden**.
2. Run the **Claude Code** line in a terminal. It has this form:

   ```sh
   cd <checkout> && claude plugin install ethlete-studio --marketplace "<Studio resources>/claude-plugin" --scope local
   ```

   It adds Studio's marketplace to the user settings and enables the plugin for this checkout only.

3. Remove a hand-added `ethlete-design` server from `claude mcp` (`claude mcp remove ethlete-design`) when the
   checkout had one: the plugin brings its own.

## Done when

- A new Claude Code session in the checkout lists the `mcp__plugin_ethlete-studio_ethlete-design__*` tools.

Then delete this task file.
