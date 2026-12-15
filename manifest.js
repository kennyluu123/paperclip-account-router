export default {
  id: "tailuu.codex-subscription-router",
  apiVersion: 1,
  version: "0.1.0",
  displayName: "Codex Subscription Router",
  description: "Rotate new tasks across connected Codex subscriptions.",
  author: "TaiLuu",
  categories: ["connector"],
  capabilities: ["ai.connections.route"],
  entrypoints: { worker: "worker.js" },
  aiConnectionRouter: {
    name: "Codex subscription pool",
    description: "Rotate Codex subscriptions per task, with optional usage checks.",
  },
};
