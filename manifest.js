export default {
  id: "tailuu.paperclip-account-router",
  apiVersion: 1,
  version: "0.4.1",
  displayName: "Paperclip Account Router",
  description: "Rotate new tasks across a pool of AI accounts (Codex, Claude, Grok, OpenRouter), with optional usage checks.",
  author: "TaiLuu",
  categories: ["connector", "ui"],
  capabilities: ["ai.connections.route", "ui.action.register"],
  entrypoints: { worker: "worker.js", ui: "ui" },
  aiConnectionRouter: {
    name: "Paperclip Account Pool",
    description: "Rotate AI accounts per task across any supported provider, with optional usage checks.",
  },
  ui: {
    slots: [
      {
        type: "globalToolbarButton",
        id: "account-details-button",
        displayName: "Check account details",
        exportName: "AccountDetailsButton",
      },
    ],
  },
};
