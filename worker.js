import { definePlugin, runWorker } from "@paperclipai/plugin-sdk";
import { routeCodexSubscription } from "./router.js";

const plugin = definePlugin({
  async setup() {},
  async onRouteAiConnection(request) {
    return routeCodexSubscription(request);
  },
});

export default plugin;
runWorker(plugin, import.meta.url);
