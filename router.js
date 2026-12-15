/** @param {import("@paperclipai/plugin-sdk").AiConnectionRouterRequest} request */
export function routeCodexSubscription(request) {
  const { pool, memberOrder, lastMemberId, pinnedMemberId } = request;
  const candidates = new Map(request.candidates.map((candidate) => [candidate.member.id, candidate]));
  const nextIndex = memberOrder.indexOf(lastMemberId) + 1;
  const orderedIds = pinnedMemberId
    ? [pinnedMemberId]
    : [...memberOrder.slice(nextIndex), ...memberOrder.slice(0, nextIndex)];
  const skipped = {};
  const retryTimes = [];
  const now = Date.parse(request.now);

  for (const id of orderedIds) {
    const candidate = candidates.get(id);
    if (!candidate) continue;
    const { binding } = candidate.member;
    if (binding.provider !== "openai" || binding.method !== "subscription") {
      skipped[id] = "Only Codex subscriptions are supported.";
      continue;
    }

    const blockingLimits = pool.mode === "usage_aware" && candidate.usage?.status === "ok"
      ? candidate.usage.limits.filter((limit) =>
          limit.scope === null &&
          (limit.allowed === false || limit.limitReached === true ||
            (typeof limit.usedPercent === "number" && limit.usedPercent >= pool.thresholdPercent)))
      : [];

    if (!blockingLimits.length) return { kind: "selected", memberId: id, skipped };

    skipped[id] = "Account usage reached the pool threshold or the provider limit.";
    const resets = blockingLimits.map((limit) => Date.parse(limit.resetsAt ?? ""));
    retryTimes.push(resets.every((reset) => reset > now) ? Math.max(...resets) : now + 60_000);
  }

  return retryTimes.length
    ? { kind: "exhausted", retryAt: new Date(Math.min(...retryTimes)).toISOString(), skipped }
    : { kind: "unavailable", skipped };
}
