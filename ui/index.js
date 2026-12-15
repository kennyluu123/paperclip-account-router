// Plain ESM (no build step). Paperclip rewrites the bare "react" and
// "@paperclipai/plugin-sdk/ui" imports to its own runtime when loading this file.
import { createElement as h, useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useHostContext } from "@paperclipai/plugin-sdk/ui";

// Shown in the dialog title so you can tell which UI build the browser loaded.
const UI_VERSION = "0.4.5";

const PROVIDERS = {
  openai: { name: "OpenAI", subscription: "ChatGPT subscription" },
  anthropic: { name: "Anthropic", subscription: "Claude subscription" },
  xai: { name: "xAI", subscription: "Grok subscription" },
  openrouter: { name: "OpenRouter", subscription: "Subscription" },
  google: { name: "Google", subscription: "Antigravity account" },
  github: { name: "GitHub Copilot", subscription: "Subscription" },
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
// Reading the host connection pool page ("Add a connection pool" or editing a pool).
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

// Every pool-config-shaped state on the page component, in hook order. When
// editing a pool, the page keeps the saved pool record first and the draft
// (what the page shows, including accounts added but not yet saved) after it.
function poolConfigsOf(fiber) {
  const configs = [];
  for (let hook = fiber?.memoizedState, i = 0; hook && i < 200; hook = hook.next, i += 1) {
    if (isPoolConfig(hook.memoizedState)) configs.push(hook.memoizedState);
  }
  return configs;
}

// The draft is the last pool config the page holds.
function poolConfigOf(fiber) {
  const configs = poolConfigsOf(fiber);
  return configs.length ? configs[configs.length - 1] : null;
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

// On the Connections step the picker renders one <label> per account, keyed by
// the account grant id, in the order shown on screen (after any search filter).
function grantsFromPicker() {
  const search = document.querySelector('input[aria-label="Search connections"]');
  const list = search?.parentElement?.nextElementSibling;
  if (!list) return null;
  const grants = [];
  for (const row of list.children) {
    if (row.tagName !== "LABEL") continue; // the "no connections" placeholder
    const key = fiberOf(row)?.key;
    if (key != null) grants.push(String(key));
  }
  return grants;
}

// Returns null when not on a connection pool page (add or edit), otherwise
// { members: [{ connectionId, grantId }], pickerGrants: [grantId] | null, pluginKey }.
// members: the selected accounts in the order the page currently shows.
// pickerGrants: the accounts listed by the picker, in on-screen order.
function readPoolPage() {
  const anchor = document.querySelector(POOL_PAGE_ANCHOR);
  if (!anchor) return null;
  const ancestors = currentAncestors(anchor);
  for (let depth = 0; depth < ancestors.length && depth < 80; depth += 1) {
    const fiber = ancestors[depth];
    const props = fiber.memoizedProps;
    if (!props || typeof props !== "object" || !("pluginKey" in props) || !("companyId" in props)) continue;
    const config = poolConfigOf(fiber);
    const pickerGrants = grantsFromPicker();
    const pluginKey = props.pluginKey;
    if (!config) return { members: [], pickerGrants, pluginKey };
    // Member id -> binding never changes, so index members from both copies.
    const byMemberId = new Map();
    for (const source of [...poolConfigsOf(fiber.alternate), ...poolConfigsOf(fiber)]) {
      for (const m of source?.members ?? []) if (m?.id) byMemberId.set(String(m.id), m);
    }
    const list = document.querySelector('ol[aria-label="Connection order"]');
    const fromList = list ? orderFromList(list, byMemberId) : null;
    return { members: fromList ?? config.members.map(bindingOf), pickerGrants, pluginKey };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Workaround: the "← Plugins" back link on the edit-pool page.
// Paperclip hard-codes that link to the Plugins list (/apps), while other
// connections go back to their own plugin page. Plugins have no supported way to
// change it, so we catch clicks on that link (only on pools of this plugin) and
// open this plugin's "Paperclip Account Pool" page instead. This relies on
// Paperclip's current markup and may stop working after a Paperclip update; if it
// does, the link simply goes back to the Plugins list as before.
// ---------------------------------------------------------------------------

const PLUGIN_KEY = "tailuu.paperclip-account-router";
const BACK_LINK = 'a[aria-label="Back to Plugins"]';

// Same slug Paperclip gives an AI connection router's page in the Plugins list.
function routerSlug(pluginKey) {
  return `ai-router-${Array.from(pluginKey, (ch) => ch.charCodeAt(0).toString(16).padStart(2, "0")).join("")}`;
}

function poolPageHref(link) {
  // The link's href already carries the company prefix, e.g. "/TAI/apps".
  const href = link.getAttribute("href") ?? "";
  const match = href.match(/^(.*)\/apps\/?$/);
  if (!match) return null;
  return `${match[1]}/apps/plugin/${encodeURIComponent(routerSlug(PLUGIN_KEY))}`;
}

function onBackLinkClick(event) {
  if (event.defaultPrevented || event.button !== 0) return;
  const link = event.target instanceof Element ? event.target.closest(BACK_LINK) : null;
  if (!link) return;
  if (readPoolPage()?.pluginKey !== PLUGIN_KEY) return; // not one of our pools
  const target = poolPageHref(link);
  if (!target) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.metaKey || event.ctrlKey || event.shiftKey) {
    window.open(target, "_blank", "noopener");
    return;
  }
  // Paperclip uses React Router, which follows history changes on popstate.
  window.history.pushState(null, "", target);
  window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
}

let backLinkUsers = 0;
function useBackLinkRedirect() {
  useEffect(() => {
    backLinkUsers += 1;
    if (backLinkUsers === 1) document.addEventListener("click", onBackLinkClick, true);
    return () => {
      backLinkUsers -= 1;
      if (backLinkUsers === 0) document.removeEventListener("click", onBackLinkClick, true);
    };
  }, []);
}

// ---------------------------------------------------------------------------
// Workaround: this plugin's icon.
// Paperclip gives every AI connection router the same grey two-arrow icon
// (/brands/apps/connection-pool.svg) and the manifest has no icon field. So we
// swap that image, only where it belongs to this plugin, for our own version
// (assets/icon.svg): same arrows, 2px thick, bubblegum-sky colours on Paperclip's
// black. Like the back link, this relies on Paperclip's current markup; if it
// stops working, the default icon simply shows again.
// ---------------------------------------------------------------------------

const DEFAULT_ROUTER_ICON = 'img[src$="/brands/apps/connection-pool.svg"]';
const ICON_BACKGROUND = "#18181b";
const ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="21" y1="2" x2="3" y2="22"><stop offset="0" stop-color="#8bd4ff"/><stop offset="1" stop-color="#ff51bf"/></linearGradient></defs><rect width="24" height="24" fill="#18181b"/><path stroke="url(#g)" d="m17 2 4 4-4 4M3 11V8a2 2 0 0 1 2-2h16M7 22l-4-4 4-4m14-1v3a2 2 0 0 1-2 2H3"/></svg>';
const ICON_URL = `data:image/svg+xml,${encodeURIComponent(ICON_SVG)}`;
const OUR_SLUG = routerSlug(PLUGIN_KEY);

// The router plugin a value refers to, or null. Looks at the shapes Paperclip
// uses: an app definition (slug / aiConnectionRouter.pluginKey), a pool
// connection (config.aiRouter.pluginKey / config.sourceTemplateKey), or a
// plain pluginKey.
function routerKeyIn(value, depth = 0) {
  if (!value || typeof value !== "object" || depth > 2) return null;
  if (typeof value.slug === "string" && value.slug.startsWith("ai-router-")) return value.slug;
  const direct = value.aiConnectionRouter?.pluginKey ?? value.config?.aiRouter?.pluginKey ?? value.aiRouter?.pluginKey;
  if (typeof direct === "string") return routerSlug(direct);
  const template = value.config?.sourceTemplateKey;
  if (typeof template === "string" && template.startsWith("ai-router-")) return template;
  if (typeof value.pluginKey === "string" && depth === 0) return routerSlug(value.pluginKey);
  if (Array.isArray(value)) return null; // a list of apps says nothing about this image
  for (const key of Object.keys(value).slice(0, 40)) {
    if (key === "children" || key.startsWith("_")) continue;
    const found = routerKeyIn(value[key], depth + 1);
    if (found) return found;
  }
  return null;
}

// Is this default router icon one of ours? The nearest component that names a
// router plugin decides. With none, fall back to the page: this plugin's own
// page, or a pool page of this plugin.
function isOurIcon(img) {
  for (let fiber = fiberOf(img), i = 0; fiber && i < 40; fiber = fiber.return, i += 1) {
    const found = routerKeyIn(fiber.memoizedProps);
    if (found) return found === OUR_SLUG;
  }
  if (window.location.pathname.includes(`/${OUR_SLUG}`)) return true;
  return readPoolPage()?.pluginKey === PLUGIN_KEY;
}

function swapIcons() {
  for (const img of document.querySelectorAll(DEFAULT_ROUTER_ICON)) {
    if (!isOurIcon(img)) continue;
    img.src = ICON_URL;
    // The icon sits in a rounded grey tile; make the tile black to match.
    const tile = img.parentElement;
    if (tile && tile.tagName === "SPAN" && tile.className.includes("bg-muted")) tile.style.backgroundColor = ICON_BACKGROUND;
  }
}

let iconUsers = 0;
let iconObserver = null;
let iconFrame = 0;
function useOurIcon() {
  useEffect(() => {
    iconUsers += 1;
    if (iconUsers === 1) {
      swapIcons();
      iconObserver = new MutationObserver(() => {
        if (iconFrame) return;
        iconFrame = requestAnimationFrame(() => { iconFrame = 0; swapIcons(); });
      });
      iconObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
    }
    return () => {
      iconUsers -= 1;
      if (iconUsers === 0) {
        iconObserver?.disconnect();
        iconObserver = null;
        if (iconFrame) cancelAnimationFrame(iconFrame);
        iconFrame = 0;
      }
    };
  }, []);
}

function sameList(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((value, i) => value === b[i]);
}

function sameMembers(a, b) {
  if (a === b) return true;
  if (!a || !b || a.members.length !== b.members.length || !sameList(a.pickerGrants, b.pickerGrants)) return false;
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

// view: "selected" (accounts picked for the pool, in pool order),
// "list" (nothing picked yet; accounts in the picker's on-screen order),
// "all" (no picker on screen; every account from the API).
function visibleConnections(connections, page) {
  const members = page?.members ?? [];
  if (members.length) {
    const rows = members.map((m) =>
      connections.find((c) => c.id === m.connectionId && (!m.grantId || !c.grantId || c.grantId === m.grantId))
        ?? connections.find((c) => c.id === m.connectionId)
        ?? { id: `${m.connectionId}:${m.grantId}`, name: "Account unavailable" });
    return { rows, view: "selected" };
  }
  const grants = page?.pickerGrants;
  if (grants && connections.length) {
    const byGrant = new Map(connections.filter((c) => c.grantId).map((c) => [String(c.grantId), c]));
    const rows = grants.map((g) => byGrant.get(g)).filter(Boolean);
    // Fall back to the API order if the picker shows accounts we could not match.
    if (rows.length === grants.length) return { rows, view: "list" };
  }
  return { rows: connections, view: "all" };
}

function summary(view, count) {
  const plural = count === 1 ? "" : "s";
  if (view === "selected") return `Showing the ${count} selected account${plural} in pool order.`;
  if (view === "list") return `Nothing selected yet, so the ${count} account${plural} in the list are shown in the same order as the list.`;
  return "Nothing selected yet, so all accounts are shown.";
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
      return h("tr", {
        key: `${c.id}:${c.grantId ?? index}`,
        style: { borderBottom: "1px solid hsl(var(--border, 0 0% 50%) / 0.3)" },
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
  const { rows, view } = visibleConnections(connections, page);

  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const body = error
    ? h("p", { className: "text-sm text-destructive" }, `Could not load accounts: ${error}`)
    : loading && !connections.length
      ? h("p", { className: "text-sm text-muted-foreground" }, "Loading…")
      : rows.length
        ? h(DetailsTable, { connections: rows, pools })
        : h("p", { className: "text-sm text-muted-foreground" }, "No AI accounts found.");

  return createPortal(
    h("div", {
      role: "dialog",
      "aria-modal": "true",
      "aria-label": "Account details",
      className: "fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4",
      onClick: onClose,
    },
      h("div", {
        className: "rounded-lg border bg-background text-foreground shadow-xl",
        style: { width: "min(960px, 100%)", maxHeight: "85vh", overflow: "auto", padding: 16 },
        onClick: (event) => event.stopPropagation(),
      },
        h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 8 } },
          h("h2", { className: "text-base font-semibold" }, "Account details ", h("span", { className: "text-xs font-normal text-muted-foreground" }, `UI v${UI_VERSION}`)),
          h("div", { style: { display: "flex", gap: 8 } },
            h("button", { type: "button", className: "rounded-md border px-2 py-1 text-xs", onClick: () => void reload(), disabled: loading }, loading ? "Loading…" : "Refresh"),
            h("button", { type: "button", className: "rounded-md border px-2 py-1 text-xs", onClick: onClose }, "Close"),
          ),
        ),
        h("p", { className: "text-xs text-muted-foreground", style: { marginBottom: 12 } },
          `${summary(view, rows.length)} API keys are never shown.`),
        body,
        poolsError
          ? h("p", { className: "text-xs text-muted-foreground", style: { marginTop: 8 } }, `Pool membership unavailable: ${poolsError}`)
          : null,
      ),
    ),
    document.body,
  );
}

export function AccountDetailsButton() {
  const context = useHostContext();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const companyId = context?.companyId;
  const [page, refreshPage] = usePoolPage();
  useBackLinkRedirect();
  useOurIcon();
  useEffect(() => { if (!page && open) setOpen(false); }, [page, open]);
  if (!companyId || !page) return null; // only on a connection pool page (add or edit)

  return h(
    "span",
    null,
    h("button", {
      type: "button",
      className: "inline-flex items-center rounded-md border px-2 py-1 text-xs font-medium hover:bg-accent",
      title: "Show which account each connection belongs to, in the order shown on this page",
      onClick: () => { refreshPage(); setOpen(true); },
    }, "Check account details"),
    open ? h(DetailsDialog, { companyId, page, onClose: close }) : null,
  );
}
