# Roblox Userscripts

A collection of standalone, privacy-friendly userscripts for the Roblox Catalog, Avatar Editor, Profile pages, Fandom Wiki, and Discord.

All scripts work independently (no external extensions required), support localized Roblox URLs (e.g., `/es/`, `/fr/`, `/zh-hans/`), work on both desktop and mobile browsers, and support automatic updates.

**Jump to:** [Installation](#installation) · [Scripts](#scripts) · [Presets & Shared Archives](#presets--shared-archives) · [Privacy & Security](#privacy--security) · [Credits](#credits)

## Installation

1. Install a userscript manager such as [**Violentmonkey**](https://violentmonkey.github.io/) (recommended for desktop and mobile) or [**Tampermonkey**](https://www.tampermonkey.net/).
2. Click any **Install** link in the table below.
3. Confirm the installation in your userscript manager. Updates will be fetched automatically from this repository.

## Scripts

Click a script's name to jump to its details, or **Install** to add it right away.

| # | Script | Summary | Install |
| :-: | :--- | :--- | :-: |
| 1 | 🗂️ [**Roblox Avatar Item Lists**](#1-roblox-avatar-item-lists) | Organize avatar items and outfits into custom lists and groups. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-avatar-item-lists.user.js) |
| 2 | 🚫 [**Roblox Catalog Creator Blocker**](#2-roblox-catalog-creator-blocker) | Hide catalog items by creator, group, or title keyword. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-creator-blocker.user.js) |
| 3 | 🎨 [**Roblox Catalog Duplicate Creator Highlighter**](#3-roblox-catalog-duplicate-creator-highlighter) | Color-code creators that appear more than once on a catalog page. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-duplicate-creator-highlighter.user.js) |
| 4 | 🔓 [**Roblox Catalog Uncapper**](#4-roblox-catalog-uncapper) | Browse past Roblox's 1,000-item catalog limit. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-uncapper.user.js) |
| 5 | 📋 [**Roblox Discord Notifier Helper**](#5-roblox-discord-notifier-helper) | Copy item IDs or formatted Discord notifier templates in one click. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-discord-notifier-helper.user.js) |
| 6 | 🎒 [**Roblox Embedded Profile Inventory**](#6-roblox-embedded-profile-inventory) | Show a user's public inventory right on their profile page. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-embedded-profile-inventory.user.js) |
| 7 | 🧩 [**Roblox Misc Features**](#7-roblox-misc-features) | Small extras: inventory acquired dates and estimated last active. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-misc-features.user.js) |
| 8 | 🔔 [**Roblox Notification Popups**](#8-roblox-notification-popups) | Popups for notifications, item price changes, and user status. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-notification-popups.user.js) |
| 9 | ✅ [**Roblox Owned Indicators**](#9-roblox-owned-indicators) | Owned-item checkmarks on the Catalog, Fandom Wiki, and Discord. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-owned-indicators.user.js) |
| 10 | ⚡ [**Roblox Performance Optimizer**](#10-roblox-performance-optimizer) | Smoother deep scrolling in the Catalog and Avatar Editor. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-performance-optimizer.user.js) |
| 11 | 📦 [**Roblox Rolimon's UGC Archive Viewer**](#11-roblox-rolimons-ugc-archive-viewer) | Browse, search, and filter Rolimon's UGC archives on `/catalog`. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-rolimons-ugc-archive-viewer.user.js) |
| 12 | 💬 [**Roblox Rolimon's UGC Discord Cacher**](#12-roblox-rolimons-ugc-discord-cacher) | Save Rolimon's `#new-ugc` Discord embeds as JSON for the Archive Viewer. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-rolimons-ugc-cacher.user.js) |
| 13 | 🔍 [**Roblox Search by Creator**](#13-roblox-search-by-creator) | Open a creator's newest Accessories from any item page. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-search-by-creator.user.js) |

## Feature Details

Click **Features** under any script to expand it.

### 1. Roblox Avatar Item Lists

Organize avatar items and outfits into custom lists and groups.

[**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-avatar-item-lists.user.js) · [Back to list](#scripts)

<details>
<summary><b>Features & screenshots</b></summary>

<img width="963" height="694" alt="Screenshot 2026-12-12 233904" src="https://github.com/user-attachments/assets/abcb08df-9aa5-4c5f-be50-1bb176828311" />

* Standalone replacement for RoSeal's Avatar Item Lists.
* **Fast & Scalable:** Virtualized item grid and viewport-driven thumbnail caching so large lists stay smooth.
* **Organization:** Collapsible groups, A–Z sorting, smooth scroll-wheel drag-and-drop reordering, per-list/group toggles in Organize Mode to hide lists from the **Add to List** popover, and unlisted tile highlighting on `/my/avatar`.
* **Quick Access:** Adds a **My Lists** button under the avatar preview on `/my/avatar` and a quick-add button to `/catalog/<id>` pages.
* **Quick Equip & Sync:** Click any item card in a list to equip or unequip it (with automatic avatar preview redraw on `/my/avatar`), and use **Sync Worn** to refresh the green "currently wearing" checkmarks if you changed outfits in another tab.
* **Batch Unfavorite Mode:** Toggle **Unfavorite** from the My Lists header on `/my/avatar` to turn both `/my/avatar` tiles and My Lists cards into select-only mode (persisting across pages) and sequentially unfavorite selected items from a floating bottom bar with live progress and per-tile status feedback.
* **Backup & Migration:** Export/import JSON backups (1:1 compatible with RoSeal backups).

<details>
<summary>More screenshots</summary>

<img width="2655" height="2350" alt="ResizedImage_2026-12-13_01-17-40_7735" src="https://github.com/user-attachments/assets/7bcf24de-96cf-46ba-a743-c2e5375fcad6" />

</details>

</details>

### 2. Roblox Catalog Creator Blocker

Hide catalog items by creator, group, or title keyword.

[**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-creator-blocker.user.js) · [Back to list](#scripts)

<details>
<summary><b>Features & screenshots</b></summary>

<img width="749" height="671" alt="Screenshot 2026-12-23 014738" src="https://github.com/user-attachments/assets/8524b202-5748-4a20-baa4-fa693a18a813" />

* Hide catalog items from specific Users, Groups, or title keywords on `/catalog` and `/marketplace`.
* **Blocked & Allowed Keywords:** Block or allow case-insensitive words and phrases in catalog item titles directly from the **Blocked** and **Allowed** tabs in the Manager modal (each supporting Groups, Users, and Keywords).
* **Auto-Pause:** Automatically pauses hiding when you intentionally filter by a specific creator's store.
* **Allowlist Precedence:** Allowed creators and allowed keywords override both creator blocks and keyword blocks.
* **Easy Management:** Toggle blocking from the Catalog header dropdown (desktop & mobile) or directly from the 3-dots menu on User and Group pages.
* **Blocked & Allowed Indicators:** Displays a red shield badge (top-left) on items from blocked creators across other users' inventories (including embedded profile inventories), anyone's favorites, and Catalog tiles (including keyword matches) when blocking is toggled off, plus a purple shield-check badge (bottom-right) on tiles from allowed creators (automatically hidden when filtering Catalog by a specific creator) or allowed keywords, and **Blocked** / **Allowed** pills next to the creator's name on item and bundle pages.
* **Auto-Prune Unseen Creators:** Optional setting in the Manager modal to automatically unblock creators that haven't been seen on the catalog for a configurable number of days (off by default).
* **Backup & Migration:** Supports importing/exporting RoSeal and JSON backups (including blocked & allowed keywords), plus rate-limit-safe creator name lookup.

<details>
<summary>More screenshots</summary>

<img width="3700" height="2816" alt="ResizedImage_2026-12-23_02-12-40_1096" src="https://github.com/user-attachments/assets/e0e5cae6-c989-4449-aa9f-29f139f8163c" />

</details>

</details>

### 3. Roblox Catalog Duplicate Creator Highlighter

Color-code creators that appear more than once on a catalog page.

[**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-duplicate-creator-highlighter.user.js) · [Back to list](#scripts)

<details>
<summary><b>Features & screenshots</b></summary>

<img width="650" alt="Screenshot 2026-12-13 015314" src="https://github.com/user-attachments/assets/5932e173-d692-4c09-ae98-73e67d417138" />

* Automatically detects when the same creator appears multiple times on a catalog page.
* Assigns evenly spaced, distinct colors to each duplicate creator with a count bubble, matching colored creator name, and a tilted gradient highlight behind their tiles.
* Right-click (or long-press on mobile) a highlighted creator name to dismiss its tile gradient highlight while keeping the count bubble and colored name intact.
* Automatically disables itself when filtering by a single creator.

</details>

### 4. Roblox Catalog Uncapper

Browse past Roblox's 1,000-item catalog limit.

[**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-uncapper.user.js) · [Back to list](#scripts)

<details>
<summary><b>Features & screenshots</b></summary>

<img width="1143" height="191" alt="Screenshot 2026-12-23 005835" src="https://github.com/user-attachments/assets/cb4ee167-84b5-47fd-bc45-e2cb7d30dd17" />

* Bypass Roblox's 1,000-item catalog limit by splitting your active catalog filters (Category, Sort By, Price bounds, Sales Type, and Unavailable Items) into separate price-range queries, giving each price bracket its own 1,000-item allowance.
* **Where to Find It:** Located at the **very bottom of the catalog results**, directly below the last native Roblox item card. It expands automatically once you reach Roblox's ~1,000-item cutoff, or you can scroll to the bottom and click **Open Uncapper** at any time. Once you scroll into loaded uncapped tiles, the panel docks smoothly below the Marketplace header (fading out Roblox's native filter row) and detaches naturally when you scroll back up.
* **Auto-Pause on Creator/Group Filters:** Automatically disables and hides itself when filtering by a specific user or group store.
* **Adaptive & Custom Price Splits:** Reads the prices of the native items on the page to build switchable price-range pills (isolating crowded price floors marked with `★` into 1-Robux splits), with a **Custom Range** builder and a **Split Further** button to halve any multi-Robux bracket that hits 1,000 items.
* **Automatic Deduplication:** Caches every native item above the cutoff divider and silently skips duplicates inside each price range so only unseen items are shown.
* **Lazy-Loaded & Tab-Cached:** Zero requests are made until you click a price-range pill, and loaded splits remain cached in memory while you stay on the same catalog filters so switching back and forth is instant.
* **Manual or Auto-Load + Rate-Limit Safe:** Load batches on demand with **Load More** or toggle **Auto-Load**, with batched thumbnails, automatic HTTP 429 cooldown retries, and a **Stop** button.
* **Native Card Compatibility:** Renders standard Roblox catalog cards synced to your live grid columns so other catalog userscripts and extensions (such as Duplicate Creator Highlighter, Creator Blocker, and Owned Indicators) continue working on uncapped tiles.

</details>

### 5. Roblox Discord Notifier Helper

Copy item IDs or formatted Discord notifier templates in one click.

[**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-discord-notifier-helper.user.js) · [Back to list](#scripts)

<details>
<summary><b>Features & screenshots</b></summary>

<img width="226" height="277" alt="Screenshot 2026-12-13 015600" src="https://github.com/user-attachments/assets/71167183-df99-4daa-9148-20f5c6eff1e0" />

* Adds a native-styled Copy icon button to the header on `/catalog/<id>` and `/bundles/<id>` pages with instant checkmark & toast confirmation.
* **ID Copier:** One-click **Copy Asset/Bundle ID** directly from the popover menu.
* **Channel Templates:** One-click formatting for **Ripoffs**, **Notable**, and **Addons** with emoji-free item names, clean item links, non-Plus original prices (left blank if off-sale), and a trailing blank line ready for a custom note.

<details>
<summary>More screenshots</summary>

<img width="873" height="437" alt="Screenshot 2026-12-13 015652" src="https://github.com/user-attachments/assets/28a4d3d4-82be-45b2-83c8-43163558c38f" />

</details>

</details>

### 6. Roblox Embedded Profile Inventory

Show a user's public inventory right on their profile page.

[**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-embedded-profile-inventory.user.js) · [Back to list](#scripts)

<details>
<summary><b>Features</b></summary>

* Embeds a user's inventory natively at the bottom of their `/users/<id>/profile` page.
* Strips redundant inner navigation/headers and blocks frame-busting redirects.
* Handles private inventories and rate-limit states cleanly, and supports SPA navigation across profiles.

</details>

### 7. Roblox Misc Features

Small extras: inventory acquired dates and estimated last active.

[**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-misc-features.user.js) · [Back to list](#scripts)

<details>
<summary><b>Features & screenshots</b></summary>

<img width="207" height="299" alt="Screenshot 2026-12-13 172205" src="https://github.com/user-attachments/assets/85b3336b-7dae-4d23-8289-91b9a138ab97" />
<img width="272" height="303" alt="Screenshot 2026-12-13 164824" src="https://github.com/user-attachments/assets/2b7df85d-ce41-49a1-a933-2ccf3c9f0755" />

* Collection of small Roblox quality-of-life features bundled into one lightweight script.
* **Inventory Acquired Dates:** Displays when each asset or badge was acquired as a hover overlay on the item thumbnail across your own inventory, other users' public inventories, and embedded profile inventories.
* **Estimated Last Active:** Adds an estimated last-active row under **Statistics** in profile **About** dialogs using live presence, latest badge awarded, and latest acquired inventory item (across all major asset types in a single request), showing the date, relative age, and source type with item details on hover.

<details>
<summary>More screenshots</summary>

<img width="1307" height="364" alt="ResizedImage_2026-12-13_17-22-37_0363" src="https://github.com/user-attachments/assets/6116a85c-06bd-4664-a429-3d4f5ec9e68b" />

</details>

</details>

### 8. Roblox Notification Popups

Popups for notifications, item price changes, and user status.

[**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-notification-popups.user.js) · [Back to list](#scripts)

<details>
<summary><b>Features & screenshots</b></summary>

<img width="408" height="623" alt="Screenshot 2026-12-26 212418" src="https://github.com/user-attachments/assets/1c5f7139-6971-4664-a156-a7a069df2ca4" />

* Reads Roblox's notification stream directly on page load and navigation without requiring you to open the bell dropdown or marking notifications as read.
* **In-Page Sliding Toasts:** Displays bottom-right Discord-style popups with thumbnails, titles, descriptions, direct action links, and smooth slide-in/slide-out animations.
* **Optional OS Alerts & Sound:** Configurable directly from a **Popups** button inside Roblox's Notifications bell header (next to Settings) with reload-free toggles for In-Page Popups, native OS/desktop notifications, a built-in Web Audio chime, optional background checking with configurable rate-limit-safe intervals, and a **Test Notification** button.
* **Tracked Item Price Alerts:** Track normal catalog items, bundles, classic Limiteds, and UGC Limiteds by ID or URL under the **Items** tab in the **Popups** panel—using live reseller lookups for limiteds so in-experience stock never masks the real web reseller price, with configurable check intervals, automatic HTTP 429 backoff, and a **Price Drops Only** filter.
* **Tracked User Status Alerts:** Switch to the **Users** tab in the **Popups** panel to track any Roblox user by ID, `@username`, or profile URL with live status dots, quick **Profile** + **View Game** toast actions when a user joins an experience, configurable check intervals, automatic HTTP 429 backoff, and an **In-Game Only** toggle (off alerts on Online, In Game, game switches, In Studio, and Offline changes).
* **Backup & Sync:** Export and import all tracked items and users as a single JSON backup directly from the **Popups** footer (with **Merge** or **Replace** options when syncing across devices).
* **Cross-Tab Deduplication:** Shares seen notification IDs, price baselines, and user status baselines across tabs so each new alert only fires once, and seeds existing notifications quietly on first run to avoid backlog spam.

<details>
<summary>More screenshots</summary>

<img width="4620" height="3201" alt="ResizedImage_2026-12-26_21-21-32_9438" src="https://github.com/user-attachments/assets/0306e7d8-67ff-41d9-85cc-f9234b71ed62" />

</details>

</details>

### 9. Roblox Owned Indicators

Owned-item checkmarks on the Catalog, Fandom Wiki, and Discord.

[**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-owned-indicators.user.js) · [Back to list](#scripts)

<details>
<summary><b>Features & screenshots</b></summary>

<img width="650" alt="Screenshot 2026-12-13 021914" src="https://github.com/user-attachments/assets/3e8fa1f7-9dca-4c48-a448-c56485b5ac3b" />

* **Native Caching:** Automatically caches items you own as you browse your Avatar Editor or Inventory pages—no extra API spam.
* **Roblox Catalog:** Shows green owned checkmarks on tiles and adds a **Hide Owned** toggle button in the Catalog header (desktop & mobile).
* **Catalog In-Cart Indicators:** Displays a blue shopping cart badge in the bottom-left corner of Catalog item tiles currently in your cart (zero API calls, live-synced across tabs).
* **Fandom Wiki:** Adds On-Sale (`🟢`), Off-Sale (`🔴`), and Limited (`🟡`) status emojis alongside Owned/Not Owned (`✅`/`❌`) indicators and direct catalog links on wiki category pages listing `Catalog:` items. Start at [**Category:Accessories first available by year**](https://roblox.fandom.com/wiki/Category:Accessories_first_available_by_year) and open any year/subcategory to see it in action.
* **Discord Web:** Displays a green owned checkmark next to Roblox catalog/bundle links shared in Discord messages.
* **Cache Management:** Syncs across tabs automatically and includes a **Clear Owned Items Cache** option in the Violentmonkey menu.

<details>
<summary>More screenshots</summary>

<img width="3787" height="2556" alt="ResizedImage_2026-12-13_02-38-52_9398" src="https://github.com/user-attachments/assets/0ba1cbab-2cac-444d-96f7-68357c0bb110" />

</details>

</details>

### 10. Roblox Performance Optimizer

Smoother deep scrolling in the Catalog and Avatar Editor.

[**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-performance-optimizer.user.js) · [Back to list](#scripts)

<details>
<summary><b>Features</b></summary>

* Designed for deep infinite scrolling on `/catalog`, `/marketplace`, and `/my/avatar` (especially helpful on mobile devices and during large Owned Indicators caching runs).
* **Offscreen Rendering Virtualization:** Uses native CSS `content-visibility: auto` to skip layout and paint work for offscreen tiles without touching React's DOM (while excluding open Avatar Editor popovers so menus aren't clipped).
* **Buffered Thumbnail Hibernation:** Temporarily unloads far-offscreen, late-loaded, and hidden tile thumbnails to free GPU/RAM while keeping a generous scroll buffer above and below the viewport.
* **Idle GPU Savings:** Applies lazy/async image decoding and disables continuous shimmer/hover animations on the catalog and avatar grids.

</details>

### 11. Roblox Rolimon's UGC Archive Viewer

Browse, search, and filter Rolimon's UGC archives on `/catalog`.

[**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-rolimons-ugc-archive-viewer.user.js) · [Back to list](#scripts)

<details>
<summary><b>Features & screenshots</b></summary>

<img width="1895" height="501" alt="Screenshot 2026-12-25 031747" src="https://github.com/user-attachments/assets/bdf10b4f-310b-4665-ad7a-f8f653669de6" />

* Standalone `/catalog` viewer for browsing imported Rolimon's UGC JSON archives in RAM (clears on refresh or **Unload RAM**), with an optional browser **Library** (IndexedDB) for storing and auto-loading archive and fetched-cache files.
* **Catalog Toolbar & Sticky Dock:** Adds a **UGC Archive** toggle button directly into the `/catalog` search bar (next to **Hide Owned** and **Blocked Creators**), replaces Roblox's native sort/filter bar while open, and keeps the archive toolbar docked in place while only the item grid scrolls.
* **Chunked Infinite Scroll & Native-Style Cards:** Handles hundreds of thousands of imported items smoothly with instant search (Name, Creator, Exact ID), dynamic item-type chips (automatically trimmed of `"New UGC"` / `"Accessory"` wrappers for display while keeping raw types intact on export), live sale-status filtering (`On Sale`, `Off Sale`, `Hidden / Deleted`), price and date-range filters, `Sort:` options (Newest, Oldest, Price, Creator), and a transparency status filter. Entire tiles are clickable/middle-clickable to open item pages (while creator links stay separate), and cards use native catalog markup with in-place updates so **Creator Blocker**, **Duplicate Creator Highlighter**, and **Owned Indicators** stay intact without resetting your scroll position.
* **Saved Browser Library & Auto-Load:** Enable **Save imported files to browser Library** in the empty-state drop zone or **Library** dropdown to store imported tile archives and fetched-cache sidecars in IndexedDB. View each file's `Loaded` / `Not loaded` status, load files selectively, rename display labels inline, delete stored files, or toggle **Auto** on specific files to load them automatically whenever you open **UGC Archive** after a reload.
* **Saved Position Bookmarks:** Open **Bookmarks → Pick Tile** (or **Overwrite** on an existing bookmark) to enter tile-picker mode (links paused with a pulsing hover highlight), click any card to anchor your spot along with all active filters and sort order, and use **Jump** anytime to restore filters and scroll back to that tile.
* **Unified Paced Fetching & Rate-Limit Safety:** Zero automatic API calls until you choose a target (**Rendered**, **Selected** — which reveals per-tile checkboxes and a **Clear Selected** button — or **All Loaded / Filtered**) and click **Fetch**. Includes **Cautious**, **Safe**, and **Faster** pacing profiles, **Pause / Stop** with a live progress bar, automatic HTTP 429 cooldown backoff, automatic skipping of already-cached items (plus an optional session-only **Re-fetch already cached items** toggle whose newer live updates automatically override older Library sidecars), and a safety guard that auto-skips `.rbxm` model inspection on targets exceeding 2,500 items.
* **API-Grouped Fetch Options & Exports:** Toggle **Thumbnails**, **Live Catalog Details** (live price/sale status, stock, favorites, description), and **Model / `.rbxm` Inspection** (unpacks LZ4 and Zstd `.rbxm` files locally via `fzstd` to check `Transparency`, `SurfaceAppearance.AlphaMode`, `Glass`/`ForceField`/`Neon` materials, embedded FX, and texture PNG alpha transparency), plus **Save live fetches in browser (IndexedDB)** to persist API fetches separately from **Library** files. Combine archives into 1–50 pure Rolimon's JSON parts via **Export Merged**, or back up/share fetched data separately via **Export Fetched**—**Import JSONs** and drag-and-drop accept both formats together.

<details>
<summary>More screenshots</summary>

<img width="1238" height="796" alt="ResizedImage_2026-12-25_03-18-47_1992" src="https://github.com/user-attachments/assets/03db7d18-b6cb-4519-a399-732a822e7d28" />

</details>

</details>

### 12. Roblox Rolimon's UGC Discord Cacher

Save Rolimon's `#new-ugc` Discord embeds as JSON for the Archive Viewer.

[**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-rolimons-ugc-cacher.user.js) · [Back to list](#scripts)

<details>
<summary><b>Features & screenshots</b></summary>

<img width="388" height="239" alt="Screenshot 2026-12-23 210824" src="https://github.com/user-attachments/assets/b122e62c-1dd1-4e33-a7ec-6d9c73002ae0" />

* Safely caches Rolimon's UGC notifier embeds directly from Discord web search (zero Roblox API calls) into JSON exports for **Roblox Rolimon's UGC Archive Viewer**.
* **Locked to Rolimon's `in:new-ugc` Searches:** Built specifically for the Rolimon's bot embed format and activates from any channel in the [**Rolimon's Discord server**](https://discord.com/invite/rolimons) whenever your search includes `in:new-ugc` (targeting [**`#new-ugc`**](https://discord.com/channels/415246288779608064/1214363853559693372)), automatically unmounting if you clear the filter or switch servers.
* **Date Splits, Keywords & Presets:** Automatically splits large timeframes into manageable date windows (and auto-subdivides any multi-day split on Page 1 if it hits Discord's 10,000-result / 400-page search cap, or pauses 1-day overflows before wasting pages), supports optional keyword filters in exact `in:new-ugc keyword after:date before:date` order, and includes auto-generated yearly archive presets (`2024` onward), built-in event window presets (Transparent UGC and In-Experience UGC), plus custom saved presets.
* **Compact Toolbar, Progress Bars & Hover Details:** Starts collapsed with a single-row top bar, a unified **Data** menu (Export, Clear, and Auto-export toggle), a **Setup** drawer, dual progress bars (Overall splits + Current Split pages), and a `Details ⓘ` hover tooltip showing cache counts, exact embed types captured, live Discord result totals, date span, and active filter string.
* **Pacing & Error Recovery:** Includes **Cautious**, **Safe**, and **Faster** pacing profiles with randomized delays and periodic rest breaks, automatic pause when the tab is hidden or a Captcha appears, continuous filter-drift verification, and cooldown retry + auto-jump resume if Discord triggers a search error mid-split.
* **RAM-Safe Auto-Export:** Defaults to auto-exporting and clearing cache after each split using chunked `Blob` serialization, with memory warnings if auto-export is disabled on large multi-split runs.

<details>
<summary>More screenshots</summary>

<img width="293" height="184" alt="Screenshot 2026-12-23 210923" src="https://github.com/user-attachments/assets/228b9dd6-ac96-4712-8273-ecc28c3e13aa" />

</details>

</details>

### 13. Roblox Search by Creator

Open a creator's newest Accessories from any item page.

[**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-search-by-creator.user.js) · [Back to list](#scripts)

<details>
<summary><b>Features & screenshots</b></summary>

<img width="147" height="78" alt="Screenshot 2026-12-23 021909" src="https://github.com/user-attachments/assets/a5618abe-fad6-431b-8cb8-9e75ee9b9926" />

* Standalone replacement for RoSeal's Search by Creator magnifying glass button on `/catalog/<id>` and `/bundles/<id>` pages.
* Opens the creator's catalog items filtered directly to **Accessories** and sorted by **Recently Created**.

</details>

## Presets & Shared Archives

Optional JSON presets and archives are hosted in the [**Presets & Shared Archives**](https://github.com/LeiS8n/roblox-userscripts/releases/tag/presets) release if you want to try a premade setup:

* **Premade Block List** — [⬇️ `roblox-blocked-creators.json`](https://github.com/LeiS8n/roblox-userscripts/releases/download/presets/roblox-blocked-creators.json)
  * A ready-to-use block list for **Roblox Catalog Creator Blocker** if you want a head start filtering out unwanted creators.
  * Import via **Blocked Creators → Import RoSeal / JSON Backup**. You can reset anytime via **Clear All Rules**.
* **My Owned Item Lists** — [⬇️ `roblox-item-lists.json`](https://github.com/LeiS8n/roblox-userscripts/releases/download/presets/roblox-item-lists.json)
  * My personal organized item lists for **Roblox Avatar Item Lists**, shared if you want to browse what items I own. You don't need to own any of these items to view them or open their catalog pages.
  * Import via **My Lists → Data → Import RoSeal / JSON Backup** (if you already have lists, you can choose **Merge** or **Replace**). Whenever you're ready to start your own lists from scratch, use **Data → Clear All Lists**.
* **Transparent UGC Window Archive (Dec 1, 2024 – Apr 19, 2025)** — [⬇️ `rolimons-ugc-transparent-window.json`](https://github.com/LeiS8n/roblox-userscripts/releases/download/presets/rolimons-ugc-transparent-window.json)
  * A merged Rolimon's UGC archive (~283k items, ~109 MB) for **Roblox Rolimon's UGC Archive Viewer**, covering the time period when transparent/translucent UGC accessories were possible to upload on Roblox so you can search, filter, and manually inspect `.rbxm` transparency properties on `/catalog` without scraping Discord yourself.
  * Import via **UGC Archive → Import JSONs** (or drag and drop the file onto the Archive toolbar).
* **Transparent UGC Pre-Fetched Cache (Optional Sidecar)** — [⬇️ `rolimons-ugc-transparent-window-fetched.json`](https://github.com/LeiS8n/roblox-userscripts/releases/download/presets/rolimons-ugc-transparent-window-fetched.json)
  * Pre-fetched thumbnails and point-in-time catalog detail snapshots (~129 MB; live price/sale status, stock, favorites, description — excludes `.rbxm` model inspections) for the ~283k items in `rolimons-ugc-transparent-window.json`, so you don't have to run an overnight bulk fetch yourself.
  * **Requires the main archive:** Import both files together via **UGC Archive → Import JSONs** (or drag and drop both).
  * **Saving & loading note:** Importing both large files together can take a moment and briefly freeze the tab—wait for it to finish rather than closing the page. Toggle **Save imported files to browser Library** on before importing to save both files in IndexedDB, then enable **Auto** on each file in **Library** if you want them loaded automatically on future reloads without re-dragging either file.

> **How to download:** Click any link above to download the `.json` file directly, or visit the [release page](https://github.com/LeiS8n/roblox-userscripts/releases/tag/presets) to view all available files.

## Privacy & Security

* **Local Storage Only:** All saved lists, blocked/allowed creators, bookmarks, settings, and caches are stored strictly in your browser via your userscript manager (`GM_getValue`/`GM_setValue`) or standard browser storage (`localStorage`, `sessionStorage`, and `IndexedDB` for the Archive Viewer's Browser Library and fetch cache).
* **No Third-Party Data Collection:** Scripts only make network requests to official `*.roblox.com` / `*.rbxcdn.com` endpoints (and `roblox.fandom.com/api.php` when browsing Fandom Wiki categories). The only external library loaded is the pinned open-source [`fzstd@0.1.1`](https://www.jsdelivr.com/package/npm/fzstd) package from `cdn.jsdelivr.net` (via `@require` in **Roblox Rolimon's UGC Archive Viewer**) for local in-browser Zstd `.rbxm` decompression—no user data is ever sent to it.
* **Minimal Permissions:** No `unsafeWindow`, no `document.cookie` access, and no analytics or tracking. Only **Roblox Rolimon's UGC Archive Viewer** requests `GM_xmlhttpRequest`, strictly locked via `@connect` to Roblox and `*.rbxcdn.com` domains.

## Credits

Several features and quality-of-life ideas in this collection were inspired by classic Roblox browser extensions:

* [**RoSeal**](https://github.com/RoSeal-Extension/RoSeal) — Inspiration for Avatar Item Lists, Catalog Creator Blocking, Inventory Acquired Dates, Search by Creator, and the Catalog Hide Owned toggle.
* [**BTRoblox**](https://github.com/antiboomz/BTRoblox) — Inspiration for Owned Item Indicators and Embedded Profile Inventories.
* [**Roblox+**](https://github.com/roblox-plus/extension) — Inspiration for Notification Popups.
* [**Google Gemini**](https://gemini.google.com/) — Assisted with earlier development and optimization.
* [**Claude**](https://claude.com/claude-code) — Assists with current development and maintenance.

## License

This project is licensed under the [MIT License](LICENSE).
