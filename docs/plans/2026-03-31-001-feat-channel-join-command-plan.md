---
title: "feat: Add channel join command"
type: feat
status: completed
date: 2026-03-31
---

# feat: Add channel join command

## Overview

Add a `channel join` subcommand that calls the Slack `conversations.join` API, allowing agents to join public channels programmatically. This follows the existing channel command patterns exactly.

## Acceptance Criteria

- [x] `agent-slack channel join <channel>` joins the specified channel
- [x] Accepts channel name (`#general`, `general`) or channel ID (`C...`)
- [x] `--workspace` option works identically to other channel subcommands
- [x] Handles `already_in_channel` gracefully (success, not error)
- [x] Outputs JSON with channel info on success
- [x] Errors print to stderr and set `process.exitCode = 1`
- [x] Unit tests for the Slack API layer function
- [x] CLI integration tests following existing patterns
- [x] `commands.md` reference doc updated

## Technical Approach

This is a minimal addition across 4 files, following established patterns exactly.

### 1. Slack API function — `src/slack/channel-admin.ts`

Add `joinConversation` following the `createChannel` pattern (same file):

```typescript
export async function joinConversation(
  client: SlackApiClient,
  input: { channelId: string },
): Promise<{ channel: { id: string; name: string } }> {
  const resp = await client.api("conversations.join", { channel: input.channelId });
  const channel = isRecord(resp.channel) ? resp.channel : null;
  const id = channel ? getString(channel.id) : undefined;
  const name = channel ? getString(channel.name) : undefined;

  if (!id || !name) {
    throw new Error("conversations.join returned no channel");
  }

  return { channel: { id, name } };
}
```

Notes:

- `conversations.join` returns `{ ok: true, channel: { id, name, ... } }` on success
- If already in channel, Slack still returns `ok: true` with the channel object (no error) — so no special handling needed
- Only works for public channels; private channels will return `method_not_supported_for_channel_type` — let that propagate as a normal error

### 2. CLI subcommand — `src/cli/channel-command.ts`

Add a `join` subcommand on `channelCmd` after `mark`. Follow the `invite` command pattern for channel resolution (argument + `--workspace` + `resolveChannelId`):

```typescript
channelCmd
  .command("join")
  .description("Join a public channel")
  .argument("<channel>", "Channel name (#general, general) or ID (C...)")
  .option(
    "--workspace <url>",
    "Workspace selector (full URL or unique substring; required if you have multiple workspaces)",
  )
  .action(async (...args) => {
    const [channelArg, options] = args as [string, { workspace?: string }];
    try {
      const workspaceUrl = input.ctx.effectiveWorkspaceUrl(options.workspace);
      await input.ctx.assertWorkspaceSpecifiedForChannelNames({
        workspaceUrl,
        channels: [channelArg],
      });

      const payload = await input.ctx.withAutoRefresh({
        workspaceUrl,
        work: async () => {
          const { client } = await input.ctx.getClientForWorkspace(workspaceUrl);
          const channelId = await resolveChannelId(client, channelArg);
          return await joinConversation(client, { channelId });
        },
      });
      console.log(JSON.stringify(pruneEmpty(payload), null, 2));
    } catch (err: unknown) {
      console.error(input.ctx.errorMessage(err));
      process.exitCode = 1;
    }
  });
```

Import `joinConversation` from `../slack/channel-admin.ts` (add to existing import).

### 3. Tests — `test/channel-command.test.ts`

Add `conversations.join` to the mock client's `api` method:

```typescript
if (method === "conversations.join") {
  return { ok: true, channel: { id: "C1", name: "general" } };
}
```

Add a `describe("channel join command", ...)` block with tests:

- Joins by channel ID — calls `conversations.join` with correct channel param
- Joins by channel name — calls `search.messages` (or `conversations.list`) to resolve, then `conversations.join`
- Outputs JSON with channel info

### 4. Reference doc — `skills/agent-slack/references/commands.md`

Add after the `channel mark` entry:

```markdown
- `agent-slack channel join <channel> [--workspace <url-or-unique-substring>]`
  - Joins a public channel (`conversations.join`)
  - `<channel>`: `#general`, `general`, or `C...`
```

## Files Changed

| File                                        | Change                                           |
| ------------------------------------------- | ------------------------------------------------ |
| `src/slack/channel-admin.ts`                | Add `joinConversation` function                  |
| `src/cli/channel-command.ts`                | Add `join` subcommand, import `joinConversation` |
| `test/channel-command.test.ts`              | Add mock response + test block                   |
| `skills/agent-slack/references/commands.md` | Document new command                             |
