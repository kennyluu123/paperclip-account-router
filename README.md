# Paperclip Account Router

A [Paperclip](https://paperclip.ing) plugin that rotates new tasks across a pool of AI accounts.

Create a **Paperclip Account Pool**, add the AI accounts you have connected to Paperclip, put them in the order you want, and point your agents at the pool. Each new task gets the next account in the pool. In usage-aware mode, the router skips accounts that are close to their usage limit.

It also adds a **Check account details** button to the connection pool pages (adding a new pool and editing an existing one), so you can tell apart accounts that have the same display name, such as two `ChatGPT subscription · Personal` entries.

## Features

- **Round robin:** each new task uses the next account in pool order.
- **Usage aware:** same rotation, but skips accounts at or above the pool's usage threshold, or that the provider reports as out of quota. When every account is over its limit, the task waits until the earliest reset.
- **Task pinning:** a task keeps the account it started with. Paperclip handles the pinning; the router respects it.
- **Check account details:** a table showing the account email or label, provider, type, owner and pool membership of each connection.
  - Before you select anything, it lists every account in the same order as the picker on the page.
  - After you select accounts, it lists only those accounts, in pool order, including after you reorder them on the Order step.
  - API keys are never shown.

## Supported providers

The router accepts any account that Paperclip allows in a connection pool. Before calling the router, Paperclip removes accounts that cannot run on the task's agent, so the router only chooses among accounts that will work.

| Provider | Account types | Runs on |
| --- | --- | --- |
| OpenAI | ChatGPT subscription, API key | Codex |
| Anthropic | Claude subscription, API key | Claude (ACP) |
| xAI | Grok subscription, API key | Grok (ACP) |
| OpenRouter | API key | OpenCode |

Google and GitHub Copilot accounts are listed in the pool picker, but Paperclip does not currently map them to a pool harness, so they are skipped when a task is routed.

## Requirements

- A Paperclip instance with AI connection routers (version `2026.1214.0` or later).
- Node.js `24.11` or later.
- An instance admin (board user) to install the plugin and turn on the experimental setting.
- The plugin folder on the same machine as the Paperclip server. Paperclip loads local plugins straight from that folder.

## Installation

### 1. Download the plugin

```sh
git clone https://github.com/OWNER/paperclip-account-router.git
cd paperclip-account-router
npm install
```

Keep this folder in place after installing. Paperclip reads the plugin from it.

### 2. Install the plugin in Paperclip

**From the web app:** open **Settings → System plugins**, choose to install a local plugin, and enter the absolute path of the folder from step 1.

**From the terminal:** sign in to the Paperclip CLI as an instance admin, then install from the local path:

```sh
npx paperclipai auth login --api-base <your Paperclip URL>
npx paperclipai plugin install /absolute/path/to/paperclip-account-router --local
npx paperclipai plugin list
```

The plugin should appear as **Paperclip Account Router** with status `ready`.

### 3. Turn on AI connection routers

Connection pools are an experimental Paperclip feature and are off by default. An instance admin can turn them on in any of these ways.

**Paperclip CLI**

```sh
npx paperclipai instance settings:experimental:update --payload-json '{"enableAiConnectionRouters":true}'
npx paperclipai instance settings:experimental
```

The second command should show `"enableAiConnectionRouters": true`.

**Browser DevTools (F12) → Console**

Sign in to Paperclip as an instance admin, open DevTools with F12, select the **Console** tab, and run:

```js
await fetch("/api/instance/settings/experimental", {
  method: "PATCH",
  credentials: "include",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ enableAiConnectionRouters: true }),
}).then((res) => res.json());
```

The response should include `enableAiConnectionRouters: true`. Reload the page afterwards.

**Web app:** if your Paperclip build shows **AI connection routers** under **Instance settings → Experimental**, you can switch it on there instead.

### 4. Reload the browser

After installing or upgrading the plugin, reload any open Paperclip tabs (Ctrl+Shift+R). A tab that was already open keeps running the previous plugin UI until it is reloaded. The **Check account details** dialog shows the UI version next to its title, so you can confirm which version the browser loaded.

## Using the plugin

The menu and button names below are the ones Paperclip `2026.1214.0` shows. Other Paperclip versions may word them differently.

### Find the plugin

In the left sidebar, under **Company**, click **Plugins**. Find **Paperclip Account Pool** on that page and open it. This page lists your pools and has the **Add a connection pool** button.

If **Paperclip Account Pool** is missing, check that the plugin is installed and that AI connection routers are turned on (installation steps 2 and 3).

### Connect your AI accounts

A pool can only use AI accounts that are already connected to Paperclip.

1. Click **Plugins** in the left sidebar.
2. Choose the provider (for example **OpenAI**, **Anthropic** or **Grok**) and connect the account, with a subscription sign-in or an API key.
3. Repeat for every account you want in a pool. Several accounts from the same provider are fine.

While you edit a pool, the **+ Add connections** picker also has a **Connect a new account** link that opens **Plugins** in a new tab.

Accounts on the same plan often get the same display name, such as two `ChatGPT subscription · Personal` entries. Use [Check account details](#check-account-details) to tell them apart.

### Create a pool

1. On the **Paperclip Account Pool** page, click **Add a connection pool**.
2. Select the accounts to include. Click **Check account details** in the top bar if you need to see which account is which.
3. Click **Continue**. On the **Order** step, use the up and down arrows to put the accounts in the order you want them used.
4. Optional: turn on **Skip connections near their usage limit** (usage-aware mode) and set the **Skip at** percentage. Leave it off for plain round robin.
5. Click **Create pool**.
6. In each agent's settings, choose the pool as its AI connection.

### Edit a pool

1. On the **Paperclip Account Pool** page, open the pool with its settings button.
2. To add accounts, click **+ Add connections**, select the accounts, then click **Done**.
3. To change the order, use the up and down arrows in the list.
4. Click **Save changes**. Added accounts and a new order are not saved until you do.

The **← Plugins** link at the top of this page takes you back to the **Paperclip Account Pool** page. See [Known limitations](#known-limitations).

### Check account details

The **Check account details** button sits in the top bar of both pool pages: **Add a connection pool** and the edit page of an existing pool. It opens a table with the account email or label, provider, type, owner and pool membership of each account. API keys are never shown.

The table follows what is on screen:

- **New pool, nothing selected yet:** every account, in the same order as the picker. If you have typed in the search box, only the rows currently shown.
- **New pool, accounts selected:** only the selected accounts, in pool order, including after you reorder them on the **Order** step.
- **Editing a pool:** the accounts in the pool, in the order currently shown, including accounts you just added with **+ Add connections** and changes you have not saved yet.

Click the button again after you change the selection or the order to refresh the table.

## Installing with an AI assistant

> **Note:** You can ask an AI coding agent with terminal access to do the setup for you. It needs to run commands as a Paperclip instance admin. Example prompt:
>
> ```text
> Install the Paperclip plugin from https://github.com/OWNER/paperclip-account-router on this machine:
> 1. Clone it to a permanent folder and run `npm install` there.
> 2. Install it as a local plugin with `npx paperclipai plugin install <absolute path> --local`,
>    then confirm with `npx paperclipai plugin list` that "Paperclip Account Router" is ready.
> 3. Enable AI connection routers with
>    `npx paperclipai instance settings:experimental:update --payload-json '{"enableAiConnectionRouters":true}'`
>    and confirm with `npx paperclipai instance settings:experimental`.
> If a command fails because I am not signed in, ask me to run
> `npx paperclipai auth login --api-base <my Paperclip URL>` first. Do not change any other settings.
> ```
>
> Review the commands it runs. Installing a plugin and changing instance settings require instance admin rights.

## How "Check account details" works

Paperclip does not give plugins a slot or an API on the connection pool pages. To show the accounts in the same order as the page, the button reads the page that is already on screen: the picker rows, the Order list and the draft pool. It only reads and never changes the page. The account details come from the normal Paperclip AI connections API, using your own browser session.

Because this depends on how Paperclip builds that page, a future Paperclip release may change it. If that happens, the button may stop appearing or fall back to listing all accounts. Please open an issue if you see either.

## Known limitations

### The "← Plugins" link on the edit-pool page

When you open an existing pool (the settings button), Paperclip shows a **← Plugins** back link. Paperclip hard-codes that link to the Plugins list, while ordinary connections go back to their own plugin page. Plugins have no supported way to change it.

As a workaround, this plugin catches clicks on that link, only on pools that belong to this plugin, and opens the **Paperclip Account Pool** page instead. Please note:

- It is a workaround that depends on how Paperclip currently builds that page. A Paperclip update may break it. If it does, the link just goes back to the Plugins list again; nothing else is affected.
- The link still says "Plugins", and hovering over it still shows the Plugins list address. Only the click is redirected. Ctrl/Cmd-click opens the pool page in a new tab; middle-click is not redirected.
- The workaround runs only while the plugin's toolbar button is loaded, so it needs the plugin to be installed and enabled.
- The proper fix belongs in Paperclip itself: the edit-pool page should link back to the pool type's own page, like other connections do.

### The plugin icon

Paperclip gives every AI connection router plugin the same grey two-arrow icon, and the plugin manifest has no field for a custom icon. As a workaround, this plugin replaces that icon in the page with its own (`assets/icon.svg`), only where the icon belongs to this plugin. Please note:

- Like the back link, it depends on how Paperclip currently builds its pages. A Paperclip update may break it; if it does, the default grey icon simply shows again.
- It runs only while the plugin's toolbar button is loaded, so the default icon can flash for a moment before it is replaced.
- The proper fix belongs in Paperclip itself: router plugins should be able to declare their own icon.

## Development

```sh
npm install
npm test
```

| File | Purpose |
| --- | --- |
| `manifest.js` | Plugin manifest: ID, capabilities, router name and UI slot. |
| `worker.js` | Plugin worker; forwards routing requests to the router. |
| `router.js` | Routing logic (round robin and usage aware). |
| `ui/index.js` | The **Check account details** button and dialog, plus the back-link and icon workarounds. Plain ESM, no build step. |
| `assets/icon.svg` | The plugin icon. |
| `test/` | Router tests (`node --test`). |

After changing the code, reinstall or upgrade the plugin in Paperclip and reload the browser tab.

## License

[MIT](LICENSE)
