// Plain ESM (no build step). Paperclip rewrites the bare "react" and
// "@paperclipai/plugin-sdk/ui" imports to its own runtime when loading this file.
import { createElement as h, useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useHostContext } from "@paperclipai/plugin-sdk/ui";

// Shown in the dialog title so you can tell which UI build the browser loaded.
const UI_VERSION = "0.3.3";

const PROVIDERS = {
  openai: { name: "OpenAI", subscription: "ChatGPT subscription" },
  anthropic: { name: "Anthropic", subscription: "Claude subscription" },
  google: { name: "Google", subscription: "Antigravity account" },
  openrouter: { name: "OpenRouter", subscription: "Subscription" },
};

function providerName(provider) {
  return PROVIDERS[provider]?.name ?? provider ?? "—";
}

function typeLabel(connection) {
  if (connection.method === "subscription") {
    return PROVIDERS[connection.provider]?.subscription ?? "Subscription";
  }
  if (connection.method === "api_key") return "API key";
  return connection.method ?? "—";
}

function ownerLabel(connection) {
  const kind = connection.ownership === "personal" ? "Personal" : connection.ownership === "company" ? "Company" : connection.ownership;
  return connection.ownerName ? `${kind} · ${connection.ownerName}` : kind ?? "—";
}

async function getJson(url) {
  const res = await fetch(url, { credentials: "include", headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

function poolMembership(pools) {
  const byConnection = new Map();
  for (const pool of pools ?? []) {
    for (const member of pool.members ?? []) {
      const id = member?.binding?.connectionId;
      if (!id) continue;
      if (!byConnection.has(id)) byConnection.set(id, []);
      byConnection.get(id).push(pool.name ?? "Unnamed pool");
    }
  }
  return byConnection;
}

function useConnectionDetails(companyId, open) {
  const [state, setState] = useState({ loading: false, error: null, connections: [], pools: [], poolsError: null });

  const load = useCallback(async () => {
    if (!companyId) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const base = `/api/companies/${encodeURIComponent(companyId)}`;
      const list = await getJson(`${base}/ai-connections`);
      let pools = list.pools ?? [];
      let poolsError = null;
      try {
        const managed = await getJson(`${base}/ai-connection-pools`);
        if (Array.isArray(managed)) pools = managed;
      } catch (err) {
        poolsError = err instanceof Error ? err.message : String(err);
      }
      setState({ loading: false, error: null, connections: list.connections ?? [], pools, poolsError });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err instanceof Error ? err.message : String(err) }));
    }
  }, [companyId]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  return { ...state, reload: load };
}

// ---------------------------------------------------------------------------
// Reading the host "Add a connection pool" page.
// Paperclip gives plugins no slot or API for that page, so we read its live
// React state (the draft pool config) from the DOM. Read-only; nothing is changed.
// ---------------------------------------------------------------------------

const POOL_PAGE_ANCHOR = 'input[aria-label="Search connections"], ol[aria-label="Connection order"]';

function fiberOf(element) {
  if (!element) return null;
  const key = Object.keys(element).find((k) => k.startsWith("__reactFiber$"));
  return key ? element[key] : null;
}

function isPoolConfig(value) {
  return value && typeof value === "object" && Array.isArray(value.members) && "thresholdPercent" in value && "mode" in value;
}

// React caches on each DOM node the fiber that created it. After the node is
// updated, that cached fiber is often the stale "alternate" copy holding the
// previous render's state (it flips on every update), and its `return` chain can
// lead through stale parents too. So: use the cached fiber only to reach the
// root, then walk down the root's *current* tree to the element, recording the
// path ourselves. Returns the current fiber and its ancestors, nearest first.
function currentAncestors(element) {
  let fiber = fiberOf(element);
  while (fiber && fiber.tag !== 3) fiber = fiber.return; // 3 = HostRoot
  let node = fiber?.stateNode?.current;
  const path = [];
  while (node) {
    if (node.stateNode === element) return [node, ...path.slice().reverse()];
    if (node.child) {
      path.push(node);
      node = node.child;
      continue;
    }
    while (node && !node.sibling) node = path.pop();
    node = node?.sibling;
  }
  return [];
}

