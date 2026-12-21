import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fillPath, skillRoutes, validPathSegment } from "./skills.ts";

test("validPathSegment refuses empty and dot segments that rewrite URLs", () => {
  assert.equal(validPathSegment(""), false);
  assert.equal(validPathSegment("."), false);
  assert.equal(validPathSegment(".."), false);
  assert.equal(validPathSegment("123"), true);
  assert.equal(validPathSegment("churn:sub_1"), true);
  assert.equal(validPathSegment("a..b"), true);
});

test("fillPath encodes path characters without altering literal segments", () => {
  const filled = fillPath("/api/publishing/items/:id", new Map([["id", "a/b?c=1"]]));
  assert.equal(filled, "/api/publishing/items/a%2Fb%3Fc%3D1");
});

test("GET /api/skills/:id rejects dot and empty path parameters before calling fetch", async () => {
  let called = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    called += 1;
    return new Response("{}", { status: 200 });
  }) as typeof fetch;

  try {
    for (const bad of ["..", ".", ""]) {
      const res = await skillRoutes.request(`/motion?view=one&id=${encodeURIComponent(bad)}`);
      assert.equal(res.status, 400, `expected 400 for id=${JSON.stringify(bad)}`);
      const body = (await res.json()) as { error: string };
      assert.match(body.error, /path segment/);
    }
    assert.equal(called, 0, "fetch must not be called for invalid path segments");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("POST /api/skills/:id/:action rejects dot and empty path parameters before calling fetch", async () => {
  let called = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    called += 1;
    return new Response("{}", { status: 200 });
  }) as typeof fetch;

  try {
    for (const bad of ["..", ".", ""]) {
      const res = await skillRoutes.request("/board/delete_card", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: bad }),
      });
      assert.equal(res.status, 400, `expected 400 for id=${JSON.stringify(bad)}`);
      const body = (await res.json()) as { error: string };
      assert.match(body.error, /path segment/);
    }
    assert.equal(called, 0, "fetch must not be called for invalid path segments");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("GET /api/skills/:id marks proxied loopback reads with x-opc-via: skills", async () => {
  const seen: { via: string | null; key: string | null } = { via: null, key: null };
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    seen.via = h.get("x-opc-via");
    seen.key = h.get("x-opc-key");
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const res = await skillRoutes.request("/board");
    assert.equal(res.status, 200);
    assert.equal(seen.via, "skills");
    assert.ok(seen.key && seen.key.length > 0, "loopback request still carries the service key");
  } finally {
    globalThis.fetch = origFetch;
  }
});
