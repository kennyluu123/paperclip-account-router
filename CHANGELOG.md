# Changelog

## 0.4.5

- Plugin icon: both arrows now share one diagonal gradient, sky blue (top right) to pink (bottom left), instead of one colour per arrow.

## 0.4.4

- New plugin icon: the same two arrows, 2px thick, in Paperclip's bubblegum-sky colours (sky blue and pink) on Paperclip's black. Paperclip gives every connection router the same grey icon, so the plugin swaps it in the page; see "Known limitations" in the README. The icon file is `assets/icon.svg`.
- README: new **Using the plugin** section (finding the plugin, connecting AI accounts, creating and editing a pool, Check account details). Fixed the sidebar name: it is **Plugins**, not "Apps".
- README: install path in the web app is now **Settings → System plugins**. Removed the "Upgrading from Codex Subscription Router" section.

## 0.4.3

- Fixed **Check account details** on the edit-pool page ignoring accounts added with **+ Add connections** (and any reordering after that) until the pool was saved. The dialog now follows the unsaved list shown on the page.

## 0.4.2

- On the edit-pool page, the **← Plugins** back link now opens the **Paperclip Account Pool** page instead of the Plugins list. This is a workaround for a Paperclip limitation; see "Known limitations" in the README.

## 0.4.1

- Show the **Check account details** button when editing an existing pool too, listing the pool's accounts in the order shown on the page.

## 0.4.0

- Renamed the plugin to **Paperclip Account Router** and the pool type to **Paperclip Account Pool**. The plugin ID is now `tailuu.paperclip-account-router`.
- The router now accepts every provider Paperclip allows in a pool (OpenAI, Anthropic, xAI, OpenRouter), with subscriptions or API keys. Previously only Codex subscriptions were used.
- Renamed the toolbar button to **Check account details**.
- Before any account is selected, the details dialog lists accounts in the same order as the picker on the page.
- Added README, MIT license, and router tests.

## 0.3.3

- Show the UI version in the details dialog title.

## 0.3.2

- On the Order step, take the order from the rows shown on screen.

## 0.3.1

- Read the live pool order so the dialog stays correct after reordering.

## 0.3.0

- Show the details button only on the "Add a connection pool" page, and list only the selected connections, in pool order.

## 0.2.0

- Added the Connection details toolbar button.

## 0.1.0

- Initial Codex subscription router.