function poolConfigOf(fiber) {
  for (let hook = fiber?.memoizedState, i = 0; hook && i < 200; hook = hook.next, i += 1) {
    if (isPoolConfig(hook.memoizedState)) return hook.memoizedState;
  }
  return null;
}

function bindingOf(member) {
  return { connectionId: member?.binding?.connectionId, grantId: member?.binding?.grantId };
}

// On the Order step the page renders one <li> per pool member, keyed by the
// member id. A fiber's key is identical in its current and stale copies, so the
// <li> elements in DOM order give exactly the order shown on screen.
function orderFromList(list, byMemberId) {
  const members = [];
  for (const li of list.children) {
    const key = fiberOf(li)?.key;
    if (key == null) continue; // the "no connections" placeholder row
    const member = byMemberId.get(String(key));
    if (!member) return null; // state not caught up yet; fall back to the state order
    members.push(bindingOf(member));
  }
  return members;
}

// Returns null when not on the "Add a connection pool" page, otherwise
// { members: [{ connectionId, grantId }] } in the order the page currently shows.
function readPoolPage() {
  const anchor = document.querySelector(POOL_PAGE_ANCHOR);
  if (!anchor) return null;
  const ancestors = currentAncestors(anchor);
  for (let depth = 0; depth < ancestors.length && depth < 80; depth += 1) {
    const fiber = ancestors[depth];
    const props = fiber.memoizedProps;
    if (!props || typeof props !== "object" || !("pluginKey" in props) || !("companyId" in props)) continue;
    if (props.connection) return null; // editing an existing pool, not "Add a connection pool"
    const config = poolConfigOf(fiber);
    if (!config) return { members: [] };
    // Member id -> binding never changes, so index members from both copies.
    const byMemberId = new Map();
    for (const source of [poolConfigOf(fiber.alternate), config]) {
      for (const m of source?.members ?? []) if (m?.id) byMemberId.set(String(m.id), m);
    }
    const list = document.querySelector('ol[aria-label="Connection order"]');
    const fromList = list ? orderFromList(list, byMemberId) : null;
    return { members: fromList ?? config.members.map(bindingOf) };
  }
  return null;
}

function sameMembers(a, b) {
  if (a === b) return true;
  if (!a || !b || a.members.length !== b.members.length) return false;
  return a.members.every((m, i) => m.connectionId === b.members[i].connectionId && m.grantId === b.members[i].grantId);
}

function usePoolPage() {
  const [page, setPage] = useState(() => readPoolPage());
  const refresh = useCallback(() => {
    const next = readPoolPage();
    setPage((prev) => (sameMembers(prev, next) ? prev : next));
  }, []);
  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 300);
    return () => window.clearInterval(timer);
  }, [refresh]);
  return [page, refresh];
}

function visibleConnections(connections, page) {
  const members = page?.members ?? [];
  if (!members.length) return { rows: connections, filtered: false };
  const rows = members.map((m) =>
    connections.find((c) => c.id === m.connectionId && (!m.grantId || !c.grantId || c.grantId === m.grantId))
      ?? connections.find((c) => c.id === m.connectionId)
      ?? { id: `${m.connectionId}:${m.grantId}`, name: "Connection unavailable" });
  return { rows, filtered: true };
}

const cell = { padding: "6px 10px", textAlign: "left", verticalAlign: "top", whiteSpace: "nowrap" };
const headCell = { ...cell, fontWeight: 600, fontSize: 12, opacity: 0.7 };

