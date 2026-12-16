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

const limit = (resetsAt, extra = {}) => ({ scope: null, allowed: false, resetsAt, ...extra });
const blocked = (...limits) => ({ status: "ok", limits });
const two = [member("a", "openai", "subscription"), member("b", "anthropic", "subscription")];

test("retries only after every blocking limit of an account has reset", () => {
  const r = routeAccount(request({ members: [two[0]], mode: "usage_aware", usage: {
    a: blocked(limit("2026-01-01T01:00:00.000Z"), limit("2026-01-01T03:00:00.000Z")) } }));
  assert.equal(r.kind, "exhausted");
  assert.equal(r.retryAt, "2026-01-01T03:00:00.000Z");
});

test("retries at the earliest account across accounts", () => {
  const r = routeAccount(request({ members: two, mode: "usage_aware", usage: {
    a: blocked(limit("2026-01-01T03:00:00.000Z")), b: blocked(limit("2026-01-01T01:00:00.000Z")) } }));
  assert.equal(r.retryAt, "2026-01-01T01:00:00.000Z");
});

test("mixed valid and missing reset falls back to one minute", () => {
  const r = routeAccount(request({ members: [two[0]], mode: "usage_aware", usage: {
    a: blocked(limit("2026-01-01T03:00:00.000Z"), limit(null)) } }));
  assert.equal(r.retryAt, "2026-01-01T00:01:00.000Z");
});

test("status ok with missing or null limits is treated as available", () => {
  for (const limits of [undefined, null]) {
    const r = routeAccount(request({ members: [two[0]], mode: "usage_aware", usage: { a: { status: "ok", limits } } }));
    assert.equal(r.kind, "selected");
  }
});

test("invalid timestamps do not throw", () => {
  const r = routeAccount(request({ members: [two[0]], mode: "usage_aware", usage: { a: blocked(limit("garbage")) } }));
  assert.equal(r.kind, "exhausted");
  assert.ok(!Number.isNaN(Date.parse(r.retryAt)));
  const q = { ...request({ members: [two[0]], mode: "usage_aware", usage: { a: blocked(limit("garbage")) } }), now: "bad" };
  assert.doesNotThrow(() => routeAccount(q));
});

test("no candidate returns unavailable", () => {
  const q = { ...request({ members: two }), candidates: [] };
  assert.equal(routeAccount(q).kind, "unavailable");
});
