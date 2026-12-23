import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";
import { agentKey } from "../auth.ts";
import { registerProvider, setProviderChoiceReader, type ModelProvider } from "../models/provider.ts";
import { relay } from "./relay.ts";
import { telegramRoutes } from "./telegram.ts";
import { workspaceRoutes } from "./workspace.ts";

let hangServer: Server;
let hangBase = "";

before(async () => {
  hangServer = createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ object: "list", data: [{ id: "hang-model" }] }));
      return;
    }
    // Says one thing and then nothing; or, for "steady", keeps talking for longer than policy.timeoutMs.
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      res.setHeader("content-type", "text/event-stream");
      res.write("data: {\"n\":0}\n\n");
      if (!raw.includes("steady")) return;
      let n = 0;
      const t = setInterval(() => {
        res.write(`data: {"n":${++n}}\n\n`);
        if (n < 10) return;
        clearInterval(t);
        res.end("data: [DONE]\n\n");
      }, 40);
    });
  });
  await new Promise<void>((r) => hangServer.listen(0, "127.0.0.1", r));
  const addr = hangServer.address();
  if (!addr || typeof addr === "string") throw new Error("no port");
  hangBase = `http://127.0.0.1:${addr.port}/v1`;
});

after(() => {
  hangServer.closeAllConnections?.();
  hangServer.close();
});

test("P0: relayStream ends an upstream that goes silent for policy.timeoutMs and releases the exclusive series slot", async () => {
  const hangingProvider: ModelProvider = {
    id: "local",
    label: "Hung local",
    endpoints: [{ label: "hang", baseUrl: hangBase, key: null }],
    defaultModel: "hang-model",
    policy: { mode: "series", concurrency: 1, balance: "round-robin", timeoutMs: 120 },
  };
  registerProvider("local", () => hangingProvider);
  setProviderChoiceReader(() => "local");

  const start = Date.now();
  const res = await relay.request("/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${agentKey()}` },
    body: JSON.stringify({ model: "hang-model", stream: true, messages: [{ role: "user", content: "hi" }] }),
  });
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.ok(Date.now() - start < 2000, "stream should time out instead of hanging forever");
  assert.match(body, /"type":"upstream_error"/);
  assert.match(body, /data: \[DONE\]/);

  // Verify the exclusive series slot was released: a second call must also complete promptly, not deadlock.
  const start2 = Date.now();
  const res2 = await relay.request("/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${agentKey()}` },
    body: JSON.stringify({ model: "hang-model", stream: true, messages: [{ role: "user", content: "again" }] }),
  });
  await res2.text();
  assert.ok(Date.now() - start2 < 2000, "released series slot must allow subsequent requests");
});

test("P0: a stream that keeps talking is never cut, however far past policy.timeoutMs it runs", async () => {
  const res = await relay.request("/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${agentKey()}` },
    body: JSON.stringify({ model: "hang-model", stream: true, messages: [{ role: "user", content: "steady" }] }),
  });
  const body = await res.text();
  assert.doesNotMatch(body, /upstream_error/);
  assert.match(body, /data: \{"n":10\}/, "400 ms of steady frames pass a 120 ms limit on silence");
});

test("P1: DELETE /lock/:accountId rejects non-numeric IDs with 400", async () => {
  const res = await telegramRoutes.request("/lock/not-a-number", { method: "DELETE" });
  assert.equal(res.status, 400);
});

test("P1: PUT /workspace rejects JSON null and arrays cleanly with 400", async () => {
  for (const raw of ["null", "[]", "123"]) {
    const res = await workspaceRoutes.request("/", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: raw,
    });
    assert.equal(res.status, 400, `expected 400 for body ${raw}`);
  }
});
