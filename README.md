# Roblox Userscripts

[![Scripts: 13](.github/badges/scripts.svg)](#scripts) [![License: MIT](.github/badges/license.svg)](LICENSE) [![Works with: Violentmonkey and Tampermonkey](.github/badges/managers.svg)](#installation) ![Platforms: desktop and mobile](.github/badges/platforms.svg)

A collection of standalone, privacy-friendly userscripts for the Roblox Catalog, Avatar Editor, Profile pages, Fandom Wiki, and Discord.

All scripts work independently (no external extensions required), support localized Roblox URLs (e.g., `/es/`, `/fr/`, `/zh-hans/`), work on both desktop and mobile browsers, and support automatic updates. The buttons and menus they add are in English only.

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
| 5 | 📋 [**Roblox Discord Notifier Helper**](#5-roblox-discord-notifier-helper) | Copy item IDs or ready-made Discord messages from any item page. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-discord-notifier-helper.user.js) |
| 6 | 🎒 [**Roblox Embedded Profile Inventory**](#6-roblox-embedded-profile-inventory) | Show a user's public inventory right on their profile page. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-embedded-profile-inventory.user.js) |
| 7 | 📦 [**Roblox Item Archive Viewer**](#7-roblox-item-archive-viewer) | Browse, search, and filter Rolimon's UGC archives or your own items and favorites on `/catalog`. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-item-archive-viewer.user.js) |
| 8 | 🧩 [**Roblox Misc Features**](#8-roblox-misc-features) | Small extras: inventory acquired dates, estimated last active, group store links, and a Marketplace button that opens the newest Head Accessories. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-misc-features.user.js) |
| 9 | 🔔 [**Roblox Notification Popups**](#9-roblox-notification-popups) | Popups for notifications, item price changes, and user status. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-notification-popups.user.js) |
| 10 | ✅ [**Roblox Owned Indicators**](#10-roblox-owned-indicators) | Owned-item checkmarks on the Catalog, Fandom Wiki, and Discord, plus owned and favorites exports and batch unfavorite. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-owned-indicators.user.js) |
| 11 | ⚡ [**Roblox Performance Optimizer**](#11-roblox-performance-optimizer) | Smoother deep scrolling in the Catalog and Avatar Editor. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-performance-optimizer.user.js) |
| 12 | 💬 [**Roblox Rolimon's UGC Discord Cacher**](#12-roblox-rolimons-ugc-discord-cacher) | Save Rolimon's `#new-ugc` Discord embeds as JSON for the Archive Viewer. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-rolimons-ugc-cacher.user.js) |
| 13 | 🔍 [**Roblox Search by Creator**](#13-roblox-search-by-creator) | Open a creator's newest Accessories from any item page or group store. | [**⬇️ Install**](https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-search-by-creator.user.js) |

## Feature Details

### 1. Roblox Avatar Item Lists

<img width="963" height="694" alt="Screenshot 2026-12-12 233904" src="https://github.com/user-attachments/assets/abcb08df-9aa5-4c5f-be50-1bb176828311" />

* Standalone replacement for RoSeal's Avatar Item Lists that stays smooth even with huge lists.
* **Organization:** Collapsible groups, A–Z sorting, and drag-and-drop reordering. **Organize** can hide lists from the **Add to List** menu.
* **Search:** Find items and lists by typing any part of a name. Turn on **Whole words** (the icon inside the search box) for exact words only.
* **Quick Access:** A **My Lists** button on `/my/avatar` and a quick-add button on item pages.
* **Quick Equip:** Click an item to equip or unequip it. Clicking an outfit replaces everything you're wearing, while heads, shoes, and animation packs only swap that part. **Sync Worn** refreshes the green "wearing" checkmarks if you changed outfits elsewhere.
* **Unlisted Highlighting:** Spot the items on `/my/avatar` that aren't in any list yet.
* **Backups:** Import and export JSON, compatible with RoSeal. **Merge** adds the backup's items to your matching lists (including any you've since removed), while **Replace** matches the backup exactly.

<ul>
<details>
<summary>📷 <b>More screenshots</b></summary>
<img width="2655" height="2350" alt="ResizedImage_2026-12-13_01-17-40_7735" src="https://github.com/user-attachments/assets/7bcf24de-96cf-46ba-a743-c2e5375fcad6" />
</details>
</ul>

---

### 2. Roblox Catalog Creator Blocker

<img width="749" height="671" alt="Screenshot 2026-12-23 014738" src="https://github.com/user-attachments/assets/8524b202-5748-4a20-baa4-fa693a18a813" />

* Hide catalog items by user, group, or title keyword.
* **Keyword Matching:** `cat` also matches "Cats" and "Location". Turn on **Whole words** (the icon inside the box) before adding a keyword to match only the exact word, or switch a keyword any time with the button next to it. Capitalization doesn't matter.
* **Allowed List:** Allowed creators and keywords always override blocked ones.
* **Easy Management:** Block from the Catalog header dropdown or the 3-dots menu on user and group pages.
* **Badges:** Red shields mark blocked creators in inventories and favorites, and in the Catalog while blocking is off. Purple shields mark allowed ones.
* **Auto-Pause:** Stops hiding items while you're browsing a specific creator's store.
* **Auto-Remove Unseen Creators:** Optionally unblock creators you haven't seen in the catalog for a set number of days (off by default).
* **Backups:** Import and export JSON, compatible with RoSeal.
* **Note:** Hides the **Buy Robux** button in the Catalog header to make room.

<ul>
<details>
<summary>📷 <b>More screenshots</b></summary>
<img width="3700" height="2816" alt="ResizedImage_2026-12-23_02-12-40_1096" src="https://github.com/user-attachments/assets/e0e5cae6-c989-4449-aa9f-29f139f8163c" />
</details>
</ul>

---

### 3. Roblox Catalog Duplicate Creator Highlighter

<img width="650" alt="Screenshot 2026-12-13 015314" src="https://github.com/user-attachments/assets/5932e173-d692-4c09-ae98-73e67d417138" />

* Spots creators who appear more than once on a catalog page.
* Gives each one its own color, with a count bubble, colored name, and tile highlight.
* Right-click (or long-press on mobile) a highlighted name to remove just the tile highlight.
* Turns itself off when you filter by a single creator.

---

### 4. Roblox Catalog Uncapper

<img width="1143" height="191" alt="Screenshot 2026-12-23 005835" src="https://github.com/user-attachments/assets/cb4ee167-84b5-47fd-bc45-e2cb7d30dd17" />

* Gets past the 1,000-item limit by splitting your search into price ranges, each with its own 1,000-item allowance. Your other filters stay active.
* **Where to Find It:** At the **very bottom of the catalog results**. It opens by itself near the cutoff, or click **Open Uncapper** anytime.
* **Smart Price Ranges:** Built from the prices already on the page, with crowded prices marked `★`.
* **Custom Ranges:** Set your own range, or use **Split Further** if one still hits 1,000 items.
* **No Duplicates:** Skips anything already shown above the cutoff.
* **Load Your Way:** Click **Load More** or turn on **Auto-Load**. Nothing loads until you pick a price range, and rate limits are retried automatically.
* **Works With Other Scripts:** Creator Blocker, Duplicate Creator Highlighter, and Owned Indicators all work on the extra items.
* **Auto-Hide:** Stays out of the way when you filter by a specific user or group.

---

### 5. Roblox Discord Notifier Helper

<img width="226" height="277" alt="Screenshot 2026-12-13 015600" src="https://github.com/user-attachments/assets/71167183-df99-4daa-9148-20f5c6eff1e0" />

* Adds two buttons to the header of item and bundle pages.
* **Copy ID:** The copy icon copies the asset or bundle ID in one click.
* **Channel Templates:** The Discord icon opens a menu to copy a ready-to-paste message for **Ripoffs**, **Notable**, or **Addons**, with a clean name, link, and the price before any Plus discount.

<ul>
<details>
<summary>📷 <b>More screenshots</b></summary>
<img width="873" height="437" alt="Screenshot 2026-12-13 015652" src="https://github.com/user-attachments/assets/28a4d3d4-82be-45b2-83c8-43163558c38f" />
</details>
</ul>

---

### 6. Roblox Embedded Profile Inventory

* Shows a user's inventory at the bottom of their profile page.
* Removes the extra menus and headers so it blends in with the page.
* Handles private inventories and rate limits cleanly.

---

### 7. Roblox Item Archive Viewer

<img width="1895" height="501" alt="Screenshot 2026-12-25 031747" src="https://github.com/user-attachments/assets/bdf10b4f-310b-4665-ad7a-f8f653669de6" />

* Browse imported Rolimon's UGC archives right on `/catalog`, even with hundreds of thousands of items.
* **Your Own Items:** Also opens the **Inventory** and **Favorites** exports from [**Owned Indicators**](#10-roblox-owned-indicators).
* **Where to Find It:** Click **UGC Archive** next to the Catalog search bar, then import or drag in your JSON files. Roblox's own search and cart are hidden while it's open. Click **UGC Archive** in the toolbar to go back.
* **Search & Filters:** Search by name, creator, or exact ID, then filter by type, price, date, sale status, or transparency. Turn on **Whole words** (the icon inside the search box) so "sign" finds "Stop Sign" but not "Signs" or "Designer".
* **Post Dates:** Each tile shows the day Rolimon's posted the item, in your time zone. Turn it off under **Fetch Options**.
* **Library:** Optionally save imported files in your browser, and set any of them to load automatically.
* **Bookmarks:** Save your spot along with your filters, then **Jump** back to it later. **Export** and **Import** them to back them up or move them to another browser.
* **Live Data:** Fetch current thumbnails, prices, stock, favorites, and descriptions, plus creators and types for your own items. Nothing is fetched until you click **Fetch**.
* **Model Inspection:** Checks an item's `.rbxm` model for transparency, special materials, and effects.
* **Rate-Limit Safe:** Three speed settings, **Pause** and **Stop** buttons, and automatic cooldowns. Model inspection is skipped above 2,500 items.
* **Exports:** **Export Merged** combines archives into 1–50 files, and **Export Fetched** saves your fetched data separately. If a merge has days with no items, it tells you which ones so you can spot a missing file.
* **Works With Other Scripts:** Creator Blocker, Duplicate Creator Highlighter, and Owned Indicators work on archive items too.
* **Note:** Hides the **Buy Robux** button in the Catalog header to make room.

<ul>
<details>
<summary>📷 <b>More screenshots</b></summary>
<img width="1238" height="796" alt="ResizedImage_2026-12-25_03-18-47_1992" src="https://github.com/user-attachments/assets/03db7d18-b6cb-4519-a399-732a822e7d28" />
</details>
</ul>

---

### 8. Roblox Misc Features

<img width="207" height="299" alt="Screenshot 2026-12-13 172205" src="https://github.com/user-attachments/assets/85b3336b-7dae-4d23-8289-91b9a138ab97" />
<img width="272" height="303" alt="Screenshot 2026-12-13 164824" src="https://github.com/user-attachments/assets/2b7df85d-ce41-49a1-a933-2ccf3c9f0755" />

* Small quality-of-life extras bundled into one lightweight script.
* **Inventory Acquired Dates:** Click **Load Acquired Dates** on any public inventory (where **Get More** used to be), then hover over an item or badge to see when it was acquired. It only looks up the page you're on, and requests nothing until you click. Older items take more requests, because Roblox lists the newest first.
* **Estimated Last Active:** Adds a last-active estimate to a profile's **About** dialog, based on live status, latest badge, and latest item. Hover to see the source.
* **Group Store Links:** On the Catalog, clicking a group's name on a tile opens its store instead of its main page. Users' names work as usual, and nothing changes while you're filtering by a creator.
* **Marketplace Button:** The **Marketplace** button in Roblox's top bar opens **Head Accessories**, sorted by **Recently Created**, instead of the front page.

<ul>
<details>
<summary>📷 <b>More screenshots</b></summary>
<img width="1307" height="364" alt="ResizedImage_2026-12-13_17-22-37_0363" src="https://github.com/user-attachments/assets/6116a85c-06bd-4664-a429-3d4f5ec9e68b" />
</details>
</ul>

---

### 9. Roblox Notification Popups

<img width="408" height="623" alt="Screenshot 2026-12-26 212418" src="https://github.com/user-attachments/assets/1c5f7139-6971-4664-a156-a7a069df2ca4" />

* Shows Discord-style popups for your Roblox notifications without opening the bell or marking anything as read.
* **Settings:** Click **Popups** in the Notifications bell header to manage popups, desktop alerts, sound, and **Background Check**.
* **Background Check (Off by Default):** Alerts normally update when a page loads. Turn this on to keep checking while a Roblox tab is open. With several tabs open, they take turns, so extra tabs don't mean extra checks.
* **Item Price Alerts:** Track items, bundles, and Limiteds by ID or link. **Price Drops Only** is on by default; turn it off to also hear about price increases and items going off sale.
* **User Status Alerts:** Track users by ID, `@username`, or profile link. **In-Game Only** is on by default; turn it off to also hear about Online, In Studio, and Offline changes.
* **No Repeat Alerts:** Each alert shows once, even with several tabs open.
* **Backups:** Import and export your tracked items and users, with **Merge** or **Replace**.

<ul>
<details>
<summary>📷 <b>More screenshots</b></summary>
<img width="4620" height="3201" alt="ResizedImage_2026-12-26_21-21-32_9438" src="https://github.com/user-attachments/assets/0306e7d8-67ff-41d9-85cc-f9234b71ed62" />
</details>
</ul>

---

### 10. Roblox Owned Indicators

<img width="650" alt="Screenshot 2026-12-13 021914" src="https://github.com/user-attachments/assets/3e8fa1f7-9dca-4c48-a448-c56485b5ac3b" />

* Saves the items on your own **Inventory**, **Favorites**, and `/my/avatar` pages. Nothing is saved until you press **Start** or import a file, saving sends no requests, and other people's pages are never saved.
* **Start Saving:** Click **Cached Inventory** or **Cached Favorites** (where **Get More** used to be, or below your avatar), then **Start**. A bar at the bottom shows what has been saved, and each page you open is added until you press **Stop**. Press **Start** on the bar to continue. New items show **Added!** on their tile for 3 seconds.
* **Auto:** Turn on **Auto** in the bar to have it press Roblox's **Next** button for you until the last page, or scroll to the end on `/my/avatar`. It does one category at a time and is always off to begin with.
* **If a Category Won't Load:** Roblox sometimes can't open a category of a very large inventory. Save it from `/my/avatar` instead. **Recent** is never saved, because it mixes every category together. Categories without item pages, like your outfits or **Skin Tone**, can't be saved either.
* **Export & Import:** Your inventory and favorites are saved and exported separately. Import a file to restore it or move it to another browser, or open it in the [**Item Archive Viewer**](#7-roblox-item-archive-viewer). Only names, IDs, and categories are saved, and the viewer's **Fetch** looks up the thumbnail, creator, exact type, and price. If Roblox isn't in English, some categories are saved in your language until you **Fetch**.
* **Catalog:** Green checkmarks on items you own, plus a **Hide Owned** button (starts off on each page load).
* **In-Cart Badges:** A blue cart badge on items already in your cart.
* **Fandom Wiki:** Shows owned (`✅`/`❌`) and sale status (`🟢` on sale, `🔴` off sale, `🟡` Limited) on category pages. Try it on [**Accessories by year**](https://roblox.fandom.com/wiki/Category:Accessories_first_available_by_year).
* **Discord Web:** Green checkmarks next to links for items you own.
* **Unfavorite Items:** Pick items on any of those three pages and unfavorite them all at once, with live progress. **Select Loaded** picks every item loaded on the page. They're removed from your saved favorites too. Find it under **Favorites** in the same window. Requests go only to Roblox, and only after you press **Unfavorite**.
* **Favorite Star:** Once you have saved favorites, clicking the star on an item's page adds or removes that item there too.
* **Clear:** Forget everything saved for either one from the same window. Items you lose, or favorites you change anywhere else, aren't updated on their own, so clear and go through your pages again when you want a fresh list.
* **Note:** Hides the **Buy Robux** button in the Catalog header to make room.

<ul>
<details>
<summary>📷 <b>More screenshots</b></summary>
<img width="3787" height="2556" alt="ResizedImage_2026-12-13_02-38-52_9398" src="https://github.com/user-attachments/assets/0ba1cbab-2cac-444d-96f7-68357c0bb110" />
</details>
</ul>

---

### 11. Roblox Performance Optimizer

* Keeps long scrolling sessions smooth in the Catalog and Avatar Editor, especially on mobile.
* **Skips Offscreen Items:** Your browser only draws the tiles near your screen.
* **Frees Up Memory:** Unloads thumbnails far from view and brings them back as you scroll.
* **Less GPU Use:** Turns off constant shimmer and hover animations in the grids.

---

### 12. Roblox Rolimon's UGC Discord Cacher

<img width="388" height="239" alt="Screenshot 2026-12-23 210824" src="https://github.com/user-attachments/assets/b122e62c-1dd1-4e33-a7ec-6d9c73002ae0" />

* Saves the item posts from Rolimon's Discord as JSON files for the **Archive Viewer**, using Discord's own search.
* **Where to Use It:** Search `in:new-ugc` in the [**Rolimon's Discord server**](https://discord.com/invite/rolimons) ([**`#new-ugc`**](https://discord.com/channels/415246288779608064/1214363853559693372)) and the toolbar appears.
* **Language:** Keep Discord set to English while it runs, so it can read the result counts.
* **Date Splits:** Breaks long periods into smaller searches to stay under Discord's 10,000-result limit.
* **Presets:** Pick a year, an event window, or save your own. Yearly presets remember your dates, then load only the newer days once you finish.
* **Keywords:** Optionally narrow each search to a keyword.
* **Pacing:** Three speed settings with random delays and rest breaks. It pauses when the tab is hidden.
* **Captchas:** Stops completely if one appears. Solve it, then click **Run** again.
* **Auto-Export:** Saves a file and clears memory after each split (on by default).

<ul>
<details>
<summary>📷 <b>More screenshots</b></summary>
<img width="293" height="184" alt="Screenshot 2026-12-23 210923" src="https://github.com/user-attachments/assets/228b9dd6-ac96-4712-8273-ecc28c3e13aa" />
</details>
</ul>

---

### 13. Roblox Search by Creator

<img width="147" height="78" alt="Screenshot 2026-12-23 021909" src="https://github.com/user-attachments/assets/a5618abe-fad6-431b-8cb8-9e75ee9b9926" />

* Standalone replacement for RoSeal's Search by Creator button on item and bundle pages.
* Opens the creator's **Accessories**, sorted by **Recently Created**.
* **Group Stores:** **See All** on a group's **Store** tab opens the same page for that group.

## Presets & Shared Archives

Optional files if you want to try a premade setup. Click a file to download it, or see them all on the [release page](https://github.com/LeiS8n/roblox-userscripts/releases/tag/presets).

| Download | For | What it is |
| --- | --- | --- |
| [**Premade Block List**](https://github.com/LeiS8n/roblox-userscripts/releases/download/presets/roblox-blocked-creators.json) | [Catalog Creator Blocker](#2-roblox-catalog-creator-blocker) | A head start on filtering out unwanted creators. |
| **Transparent UGC**<br>[Archive](https://github.com/LeiS8n/roblox-userscripts/releases/download/presets/rolimons-ugc-transparent-window.json)&nbsp;(109&nbsp;MB)<br>[Fetched&nbsp;data](https://github.com/LeiS8n/roblox-userscripts/releases/download/presets/rolimons-ugc-transparent-window-fetched.json)&nbsp;(129&nbsp;MB) | [Item Archive Viewer](#7-roblox-item-archive-viewer) | ~283k items from Dec 1, 2024 – Apr 19, 2025, when transparent UGC accessories could be uploaded. |

**How to import**

* **Block list:** Open **Blocked Creators → Import RoSeal / JSON Backup**. Start over anytime with **Clear All Rules**.
* **UGC archives:** Open **UGC Archive → Import JSONs**, or drag the files onto the toolbar.
* **Fetched data (optional):** Saved thumbnails, prices, stock, favorites, and descriptions, so you can skip a very long **Fetch**. It needs its matching archive, so import both together. Model inspections aren't included.
* **Large files:** The tab may freeze briefly while they load. To keep them for next time, turn on **Save imported files to browser Library** before importing, then turn on **Auto** for each file in **Library**.

## Privacy & Security

* **Local Storage Only:** All saved lists, blocked/allowed creators, bookmarks, settings, and caches are stored strictly in your browser via your userscript manager (`GM_getValue`/`GM_setValue`) or standard browser storage (`localStorage`, `sessionStorage`, and `IndexedDB` for the Archive Viewer's Browser Library and fetch cache).
* **No Third-Party Data Collection:** Scripts only make network requests to official `*.roblox.com` / `*.rbxcdn.com` endpoints (and `roblox.fandom.com/api.php` when browsing Fandom Wiki categories). The only external library loaded is the pinned open-source [`fzstd@0.1.1`](https://www.jsdelivr.com/package/npm/fzstd) package from `cdn.jsdelivr.net` (via `@require` in **Roblox Item Archive Viewer**) for local in-browser Zstd `.rbxm` decompression—no user data is ever sent to it.
* **Imported Files Are Untrusted:** Imported archives and backups can only link to Roblox or Rolimon's and only load images from Roblox's image servers (`*.rbxcdn.com`). Anything else is ignored.
* **Minimal Permissions:** No `unsafeWindow`, no `document.cookie` access, and no analytics or tracking. Only **Roblox Item Archive Viewer** requests `GM_xmlhttpRequest`, strictly locked via `@connect` to Roblox and `*.rbxcdn.com` domains.

## Credits

Several features and quality-of-life ideas in this collection were inspired by classic Roblox browser extensions:

* [**RoSeal**](https://github.com/RoSeal-Extension/RoSeal) — Inspiration for Avatar Item Lists, Catalog Creator Blocking, Inventory Acquired Dates, Search by Creator, and the Catalog Hide Owned toggle.
* [**BTRoblox**](https://github.com/antiboomz/BTRoblox) — Inspiration for Owned Item Indicators and Embedded Profile Inventories.
* [**Roblox+**](https://github.com/roblox-plus/extension) — Inspiration for Notification Popups.
* [**Google Gemini**](https://gemini.google.com/) — Assisted with earlier development and optimization.
* [**Claude**](https://claude.com/claude-code) — Assists with current development and maintenance.

## License

This project is licensed under the [MIT License](LICENSE).
