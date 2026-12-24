/** A turn whose last answer Hermes saved and did not stream. The server here
 *  is a stand-in that sends what Hermes 0.21.0 sends at its step limit. */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import * as accounts from "../accounts.ts";
import { activeBackend, setChoiceReader, type ChatStreamEvent } from "../chat/backend.ts";
import { registerProvider, setProviderChoiceReader } from "../models/provider.ts";
import { setConfig, upsertPlugin } from "../db.ts";
import "./hermes.ts";

let deltas: string[] = [];
let stored: Record<string, unknown>[] | null = [];
let reads = 0;

const server = createServer((req, res) => {
  if (req.url!.startsWith("/api/sessions/s-1/messages")) {
    reads += 1;
    assert.equal(req.headers.authorization, "Bearer test-key");
    res.writeHead(stored ? 200 : 404, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ data: stored ?? [] }));
  }
  res.writeHead(200, { "Content-Type": "text/event-stream", "X-Hermes-Session-Id": "s-1" });
  const chunk = (delta: object, finish_reason: string | null = null) =>
    res.write(`data: ${JSON.stringify({ model: "m", choices: [{ delta, finish_reason }] })}\n\n`);
  chunk({ role: "assistant" });
  for (const content of deltas) chunk({ content });
  chunk({}, "stop");
  res.end("data: [DONE]\n\n");
});

before(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  upsertPlugin("hermes", true, null);
  setConfig("hermes", "model", "m");
  accounts.writeCredentials(accounts.create("hermes", "Test"), "hermes-key", ["base-url", "key"], {
    "base-url": `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    key: "test-key",
  });
  registerProvider("local", () => ({
    id: "local", label: "Local", endpoints: [{ baseUrl: "http://127.0.0.1:1/v1", key: null, label: "x" }],
    defaultModel: "m", policy: { mode: "series", concurrency: 1, balance: "round-robin", timeoutMs: 5_000 },
  }) as never);
  setProviderChoiceReader(() => "local");
  setChoiceReader(() => "hermes");
});
after(() => { server.close(); });

async function turn() {
  const events: ChatStreamEvent[] = [];
  for await (const e of activeBackend()!.stream!([{ role: "user", content: "go" }])) events.push(e);
  return events;
}
const seconds = (offset: number) => Date.now() / 1000 + offset;

test("an answer that was saved and not streamed is read back, and the steps say so", async () => {
  deltas = [];
  stored = [{ role: "assistant", content: "# Report", timestamp: seconds(5) }];
  const events = await turn();
  assert.deepEqual(events.map((e) => e.type), ["tool", "done"]);
  assert.match((events[0] as { label: string }).label, /read from the session/);
  assert.equal((events[1] as { text: string }).text, "# Report");
});

test("an older answer, a tool call, or no session is still a failure", async () => {
  for (const messages of [
    [{ role: "assistant", content: "last week's", timestamp: seconds(-3600) }],
    [{ role: "assistant", content: "let me look", timestamp: seconds(5), tool_calls: [{ id: "1" }] }],
    [{ role: "user", content: "summarise", timestamp: seconds(5) }],
    null,
  ]) {
    stored = messages;
    await assert.rejects(turn(), /finished without sending any text/);
  }
});

test("a streamed answer does not touch the session", async () => {
  deltas = ["All ", "good."];
  reads = 0;
  const events = await turn();
  assert.equal((events.at(-1) as { text: string }).text, "All good.");
  assert.equal(reads, 0);
});
