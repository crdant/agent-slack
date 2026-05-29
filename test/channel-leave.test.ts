import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { Command } from "commander";
import type { CliContext } from "../src/cli/context.ts";
import { registerChannelCommand } from "../src/cli/channel-command.ts";

function createContext() {
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  const client = {
    api: async (method: string, params: Record<string, unknown>) => {
      calls.push({ method, params });
      if (method === "users.list") {
        return {
          members: [{ id: "U123", name: "alice" }],
          response_metadata: { next_cursor: "" },
        };
      }
      if (method === "search.messages") {
        return {
          messages: {
            matches: [{ channel: { id: "C1", name: "general" } }],
          },
        };
      }
      if (method === "conversations.mark") {
        return { ok: true };
      }
      if (method === "conversations.join") {
        return { ok: true, channel: { id: "C1", name: "general" } };
      }
      if (method === "conversations.leave") {
        return { ok: true };
      }
      return {
        channels: [{ id: "C1", name: "general" }],
        response_metadata: { next_cursor: "n1" },
      };
    },
  };

  const ctx: CliContext = {
    effectiveWorkspaceUrl: (flag?: string) => flag,
    assertWorkspaceSpecifiedForChannelNames: async () => {},
    withAutoRefresh: async <T>(input: {
      workspaceUrl: string | undefined;
      work: () => Promise<T>;
    }) => input.work(),
    getClientForWorkspace: async () => ({
      client: client as never,
      auth: { auth_type: "standard", token: "x" },
    }),
    normalizeUrl: (u: string) => u,
    errorMessage: (err: unknown) => (err instanceof Error ? err.message : String(err)),
    parseContentType: () => "any",
    parseCurl: (_curl: string) => ({
      workspace_url: "https://workspace.slack.com",
      xoxc_token: "xoxc-1",
      xoxd_cookie: "xoxd-1",
    }),
    importDesktop: async () => ({
      cookie_d: "",
      teams: [],
      source: { leveldb_path: "", cookies_path: "" },
    }),
    importChrome: () => ({ cookie_d: "", teams: [] }),
    importBrave: async () => null,
    importFirefox: async () => null,
  };

  return { ctx, calls };
}

describe("channel leave command", () => {
  const originalLog = console.log;
  const originalError = console.error;

  beforeEach(() => {
    process.exitCode = 0;
  });

  afterEach(() => {
    process.exitCode = 0;
    console.log = originalLog;
    console.error = originalError;
  });

  test("leaves by channel ID", async () => {
    const { ctx, calls } = createContext();
    const program = new Command();
    registerChannelCommand({ program, ctx });
    const log = mock(() => {});
    console.log = log as typeof console.log;

    await program.parseAsync(["channel", "leave", "C12345678"], { from: "user" });

    const leaveCall = calls.find((c) => c.method === "conversations.leave");
    expect(leaveCall).toBeDefined();
    expect(leaveCall?.params.channel).toBe("C12345678");
    expect(log).toHaveBeenCalled();
    expect(process.exitCode).toBe(0);
  });

  test("leaves by channel name (resolves via search)", async () => {
    const { ctx, calls } = createContext();
    const program = new Command();
    registerChannelCommand({ program, ctx });
    const log = mock(() => {});
    console.log = log as typeof console.log;

    await program.parseAsync(["channel", "leave", "#general"], { from: "user" });

    expect(calls.some((c) => c.method === "search.messages")).toBe(true);
    const leaveCall = calls.find((c) => c.method === "conversations.leave");
    expect(leaveCall).toBeDefined();
    expect(leaveCall?.params.channel).toBe("C1");
    expect(log).toHaveBeenCalled();
    expect(process.exitCode).toBe(0);
  });

  test("outputs JSON with ok", async () => {
    const { ctx } = createContext();
    const program = new Command();
    registerChannelCommand({ program, ctx });
    let output = "";
    console.log = ((msg: string) => {
      output = msg;
    }) as typeof console.log;

    await program.parseAsync(["channel", "leave", "C12345678"], { from: "user" });

    const parsed = JSON.parse(output);
    expect(parsed.ok).toBe(true);
  });
});