function DetailsTable({ connections, pools }) {
  const membership = poolMembership(pools);
  const header = ["#", "Name", "Account", "Provider", "Type", "Owner", "Default", "In pool"];
  return h(
    "table",
    { style: { borderCollapse: "collapse", width: "100%", fontSize: 13 } },
    h("thead", null, h("tr", { style: { borderBottom: "1px solid hsl(var(--border, 0 0% 50%) / 0.5)" } },
      header.map((label) => h("th", { key: label, style: headCell }, label)))),
    h("tbody", null, connections.map((c, index) => {
      const inPools = membership.get(c.id) ?? [];
      const isCodexSub = c.provider === "openai" && c.method === "subscription";
      return h("tr", {
        key: `${c.id}:${c.grantId ?? index}`,
        style: {
          borderBottom: "1px solid hsl(var(--border, 0 0% 50%) / 0.3)",
          background: isCodexSub ? "hsl(var(--accent, 0 0% 50%) / 0.35)" : undefined,
        },
      },
        h("td", { style: cell }, String(index + 1)),
        h("td", { style: cell }, c.name ?? "—"),
        h("td", { style: { ...cell, fontFamily: "ui-monospace, monospace" } },
          c.accountLabel ?? (c.method === "api_key" ? "(key hidden)" : "(not stored)")),
        h("td", { style: cell }, providerName(c.provider)),
        h("td", { style: cell }, typeLabel(c)),
        h("td", { style: cell }, ownerLabel(c)),
        h("td", { style: cell }, c.isDefault ? "✓" : ""),
        h("td", { style: { ...cell, whiteSpace: "normal" } }, inPools.length ? inPools.join(", ") : "—"),
      );
    })),
  );
}

function DetailsDialog({ companyId, page, onClose }) {
  const { loading, error, connections, pools, poolsError, reload } = useConnectionDetails(companyId, true);
  const { rows, filtered } = visibleConnections(connections, page);

  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const body = error
    ? h("p", { className: "text-sm text-destructive" }, `Could not load connections: ${error}`)
    : loading && !connections.length
      ? h("p", { className: "text-sm text-muted-foreground" }, "Loading…")
      : rows.length
        ? h(DetailsTable, { connections: rows, pools })
        : h("p", { className: "text-sm text-muted-foreground" }, "No AI connections found.");

  return createPortal(
    h("div", {
      role: "dialog",
      "aria-modal": "true",
      "aria-label": "AI connection details",
      className: "fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4",
      onClick: onClose,
    },
      h("div", {
        className: "rounded-lg border bg-background text-foreground shadow-xl",
        style: { width: "min(960px, 100%)", maxHeight: "85vh", overflow: "auto", padding: 16 },
        onClick: (event) => event.stopPropagation(),
      },
        h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 8 } },
          h("h2", { className: "text-base font-semibold" }, "AI connection details ", h("span", { className: "text-xs font-normal text-muted-foreground" }, `UI v${UI_VERSION}`)),
          h("div", { style: { display: "flex", gap: 8 } },
            h("button", { type: "button", className: "rounded-md border px-2 py-1 text-xs", onClick: () => void reload(), disabled: loading }, loading ? "Loading…" : "Refresh"),
            h("button", { type: "button", className: "rounded-md border px-2 py-1 text-xs", onClick: onClose }, "Close"),
          ),
        ),
        h("p", { className: "text-xs text-muted-foreground", style: { marginBottom: 12 } },
          filtered
            ? `Showing the ${rows.length} selected connection${rows.length === 1 ? "" : "s"} in pool order. Highlighted rows are ChatGPT (Codex) subscriptions. API keys are never shown.`
            : "Nothing selected yet, so all connections are shown in the same order as the list. Highlighted rows are ChatGPT (Codex) subscriptions. API keys are never shown."),
        body,
        poolsError
          ? h("p", { className: "text-xs text-muted-foreground", style: { marginTop: 8 } }, `Pool membership unavailable: ${poolsError}`)
          : null,
      ),
    ),
    document.body,
  );
}

export function ConnectionDetailsButton() {
  const context = useHostContext();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const companyId = context?.companyId;
  const [page, refreshPage] = usePoolPage();
  useEffect(() => { if (!page && open) setOpen(false); }, [page, open]);
  if (!companyId || !page) return null; // only on "Add a connection pool"

  return h(
    "span",
    null,
    h("button", {
      type: "button",
      className: "inline-flex items-center rounded-md border px-2 py-1 text-xs font-medium hover:bg-accent",
      title: "Show which account each selected connection belongs to",
      onClick: () => { refreshPage(); setOpen(true); },
    }, "Connection details"),
    open ? h(DetailsDialog, { companyId, page, onClose: close }) : null,
  );
}
