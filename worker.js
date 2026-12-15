import { definePlugin, runWorker } from "@paperclipai/plugin-sdk";
import { routeAccount } from "./router.js";

const plugin = definePlugin({
  async setup() {},
  async onRouteAiConnection(request) {
    return routeAccount(request);
  },
});

export default plugin;
runWorker(plugin, import.meta.url);
