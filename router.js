/**
 * Picks the next account in a Paperclip Account Pool.
 *
 * Before calling the router, Paperclip drops pool members that cannot run on
 * the task's agent (wrong harness, model or provider), so every candidate here
 * is usable. The router therefore works with any provider Paperclip allows in a
 * pool: OpenAI (Codex), Anthropic (Claude), xAI (Grok) and OpenRouter
 * (OpenCode), with a subscription or an API key.
 *
 * - round_robin: rotate through the pool order, starting after the last pick.
 * - usage_aware: same rotation, but skip accounts whose reported usage is at or
 *   above the pool threshold, or that the provider reports as out of quota.
 *   Accounts with no usage data are treated as available.
 *
 * @param {import("@paperclipai/plugin-sdk").AiConnectionRouterRequest} request
 * @returns {import("@paperclipai/plugin-sdk").AiConnectionRouterResult}
 */
export function routeAccount(request) {
  const { pool, memberOrder, lastMemberId, pinnedMemberId } = request;
  const candidates = new Map(request.candidates.map((candidate) => [candidate.member.id, candidate]));
  const nextIndex = memberOrder.indexOf(lastMemberId) + 1;
  const orderedIds = pinnedMemberId
    ? [pinnedMemberId]
    : [...memberOrder.slice(nextIndex), ...memberOrder.slice(0, nextIndex)];
  const skipped = {};
  const retryTimes = [];
  const parsedNow = Date.parse(request.now);
  const now = Number.isFinite(parsedNow) ? parsedNow : Date.now();

  for (const id of orderedIds) {
    const candidate = candidates.get(id);
    if (!candidate) continue;

    const blockingLimits = pool.mode === "usage_aware" && candidate.usage?.status === "ok"
      ? (Array.isArray(candidate.usage.limits) ? candidate.usage.limits : []).filter((limit) =>
          limit.scope === null &&
          (limit.allowed === false || limit.limitReached === true ||
            (typeof limit.usedPercent === "number" && limit.usedPercent >= pool.thresholdPercent)))
      : [];

    if (!blockingLimits.length) return { kind: "selected", memberId: id, skipped };

    skipped[id] = "Account usage reached the pool threshold or the provider limit.";
    const resets = blockingLimits.map((limit) => Date.parse(limit.resetsAt ?? ""));
    // The account is usable again only once every blocking limit has reset, so use the latest reset.
    // If any reset time is missing, invalid or already past, retry in a minute instead.
    retryTimes.push(resets.every((reset) => Number.isFinite(reset) && reset > now) ? Math.max(...resets) : now + 60_000);
  }

  return retryTimes.length
    ? { kind: "exhausted", retryAt: new Date(Math.min(...retryTimes)).toISOString(), skipped }
    : { kind: "unavailable", skipped };
}
