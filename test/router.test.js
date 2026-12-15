import { test } from "node:test";
import assert from "node:assert/strict";
import { routeAccount } from "../router.js";

const NOW = "2026-01-01T00:00:00.000Z";

function member(id, provider, method) {
  return { id, binding: { mode: "shared", provider, method, connectionId: `conn-${id}`, grantId: `grant-${id}` } };
}

function request({ members, mode = "round_robin", lastMemberId = null, pinnedMemberId = null, usage = {} }) {
  return {
    pool: { mode, thresholdPercent: 90 },
    memberOrder: members.map((m) => m.id),
    lastMemberId,
    pinnedMemberId,
    now: NOW,
    candidates: members.map((m) => ({ member: m, usage: usage[m.id] })),
  };
}

const mixed = [
  member("a", "openai", "subscription"),
  member("b", "anthropic", "subscription"),
  member("c", "xai", "api_key"),
  member("d", "openrouter", "api_key"),
];

test("rotates across every provider in pool order", () => {
  const picks = [];
  let last = null;
  for (let i = 0; i < 5; i += 1) {
    const result = routeAccount(request({ members: mixed, lastMemberId: last }));
    assert.equal(result.kind, "selected");
    picks.push(result.memberId);
    last = result.memberId;
  }
  assert.deepEqual(picks, ["a", "b", "c", "d", "a"]);
});

test("keeps a pinned member", () => {
  const result = routeAccount(request({ members: mixed, lastMemberId: "a", pinnedMemberId: "c" }));
  assert.deepEqual(result, { kind: "selected", memberId: "c", skipped: {} });
});

test("usage_aware skips accounts over the threshold", () => {
  const usage = { b: { status: "ok", limits: [{ scope: null, usedPercent: 95, resetsAt: "2026-01-01T05:00:00.000Z" }] } };
  const result = routeAccount(request({ members: mixed, mode: "usage_aware", lastMemberId: "a", usage }));
  assert.equal(result.kind, "selected");
  assert.equal(result.memberId, "c");
  assert.ok(result.skipped.b);
});

test("usage_aware treats accounts without usage data as available", () => {
  const result = routeAccount(request({ members: mixed, mode: "usage_aware", usage: { a: { status: "unsupported" } } }));
  assert.equal(result.memberId, "a");
});

test("reports exhausted with the earliest reset when every account is over its limit", () => {
  const usage = Object.fromEntries(mixed.map((m, i) => [m.id, {
    status: "ok",
    limits: [{ scope: null, limitReached: true, resetsAt: `2026-01-01T0${i + 1}:00:00.000Z` }],
  }]));
  const result = routeAccount(request({ members: mixed, mode: "usage_aware", usage }));
  assert.equal(result.kind, "exhausted");
  assert.equal(result.retryAt, "2026-01-01T01:00:00.000Z");
});

test("reports unavailable when no candidate is usable", () => {
  const req = request({ members: mixed });
  req.candidates = [];
  assert.deepEqual(routeAccount(req), { kind: "unavailable", skipped: {} });
});
