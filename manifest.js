export default {
  id: "tailuu.codex-subscription-router",
  apiVersion: 1,
  version: "0.2.0",
  displayName: "Codex Subscription Router",
  description: "Rotate new tasks across connected Codex subscriptions.",
  author: "TaiLuu",
  categories: ["connector", "ui"],
  capabilities: ["ai.connections.route", "ui.action.register"],
  entrypoints: { worker: "worker.js", ui: "ui" },
  aiConnectionRouter: {
    name: "Codex subscription pool",
    description: "Rotate Codex subscriptions per task, with optional usage checks.",
  },
  ui: {
    slots: [
      {
        type: "globalToolbarButton",
        id: "connection-details-button",
        displayName: "Connection details",
        exportName: "ConnectionDetailsButton",
      },
    ],
  },
};
