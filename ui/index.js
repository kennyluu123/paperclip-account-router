// Plain ESM (no build step). Paperclip rewrites the bare "react" and
// "@paperclipai/plugin-sdk/ui" imports to its own runtime when loading this file.
import { createElement as h, useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useHostContext } from "@paperclipai/plugin-sdk/ui";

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
        key: c.id,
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

function DetailsDialog({ companyId, onClose }) {
  const { loading, error, connections, pools, poolsError, reload } = useConnectionDetails(companyId, true);

  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const body = error
    ? h("p", { className: "text-sm text-destructive" }, `Could not load connections: ${error}`)
    : loading && !connections.length
      ? h("p", { className: "text-sm text-muted-foreground" }, "Loading…")
      : connections.length
        ? h(DetailsTable, { connections, pools })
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
          h("h2", { className: "text-base font-semibold" }, "AI connection details"),
          h("div", { style: { display: "flex", gap: 8 } },
            h("button", { type: "button", className: "rounded-md border px-2 py-1 text-xs", onClick: () => void reload(), disabled: loading }, loading ? "Loading…" : "Refresh"),
            h("button", { type: "button", className: "rounded-md border px-2 py-1 text-xs", onClick: onClose }, "Close"),
          ),
        ),
        h("p", { className: "text-xs text-muted-foreground", style: { marginBottom: 12 } },
          "Rows are listed in the order Paperclip returns them. Highlighted rows are ChatGPT (Codex) subscriptions. API keys are never shown."),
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
  if (!companyId) return null;

  return h(
    "span",
    null,
    h("button", {
      type: "button",
      className: "inline-flex items-center rounded-md border px-2 py-1 text-xs font-medium hover:bg-accent",
      title: "Show which account each AI connection belongs to",
      onClick: () => setOpen(true),
    }, "Connection details"),
    open ? h(DetailsDialog, { companyId, onClose: close }) : null,
  );
}
