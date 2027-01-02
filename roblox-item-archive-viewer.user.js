// ==UserScript==
// @name         Roblox Item Archive Viewer
// @namespace    roblox-item-archive-viewer
// @version      1.2.0
// @description  /catalog & /marketplace viewer for Rolimon's UGC archives and your own Inventory & Favorites exports, mounted in the catalog toolbar slot, with saved browser Library & auto-load, tile-anchored bookmarks, split merged JSON export, 3-tier paced bulk fetching with HTTP 429 backoff, and LZ4/Zstd .rbxm transparency inspection.
// @author       LeiSatan
// @license      MIT
// @match        *://*.roblox.com/catalog*
// @match        *://*.roblox.com/*/catalog*
// @match        *://*.roblox.com/marketplace*
// @match        *://*.roblox.com/*/marketplace*
// @require      https://cdn.jsdelivr.net/npm/fzstd@0.1.1/umd/index.js
// @grant        GM_addStyle
// @grant        GM_xmlhttpRequest
// @connect      thumbnails.roblox.com
// @connect      catalog.roblox.com
// @connect      assetdelivery.roblox.com
// @connect      *.rbxcdn.com
// @noframes
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-item-archive-viewer.user.js
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-item-archive-viewer.user.js
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const SCRIPT_VERSION = '1.2.0';
    const SHELL_ID = 'ruc-archive-shell';
    const BAR_ID = 'ruc-archive-bar';
    const GRID_ID = 'ruc-archive-grid';
    const CHUNK_SIZE = 72;
    const RBXM_AUTO_SKIP_LIMIT = 2500;
    const RBXM_SOFT_WARN_LIMIT = 500;

    const PREFS_STORAGE_KEY = 'ruc_archive_viewer_prefs_v1';
    const BOOKMARKS_STORAGE_KEY = 'ruc_archive_viewer_bookmarks_v1';
    const IDB_NAME = 'ruc_fetched_cache_db_v1';
    const IDB_STORE = 'entries';
    const IDB_LIB_META_STORE = 'library_meta';
    const IDB_LIB_DATA_STORE = 'library_payloads';
    const IDB_VERSION = 2;

    const PACE_PROFILES = {
        cautious: {
            label: 'Cautious (overnight safest)',
            thumbMin: 1800,
            thumbMax: 2800,
            detailMin: 4200,
            detailMax: 6000,
            assetMin: 1400,
            assetMax: 2200,
            restEvery: 25,
            restMin: 12000,
            restMax: 20000,
        },
        safe: {
            label: 'Safe (balanced)',
            thumbMin: 900,
            thumbMax: 1500,
            detailMin: 2400,
            detailMax: 3600,
            assetMin: 800,
            assetMax: 1300,
            restEvery: 40,
            restMin: 8000,
            restMax: 14000,
        },
        faster: {
            label: 'Faster (more 429s)',
            thumbMin: 400,
            thumbMax: 750,
            detailMin: 1200,
            detailMax: 1900,
            assetMin: 450,
            assetMax: 750,
            restEvery: 60,
            restMin: 5000,
            restMax: 9000,
        },
    };

    const DEFAULT_FETCH_OPTS = {
        thumbs: true,
        details: true,
        asset: true,
        showDate: true,
        showPrice: true,
        showStock: true,
        showFavorites: true,
        showDescription: false,
        showTransparency: true,
        showMaterials: true,
        showEffects: true,
        checkTextureAlpha: true,
    };

    function loadPrefs() {
        try {
            const raw = localStorage.getItem(PREFS_STORAGE_KEY);
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
            return {};
        }
    }

    function loadBookmarks() {
        try {
            const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed.filter((b) => b && typeof b === 'object' && b.id) : [];
        } catch {
            return [];
        }
    }

    const savedPrefs = loadPrefs();

    const state = {
        open: false,
        items: [],                 // normalized & indexed archive entries (RAM-only)
        byKey: new Map(),          // key -> item
        loadedFiles: [],           // { name, count, libraryId }
        loadedFetchedFiles: [],    // { name, count, libraryId }
        libraryFiles: [],          // metadata rows from IndexedDB library_meta
        librarySelectedIds: new Set(),
        loadedLibraryIds: new Set(),
        liveFetchedKeys: new Set(),
        thumbCache: new Map(),     // key -> { url, state, fetchedAt }
        detailsCache: new Map(),   // key -> trimmed detailsObj
        assetCache: new Map(),     // key -> assetInspectionObj
        selectedKeys: new Set(),
        renderedCount: 0,
        search: '',
        scope: 'all',              // all | name | creator | id
        wholeWords: savedPrefs.wholeWords === true,
        types: new Set(),
        priceMode: 'all',          // all | free | max
        maxPrice: '',
        dateStart: '',
        dateEnd: '',
        transparencyFilter: 'all', // all | transparent | opaque | inspected
        saleFilter: 'all',         // all | onsale | offsale | unavailable | not-onsale
        sort: 'newest',            // newest | oldest | price-asc | price-desc | creator
        fetchTarget: 'rendered',   // rendered | selected | all
        pace: PACE_PROFILES[savedPrefs.pace] ? savedPrefs.pace : 'safe',
        saveLocal: savedPrefs.saveLocal !== undefined ? Boolean(savedPrefs.saveLocal) : true,
        saveImportedToLibrary: Boolean(savedPrefs.saveImportedToLibrary),
        refetchCached: false,      // session-only; resets to false on reload
        fetchOpts: {
            ...DEFAULT_FETCH_OPTS,
            ...(savedPrefs.fetchOpts && typeof savedPrefs.fetchOpts === 'object' ? savedPrefs.fetchOpts : {}),
        },
        dropdownOpen: false,
        confirmClearCache: false,
        bookmarks: loadBookmarks(),
        bookmarksOpen: false,
        bookmarkPickMode: null,      // null | { kind: 'new', name } | { kind: 'overwrite', id }
        confirmBookmarkDeleteId: null,
        pendingBookmarkImport: null, // validated bookmarks waiting for Merge / Replace
        libraryOpen: false,
        confirmDeleteLibId: null,
        renamingLibId: null,
        libraryMetaLoaded: false,
        hasAutoLoadedSession: false,
        exportParts: 1,
        busyText: '',
        busyTone: 'normal',
    };

    const fetchJob = {
        running: false,
        paused: false,
        token: 0,
        doneSteps: 0,
        totalSteps: 0,
        label: '',
        detail: '',
    };

    let csrfToken = '';
    let searchDebounceTimer = null;
    let sentinelObserver = null;
    let fileInputEl = null;
    let headerResizeObserver = null;
    let observedHeaderEl = null;
    let idbPromise = null;
    let idbHydrated = false;
    let activeJumpToken = 0;

    function savePrefs() {
        try {
            localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify({
                pace: state.pace,
                saveLocal: state.saveLocal,
                saveImportedToLibrary: state.saveImportedToLibrary,
                fetchOpts: state.fetchOpts,
                wholeWords: savedPrefs.wholeWords === true, // the user's own choice, not one a bookmark restored
            }));
        } catch {}
    }

    function saveBookmarks() {
        try {
            localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(state.bookmarks));
        } catch {}
    }

    // =========================================================================
    // 1. STYLES (Toolbar Slot, Sticky Dock, Archive Grid & Fetch Dropdown)
    // =========================================================================
    GM_addStyle(`
        /* Shared Catalog Header Slot (Desktop + Mobile — works standalone or alongside other scripts) */
        body.rcx-on-catalog .catalog-header a.buy-robux {
            display: none !important;
        }
        .rcx-catalog-slot {
            display: inline-flex !important;
            align-items: center !important;
            gap: 8px !important;
            flex-shrink: 0 !important;
        }
        .rcx-catalog-slot.rcx-slot-desktop {
            margin: 0 8px 0 12px !important;
        }
        .rcx-catalog-slot.rcx-slot-mobile {
            gap: 6px !important;
            margin: 0 0 0 auto !important;
        }
        body:not(.rcx-mobile-header) .rcx-slot-mobile {
            display: none !important;
        }
        body.rcx-mobile-header .rcx-slot-desktop {
            display: none !important;
        }
        .ruc-catalog-btn {
            order: 30 !important;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            height: 38px;
            padding: 0 11px;
            border-radius: 8px;
            border: 1px solid rgba(255, 255, 255, 0.16);
            background: #232527;
            color: #f2f3f5;
            font-size: 13px;
            font-weight: 600;
            line-height: 1;
            white-space: nowrap;
            cursor: pointer;
            box-sizing: border-box;
            flex-shrink: 0;
            transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
        }
        .ruc-catalog-btn:hover {
            background: #2f3237;
            border-color: rgba(255, 255, 255, 0.28);
        }
        .ruc-catalog-btn.is-active {
            background: #335fff;
            border-color: #335fff;
            color: #ffffff;
        }
        .ruc-catalog-btn.is-active:hover {
            background: #254ee0;
            border-color: #254ee0;
        }
        .ruc-catalog-btn svg {
            width: 15px;
            height: 15px;
            flex-shrink: 0;
        }
        .ruc-catalog-btn.ruc-mobile-btn {
            height: 32px;
            padding: 0 9px;
            font-size: 12px;
            gap: 5px;
        }
        .ruc-btn-count {
            font-size: 11px;
            opacity: 0.85;
            font-variant-numeric: tabular-nums;
        }
        .ruc-btn-count:empty {
            display: none;
        }
        body.light-theme .ruc-catalog-btn:not(.is-active) {
            background: #f2f4f5;
            border-color: rgba(0, 0, 0, 0.16);
            color: #111214;
        }
        body.light-theme .ruc-catalog-btn:not(.is-active):hover {
            background: #e5e7eb;
        }

        /* Hide native results & native sort/filter bar while Archive View is open */
        body.ruc-archive-open .catalog-heading-container,
        body.ruc-archive-open #react-items-container,
        body.ruc-archive-open #rcu-root,
        body.ruc-archive-open .catalog-results-container > ul.organic-items-wrapper:not(#${GRID_ID}),
        body.ruc-archive-open .results-container > ul.organic-items-wrapper:not(#${GRID_ID}) {
            display: none !important;
        }
        /* Roblox's own search, cart and title don't work with the archive. The archive toolbar has its own
           UGC Archive button, so the whole top bar goes away while that toolbar is on the page. */
        body.ruc-archive-open.ruc-toolbar-ready .catalog-header {
            display: none !important;
        }
        body.ruc-archive-open.ruc-toolbar-ready #${SHELL_ID} {
            margin-top: 8px;
        }
        /* Until the toolbar is there (or if Roblox redraws the page), keep just the UGC Archive button */
        body.ruc-archive-open .catalog-header .search-bars * {
            visibility: hidden !important;
        }
        body.ruc-archive-open .catalog-header .search-bars .ruc-catalog-btn,
        body.ruc-archive-open .catalog-header .search-bars .ruc-catalog-btn * {
            visibility: visible !important;
        }
        body.ruc-archive-open .catalog-header .mobile-search-container > *,
        body.ruc-archive-open.rcx-mobile-header .catalog-header .heading-container > :not(.rcx-catalog-slot),
        body.ruc-archive-open .rcx-slot-mobile > :not(.ruc-catalog-btn) {
            display: none !important;
        }
        /* The Hide Owned button (Owned Indicators script) is hidden here too, so it must not hide archive tiles */
        body.ruc-archive-open #${GRID_ID} > li.ruc-card-wrap.rwci-hidden-owned-tile {
            display: block !important;
        }
        body.ruc-archive-open .catalog-container,
        body.ruc-archive-open .catalog-content,
        body.ruc-archive-open .catalog-results-container,
        body.ruc-archive-open .results-container {
            overflow: visible !important;
        }

        #${SHELL_ID} {
            width: 100%;
            box-sizing: border-box;
            margin: 0 0 24px;
        }
        #${SHELL_ID}.ruc-hidden {
            display: none !important;
        }
        #ruc-bar-dock {
            position: sticky;
            top: var(--ruc-sticky-top, 104px);
            z-index: 900;
            margin: 0 0 12px;
        }
        #ruc-bar-dock::before {
            content: '';
            position: absolute;
            left: -2px;
            right: -2px;
            top: -36px;
            bottom: 50%;
            background: var(--ruc-page-bg, #121215);
            pointer-events: none;
            z-index: 0;
        }
        body.light-theme #ruc-bar-dock::before {
            background: var(--ruc-page-bg, #ffffff);
        }
        #${BAR_ID} {
            display: flex;
            flex-direction: column;
            gap: 8px;
            margin: 0;
            padding: 12px;
            border-radius: 10px;
            background: #18191c;
            border: 1px solid rgba(255, 255, 255, 0.12);
            box-shadow: 0 6px 18px rgba(0, 0, 0, 0.38);
            color: #f2f3f5;
            font-size: 12.5px;
            position: relative;
            z-index: 1;
        }
        body.light-theme #${BAR_ID} {
            background: #ffffff;
            border-color: rgba(0, 0, 0, 0.14);
            box-shadow: 0 6px 18px rgba(0, 0, 0, 0.12);
            color: #111214;
        }
        .ruc-row {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
        }
        .ruc-btn, .ruc-input, .ruc-select {
            height: 30px;
            border-radius: 6px;
            border: 1px solid rgba(255, 255, 255, 0.18);
            color: #f2f3f5;
            font-size: 12px;
            padding: 0 10px;
            box-sizing: border-box;
            transition: background-color 0.12s ease, border-color 0.12s ease;
        }
        .ruc-input {
            background-color: #111215;
            border-color: rgba(255, 255, 255, 0.13);
        }
        .ruc-field {
            position: relative;
            display: flex;
            flex: 1;
            min-width: 190px;
        }
        .ruc-field > .ruc-input {
            width: 100%;
            padding-right: 36px;
        }
        .ruc-whole-words {
            position: absolute;
            top: 50%;
            right: 5px;
            transform: translateY(-50%);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 24px;
            height: 22px;
            margin: 0;
            padding: 0;
            border: 0;
            border-radius: 5px;
            background: transparent;
            color: #9ca3af;
            cursor: pointer;
        }
        .ruc-whole-words[hidden] {
            display: none;
        }
        .ruc-whole-words svg {
            width: 17px;
            height: 17px;
        }
        .ruc-whole-words:hover {
            background: rgba(255, 255, 255, 0.1);
            color: #f2f4f7;
        }
        .ruc-whole-words[aria-checked="true"] {
            background: #335fff;
            color: #ffffff;
        }
        body.light-theme .ruc-whole-words:not([aria-checked="true"]) {
            color: #64748b;
        }
        body.light-theme .ruc-whole-words:not([aria-checked="true"]):hover {
            background: rgba(0, 0, 0, 0.08);
            color: #111214;
        }
        .ruc-input:focus {
            outline: none;
            border-color: #335fff;
        }
        body.light-theme .ruc-input {
            background-color: #ffffff;
            border-color: rgba(0, 0, 0, 0.22);
            color: #111214;
        }
        .ruc-select {
            cursor: pointer;
            appearance: none;
            -webkit-appearance: none;
            -moz-appearance: none;
            padding: 0 28px 0 10px;
            background-color: #23262c;
            background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath fill='%23d1d5db' d='M0 0h10L5 6z'/%3E%3C/svg%3E");
            background-repeat: no-repeat;
            background-position: right 9px center;
            background-size: 10px 6px;
        }
        .ruc-select:hover:not(:disabled) {
            background-color: #2e323a;
            border-color: rgba(255, 255, 255, 0.3);
        }
        .ruc-select:disabled {
            opacity: 0.45;
            cursor: not-allowed;
        }
        .ruc-select option {
            background-color: #1e2024;
            color: #f2f3f5;
        }
        body.light-theme .ruc-select {
            background-color: #f3f4f6;
            border-color: rgba(0, 0, 0, 0.2);
            color: #111214;
            background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath fill='%23374151' d='M0 0h10L5 6z'/%3E%3C/svg%3E");
        }
        body.light-theme .ruc-select:hover:not(:disabled) {
            background-color: #e5e7eb;
            border-color: rgba(0, 0, 0, 0.32);
        }
        body.light-theme .ruc-select option {
            background-color: #ffffff;
            color: #111214;
        }
        .ruc-btn {
            cursor: pointer;
            font-weight: 600;
            background-color: #2d313a;
            border-color: rgba(255, 255, 255, 0.24);
            box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            white-space: nowrap;
        }
        .ruc-btn:hover:not(:disabled) {
            background-color: #3a3f4b;
            border-color: rgba(255, 255, 255, 0.36);
        }
        body.light-theme .ruc-btn:not(.ruc-btn-primary):not(.ruc-btn-ok):not(.ruc-btn-warn):not(.ruc-btn-danger):not(.ruc-btn-danger-solid) {
            background-color: #e5e7eb;
            border-color: rgba(0, 0, 0, 0.22);
            box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.7);
            color: #111214;
        }
        body.light-theme .ruc-btn:not(.ruc-btn-primary):not(.ruc-btn-ok):not(.ruc-btn-warn):not(.ruc-btn-danger):not(.ruc-btn-danger-solid):hover:not(:disabled) {
            background-color: #d1d5db;
            border-color: rgba(0, 0, 0, 0.34);
        }
        .ruc-btn:disabled { opacity: 0.45; cursor: not-allowed; }
        .ruc-btn-primary { background-color: #335fff; border-color: #335fff; color: #fff; }
        .ruc-btn-primary:hover:not(:disabled) { background-color: #254ee0; border-color: #254ee0; }
        .ruc-btn-ok { background-color: #23a55a; border-color: #23a55a; color: #fff; }
        .ruc-btn-ok:hover:not(:disabled) { background-color: #1e8e4d; border-color: #1e8e4d; }
        .ruc-btn-warn { background-color: #d97706; border-color: #d97706; color: #fff; }
        .ruc-btn-warn:hover:not(:disabled) { background-color: #b45309; border-color: #b45309; }
        .ruc-btn-danger { background-color: rgba(248, 113, 113, 0.1); color: #f87171; border-color: rgba(248, 113, 113, 0.48); box-shadow: none; }
        .ruc-btn-danger:hover:not(:disabled) { background-color: rgba(248, 113, 113, 0.2); border-color: rgba(248, 113, 113, 0.7); }
        .ruc-btn-danger-solid { background-color: #da373c; border-color: #da373c; color: #fff; }
        .ruc-btn-danger-solid:hover:not(:disabled) { background-color: #b91c1c; border-color: #b91c1c; }
        .ruc-caret { flex-shrink: 0; opacity: 0.9; }
        .ruc-row-end {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            margin-left: auto;
        }
        .ruc-close-btn svg {
            width: 14px;
            height: 14px;
            flex-shrink: 0;
        }

        .ruc-fetch-join {
            display: inline-flex;
            align-items: center;
        }
        .ruc-fetch-join .ruc-select {
            border-top-right-radius: 0;
            border-bottom-right-radius: 0;
        }
        .ruc-fetch-join .ruc-btn {
            border-top-left-radius: 0;
            border-bottom-left-radius: 0;
            border-left: 0;
        }
        .ruc-dot-green {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: #4ade80;
            display: inline-block;
            flex-shrink: 0;
        }
        .ruc-dot-pulse {
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: #ffffff;
            display: inline-block;
            animation: rucPulse 1.2s infinite ease-in-out;
        }
        @keyframes rucPulse {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.35; transform: scale(0.8); }
        }
        .ruc-drop {
            outline: 2px dashed #335fff !important;
            outline-offset: 2px;
        }
        .ruc-empty-drop {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 8px;
            padding: 28px 16px;
            border-radius: 10px;
            border: 2px dashed rgba(255, 255, 255, 0.16);
            background: rgba(255, 255, 255, 0.02);
            color: #9ca3af;
            text-align: center;
        }
        body.light-theme .ruc-empty-drop {
            border-color: rgba(0, 0, 0, 0.18);
            background: rgba(0, 0, 0, 0.02);
            color: #4b5563;
        }
        .ruc-menu-wrap {
            position: relative;
            display: inline-flex;
        }
        .ruc-dropdown {
            position: absolute;
            top: calc(100% + 6px);
            left: 0;
            box-sizing: border-box;
            width: min(465px, calc(100vw - 32px));
            max-height: min(78vh, calc(100vh - 160px));
            overflow-y: auto;
            padding: 12px;
            border-radius: 10px;
            background: #1e2024;
            border: 1px solid rgba(255, 255, 255, 0.2);
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65);
            color: #f2f3f5;
            z-index: 9999;
            display: flex;
            flex-direction: column;
            gap: 9px;
        }
        body.light-theme .ruc-dropdown {
            background: #ffffff;
            border-color: rgba(0, 0, 0, 0.18);
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
            color: #111214;
        }
        .ruc-group {
            padding: 8px 10px;
            border-radius: 8px;
            background: rgba(0, 0, 0, 0.25);
            border: 1px solid rgba(255, 255, 255, 0.08);
            display: flex;
            flex-direction: column;
            gap: 5px;
        }
        body.light-theme .ruc-group {
            background: #f8fafc;
            border-color: rgba(0, 0, 0, 0.1);
        }
        .ruc-group.is-autoskipped {
            opacity: 0.68;
            border-color: rgba(251, 191, 36, 0.35);
        }
        .ruc-group-title {
            font-weight: 700;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        .ruc-cost {
            font-size: 11px;
            color: #9ca3af;
            font-weight: 500;
        }
        body.light-theme .ruc-cost { color: #64748b; }
        .ruc-group-head {
            display: flex;
            flex-direction: column;
            gap: 2px;
            font-weight: 600;
        }
        .ruc-sub-hdr {
            font-size: 10.5px;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            color: #9ca3af;
            margin-top: 4px;
            padding-top: 5px;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
        }
        body.light-theme .ruc-sub-hdr {
            color: #64748b;
            border-top-color: rgba(0, 0, 0, 0.08);
        }
        .ruc-sub-list {
            display: flex;
            flex-direction: column;
            gap: 4px;
            padding-left: 6px;
        }
        .ruc-extra-api {
            margin-top: 3px;
            padding-top: 6px;
            border-top: 1px dashed rgba(255, 255, 255, 0.12);
        }
        body.light-theme .ruc-extra-api {
            border-top-color: rgba(0, 0, 0, 0.14);
        }
        .ruc-note {
            font-size: 11px;
            line-height: 1.4;
            color: #9ca3af;
        }
        body.light-theme .ruc-note { color: #4b5563; }
        .ruc-note.is-warn {
            color: #fde68a;
            background: rgba(251, 191, 36, 0.12);
            border: 1px solid rgba(251, 191, 36, 0.35);
            border-radius: 6px;
            padding: 6px 8px;
        }
        body.light-theme .ruc-note.is-warn {
            color: #92400e;
            background: #fef3c7;
            border-color: #f59e0b;
        }
        .ruc-est-box {
            padding: 7px 9px;
            border-radius: 7px;
            background: rgba(51, 95, 255, 0.12);
            border: 1px solid rgba(51, 95, 255, 0.35);
            font-size: 11.5px;
            line-height: 1.4;
            font-variant-numeric: tabular-nums;
        }
        .ruc-check {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-size: 11.5px;
            cursor: pointer;
            user-select: none;
        }
        .ruc-switch-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            font-size: 12px;
            font-weight: 600;
            cursor: pointer;
            user-select: none;
        }
        .ruc-switch {
            appearance: none;
            -webkit-appearance: none;
            position: relative;
            width: 36px;
            height: 19px;
            margin: 0;
            border-radius: 999px;
            background: #4e5058;
            border: 1px solid rgba(255, 255, 255, 0.16);
            cursor: pointer;
            flex-shrink: 0;
            transition: background 0.16s ease, border-color 0.16s ease;
        }
        .ruc-switch::after {
            content: '';
            position: absolute;
            top: 2px;
            left: 2px;
            width: 13px;
            height: 13px;
            border-radius: 50%;
            background: #ffffff;
            transition: transform 0.16s ease;
        }
        .ruc-switch:checked {
            background: #23a55a;
            border-color: #23a55a;
        }
        .ruc-switch:checked::after {
            transform: translateX(17px);
        }
        .ruc-cache-actions {
            display: flex;
            align-items: center;
            gap: 6px;
            margin-top: 2px;
        }
        .ruc-cache-actions .ruc-btn { flex: 1; }
        .ruc-confirm-box {
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 6px 8px;
            border-radius: 6px;
            background: rgba(218, 55, 60, 0.15);
            border: 1px solid rgba(218, 55, 60, 0.45);
            font-size: 11.5px;
        }
        .ruc-confirm-box span { flex: 1; }
        .ruc-chips {
            display: flex;
            flex-wrap: wrap;
            gap: 5px;
            max-height: 82px;
            overflow-y: auto;
        }
        .ruc-chip {
            padding: 3px 8px;
            border-radius: 999px;
            font-size: 11px;
            border: 1px solid rgba(255, 255, 255, 0.16);
            background: #232529;
            color: #d1d5db;
            cursor: pointer;
        }
        body.light-theme .ruc-chip:not(.is-active) {
            background: #f3f4f6;
            border-color: rgba(0, 0, 0, 0.15);
            color: #374151;
        }
        .ruc-chip.is-active {
            background: #23a55a;
            border-color: #23a55a;
            color: #fff;
            font-weight: 600;
        }
        .ruc-prog-wrap {
            display: flex;
            flex-direction: column;
            gap: 4px;
            padding: 6px 9px;
            border-radius: 7px;
            background: rgba(0, 0, 0, 0.25);
            border: 1px solid rgba(255, 255, 255, 0.08);
        }
        body.light-theme .ruc-prog-wrap {
            background: #f1f5f9;
            border-color: rgba(0, 0, 0, 0.1);
        }
        .ruc-prog-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            font-size: 11.5px;
            font-variant-numeric: tabular-nums;
        }
        .ruc-prog-track {
            width: 100%;
            height: 6px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.1);
            overflow: hidden;
        }
        body.light-theme .ruc-prog-track {
            background: rgba(0, 0, 0, 0.12);
        }
        .ruc-prog-fill {
            height: 100%;
            width: 0%;
            border-radius: 999px;
            background: linear-gradient(90deg, #335fff, #4ade80);
            transition: width 0.2s ease;
        }
        .ruc-prog-fill.is-paused {
            background: linear-gradient(90deg, #d97706, #fbbf24);
        }
        .ruc-status {
            font-size: 11.5px;
            color: #9ca3af;
            font-variant-numeric: tabular-nums;
        }
        body.light-theme .ruc-status { color: #4b5563; }
        .ruc-status.is-ok { color: #4ade80; }
        body.light-theme .ruc-status.is-ok { color: #15803d; }
        .ruc-status.is-warn { color: #fbbf24; }
        body.light-theme .ruc-status.is-warn { color: #b45309; }
        .ruc-status.is-error { color: #f87171; }
        body.light-theme .ruc-status.is-error { color: #b91c1c; }
        .ruc-hidden { display: none !important; }

        /* Grid & cards: NO !important on display so Creator Blocker & Hide Owned can hide tiles */
        ul#${GRID_ID} {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
            gap: 14px;
            list-style: none;
            padding: 0;
            margin: 12px 0 24px;
        }
        ul#${GRID_ID} > li.ruc-card-wrap {
            display: block;
            margin: 0;
            padding: 0;
            min-width: 0;
            content-visibility: auto;
            contain-intrinsic-size: 270px;
        }
        .ruc-card.item-card-container {
            position: relative;
            display: flex;
            flex-direction: column;
            gap: 6px;
            padding: 8px;
            border-radius: 10px;
            background: #1e2024;
            border: 1px solid rgba(255, 255, 255, 0.09);
            box-sizing: border-box;
            height: 100%;
            transition: border-color 0.14s ease;
        }
        .ruc-card.item-card-container:hover {
            border-color: rgba(255, 255, 255, 0.24);
        }
        body.light-theme .ruc-card.item-card-container {
            background: #ffffff;
            border-color: rgba(0, 0, 0, 0.12);
        }
        body.light-theme .ruc-card.item-card-container:hover {
            border-color: rgba(0, 0, 0, 0.28);
        }
        .ruc-card-bg-link {
            position: absolute;
            inset: 0;
            z-index: 1;
            border-radius: inherit;
            text-decoration: none;
        }
        .ruc-card-body-link {
            position: relative;
            z-index: 2;
            display: flex;
            flex-direction: column;
            gap: 6px;
            flex: 1;
            text-decoration: none;
            color: inherit;
            cursor: pointer;
        }
        .ruc-thumb-wrap.item-card-thumb-container {
            position: relative;
            width: 100%;
            aspect-ratio: 1 / 1;
            border-radius: 8px;
            overflow: hidden;
            background: #121316;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .ruc-thumb-link {
            position: relative;
            z-index: 2;
            display: flex;
            align-items: center;
            justify-content: center;
            width: 100%;
            height: 100%;
            text-decoration: none;
            color: inherit;
            cursor: pointer;
        }
        .ruc-thumb-link:focus-visible {
            outline: 2px solid #335fff;
            outline-offset: -2px;
            border-radius: 8px;
        }
        .ruc-thumb-wrap img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .ruc-thumb-placeholder {
            font-size: 11px;
            color: #6b7280;
            text-align: center;
            padding: 8px;
        }
        .ruc-select-box {
            position: absolute;
            top: 6px;
            left: 6px;
            z-index: 4;
            width: 16px;
            height: 16px;
            cursor: pointer;
            accent-color: #335fff;
        }
        .ruc-title.item-card-name {
            position: relative;
            z-index: 2;
            font-size: 12.5px;
            font-weight: 600;
            color: #f3f4f6;
            text-decoration: none;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            display: block;
        }
        .ruc-title.item-card-name:hover {
            text-decoration: underline;
        }
        body.light-theme .ruc-title.item-card-name { color: #111214; }
        .ruc-creator-line.item-card-secondary-info {
            position: relative;
            z-index: 2;
            pointer-events: none;
            font-size: 11px;
            color: #9ca3af;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .ruc-creator.creator-name {
            position: relative;
            z-index: 3;
            pointer-events: auto;
            color: #cbd5e1;
            text-decoration: none;
            font-size: 11px;
        }
        .ruc-creator.creator-name:hover {
            text-decoration: underline;
        }
        body.light-theme .ruc-creator.creator-name { color: #374151; }
        .ruc-meta.item-card-price {
            font-size: 11.5px;
            color: #9ca3af;
            display: flex;
            justify-content: space-between;
            gap: 6px;
        }
        .ruc-price-offsale {
            color: #fbbf24;
            font-weight: 600;
        }
        .ruc-price-unavail {
            color: #f87171;
            font-weight: 600;
        }
        body.light-theme .ruc-price-offsale { color: #b45309; }
        body.light-theme .ruc-price-unavail { color: #b91c1c; }
        .ruc-date {
            font-size: 11px;
            color: #9ca3af;
        }
        .ruc-badges {
            display: flex;
            flex-wrap: wrap;
            gap: 4px;
        }
        .ruc-pill {
            font-size: 10px;
            padding: 1px 6px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.08);
            color: #e5e7eb;
            border: 1px solid rgba(255, 255, 255, 0.14);
        }
        body.light-theme .ruc-pill:not(.ruc-pill-hit):not(.ruc-pill-warn):not(.ruc-pill-texalpha) {
            background: #f1f5f9;
            color: #334155;
            border-color: rgba(0, 0, 0, 0.14);
        }
        .ruc-pill-hit {
            background: rgba(74, 222, 128, 0.18);
            border-color: rgba(74, 222, 128, 0.5);
            color: #4ade80;
            font-weight: 700;
        }
        .ruc-pill-warn {
            background: rgba(251, 191, 36, 0.16);
            border-color: rgba(251, 191, 36, 0.45);
            color: #fbbf24;
        }
        .ruc-pill-texalpha {
            background: rgba(56, 189, 248, 0.14);
            border-color: rgba(56, 189, 248, 0.42);
            color: #7dd3fc;
        }
        body.light-theme .ruc-pill-texalpha {
            background: #e0f2fe;
            border-color: #38bdf8;
            color: #0369a1;
        }
        .ruc-desc {
            font-size: 10.5px;
            color: #9ca3af;
            line-height: 1.3;
            max-height: 2.6em;
            overflow: hidden;
        }
        .ruc-sentinel {
            padding: 14px;
            text-align: center;
            color: #9ca3af;
            font-size: 12px;
        }
        .ruc-bm-count {
            font-size: 11px;
            opacity: 0.85;
            font-variant-numeric: tabular-nums;
        }
        .ruc-bm-count:empty {
            display: none;
        }
        .ruc-bm-save-row {
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .ruc-bm-list {
            display: flex;
            flex-direction: column;
            gap: 7px;
            max-height: 320px;
            overflow-y: auto;
        }
        .ruc-bm-item {
            display: flex;
            flex-direction: column;
            gap: 5px;
            padding: 8px 10px;
            border-radius: 8px;
            background: rgba(0, 0, 0, 0.25);
            border: 1px solid rgba(255, 255, 255, 0.09);
        }
        body.light-theme .ruc-bm-item {
            background: #f8fafc;
            border-color: rgba(0, 0, 0, 0.11);
        }
        .ruc-bm-item-head {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 8px;
        }
        .ruc-bm-item-name {
            font-weight: 700;
            font-size: 12.5px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .ruc-bm-item-time {
            font-size: 10.5px;
            color: #9ca3af;
            white-space: nowrap;
            flex-shrink: 0;
        }
        body.light-theme .ruc-bm-item-time { color: #64748b; }
        .ruc-bm-item-tile {
            font-size: 11px;
            color: #cbd5e1;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            font-variant-numeric: tabular-nums;
        }
        body.light-theme .ruc-bm-item-tile { color: #334155; }
        .ruc-bm-pills {
            display: flex;
            flex-wrap: wrap;
            gap: 4px;
        }
        .ruc-bm-actions {
            display: flex;
            align-items: center;
            gap: 6px;
            margin-top: 2px;
        }
        .ruc-bm-actions .ruc-btn {
            height: 26px;
            font-size: 11.5px;
            padding: 0 9px;
        }
        .ruc-bm-tools {
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .ruc-bm-tools .ruc-group-title { margin-right: auto; }
        .ruc-bm-tools .ruc-btn {
            height: 26px;
            font-size: 11.5px;
            padding: 0 9px;
        }
        .ruc-bm-empty {
            text-align: center;
            padding: 12px 8px;
            font-size: 11.5px;
            color: #9ca3af;
        }
        /* Only show tile selection checkboxes when Fetch target is Selected (and never during bookmark picking) */
        ul#${GRID_ID}:not(.ruc-select-mode) .ruc-select-box,
        ul#${GRID_ID}.ruc-bm-pick-mode .ruc-select-box {
            display: none !important;
        }

        /* Bookmark Pick Mode: lock out links & draw high-contrast pulsing highlight above Duplicate Creator Highlighter */
        .ruc-pick-banner {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 7px 10px;
            border-radius: 7px;
            background: rgba(51, 95, 255, 0.18);
            border: 1px solid rgba(96, 165, 250, 0.65);
            color: #e0edff;
            font-size: 12px;
        }
        body.light-theme .ruc-pick-banner {
            background: #eff6ff;
            border-color: #3b82f6;
            color: #1e3a8a;
        }
        ul#${GRID_ID}.ruc-bm-pick-mode a {
            pointer-events: none !important;
        }
        ul#${GRID_ID}.ruc-bm-pick-mode > li.ruc-card-wrap {
            position: relative;
            cursor: pointer;
            transition: opacity 0.14s ease, transform 0.14s ease;
        }
        ul#${GRID_ID}.ruc-bm-pick-mode:hover > li.ruc-card-wrap:not(:hover) {
            opacity: 0.74;
        }
        ul#${GRID_ID}.ruc-bm-pick-mode > li.ruc-card-wrap:hover {
            z-index: 10;
            transform: translateY(-2px);
            content-visibility: visible; /* keeps the glow from being cut off */
        }
        ul#${GRID_ID}.ruc-bm-pick-mode > li.ruc-card-wrap:hover .ruc-card::after {
            content: '';
            position: absolute;
            inset: -2px;
            border-radius: 11px;
            pointer-events: none;
            z-index: 25;
            border: 2.5px solid #ffffff;
            background: rgba(51, 95, 255, 0.16);
            box-shadow: 0 0 0 3px #335fff, 0 0 22px rgba(51, 95, 255, 0.9);
            animation: rucBmPickPulse 1.15s ease-in-out infinite;
        }
        @keyframes rucBmPickPulse {
            0%, 100% {
                opacity: 1;
                box-shadow: 0 0 0 3px #335fff, 0 0 22px rgba(51, 95, 255, 0.9);
            }
            50% {
                opacity: 0.42;
                box-shadow: 0 0 0 2px #60a5fa, 0 0 8px rgba(51, 95, 255, 0.35);
            }
        }
        /* Off-screen skipping clips anything outside the tile, which would cut off the glow */
        ul#${GRID_ID} > li.ruc-card-wrap.ruc-bm-flash {
            position: relative;
            z-index: 5;
            content-visibility: visible;
        }
        .ruc-card-wrap.ruc-bm-flash .ruc-card::after {
            content: '';
            position: absolute;
            inset: -2px;
            border-radius: 11px;
            pointer-events: none;
            z-index: 25;
            border: 2.5px solid #ffffff;
            box-shadow: 0 0 0 4px #335fff, 0 0 26px 6px rgba(51, 95, 255, 0.85);
            animation: rucBmFlash 3.2s ease-in-out forwards;
        }
        @keyframes rucBmFlash {
            0%, 40%, 80% { opacity: 1; }
            20%, 60% { opacity: 0.35; }
            100% { opacity: 0; }
        }

        /* Saved Browser Library (Empty-State Panel & Toolbar Dropdown) */
        .ruc-lib-count {
            font-size: 11px;
            opacity: 0.85;
            font-variant-numeric: tabular-nums;
        }
        .ruc-lib-count:empty {
            display: none;
        }
        .ruc-empty-actions {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: center;
            gap: 12px;
            margin-top: 2px;
        }
        .ruc-lib-panel {
            margin-top: 12px;
            padding: 12px;
            border-radius: 10px;
            background: #18191c;
            border: 1px solid rgba(255, 255, 255, 0.12);
            color: #f2f3f5;
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        body.light-theme .ruc-lib-panel {
            background: #ffffff;
            border-color: rgba(0, 0, 0, 0.14);
            color: #111214;
        }
        .ruc-lib-dropdown {
            width: min(520px, calc(100vw - 32px));
        }
        .ruc-lib-head {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        .ruc-lib-head-title {
            font-weight: 700;
            font-size: 13px;
        }
        .ruc-lib-head-actions {
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .ruc-lib-sec-title {
            font-size: 10.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: #9ca3af;
            margin-bottom: 4px;
        }
        body.light-theme .ruc-lib-sec-title { color: #64748b; }
        .ruc-lib-list {
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .ruc-lib-row {
            display: flex;
            flex-direction: column;
            gap: 5px;
            padding: 8px 10px;
            border-radius: 8px;
            background: rgba(0, 0, 0, 0.25);
            border: 1px solid rgba(255, 255, 255, 0.08);
        }
        body.light-theme .ruc-lib-row {
            background: #f8fafc;
            border-color: rgba(0, 0, 0, 0.1);
        }
        .ruc-lib-row.is-loaded {
            border-color: rgba(74, 222, 128, 0.35);
        }
        .ruc-lib-row-main {
            display: flex;
            align-items: center;
            gap: 8px;
            min-width: 0;
        }
        .ruc-lib-cb {
            width: 15px;
            height: 15px;
            cursor: pointer;
            accent-color: #335fff;
            flex-shrink: 0;
        }
        .ruc-lib-cb:disabled {
            opacity: 0.4;
            cursor: default;
        }
        .ruc-lib-info {
            display: flex;
            flex-direction: column;
            gap: 2px;
            min-width: 0;
            flex: 1;
        }
        .ruc-lib-name-line {
            display: flex;
            align-items: center;
            gap: 6px;
            min-width: 0;
        }
        .ruc-lib-name {
            font-weight: 600;
            font-size: 12px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .ruc-lib-meta {
            font-size: 11px;
            color: #9ca3af;
            font-variant-numeric: tabular-nums;
        }
        body.light-theme .ruc-lib-meta { color: #64748b; }
        .ruc-lib-status {
            font-size: 10px;
            font-weight: 700;
            padding: 1px 6px;
            border-radius: 999px;
            flex-shrink: 0;
            border: 1px solid rgba(255, 255, 255, 0.16);
            color: #9ca3af;
            background: rgba(255, 255, 255, 0.05);
        }
        .ruc-lib-status.is-loaded {
            color: #4ade80;
            border-color: rgba(74, 222, 128, 0.5);
            background: rgba(74, 222, 128, 0.15);
        }
        body.light-theme .ruc-lib-status:not(.is-loaded) {
            color: #64748b;
            border-color: rgba(0, 0, 0, 0.15);
            background: #e2e8f0;
        }
        body.light-theme .ruc-lib-status.is-loaded {
            color: #15803d;
            border-color: rgba(21, 128, 61, 0.45);
            background: #dcfce7;
        }
        .ruc-lib-row-btns {
            display: flex;
            align-items: center;
            gap: 5px;
            flex-shrink: 0;
        }
        .ruc-lib-row-btns .ruc-btn {
            height: 25px;
            font-size: 11px;
            padding: 0 8px;
        }
        .ruc-lib-auto-btn.is-on {
            background-color: rgba(35, 165, 90, 0.2);
            border-color: rgba(74, 222, 128, 0.55);
            color: #4ade80;
        }
        body.light-theme .ruc-lib-auto-btn.is-on {
            background-color: #dcfce7;
            border-color: #22c55e;
            color: #15803d;
        }
    `);

    // =========================================================================
    // 2. INDEXEDDB PERSISTENT FETCH CACHE (LIGHTWEIGHT URLS & SUMMARIES)
    // =========================================================================
    function openCacheDb() {
        if (idbPromise) return idbPromise;
        idbPromise = new Promise((resolve, reject) => {
            if (typeof indexedDB === 'undefined') {
                reject(new Error('IndexedDB unavailable'));
                return;
            }
            const req = indexedDB.open(IDB_NAME, IDB_VERSION);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(IDB_STORE)) {
                    db.createObjectStore(IDB_STORE, { keyPath: 'key' });
                }
                if (!db.objectStoreNames.contains(IDB_LIB_META_STORE)) {
                    db.createObjectStore(IDB_LIB_META_STORE, { keyPath: 'id' });
                }
                if (!db.objectStoreNames.contains(IDB_LIB_DATA_STORE)) {
                    db.createObjectStore(IDB_LIB_DATA_STORE, { keyPath: 'id' });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
        });
        return idbPromise;
    }

    function buildCombinedRecord(key) {
        const thumb = state.thumbCache.get(key);
        const details = state.detailsCache.get(key);
        const asset = state.assetCache.get(key);
        if (!thumb && !details && !asset) return null;
        const rec = { key };
        if (thumb) rec.thumb = thumb;
        if (details) rec.details = details;
        if (asset) rec.asset = asset;
        return rec;
    }

    async function idbPutKeys(keys) {
        if (!state.saveLocal || !keys.length) return;
        const records = [];
        for (const key of keys) {
            const rec = buildCombinedRecord(key);
            if (rec) records.push(rec);
        }
        if (!records.length) return;
        try {
            const db = await openCacheDb();
            await new Promise((resolve, reject) => {
                const tx = db.transaction(IDB_STORE, 'readwrite');
                const store = tx.objectStore(IDB_STORE);
                for (const rec of records) store.put(rec);
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error);
            });
        } catch {}
    }

    function shouldApplyFetchedEntry(existing, incoming, preferIncomingOnTie = false) {
        if (!existing) return true;
        const incTs = Number(incoming?.fetchedAt) || 0;
        const exTs = Number(existing?.fetchedAt) || 0;
        return preferIncomingOnTie ? incTs >= exTs : incTs > exTs;
    }

    async function idbPersistAllCurrent() {
        if (!state.saveLocal || state.liveFetchedKeys.size === 0) return;
        const list = Array.from(state.liveFetchedKeys);
        const BATCH = 1500;
        for (let i = 0; i < list.length; i += BATCH) {
            await idbPutKeys(list.slice(i, i + BATCH));
        }
    }

    async function idbLoadAll() {
        if (!state.saveLocal || idbHydrated) return 0;
        try {
            const db = await openCacheDb();
            const rows = await new Promise((resolve, reject) => {
                const tx = db.transaction(IDB_STORE, 'readonly');
                const store = tx.objectStore(IDB_STORE);
                const req = store.getAll();
                req.onsuccess = () => resolve(req.result || []);
                req.onerror = () => reject(req.error);
            });
            let loaded = 0;
            for (const row of rows) {
                if (!row || !row.key) continue;
                if (row.thumb && (!row.thumb.url || isTrustedImage(row.thumb.url)) && shouldApplyFetchedEntry(state.thumbCache.get(row.key), row.thumb, true)) {
                    state.thumbCache.set(row.key, row.thumb);
                }
                if (row.details && shouldApplyFetchedEntry(state.detailsCache.get(row.key), row.details, true)) {
                    state.detailsCache.set(row.key, row.details);
                    hydrateItemFromDetails(state.byKey.get(row.key), row.details);
                }
                if (row.asset && shouldApplyFetchedEntry(state.assetCache.get(row.key), row.asset, true)) {
                    state.assetCache.set(row.key, row.asset);
                }
                state.liveFetchedKeys.add(row.key);
                loaded++;
            }
            idbHydrated = true;
            return loaded;
        } catch {
            return 0;
        }
    }

    async function idbClearAll() {
        try {
            const db = await openCacheDb();
            await new Promise((resolve, reject) => {
                const tx = db.transaction(IDB_STORE, 'readwrite');
                tx.objectStore(IDB_STORE).clear();
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error);
            });
        } catch {}
    }

    function getTotalCachedKeyCount() {
        const keys = new Set([
            ...state.thumbCache.keys(),
            ...state.detailsCache.keys(),
            ...state.assetCache.keys(),
        ]);
        return keys.size;
    }

    function makeLibraryId(kind, fileName) {
        return `${kind}:${String(fileName || 'untitled').trim()}`;
    }

    function formatBytes(bytes) {
        const n = Number(bytes) || 0;
        if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
        if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
        return `${n} B`;
    }

    async function idbLoadLibraryMeta(force = false) {
        if (state.libraryMetaLoaded && !force) return state.libraryFiles;
        try {
            const db = await openCacheDb();
            const rows = await new Promise((resolve, reject) => {
                const tx = db.transaction(IDB_LIB_META_STORE, 'readonly');
                const req = tx.objectStore(IDB_LIB_META_STORE).getAll();
                req.onsuccess = () => resolve(req.result || []);
                req.onerror = () => reject(req.error);
            });
            rows.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
            state.libraryFiles = rows;
            state.libraryMetaLoaded = true;
            syncLibraryButton();
            return rows;
        } catch {
            return state.libraryFiles;
        }
    }

    async function idbSaveLibraryFile({ kind, name, count, sizeBytes, data }) {
        const id = makeLibraryId(kind, name);
        const prev = state.libraryFiles.find((f) => f.id === id);
        const keepCustomName = Boolean(prev?.customName && prev?.name);
        const meta = {
            id,
            kind,
            name: keepCustomName ? prev.name : name,
            fileName: name,
            customName: keepCustomName,
            count,
            sizeBytes: Number(sizeBytes) || 0,
            savedAt: Date.now(),
            autoLoad: prev ? Boolean(prev.autoLoad) : false,
        };
        const db = await openCacheDb();
        await new Promise((resolve, reject) => {
            const tx = db.transaction([IDB_LIB_META_STORE, IDB_LIB_DATA_STORE], 'readwrite');
            tx.objectStore(IDB_LIB_META_STORE).put(meta);
            tx.objectStore(IDB_LIB_DATA_STORE).put({ id, data });
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
        });
        const idx = state.libraryFiles.findIndex((f) => f.id === id);
        if (idx !== -1) state.libraryFiles.splice(idx, 1);
        state.libraryFiles.unshift(meta);
        state.libraryMetaLoaded = true;
        syncLibraryButton();
        return meta;
    }

    async function idbGetLibraryPayload(id) {
        const db = await openCacheDb();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(IDB_LIB_DATA_STORE, 'readonly');
            const req = tx.objectStore(IDB_LIB_DATA_STORE).get(id);
            req.onsuccess = () => resolve(req.result ? req.result.data : null);
            req.onerror = () => reject(req.error);
        });
    }

    async function idbSetLibraryAutoLoad(id, autoLoad) {
        const meta = state.libraryFiles.find((f) => f.id === id);
        if (!meta) return;
        meta.autoLoad = Boolean(autoLoad);
        try {
            const db = await openCacheDb();
            await new Promise((resolve, reject) => {
                const tx = db.transaction(IDB_LIB_META_STORE, 'readwrite');
                tx.objectStore(IDB_LIB_META_STORE).put(meta);
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error);
            });
        } catch {}
        syncLibraryButton();
    }

    async function idbRenameLibraryFile(id, newName) {
        const meta = state.libraryFiles.find((f) => f.id === id);
        const cleaned = String(newName || '').trim();
        if (!meta || !cleaned) return false;
        meta.name = cleaned;
        meta.customName = cleaned !== (meta.fileName || cleaned);
        try {
            const db = await openCacheDb();
            await new Promise((resolve, reject) => {
                const tx = db.transaction(IDB_LIB_META_STORE, 'readwrite');
                tx.objectStore(IDB_LIB_META_STORE).put(meta);
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error);
            });
            return true;
        } catch {
            return false;
        }
    }

    async function idbDeleteLibraryFile(id) {
        const db = await openCacheDb();
        await new Promise((resolve, reject) => {
            const tx = db.transaction([IDB_LIB_META_STORE, IDB_LIB_DATA_STORE], 'readwrite');
            tx.objectStore(IDB_LIB_META_STORE).delete(id);
            tx.objectStore(IDB_LIB_DATA_STORE).delete(id);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
        state.libraryFiles = state.libraryFiles.filter((f) => f.id !== id);
        state.librarySelectedIds.delete(id);
        state.loadedLibraryIds.delete(id);
        syncLibraryButton();
    }

    // =========================================================================
    // 3. NETWORK, BACKOFF & BINARY/XML .RBXM PARSER
    // =========================================================================
    function sleep(ms) {
        return new Promise((r) => setTimeout(r, ms));
    }

    function randInt(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    // Archive files can come from anyone, so links may only open Roblox or Rolimon's,
    // and pictures may only load from Roblox's image servers.
    const TRUSTED_LINK_RE = /^https:\/\/(?:[a-z0-9-]+\.)*(?:roblox|rolimons)\.com(?:[/?#]|$)/i;
    const TRUSTED_IMAGE_RE = /^https:\/\/(?:[a-z0-9-]+\.)*rbxcdn\.com\//i;

    function isTrustedLink(url) {
        return typeof url === 'string' && TRUSTED_LINK_RE.test(url);
    }

    function isTrustedImage(url) {
        return typeof url === 'string' && TRUSTED_IMAGE_RE.test(url);
    }

    function escapeHtml(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function extractHeader(rawHeaders, name) {
        const rx = new RegExp(`^${name}:\\s*(.+)$`, 'im');
        const m = String(rawHeaders || '').match(rx);
        return m ? m[1].trim() : '';
    }

    function gmRequest({ method = 'GET', url, headers = {}, data = null, responseType = 'text', retryCsrf = true }) {
        return new Promise((resolve, reject) => {
            const reqHeaders = { ...headers };
            if (method !== 'GET' && csrfToken && !reqHeaders['X-CSRF-TOKEN']) {
                reqHeaders['X-CSRF-TOKEN'] = csrfToken;
            }
            GM_xmlhttpRequest({
                method,
                url,
                headers: reqHeaders,
                data,
                responseType,
                onload: (res) => {
                    const freshCsrf = extractHeader(res.responseHeaders, 'x-csrf-token');
                    if (res.status === 403 && retryCsrf && freshCsrf) {
                        csrfToken = freshCsrf;
                        gmRequest({
                            method,
                            url,
                            headers: { ...headers, 'X-CSRF-TOKEN': freshCsrf },
                            data,
                            responseType,
                            retryCsrf: false,
                        }).then(resolve, reject);
                        return;
                    }
                    if (res.status >= 200 && res.status < 300) {
                        resolve(res);
                    } else {
                        const err = new Error(`HTTP ${res.status} for ${url}`);
                        err.status = res.status;
                        const retryAfter = parseInt(extractHeader(res.responseHeaders, 'retry-after'), 10);
                        err.retryAfter = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 0;
                        reject(err);
                    }
                },
                onerror: () => {
                    const err = new Error(`Network error for ${url}`);
                    err.status = 0;
                    reject(err);
                },
                ontimeout: () => {
                    const err = new Error(`Timeout for ${url}`);
                    err.status = 0;
                    reject(err);
                },
            });
        });
    }

    async function waitWhilePaused(token) {
        while (fetchJob.running && fetchJob.token === token && fetchJob.paused) {
            await sleep(250);
        }
        return fetchJob.running && fetchJob.token === token;
    }

    async function sleepJob(ms, label, tone, token) {
        const end = Date.now() + ms;
        while (Date.now() < end) {
            if (!fetchJob.running || fetchJob.token !== token) return false;
            if (!(await waitWhilePaused(token))) return false;
            const rem = Math.max(1, Math.ceil((end - Date.now()) / 1000));
            if (label) {
                fetchJob.detail = `${label} (${rem}s)`;
                setBusy(fetchJob.detail, tone || 'normal');
                updateFetchProgressUI();
            }
            await sleep(Math.min(400, Math.max(50, end - Date.now())));
        }
        return fetchJob.running && fetchJob.token === token;
    }

    async function gmRequestWithBackoff(reqOpts, stepName, token) {
        const backoffSecs = [20, 45, 90, 150, 240];
        let attempt = 0;

        while (true) {
            if (!(await waitWhilePaused(token))) throw new Error('STOPPED');
            try {
                return await gmRequest(reqOpts);
            } catch (err) {
                if (err.status === 429 && attempt < backoffSecs.length) {
                    const waitSec = Math.max(backoffSecs[attempt], err.retryAfter || 0);
                    attempt++;
                    const ok = await sleepJob(
                        waitSec * 1000,
                        `HTTP 429 on ${stepName} — cooling down (retry ${attempt}/${backoffSecs.length})`,
                        'warn',
                        token,
                    );
                    if (!ok) throw new Error('STOPPED');
                    continue;
                }
                if ((err.status === 0 || err.status >= 500) && attempt < 2) {
                    attempt++;
                    const ok = await sleepJob(
                        8000 * attempt,
                        `Transient error on ${stepName} — retrying (${attempt}/2)`,
                        'warn',
                        token,
                    );
                    if (!ok) throw new Error('STOPPED');
                    continue;
                }
                throw err;
            }
        }
    }

    function readU32LE(buf, off) {
        return (buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16) | (buf[off + 3] << 24)) >>> 0;
    }

    function decompressLz4Block(src, expectedLen) {
        const out = new Uint8Array(expectedLen);
        let sPos = 0;
        let dPos = 0;
        while (sPos < src.length && dPos < expectedLen) {
            const token = src[sPos++];
            let litLen = token >> 4;
            if (litLen === 15) {
                let b;
                do { b = src[sPos++]; litLen += b; } while (b === 255 && sPos < src.length);
            }
            if (litLen > 0) {
                out.set(src.subarray(sPos, sPos + litLen), dPos);
                sPos += litLen;
                dPos += litLen;
            }
            if (sPos >= src.length || dPos >= expectedLen) break;
            const offset = src[sPos] | (src[sPos + 1] << 8);
            sPos += 2;
            if (offset === 0 || offset > dPos) break;
            let matchLen = (token & 0x0f) + 4;
            if ((token & 0x0f) === 15) {
                let b;
                do { b = src[sPos++]; matchLen += b; } while (b === 255 && sPos < src.length);
            }
            for (let i = 0; i < matchLen && dPos < expectedLen; i++) {
                out[dPos] = out[dPos - offset];
                dPos++;
            }
        }
        return out;
    }

    function unpackRbxmChunk(compressedLen, uncompressedLen, dataSlice) {
        if (compressedLen === 0) return dataSlice;
        // Zstd magic: 28 B5 2F FD
        if (dataSlice[0] === 0x28 && dataSlice[1] === 0xb5 && dataSlice[2] === 0x2f && dataSlice[3] === 0xfd) {
            const zstdLib = window.fzstd || (typeof fzstd !== 'undefined' ? fzstd : null);
            if (!zstdLib?.decompress) {
                throw new Error('Zstd chunk encountered but fzstd is unavailable');
            }
            return zstdLib.decompress(dataSlice);
        }
        return decompressLz4Block(dataSlice, uncompressedLen);
    }

    function readInterleavedU32(bytes, offset, count) {
        const out = new Uint32Array(count);
        for (let i = 0; i < count; i++) {
            out[i] = (
                (bytes[offset + i] << 24) |
                (bytes[offset + count + i] << 16) |
                (bytes[offset + count * 2 + i] << 8) |
                bytes[offset + count * 3 + i]
            ) >>> 0;
        }
        return out;
    }

    function decodeRbxmFloat32(u32) {
        // Roblox rotates IEEE-754 float left by 1 bit before interleaving
        const ieee = ((u32 >>> 1) | ((u32 & 1) << 31)) >>> 0;
        const buf = new ArrayBuffer(4);
        const dv = new DataView(buf);
        dv.setUint32(0, ieee, false);
        return dv.getFloat32(0, false);
    }

    const MATERIAL_NAMES = {
        256: 'Plastic', 272: 'Wood', 288: 'Slate', 800: 'Concrete', 816: 'CorrodedMetal',
        832: 'DiamondPlate', 848: 'Foil', 864: 'Grass', 880: 'Ice', 896: 'Marble',
        912: 'Granite', 928: 'Brick', 944: 'Pebble', 960: 'Sand', 976: 'Fabric',
        1008: 'SmoothPlastic', 1040: 'Metal', 1056: 'WoodPlanks', 1072: 'Cobblestone',
        1088: 'Air', 1104: 'Water', 1120: 'Rock', 1136: 'Glacier', 1152: 'Snow',
        1168: 'Sandstone', 1184: 'Mud', 1200: 'Basalt', 1216: 'Ground', 1232: 'CrackedLava',
        1248: 'Neon', 1264: 'Glass', 1280: 'Asphalt', 1296: 'LeafyGrass', 1312: 'Salt',
        1328: 'Limestone', 1344: 'Pavement', 1360: 'ForceField',
    };

    const ALPHA_MODE_NAMES = {
        0: 'Overlay',
        1: 'Transparency',
        2: 'TintMask',
        3: 'Opaque',
    };

    const EFFECT_CLASSES = [
        'ParticleEmitter', 'PointLight', 'SpotLight', 'SurfaceLight',
        'Highlight', 'Beam', 'Sparkles', 'Fire', 'Smoke',
    ];

    const ASSET_TYPE_NAMES = {
        8: 'Hat Accessory', 18: 'Face', 19: 'Gear', 41: 'Hair Accessory', 42: 'Face Accessory',
        43: 'Neck Accessory', 44: 'Shoulder Accessory', 45: 'Front Accessory', 46: 'Back Accessory',
        47: 'Waist Accessory', 64: 'T-Shirt Accessory', 65: 'Shirt Accessory', 66: 'Pants Accessory',
        67: 'Jacket Accessory', 68: 'Sweater Accessory', 69: 'Shorts Accessory', 70: 'Left Shoe',
        71: 'Right Shoe', 72: 'Dress / Skirt Accessory', 76: 'Eyebrow Accessory', 77: 'Eyelash Accessory',
        79: 'Dynamic Head', 88: 'Face Makeup', 89: 'Lip Makeup', 90: 'Eye Makeup',
        2: 'Classic T-Shirt', 11: 'Classic Shirt', 12: 'Classic Pants', 17: 'Head',
        27: 'Torso', 28: 'Right Arm', 29: 'Left Arm', 30: 'Left Leg', 31: 'Right Leg',
        48: 'Climb Animation', 50: 'Fall Animation', 51: 'Idle Animation', 52: 'Jump Animation',
        53: 'Run Animation', 54: 'Swim Animation', 55: 'Walk Animation', 61: 'Emote', 78: 'Mood Animation',
    };
    const BUNDLE_TYPE_NAMES = { 1: 'Body', 2: 'Animation Bundle', 3: 'Shoes', 4: 'Dynamic Head', 5: 'Body' };

    function parseXmlRbxmSummary(text) {
        const classes = new Set();
        const materials = new Set();
        const alphaModes = new Set();
        const reasons = [];
        let transparent = false;
        let maxTransparency = 0;

        for (const m of text.matchAll(/<Item\s+class="([^"]+)"/g)) classes.add(m[1]);
        for (const m of text.matchAll(/<float\s+name="Transparency">([^<]+)<\/float>/g)) {
            const v = parseFloat(m[1]);
            if (Number.isFinite(v) && v > maxTransparency) maxTransparency = v;
            if (Number.isFinite(v) && v >= 0.001) {
                transparent = true;
                reasons.push(`Transparency=${v < 0.01 ? v.toFixed(3) : v.toFixed(2)}`);
            }
        }
        for (const m of text.matchAll(/<token\s+name="AlphaMode">(\d+)<\/token>/g)) {
            const label = ALPHA_MODE_NAMES[Number(m[1])] || m[1];
            alphaModes.add(label);
            if (label === 'Transparency') {
                transparent = true;
                reasons.push('SurfaceAppearance:Transparency');
            }
        }
        for (const m of text.matchAll(/<token\s+name="Material">(\d+)<\/token>/g)) {
            const label = MATERIAL_NAMES[Number(m[1])] || m[1];
            if (label !== 'Plastic' && label !== 'SmoothPlastic') materials.add(label);
            if (label === 'Glass' || label === 'ForceField') {
                transparent = true;
                reasons.push(`Material:${label}`);
            }
        }
        const texMatch = text.match(/rbxassetid:\/\/(\d+)/) || text.match(/id=(\d+)/);

        return {
            format: 'rbxmx',
            transparent,
            maxTransparency,
            reasons: Array.from(new Set(reasons)),
            materials: Array.from(materials),
            alphaModes: Array.from(alphaModes),
            effects: EFFECT_CLASSES.filter((c) => classes.has(c)),
            textureAssetId: texMatch ? texMatch[1] : null,
            textureAlphaChecked: false,
            textureHasAlpha: null,
        };
    }

    function parseRbxmSummary(arrayBuffer) {
        const bytes = new Uint8Array(arrayBuffer);
        const header = String.fromCharCode(...bytes.slice(0, 14));
        if (!header.startsWith('<roblox!')) {
            if (header.startsWith('<roblox')) {
                return parseXmlRbxmSummary(new TextDecoder().decode(bytes));
            }
            return { format: 'unknown', transparent: false, reasons: ['Non-model asset format'], materials: [], effects: [] };
        }

        const classes = new Set();
        const materials = new Set();
        const alphaModes = new Set();
        const reasons = [];
        let transparent = false;
        let maxTransparency = 0;
        let textureAssetId = null;

        let pos = 32;
        const classMetaById = new Map();
        const decoder = new TextDecoder();

        while (pos + 16 <= bytes.length) {
            const chunkName = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
            const compLen = readU32LE(bytes, pos + 4);
            const uncompLen = readU32LE(bytes, pos + 8);
            pos += 16;

            const payloadLen = compLen === 0 ? uncompLen : compLen;
            if (pos + payloadLen > bytes.length) break;

            const slice = bytes.subarray(pos, pos + payloadLen);
            pos += payloadLen;
            if (chunkName === 'END ') break;

            let chunk;
            try {
                chunk = unpackRbxmChunk(compLen, uncompLen, slice);
            } catch (err) {
                return { format: 'zstd_error', transparent: false, reasons: [err.message], materials: [], effects: [] };
            }

            if (chunkName === 'INST' && chunk.length >= 13) {
                const classId = readU32LE(chunk, 0);
                const nameLen = readU32LE(chunk, 4);
                const nameEnd = 8 + nameLen;
                if (nameEnd + 5 <= chunk.length) {
                    const className = decoder.decode(chunk.subarray(8, nameEnd));
                    const count = readU32LE(chunk, nameEnd + 1);
                    classMetaById.set(classId, { name: className, count });
                    classes.add(className);
                }
            } else if (chunkName === 'PROP' && chunk.length >= 9) {
                const classId = readU32LE(chunk, 0);
                const propNameLen = readU32LE(chunk, 4);
                const nameEnd = 8 + propNameLen;
                if (nameEnd >= chunk.length) continue;

                const propName = decoder.decode(chunk.subarray(8, nameEnd));
                const typeId = chunk[nameEnd];
                const meta = classMetaById.get(classId);
                const className = meta?.name || '';
                const count = meta?.count || 0;
                const valOffset = nameEnd + 1;

                if (propName === 'Transparency' && typeId === 0x04 && count > 0 && valOffset + count * 4 <= chunk.length) {
                    const rawVals = readInterleavedU32(chunk, valOffset, count);
                    for (let i = 0; i < count; i++) {
                        const val = decodeRbxmFloat32(rawVals[i]);
                        if (Number.isFinite(val) && val > maxTransparency) maxTransparency = val;
                        if (Number.isFinite(val) && val >= 0.001) {
                            transparent = true;
                            reasons.push(`Transparency=${val < 0.01 ? val.toFixed(3) : val.toFixed(2)}`);
                            break;
                        }
                    }
                } else if (propName === 'Material' && (typeId === 0x12 || typeId === 0x03) && count > 0 && valOffset + count * 4 <= chunk.length) {
                    const rawVals = readInterleavedU32(chunk, valOffset, count);
                    for (let i = 0; i < count; i++) {
                        const code = typeId === 0x03 ? ((rawVals[i] >>> 1) ^ -(rawVals[i] & 1)) : rawVals[i];
                        const label = MATERIAL_NAMES[code] || String(code);
                        if (label !== 'Plastic' && label !== 'SmoothPlastic') materials.add(label);
                        if (label === 'Glass' || label === 'ForceField') {
                            transparent = true;
                            reasons.push(`Material:${label}`);
                        }
                    }
                } else if (propName === 'AlphaMode' && className === 'SurfaceAppearance' && (typeId === 0x12 || typeId === 0x03) && count > 0 && valOffset + count * 4 <= chunk.length) {
                    const rawVals = readInterleavedU32(chunk, valOffset, count);
                    for (let i = 0; i < count; i++) {
                        const code = typeId === 0x03 ? ((rawVals[i] >>> 1) ^ -(rawVals[i] & 1)) : rawVals[i];
                        const mode = ALPHA_MODE_NAMES[code] || String(code);
                        alphaModes.add(mode);
                        if (mode === 'Transparency') {
                            transparent = true;
                            reasons.push('SurfaceAppearance:Transparency');
                        }
                    }
                } else if (!textureAssetId && /^(TextureId|TextureID|ColorMap|ColorMapContent|TextureContent)$/i.test(propName)) {
                    const text = decoder.decode(chunk.subarray(valOffset));
                    const m = text.match(/rbxassetid:\/\/(\d+)/) || text.match(/id=(\d+)/);
                    if (m) textureAssetId = m[1];
                }
            }
        }

        return {
            format: 'rbxm',
            transparent,
            maxTransparency,
            reasons: Array.from(new Set(reasons)),
            materials: Array.from(materials),
            alphaModes: Array.from(alphaModes),
            effects: EFFECT_CLASSES.filter((c) => classes.has(c)),
            textureAssetId,
            textureAlphaChecked: false,
            textureHasAlpha: null,
        };
    }

    function getCachedTextureSemiPct(assetInfo) {
        if (!assetInfo) return null;
        if (typeof assetInfo.textureSemiPct === 'number' && Number.isFinite(assetInfo.textureSemiPct)) {
            return assetInfo.textureSemiPct;
        }
        const reasons = Array.isArray(assetInfo.reasons) ? assetInfo.reasons : [];
        for (const r of reasons) {
            const m = String(r).match(/^Texture(?:Edge)?Alpha:(\d+)%/i);
            if (m) return Number(m[1]);
        }
        return null;
    }

    function hasModelTransparency(assetInfo) {
        if (!assetInfo) return false;
        if (typeof assetInfo.maxTransparency === 'number' && assetInfo.maxTransparency >= 0.001) return true;
        const reasons = Array.isArray(assetInfo.reasons) ? assetInfo.reasons : [];
        if (reasons.some((r) => /^(Transparency=|SurfaceAppearance:Transparency|Material:(?:Glass|ForceField))/i.test(r))) {
            return true;
        }
        if (assetInfo.transparent && reasons.length === 0 && !assetInfo.textureHasAlpha) return true;
        return false;
    }

    function getAssetTransparencyKind(assetInfo) {
        if (!assetInfo) return 'uninspected';
        if (assetInfo.format === 'zstd_error' || assetInfo.format === 'error') return 'error';
        if (hasModelTransparency(assetInfo)) return 'transparent';

        if (typeof assetInfo.textureTranslucent === 'boolean') {
            if (assetInfo.textureTranslucent) return 'transparent';
            return assetInfo.textureHasAlpha ? 'texture-alpha' : 'opaque';
        }

        // Back-compat for v1.0.26 cached entries that saved textureSemiPct without interior check
        const cachedPct = getCachedTextureSemiPct(assetInfo);
        if (cachedPct !== null) {
            if (cachedPct >= 10) return 'transparent';
            if (cachedPct >= 1) return 'texture-alpha';
            return 'opaque';
        }

        const reasons = Array.isArray(assetInfo.reasons) ? assetInfo.reasons : [];
        if (assetInfo.textureHasAlpha || reasons.some((r) => /^Texture(?:Edge)?Alpha/i.test(r))) {
            return 'texture-alpha';
        }
        return 'opaque';
    }

    async function checkTextureAlpha(assetId, token) {
        const locRes = await gmRequestWithBackoff({
            url: `https://assetdelivery.roblox.com/v2/assetId/${assetId}`,
            responseType: 'json',
        }, 'texture lookup', token);
        const locData = typeof locRes.response === 'string' ? JSON.parse(locRes.response) : locRes.response;
        const cdnUrl = locData?.locations?.[0]?.location;
        if (!cdnUrl) return null;

        const imgRes = await gmRequestWithBackoff({ url: cdnUrl, responseType: 'blob' }, 'texture CDN', token);
        const bitmap = await createImageBitmap(imgRes.response);
        try {
            const w = Math.min(bitmap.width, 128);
            const h = Math.min(bitmap.height, 128);
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(bitmap, 0, 0, w, h);
            const data = ctx.getImageData(0, 0, w, h).data;

            const isSemi = (aIdx) => {
                const a = data[aIdx];
                return a >= 10 && a <= 245;
            };

            let visiblePixels = 0;
            let semiPixels = 0;
            let interiorSemiPixels = 0;

            for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                    const aIdx = (y * w + x) * 4 + 3;
                    const a = data[aIdx];
                    if (a >= 10) {
                        visiblePixels++;
                        if (a <= 245) {
                            semiPixels++;
                            const leftOk = x === 0 || isSemi(aIdx - 4);
                            const rightOk = x === w - 1 || isSemi(aIdx + 4);
                            const upOk = y === 0 || isSemi(aIdx - w * 4);
                            const downOk = y === h - 1 || isSemi(aIdx + w * 4);
                            if (leftOk && rightOk && upOk && downOk) {
                                interiorSemiPixels++;
                            }
                        }
                    }
                }
            }

            const denom = Math.max(1, visiblePixels);
            const semiPct = visiblePixels > 0 ? Math.round((semiPixels / denom) * 100) : 0;
            const interiorPct = visiblePixels > 0 ? Math.round((interiorSemiPixels / denom) * 100) : 0;
            const isTranslucent = interiorSemiPixels >= 24 && (interiorSemiPixels / denom) >= 0.02;
            const hasEdgeAlpha = !isTranslucent && semiPixels >= 32 && (semiPixels / denom) >= 0.01;

            return {
                hasAlpha: isTranslucent || hasEdgeAlpha,
                isTranslucent,
                semiPct,
                interiorPct,
            };
        } finally {
            bitmap.close?.();
        }
    }

    // =========================================================================
    // 4. PACED FETCH PIPELINES, TARGET PLANNER & AUTO-SKIP GUARD
    // =========================================================================
    function trimDetailsRow(row) {
        if (!row || typeof row !== 'object') return null;
        const livePrice = typeof row.price === 'number'
            ? row.price
            : (typeof row.lowestPrice === 'number' ? row.lowestPrice : null);
        return {
            price: livePrice,
            priceStatus: row.priceStatus || '',
            unitsAvailableForConsumption: row.unitsAvailableForConsumption ?? null,
            favoriteCount: typeof row.favoriteCount === 'number' ? row.favoriteCount : null,
            description: typeof row.description === 'string' ? row.description.slice(0, 500) : '',
            assetType: row.assetType || null,
            bundleType: row.bundleType || null,
            // Left undefined when missing, which marks details saved before creators were kept
            creatorName: typeof row.creatorName === 'string' ? row.creatorName.slice(0, 200) : undefined,
            creatorType: row.creatorType === 'User' || row.creatorType === 'Group' ? row.creatorType : 'Unknown',
            creatorId: /^\d{1,20}$/.test(String(row.creatorTargetId ?? row.creatorId ?? '')) ? String(row.creatorTargetId ?? row.creatorId) : null,
            fetchedAt: row.fetchedAt || Date.now(),
        };
    }

    function getLivePriceInfo(it) {
        const det = state.detailsCache.get(it.key);
        const origLabel = it.price === 0 ? 'Free' : (it.price !== null ? `R$ ${it.price}` : (it.priceRaw || '—'));

        if (!det) {
            return {
                status: 'unfetched',
                price: it.price,
                label: origLabel,
                title: it.source ? 'Click Fetch to look up the price' : 'Archive release price (live details not fetched)',
                cls: '',
            };
        }

        const ps = String(det.priceStatus || '').trim();
        const psLow = ps.toLowerCase();

        if (psLow === 'unavailable') {
            return {
                status: 'unavailable',
                price: null,
                label: 'Hidden / Deleted',
                title: `Omitted by Roblox Catalog API (hidden or deleted) · Archive release price: ${origLabel}`,
                cls: 'ruc-price-unavail',
            };
        }

        if (psLow === 'off sale' || psLow === 'no resellers') {
            return {
                status: 'offsale',
                price: null,
                label: ps,
                title: `${ps} · Archive release price: ${origLabel}`,
                cls: 'ruc-price-offsale',
            };
        }

        if (psLow === 'free' || det.price === 0) {
            return {
                status: 'onsale',
                price: 0,
                label: 'Free',
                title: it.price !== 0 ? `Live price: Free · Archive release price: ${origLabel}` : 'Free',
                cls: '',
            };
        }

        if (typeof det.price === 'number' && det.price > 0) {
            return {
                status: 'onsale',
                price: det.price,
                label: `R$ ${det.price}`,
                title: det.price !== it.price ? `Live price: R$ ${det.price} · Archive release price: ${origLabel}` : `R$ ${det.price}`,
                cls: '',
            };
        }

        if (ps) {
            return {
                status: 'offsale',
                price: null,
                label: ps,
                title: `${ps} · Archive release price: ${origLabel}`,
                cls: 'ruc-price-offsale',
            };
        }

        return {
            status: it.price !== null ? 'onsale' : 'offsale',
            price: it.price,
            label: origLabel,
            title: `Archive release price: ${origLabel}`,
            cls: '',
        };
    }

    // Fills in what the archive didn't know: the type, and the creator for items saved from the avatar page
    function hydrateItemFromDetails(item, det) {
        if (!item || !det) return false;
        let changed = false;
        const mapped = item.itemType === 'Bundle' ? BUNDLE_TYPE_NAMES[det.bundleType] : ASSET_TYPE_NAMES[det.assetType];
        if ((!item.rawType || item.rawType === 'Unknown' || item.source) && mapped && mapped !== item.rawType) {
            item.rawType = mapped;
            changed = true;
        }
        if (!item.creatorName && det.creatorName) {
            item.creatorName = det.creatorName;
            item.creatorType = det.creatorType;
            item.creatorId = det.creatorId;
            item.creatorUrl = det.creatorId
                ? `https://www.roblox.com/${det.creatorType === 'Group' ? `communities/${det.creatorId}` : `users/${det.creatorId}/profile`}`
                : '';
            changed = true;
        }
        if (changed) item._search = `${item.name} ${item.creatorName} ${item.rawType} ${item.id}`.toLowerCase();
        return changed;
    }

    function hasActiveFilters() {
        return Boolean(
            state.search.trim() ||
            state.types.size > 0 ||
            state.priceMode !== 'all' ||
            state.saleFilter !== 'all' ||
            state.dateStart ||
            state.dateEnd ||
            state.transparencyFilter !== 'all'
        );
    }

    function getTargetItems(target = state.fetchTarget) {
        if (target === 'selected') {
            return state.items.filter((it) => state.selectedKeys.has(it.key));
        }
        const filtered = getFilteredSortedItems();
        if (target === 'all') {
            return filtered;
        }
        return filtered.slice(0, Math.min(filtered.length, state.renderedCount || CHUNK_SIZE));
    }

    // Roblox still generating it: retried a few times per fetch, then again on the next one
    const THUMB_RETRY_STATES = new Set(['Pending', 'TemporarilyUnavailable']);
    const THUMB_RETRY_DELAYS_MS = [5000, 12000, 25000];

    function needsThumbFetch(key) {
        const thumb = state.thumbCache.get(key);
        if (!thumb) return true;
        return !thumb.url && (THUMB_RETRY_STATES.has(thumb.state) || thumb.state === 'InReview');
    }

    // Inventory & Favorites exports rely on Fetch for creators, which older versions didn't keep
    function needsDetailsFetch(it) {
        const det = state.detailsCache.get(it.key);
        return !det || Boolean(it.source && !it.creatorName && det.creatorName === undefined);
    }

    function computeFetchPlan(targetItems = getTargetItems()) {
        const opts = state.fetchOpts;
        const force = Boolean(state.refetchCached);
        const needThumbs = opts.thumbs
            ? (force ? targetItems : targetItems.filter((it) => needsThumbFetch(it.key)))
            : [];
        const needDetails = opts.details
            ? (force ? targetItems : targetItems.filter(needsDetailsFetch))
            : [];
        const rawNeedAsset = opts.asset
            ? (force
                ? targetItems
                : targetItems.filter((it) => {
                    const prev = state.assetCache.get(it.key);
                    if (!prev) return true;
                    return Boolean(opts.checkTextureAlpha && prev.textureAssetId && !prev.textureAlphaChecked);
                }))
            : [];

        const assetAutoSkipped = opts.asset && rawNeedAsset.length > RBXM_AUTO_SKIP_LIMIT;
        const needAsset = assetAutoSkipped ? [] : rawNeedAsset;

        const thumbCalls = Math.ceil(needThumbs.length / 100);
        const detailCalls = Math.ceil(needDetails.length / 100);
        let assetCalls = 0;
        for (const it of needAsset) {
            const prev = state.assetCache.get(it.key);
            assetCalls += (!force && prev) ? 2 : (opts.checkTextureAlpha ? 4 : 2);
        }
        const totalCalls = thumbCalls + detailCalls + assetCalls;

        return {
            targetCount: targetItems.length,
            needThumbs,
            needDetails,
            needAsset,
            rawNeedAssetCount: rawNeedAsset.length,
            assetAutoSkipped,
            thumbCalls,
            detailCalls,
            assetCalls,
            totalCalls,
        };
    }

    function stopFetchJob(msg = '', tone = 'normal') {
        fetchJob.token += 1;
        fetchJob.running = false;
        fetchJob.paused = false;
        fetchJob.label = '';
        fetchJob.detail = '';
        if (msg) setBusy(msg, tone);
        syncFetchControlsUI();
        updateFetchProgressUI();
    }

    function togglePauseFetchJob() {
        if (!fetchJob.running) return;
        fetchJob.paused = !fetchJob.paused;
        setBusy(fetchJob.paused ? 'Fetch paused — click Resume to continue.' : 'Resuming fetch…', fetchJob.paused ? 'warn' : 'normal');
        syncFetchControlsUI();
        updateFetchProgressUI();
    }

    async function runBulkFetch() {
        if (fetchJob.running) return;
        const targetItems = getTargetItems();
        if (!targetItems.length) {
            setBusy(state.fetchTarget === 'selected' ? 'No tiles selected. Tick checkboxes on tiles first.' : 'No matching items to fetch.', 'warn');
            return;
        }

        const plan = computeFetchPlan(targetItems);
        const totalWorkItems = plan.needThumbs.length + plan.needDetails.length + plan.needAsset.length;
        if (totalWorkItems === 0) {
            if (plan.assetAutoSkipped) {
                setBusy(
                    `Thumbnails & Details are already cached, and .rbxm inspection was auto-skipped (${plan.rawNeedAssetCount.toLocaleString()} uncached > ${RBXM_AUTO_SKIP_LIMIT.toLocaleString()} limit). Filter to ≤${RBXM_AUTO_SKIP_LIMIT.toLocaleString()} items to inspect models.`,
                    'warn',
                );
            } else {
                setBusy(`All ${plan.targetCount.toLocaleString()} item(s) in this target are already cached for the selected API groups.`, 'ok');
            }
            return;
        }

        fetchJob.token += 1;
        const token = fetchJob.token;
        fetchJob.running = true;
        fetchJob.paused = false;
        fetchJob.doneSteps = 0;
        fetchJob.totalSteps = plan.thumbCalls + plan.detailCalls + plan.needAsset.length;
        fetchJob.label = 'Starting fetch…';
        fetchJob.detail = '';

        const forceRefetch = Boolean(state.refetchCached);
        let typesUpdated = false;
        let fetchedThumbs = 0;
        let fetchedDetails = 0;
        let fetchedModels = 0;
        let reqCounter = 0;

        syncFetchControlsUI();
        updateFetchProgressUI();

        const paceWait = async (minMs, maxMs, nextLabel) => {
            const prof = PACE_PROFILES[state.pace] || PACE_PROFILES.safe;
            reqCounter++;
            if (reqCounter % prof.restEvery === 0) {
                const restMs = randInt(prof.restMin, prof.restMax);
                return sleepJob(restMs, 'Taking pace rest break', 'normal', token);
            }
            const delayMs = randInt(minMs, maxMs);
            return sleepJob(delayMs, nextLabel, 'normal', token);
        };

        const fetchThumbBatch = async (slice) => {
            const reqs = slice.map((it) => ({
                requestId: it.key,
                targetId: Number(it.id),
                type: it.itemType === 'Bundle' ? 'BundleThumbnail' : 'Asset',
                size: '150x150',
                format: 'Png',
                isCircular: false,
            }));

            const res = await gmRequestWithBackoff({
                method: 'POST',
                url: 'https://thumbnails.roblox.com/v1/batch',
                headers: { 'Content-Type': 'application/json' },
                data: JSON.stringify(reqs),
                responseType: 'json',
            }, 'thumbnails', token);

            const payload = typeof res.response === 'string' ? JSON.parse(res.response) : res.response;
            const updatedKeys = [];
            const nowTs = Date.now();
            for (const row of payload?.data || []) {
                // Never swap a working thumbnail for a blank one that is still generating
                if (!row.imageUrl && THUMB_RETRY_STATES.has(row.state) && state.thumbCache.get(row.requestId)?.url) continue;
                state.thumbCache.set(row.requestId, {
                    url: row.imageUrl || '',
                    state: row.state || 'Unknown',
                    fetchedAt: nowTs,
                });
                state.liveFetchedKeys.add(row.requestId);
                updatedKeys.push(row.requestId);
                if (row.imageUrl) fetchedThumbs++;
            }

            await idbPutKeys(updatedKeys);
            patchRenderedCards(updatedKeys);
        };

        try {
            const prof = PACE_PROFILES[state.pace] || PACE_PROFILES.safe;

            // 1. Thumbnails (100/call)
            for (let i = 0; i < plan.needThumbs.length; i += 100) {
                if (!(await waitWhilePaused(token))) return;
                const slice = plan.needThumbs.slice(i, i + 100);
                const batchIdx = Math.floor(i / 100) + 1;
                fetchJob.label = `Thumbnails batch ${batchIdx}/${plan.thumbCalls}`;
                setBusy(`Fetching thumbnails ${Math.min(i + slice.length, plan.needThumbs.length).toLocaleString()}/${plan.needThumbs.length.toLocaleString()}…`, 'normal');
                updateFetchProgressUI();

                await fetchThumbBatch(slice);
                fetchJob.doneSteps++;
                updateFetchProgressUI();
                refreshDropdownSummaryIfOpen();

                if (i + 100 < plan.needThumbs.length || plan.needDetails.length > 0 || plan.needAsset.length > 0) {
                    const ok = await paceWait(prof.thumbMin, prof.thumbMax, 'Next thumbnail batch');
                    if (!ok) return;
                }
            }

            // 2. Live Catalog Details (100/call)
            for (let i = 0; i < plan.needDetails.length; i += 100) {
                if (!(await waitWhilePaused(token))) return;
                const slice = plan.needDetails.slice(i, i + 100);
                const batchIdx = Math.floor(i / 100) + 1;
                fetchJob.label = `Catalog details batch ${batchIdx}/${plan.detailCalls}`;
                setBusy(`Fetching live details ${Math.min(i + slice.length, plan.needDetails.length).toLocaleString()}/${plan.needDetails.length.toLocaleString()}…`, 'normal');
                updateFetchProgressUI();

                const body = {
                    items: slice.map((it) => ({
                        itemType: it.itemType,
                        id: Number(it.id),
                    })),
                };

                const res = await gmRequestWithBackoff({
                    method: 'POST',
                    url: 'https://catalog.roblox.com/v1/catalog/items/details',
                    headers: { 'Content-Type': 'application/json' },
                    data: JSON.stringify(body),
                    responseType: 'json',
                }, 'catalog details', token);

                const payload = typeof res.response === 'string' ? JSON.parse(res.response) : res.response;
                const returnedKeys = new Set();
                const updatedKeys = [];
                for (const row of payload?.data || []) {
                    const key = `${row.itemType || 'Asset'}_${row.id}`;
                    const trimmed = trimDetailsRow(row);
                    if (trimmed) {
                        trimmed.creatorName ??= '';
                        state.detailsCache.set(key, trimmed);
                        state.liveFetchedKeys.add(key);
                        returnedKeys.add(key);
                        updatedKeys.push(key);
                        fetchedDetails++;
                        if (hydrateItemFromDetails(state.byKey.get(key), trimmed)) {
                            typesUpdated = true;
                        }
                    }
                }
                // Mark omitted/deleted items (and update previously on-sale items that were later hidden/deleted)
                for (const it of slice) {
                    if (!returnedKeys.has(it.key)) {
                        state.detailsCache.set(it.key, {
                            price: null,
                            priceStatus: 'Unavailable',
                            unitsAvailableForConsumption: null,
                            favoriteCount: null,
                            description: '',
                            assetType: null,
                            creatorName: '',
                            fetchedAt: Date.now(),
                        });
                        state.liveFetchedKeys.add(it.key);
                        updatedKeys.push(it.key);
                        fetchedDetails++;
                    }
                }

                await idbPutKeys(updatedKeys);
                patchRenderedCards(updatedKeys);
                fetchJob.doneSteps++;
                updateFetchProgressUI();
                refreshDropdownSummaryIfOpen();

                if (i + 100 < plan.needDetails.length || plan.needAsset.length > 0) {
                    const ok = await paceWait(prof.detailMin, prof.detailMax, 'Next details batch');
                    if (!ok) return;
                }
            }

            // 3. Model / .rbxm Inspection (auto-skipped when > 2,500 uncached items)
            for (let i = 0; i < plan.needAsset.length; i++) {
                if (!(await waitWhilePaused(token))) return;
                const it = plan.needAsset[i];
                fetchJob.label = `Model ${i + 1}/${plan.needAsset.length}`;
                setBusy(`Inspecting model ${i + 1}/${plan.needAsset.length} (${it.name})…`, 'normal');
                updateFetchProgressUI();

                try {
                    if (it.itemType !== 'Asset') {
                        state.assetCache.set(it.key, { format: 'bundle', transparent: false, reasons: ['Bundle'], materials: [], effects: [], fetchedAt: Date.now() });
                    } else {
                        const existing = forceRefetch ? null : state.assetCache.get(it.key);
                        let summary = existing;
                        if (!summary) {
                            const locRes = await gmRequestWithBackoff({
                                url: `https://assetdelivery.roblox.com/v2/assetId/${it.id}`,
                                responseType: 'json',
                            }, 'asset lookup', token);
                            const locData = typeof locRes.response === 'string' ? JSON.parse(locRes.response) : locRes.response;
                            const cdnUrl = locData?.locations?.[0]?.location;
                            if (!cdnUrl) throw new Error('No CDN location returned');

                            const binRes = await gmRequestWithBackoff({ url: cdnUrl, responseType: 'arraybuffer' }, 'model CDN', token);
                            summary = parseRbxmSummary(binRes.response);
                        }

                        if (state.fetchOpts.checkTextureAlpha && summary.textureAssetId && !summary.textureAlphaChecked) {
                            try {
                                const texRes = await checkTextureAlpha(summary.textureAssetId, token);
                                summary.textureAlphaChecked = true;
                                summary.textureHasAlpha = Boolean(texRes?.hasAlpha);
                                summary.textureTranslucent = Boolean(texRes?.isTranslucent);
                                summary.textureSemiPct = texRes?.semiPct ?? 0;
                                summary.textureInteriorPct = texRes?.interiorPct ?? 0;
                                if (texRes?.isTranslucent) {
                                    summary.transparent = true;
                                    const tag = `TextureAlpha:${texRes.interiorPct}%`;
                                    if (!summary.reasons.some((r) => /^Texture(?:Edge)?Alpha/i.test(r))) {
                                        summary.reasons.push(tag);
                                    }
                                } else if (texRes?.hasAlpha) {
                                    const tag = `TextureEdgeAlpha:${texRes.semiPct}%`;
                                    if (!summary.reasons.some((r) => /^Texture(?:Edge)?Alpha/i.test(r))) {
                                        summary.reasons.push(tag);
                                    }
                                }
                            } catch (texErr) {
                                if (texErr.message === 'STOPPED') throw texErr;
                                summary.reasons.push('TextureAlpha:err');
                            }
                        }
                        summary.fetchedAt = Date.now();
                        state.assetCache.set(it.key, summary);
                    }
                    state.liveFetchedKeys.add(it.key);
                    fetchedModels++;
                } catch (err) {
                    if (err.message === 'STOPPED') return;
                    state.assetCache.set(it.key, {
                        format: 'error',
                        transparent: false,
                        reasons: [err.message || 'Fetch error'],
                        materials: [],
                        effects: [],
                        fetchedAt: Date.now(),
                    });
                    state.liveFetchedKeys.add(it.key);
                }

                await idbPutKeys([it.key]);
                patchRenderedCards([it.key]);
                fetchJob.doneSteps++;
                updateFetchProgressUI();
                refreshDropdownSummaryIfOpen();

                if (i + 1 < plan.needAsset.length) {
                    const ok = await paceWait(prof.assetMin, prof.assetMax, 'Next model');
                    if (!ok) return;
                }
            }

            // Retry thumbnails Roblox was still generating (a fixed number of rounds, never endless)
            const stillGenerating = () => plan.needThumbs.filter((it) => {
                const thumb = state.thumbCache.get(it.key);
                return thumb && !thumb.url && THUMB_RETRY_STATES.has(thumb.state);
            });
            let waitingThumbs = stillGenerating();
            for (const delayMs of THUMB_RETRY_DELAYS_MS) {
                if (!waitingThumbs.length) break;
                fetchJob.label = `Waiting on ${waitingThumbs.length.toLocaleString()} thumbnail(s)`;
                fetchJob.totalSteps += Math.ceil(waitingThumbs.length / 100);
                if (!(await sleepJob(delayMs, 'Roblox is still generating some thumbnails', 'normal', token))) return;
                for (let i = 0; i < waitingThumbs.length; i += 100) {
                    if (!(await waitWhilePaused(token))) return;
                    await fetchThumbBatch(waitingThumbs.slice(i, i + 100));
                    fetchJob.doneSteps++;
                    updateFetchProgressUI();
                    if (i + 100 < waitingThumbs.length) {
                        const ok = await paceWait(prof.thumbMin, prof.thumbMax, 'Next thumbnail retry');
                        if (!ok) return;
                    }
                }
                waitingThumbs = stillGenerating();
            }
            const waitingNote = waitingThumbs.length
                ? ` ${waitingThumbs.length.toLocaleString()} thumbnail(s) still generating on Roblox — Fetch again later to get them.`
                : '';

            const parts = [];
            if (fetchedThumbs) parts.push(`${fetchedThumbs.toLocaleString()} thumbs`);
            if (fetchedDetails) parts.push(`${fetchedDetails.toLocaleString()} details`);
            if (fetchedModels) parts.push(`${fetchedModels.toLocaleString()} models`);
            const skipNote = plan.assetAutoSkipped
                ? ` (.rbxm auto-skipped: ${plan.rawNeedAssetCount.toLocaleString()} > ${RBXM_AUTO_SKIP_LIMIT.toLocaleString()} limit)`
                : '';

            stopFetchJob(`Fetched ${parts.join(', ') || '0 items'}${skipNote}.${waitingNote}`, plan.assetAutoSkipped || waitingNote ? 'warn' : 'ok');

            const detailsAffectList = fetchedDetails > 0 && (
                typesUpdated ||
                state.saleFilter !== 'all' ||
                state.priceMode !== 'all' ||
                state.sort === 'price-asc' ||
                state.sort === 'price-desc'
            );
            const modelsAffectList = fetchedModels > 0 && state.transparencyFilter !== 'all';
            if (detailsAffectList || modelsAffectList) {
                rerenderGridPreserveScroll(false, typesUpdated);
            } else {
                refreshDropdownSummaryIfOpen();
            }
        } catch (err) {
            if (err.message === 'STOPPED') return;
            stopFetchJob(`Fetch paused on error: ${err.message}`, 'error');
        }
    }

    // =========================================================================
    // 5. UNIVERSAL IMPORT (ARCHIVE JSON + FETCHED CACHE SIDECAR), INDEXING & FILTERING
    // =========================================================================
    function ingestArchiveItems(fileName, rawItems, libraryId = null) {
        let added = 0;
        for (const raw of rawItems) {
            const id = String(raw.id || '').trim();
            if (!id) continue;
            const itemType = raw.itemType === 'Bundle' ? 'Bundle' : 'Asset';
            const key = raw.key || `${itemType}_${id}`;
            if (state.byKey.has(key)) continue;

            const publishedAt = raw.publishedAt || '';
            // Browsers guess a date from almost any text, so only accept real timestamps
            const ts = /^\d{4}-\d{2}-\d{2}T/.test(publishedAt) ? Date.parse(publishedAt) || 0 : 0;
            const name = String(raw.name || `Item ${id}`);
            const rawType = String(raw.rawType || 'Unknown');
            const creatorName = String(raw.creatorName || '');
            const creatorUrl = String(raw.creatorUrl || '');
            let creatorType = raw.creatorType || 'Unknown';
            let creatorId = raw.creatorId || null;
            if ((!creatorId || creatorType === 'Unknown') && creatorUrl) {
                const gm = creatorUrl.match(/rolimons\.com\/ugc-group-store\/(\d+)/i);
                const um = creatorUrl.match(/rolimons\.com\/ugc-creator-store\/(\d+)/i);
                if (gm) { creatorType = 'Group'; creatorId = gm[1]; }
                else if (um) { creatorType = 'User'; creatorId = um[1]; }
            }
            const price = typeof raw.price === 'number' ? raw.price : null;

            const entry = {
                key,
                id,
                itemType,
                name,
                rawType,
                price,
                priceRaw: raw.priceRaw || (price === 0 ? 'Free' : (price !== null ? String(price) : '')),
                creatorName,
                creatorType,
                creatorId,
                creatorUrl: !creatorUrl || isTrustedLink(creatorUrl) ? creatorUrl : null,
                publishedAt,
                ts,
                // Set for Inventory & Favorites exports, whose type is only the category name from the page
                source: raw.source === 'owned' || raw.source === 'favorites' ? raw.source : null,
                url: isTrustedLink(raw.url) ? raw.url : `https://www.roblox.com/${itemType === 'Bundle' ? 'bundles' : 'catalog'}/${id}`,
                _search: `${name} ${creatorName} ${rawType} ${id}`.toLowerCase(),
            };

            const cachedDet = state.detailsCache.get(key);
            if (cachedDet) hydrateItemFromDetails(entry, cachedDet);

            state.byKey.set(key, entry);
            state.items.push(entry);
            added++;
        }
        const existingIdx = state.loadedFiles.findIndex((f) => f.name === fileName);
        if (existingIdx !== -1) {
            state.loadedFiles[existingIdx].count += added;
            if (libraryId) state.loadedFiles[existingIdx].libraryId = libraryId;
        } else {
            state.loadedFiles.push({ name: fileName, count: added, libraryId });
        }
        if (libraryId) state.loadedLibraryIds.add(libraryId);
        return added;
    }

    function ingestFetchedCacheObject(entriesObj, fileName = '', libraryId = null) {
        let count = 0;
        for (const [key, rec] of Object.entries(entriesObj)) {
            if (!rec || typeof rec !== 'object') continue;
            let touched = false;
            if (rec.thumb && typeof rec.thumb === 'object') {
                const incomingThumb = {
                    url: String(rec.thumb.url || ''),
                    state: String(rec.thumb.state || 'Completed'),
                    fetchedAt: Number(rec.thumb.fetchedAt) || 0,
                };
                if ((!incomingThumb.url || isTrustedImage(incomingThumb.url))
                    && shouldApplyFetchedEntry(state.thumbCache.get(key), incomingThumb, false)) {
                    state.thumbCache.set(key, incomingThumb);
                }
                touched = true;
            }
            if (rec.details && typeof rec.details === 'object') {
                const trimmed = trimDetailsRow(rec.details);
                if (trimmed) {
                    if (shouldApplyFetchedEntry(state.detailsCache.get(key), trimmed, false)) {
                        state.detailsCache.set(key, trimmed);
                        hydrateItemFromDetails(state.byKey.get(key), trimmed);
                    }
                    touched = true;
                }
            }
            if (rec.asset && typeof rec.asset === 'object') {
                if (shouldApplyFetchedEntry(state.assetCache.get(key), rec.asset, false)) {
                    state.assetCache.set(key, rec.asset);
                }
                touched = true;
            }
            if (touched) count++;
        }

        if (fileName) {
            const existingIdx = state.loadedFetchedFiles.findIndex((f) => f.name === fileName);
            if (existingIdx !== -1) {
                state.loadedFetchedFiles[existingIdx].count = count;
                if (libraryId) state.loadedFetchedFiles[existingIdx].libraryId = libraryId;
            } else {
                state.loadedFetchedFiles.push({ name: fileName, count, libraryId });
            }
        }
        if (libraryId) state.loadedLibraryIds.add(libraryId);
        return count;
    }

    let isLoadingLibrary = false;

    async function loadLibraryFileIds(ids, isAuto = false) {
        if (isLoadingLibrary) return;
        const metas = ids
            .map((id) => state.libraryFiles.find((f) => f.id === id))
            .filter((m) => m && !state.loadedLibraryIds.has(m.id));
        if (!metas.length) return;

        // Always load tile archives before fetched caches so details hydrate cleanly
        metas.sort((a, b) => (a.kind === 'archive' ? 0 : 1) - (b.kind === 'archive' ? 0 : 1));

        isLoadingLibrary = true;
        let loadedArchives = 0;
        let loadedCaches = 0;
        let cacheEntries = 0;

        try {
            if (state.saveLocal && !idbHydrated) {
                await idbLoadAll();
            }

            for (let i = 0; i < metas.length; i++) {
                const m = metas[i];
                const prefix = isAuto ? 'Auto-loading' : 'Loading';
                setBusy(`${prefix} "${m.name}" (${i + 1}/${metas.length}) from browser Library…`, 'normal');
                await sleep(20);

                const data = await idbGetLibraryPayload(m.id);
                if (!data) continue;

                if (m.kind === 'fetched') {
                    cacheEntries += ingestFetchedCacheObject(data, m.name, m.id);
                    loadedCaches++;
                } else if (Array.isArray(data)) {
                    ingestArchiveItems(m.name, data, m.id);
                    loadedArchives++;
                }
                state.librarySelectedIds.delete(m.id);
            }

            const notes = [];
            if (loadedArchives > 0) {
                notes.push(`${state.items.length.toLocaleString()} items (${state.loadedFiles.length} archive${state.loadedFiles.length === 1 ? '' : 's'})`);
            }
            if (loadedCaches > 0) {
                notes.push(`${cacheEntries.toLocaleString()} fetched cache entries (${loadedCaches} sidecar${loadedCaches === 1 ? '' : 's'})${state.items.length === 0 ? ' — load a tile archive to display items' : ''}`);
            }

            setBusy(`${isAuto ? 'Auto-loaded' : 'Loaded'} from Library: ${notes.join(' · ')}.`, 'ok');
            renderArchiveView();
            syncSlotButtons();
        } catch (err) {
            setBusy(`Failed to load from browser Library: ${err.message}`, 'error');
        } finally {
            isLoadingLibrary = false;
        }
    }

    async function handleFiles(fileList) {
        const files = Array.from(fileList || []);
        if (!files.length) return;

        state.open = true;
        state.hasAutoLoadedSession = true;
        document.body.classList.add('ruc-archive-open');
        syncSlotButtons();
        setBusy(`Importing ${files.length} JSON file(s)…`, 'normal');
        await sleep(20);

        let archiveFileCount = 0;
        let cacheFileCount = 0;
        let cacheEntriesImported = 0;
        let savedToLibraryCount = 0;
        let librarySaveErr = '';
        let bookmarkBackup = null;

        try {
            await idbLoadLibraryMeta();
            if (state.saveLocal && !idbHydrated) {
                await idbLoadAll();
            }

            for (const f of files) {
                setBusy(`Reading "${f.name}"…`, 'normal');
                await sleep(15);
                const txt = await f.text();
                const parsed = JSON.parse(txt);

                const bookmarks = parseBookmarkBackup(parsed);
                if (bookmarks) {
                    bookmarkBackup = mergeBookmarks(bookmarkBackup || [], bookmarks);
                    continue;
                }

                if (parsed && !Array.isArray(parsed) && parsed.format === 'ruc-fetched-cache' && parsed.entries && typeof parsed.entries === 'object') {
                    const libId = makeLibraryId('fetched', f.name);
                    let savedId = state.libraryFiles.some((m) => m.id === libId) ? libId : null;
                    const count = ingestFetchedCacheObject(parsed.entries, f.name, savedId);
                    cacheEntriesImported += count;
                    cacheFileCount++;

                    if (state.saveImportedToLibrary) {
                        setBusy(`Saving "${f.name}" to browser Library…`, 'normal');
                        await sleep(15);
                        try {
                            const meta = await idbSaveLibraryFile({
                                kind: 'fetched',
                                name: f.name,
                                count,
                                sizeBytes: f.size,
                                data: parsed.entries,
                            });
                            state.loadedLibraryIds.add(meta.id);
                            const entry = state.loadedFetchedFiles.find((x) => x.name === f.name);
                            if (entry) entry.libraryId = meta.id;
                            savedToLibraryCount++;
                        } catch (saveErr) {
                            librarySaveErr = saveErr?.message || 'Storage quota exceeded';
                        }
                    }
                } else {
                    const rawItems = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.items) ? parsed.items : null);
                    if (!rawItems) {
                        throw new Error(`Unrecognized JSON format in "${f.name}"`);
                    }
                    const libId = makeLibraryId('archive', f.name);
                    let savedId = state.libraryFiles.some((m) => m.id === libId) ? libId : null;
                    ingestArchiveItems(f.name, rawItems, savedId);
                    archiveFileCount++;

                    if (state.saveImportedToLibrary) {
                        setBusy(`Saving "${f.name}" to browser Library…`, 'normal');
                        await sleep(15);
                        try {
                            const meta = await idbSaveLibraryFile({
                                kind: 'archive',
                                name: f.name,
                                count: rawItems.length,
                                sizeBytes: f.size,
                                data: rawItems,
                            });
                            state.loadedLibraryIds.add(meta.id);
                            const entry = state.loadedFiles.find((x) => x.name === f.name);
                            if (entry) entry.libraryId = meta.id;
                            savedToLibraryCount++;
                        } catch (saveErr) {
                            librarySaveErr = saveErr?.message || 'Storage quota exceeded';
                        }
                    }
                }
            }

            const notes = [];
            if (archiveFileCount > 0) {
                notes.push(`Loaded ${state.items.length.toLocaleString()} unique items across ${state.loadedFiles.length} archive file(s) in RAM`);
            }
            if (cacheFileCount > 0) {
                notes.push(`loaded ${cacheEntriesImported.toLocaleString()} fetched cache entries (${cacheFileCount} sidecar${cacheFileCount === 1 ? '' : 's'})${state.items.length === 0 ? ' — load a tile archive to view them' : ''}`);
            }
            if (savedToLibraryCount > 0) {
                notes.push(`saved ${savedToLibraryCount} file${savedToLibraryCount === 1 ? '' : 's'} to browser Library`);
            }
            if (librarySaveErr) {
                notes.push(`could not save to Library (${librarySaveErr})`);
            }

            if (notes.length) setBusy(`${notes.join(' · ')}.`, librarySaveErr ? 'warn' : 'ok');
            if (bookmarkBackup) stageBookmarkImport(bookmarkBackup);
            renderArchiveView();
            syncSlotButtons();
        } catch (err) {
            setBusy(`Import failed: ${err.message}`, 'error');
        }
    }

    // Scripts written without spaces between words can't use word edges, so they keep partial matching
    const WORD_CHAR_RE = /[\p{L}\p{N}\p{M}]/u;
    const UNSPACED_SCRIPT_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

    function isSpacedWordChar(ch) {
        return Boolean(ch) && WORD_CHAR_RE.test(ch) && !UNSPACED_SCRIPT_RE.test(ch);
    }

    // Whole-word match: "sign" matches "Stop Sign" but not "Signs" or "Designer"
    function textHasWholeWord(lowerText, lowerQuery) {
        let idx = lowerText.indexOf(lowerQuery);
        if (idx === -1) return false;
        const qChars = Array.from(lowerQuery);
        const checkStart = isSpacedWordChar(qChars[0]);
        const checkEnd = isSpacedWordChar(qChars[qChars.length - 1]);

        while (idx !== -1) {
            const end = idx + lowerQuery.length;
            const before = checkStart ? Array.from(lowerText.slice(Math.max(0, idx - 2), idx)).pop() : '';
            const after = checkEnd ? Array.from(lowerText.slice(end, end + 2))[0] : '';
            if (!isSpacedWordChar(before) && !isSpacedWordChar(after)) return true;
            idx = lowerText.indexOf(lowerQuery, idx + 1);
        }
        return false;
    }

    function textMatchesSearch(lowerText, lowerQuery) {
        return state.wholeWords ? textHasWholeWord(lowerText, lowerQuery) : lowerText.includes(lowerQuery);
    }

    function getFilteredSortedItems() {
        const q = state.search.trim().toLowerCase();
        const maxP = state.maxPrice !== '' ? Number(state.maxPrice) : null;
        // No "Z": days follow the user's time zone, like the dates on tiles
        const startMs = state.dateStart ? Date.parse(`${state.dateStart}T00:00:00`) : null;
        const endMs = state.dateEnd ? Date.parse(`${state.dateEnd}T23:59:59.999`) : null;

        const out = state.items.filter((it) => {
            if (q) {
                if (state.scope === 'id') {
                    if (it.id !== q) return false;
                } else if (state.scope === 'name') {
                    if (!textMatchesSearch(it.name.toLowerCase(), q)) return false;
                } else if (state.scope === 'creator') {
                    if (!textMatchesSearch(it.creatorName.toLowerCase(), q)) return false;
                } else if (!textMatchesSearch(it._search, q)) {
                    return false;
                }
            }
            if (state.types.size > 0 && !state.types.has(it.rawType)) return false;
            const live = getLivePriceInfo(it);
            if (state.saleFilter === 'onsale' && live.status !== 'onsale') return false;
            if (state.saleFilter === 'offsale' && live.status !== 'offsale') return false;
            if (state.saleFilter === 'unavailable' && live.status !== 'unavailable') return false;
            if (state.saleFilter === 'not-onsale' && live.status !== 'offsale' && live.status !== 'unavailable') return false;

            const effPrice = live.price;
            if (state.priceMode === 'free' && effPrice !== 0) return false;
            if (state.priceMode === 'max' && maxP !== null && (effPrice === null || effPrice > maxP)) return false;
            if (startMs && (!it.ts || it.ts < startMs)) return false;
            if (endMs && (!it.ts || it.ts > endMs)) return false;

            const assetInfo = state.assetCache.get(it.key);
            const tKind = getAssetTransparencyKind(assetInfo);
            if (state.transparencyFilter === 'transparent' && tKind !== 'transparent') return false;
            if (state.transparencyFilter === 'texture-alpha' && tKind !== 'texture-alpha') return false;
            if (state.transparencyFilter === 'opaque' && tKind !== 'opaque') return false;
            if (state.transparencyFilter === 'inspected' && tKind === 'uninspected') return false;
            return true;
        });

        out.sort((a, b) => {
            if (state.sort === 'oldest') return a.ts - b.ts;
            if (state.sort === 'creator') return a.creatorName.localeCompare(b.creatorName);
            const la = getLivePriceInfo(a).price;
            const lb = getLivePriceInfo(b).price;
            if (state.sort === 'price-asc') {
                return (la ?? Number.POSITIVE_INFINITY) - (lb ?? Number.POSITIVE_INFINITY);
            }
            if (state.sort === 'price-desc') {
                return (lb ?? -1) - (la ?? -1);
            }
            return b.ts - a.ts;
        });

        return out;
    }

    // =========================================================================
    // 6. CATALOG TOOLBAR SLOT BUTTONS & STICKY OFFSET SYNC
    // =========================================================================
    const ARCHIVE_BTN_HTML = `
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 8v13H3V8"></path>
                <path d="M1 3h22v5H1z"></path>
                <path d="M10 12h4"></path>
            </svg>
            <span>UGC Archive</span>
            <span class="ruc-btn-count"></span>
    `;

    function createSlotButton(isMobile) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `ruc-catalog-btn ${isMobile ? 'ruc-mobile-btn' : 'ruc-desktop-btn'}`;
        btn.setAttribute('aria-pressed', String(state.open));
        btn.innerHTML = ARCHIVE_BTN_HTML;
        btn.addEventListener('click', () => {
            setArchiveOpen(!state.open);
        });
        return btn;
    }

    function syncSlotButtons() {
        const countText = state.items.length > 0 ? `(${state.items.length.toLocaleString()})` : '';
        document.body.classList.toggle('ruc-toolbar-ready', state.open && Boolean(document.getElementById(BAR_ID)));
        document.querySelectorAll('.ruc-catalog-btn, .ruc-close-btn').forEach((btn) => {
            btn.classList.toggle('is-active', state.open);
            btn.setAttribute('aria-pressed', String(state.open));
            btn.title = state.open ? 'Close the archive and go back to the Marketplace' : "Open the Item Archive Viewer";
            const countEl = btn.querySelector('.ruc-btn-count');
            if (countEl) countEl.textContent = countText;
        });
    }

    function detectPageBgColor(startEl) {
        let el = startEl?.parentElement || document.querySelector('.catalog-content, .content, #container-main') || document.body;
        while (el) {
            const bg = getComputedStyle(el).backgroundColor;
            if (bg && bg !== 'transparent' && !/^rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)$/i.test(bg)) {
                return bg;
            }
            el = el.parentElement;
        }
        return document.body.classList.contains('light-theme') ? '#ffffff' : '#121215';
    }

    function syncStickyOffset() {
        const header = document.querySelector('.catalog-header');
        let headerBottom = 44;
        if (header) {
            const cs = getComputedStyle(header);
            const rect = header.getBoundingClientRect();
            if (cs.position === 'sticky' || cs.position === 'fixed') {
                const stickyTop = parseFloat(cs.top) || 0;
                headerBottom = Math.max(0, Math.round(stickyTop + rect.height));
            } else {
                const nav = document.querySelector('#header, .rbx-header');
                headerBottom = nav ? Math.round(nav.getBoundingClientRect().height) : 40;
            }
            if (typeof ResizeObserver !== 'undefined' && observedHeaderEl !== header) {
                if (headerResizeObserver) headerResizeObserver.disconnect();
                headerResizeObserver = new ResizeObserver(() => syncStickyOffset());
                headerResizeObserver.observe(header);
                observedHeaderEl = header;
            }
        }

        const shell = document.getElementById(SHELL_ID);
        let topPx = headerBottom;
        if (state.open && shell && shell.isConnected && !shell.classList.contains('ruc-hidden')) {
            const naturalTop = Math.round(shell.getBoundingClientRect().top + window.scrollY);
            if (naturalTop >= headerBottom && naturalTop <= headerBottom + 32) {
                topPx = naturalTop;
            }
            document.documentElement.style.setProperty('--ruc-page-bg', detectPageBgColor(shell));
        }
        document.documentElement.style.setProperty('--ruc-sticky-top', `${topPx}px`);
    }

    function isCatalogBrowsePage() {
        return /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(?:catalog|marketplace)\/?$/i.test(window.location.pathname);
    }

    function isMobileHeaderActive() {
        const searchBar = document.getElementById('search-bar');
        if (searchBar) return getComputedStyle(searchBar).display === 'none';
        const mobileSearch = document.querySelector('.mobile-search-container');
        if (mobileSearch) return getComputedStyle(mobileSearch).display !== 'none';
        return window.innerWidth <= 991;
    }

    function syncHeaderLayoutMode() {
        if (!isCatalogBrowsePage()) {
            document.body.classList.remove('rcx-mobile-header');
            return;
        }
        document.body.classList.toggle('rcx-mobile-header', isMobileHeaderActive());
    }

    function getOrCreateCatalogSlot(container, mode) {
        const cls = mode === 'mobile' ? 'rcx-slot-mobile' : 'rcx-slot-desktop';
        let slot = container.querySelector(`:scope > .rcx-catalog-slot.${cls}`);
        if (!slot) {
            slot = document.createElement('div');
            slot.className = `rcx-catalog-slot ${cls}`;
            const buyRobux = container.querySelector('a.buy-robux, .buy-robux');
            if (buyRobux) buyRobux.insertAdjacentElement('afterend', slot);
            else if (mode === 'desktop') container.prepend(slot);
            else container.appendChild(slot);
        }
        return slot;
    }

    function ensureSlotButtonsMounted() {
        const onCatalog = isCatalogBrowsePage();
        document.body.classList.toggle('rcx-on-catalog', onCatalog);

        if (!onCatalog) {
            if (state.open) setArchiveOpen(false);
            document.body.classList.remove('rcx-mobile-header');
            document.querySelectorAll('.ruc-catalog-btn').forEach((el) => el.remove());
            document.querySelectorAll('.rcx-catalog-slot').forEach((s) => {
                if (s.children.length === 0) s.remove();
            });
            return;
        }

        const buyBtns = document.querySelector('#search-bar .buy-btns-container, .search-container .buy-btns-container, .buy-btns-container');
        if (buyBtns) {
            const desktopSlot = getOrCreateCatalogSlot(buyBtns, 'desktop');
            if (!desktopSlot.querySelector('.ruc-catalog-btn')) {
                desktopSlot.appendChild(createSlotButton(false));
            }
        }

        const headingContainer = document.querySelector('.catalog-header .heading-container');
        if (headingContainer) {
            const mobileSlot = getOrCreateCatalogSlot(headingContainer, 'mobile');
            if (!mobileSlot.querySelector('.ruc-catalog-btn')) {
                mobileSlot.appendChild(createSlotButton(true));
            }
        }

        syncHeaderLayoutMode();
        syncSlotButtons();
        syncStickyOffset();
    }

    async function setArchiveOpen(open) {
        state.open = Boolean(open);
        document.body.classList.toggle('ruc-archive-open', state.open);
        syncSlotButtons();

        const shell = document.getElementById(SHELL_ID);
        if (state.open) {
            await idbLoadLibraryMeta();
            if (state.saveLocal && !idbHydrated) {
                await idbLoadAll();
            }
            renderArchiveView();
            syncStickyOffset();

            if (!state.hasAutoLoadedSession && state.items.length === 0 && state.loadedFetchedFiles.length === 0) {
                state.hasAutoLoadedSession = true;
                const autoIds = state.libraryFiles.filter((f) => f.autoLoad).map((f) => f.id);
                if (autoIds.length > 0) {
                    await loadLibraryFileIds(autoIds, true);
                }
            }
        } else {
            if (state.bookmarkPickMode) setBookmarkPickMode(null);
            if (shell) shell.classList.add('ruc-hidden');
        }
    }

    // =========================================================================
    // 7. ARCHIVE PANEL, CARDS, PROGRESS BAR & EXPORTS
    // =========================================================================
    function formatTypeLabel(raw) {
        const s = String(raw || '').trim();
        if (!s) return 'Unknown';
        const cleaned = s
            .replace(/^new\s+ugc\s+/i, '')
            .replace(/\s+accessory$/i, '')
            .trim();
        return cleaned || s;
    }

    function setBusy(text, tone = 'normal') {
        state.busyText = text;
        state.busyTone = tone;
        const el = document.querySelector(`#${BAR_ID} .ruc-status-main`);
        if (el) {
            el.textContent = text;
            el.className = `ruc-status ruc-status-main ${tone !== 'normal' ? `is-${tone}` : ''}`;
        }
    }

    function ensureFileInput() {
        if (fileInputEl) return fileInputEl;
        fileInputEl = document.createElement('input');
        fileInputEl.type = 'file';
        fileInputEl.accept = '.json,application/json';
        fileInputEl.multiple = true;
        fileInputEl.style.display = 'none';
        fileInputEl.addEventListener('change', () => {
            handleFiles(fileInputEl.files);
            fileInputEl.value = '';
        });
        document.body.appendChild(fileInputEl);
        return fileInputEl;
    }

    function ensureArchiveShell() {
        let shell = document.getElementById(SHELL_ID);
        if (shell && shell.isConnected) {
            shell.classList.remove('ruc-hidden');
            return shell;
        }
        shell = document.createElement('div');
        shell.id = SHELL_ID;

        const resultsAnchor =
            document.querySelector('#react-items-container') ||
            document.querySelector('.results-container') ||
            document.querySelector('.catalog-results-container');

        if (resultsAnchor && resultsAnchor.parentElement) {
            resultsAnchor.insertAdjacentElement('beforebegin', shell);
        } else {
            const mainHost = document.querySelector('.catalog-content, main') || document.body;
            mainHost.prepend(shell);
        }
        return shell;
    }

    // The saved date is when Rolimon's posted the item in Discord, not Roblox's creation date
    const POST_DATE_FMT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const POST_TIME_FMT = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeStyle: 'long' });

    function syncCardDate(bodyLink, it) {
        const existing = bodyLink.querySelector('.ruc-date');
        if (!state.fetchOpts.showDate || !(it.ts > 0)) {
            existing?.remove();
            return;
        }
        if (existing) return;
        const dateEl = document.createElement('div');
        dateEl.className = 'ruc-date';
        dateEl.textContent = `Posted ${POST_DATE_FMT.format(it.ts)}`;
        dateEl.title = `Posted by Rolimon's: ${POST_TIME_FMT.format(it.ts)}`;
        bodyLink.querySelector('.ruc-meta').after(dateEl);
    }

    function buildCardEl(it) {
        const li = document.createElement('li');
        li.className = 'ruc-card-wrap catalog-item-container';
        li.dataset.itemId = it.id;
        li.dataset.key = it.key;

        const card = document.createElement('div');
        card.className = 'ruc-card item-card-container';

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'ruc-select-box';
        cb.checked = state.selectedKeys.has(it.key);
        cb.addEventListener('change', () => {
            if (cb.checked) state.selectedKeys.add(it.key);
            else state.selectedKeys.delete(it.key);
            syncFetchControlsUI();
            refreshDropdownSummaryIfOpen();
        });

        const thumbWrap = document.createElement('div');
        thumbWrap.className = 'ruc-thumb-wrap item-card-thumb-container';
        const thumb = state.thumbCache.get(it.key);
        const makePlaceholder = (label) => {
            const ph = document.createElement('div');
            ph.className = 'ruc-thumb-placeholder';
            ph.textContent = label;
            return ph;
        };

        const thumbLink = document.createElement('a');
        thumbLink.className = 'ruc-thumb-link';
        thumbLink.href = it.url;
        thumbLink.target = '_blank';
        thumbLink.rel = 'noopener';
        thumbLink.title = it.name;
        thumbLink.setAttribute('aria-label', it.name);

        if (thumb?.url) {
            const img = document.createElement('img');
            img.src = thumb.url;
            img.alt = it.name;
            img.loading = 'lazy';
            img.addEventListener('error', () => {
                img.replaceWith(makePlaceholder(`${it.itemType} #${it.id}`));
            }, { once: true });
            thumbLink.appendChild(img);
        } else {
            thumbLink.appendChild(makePlaceholder(thumb?.state ? thumb.state : `${it.itemType} #${it.id}`));
        }
        thumbWrap.append(thumbLink, cb);

        const title = document.createElement('a');
        title.className = 'ruc-title item-card-name';
        title.href = it.url;
        title.target = '_blank';
        title.rel = 'noopener';
        title.title = it.name;
        title.textContent = it.name;

        const creatorLine = document.createElement('div');
        creatorLine.className = 'ruc-creator-line item-card-secondary-info';
        creatorLine.textContent = 'By ';
        const creator = document.createElement('a');
        creator.className = 'ruc-creator creator-name';
        // A null creatorUrl means the imported link was not trusted: show the name without a link
        if (it.creatorUrl !== null) {
            creator.href = it.creatorUrl || '#';
            creator.target = '_blank';
            creator.rel = 'noopener';
        }
        creator.textContent = it.creatorName || 'Unknown Creator';
        creatorLine.appendChild(creator);

        const det = state.detailsCache.get(it.key);
        const meta = document.createElement('div');
        meta.className = 'ruc-meta item-card-price';
        const typeSpan = document.createElement('span');
        typeSpan.textContent = formatTypeLabel(it.rawType);
        typeSpan.title = it.rawType;
        const priceSpan = document.createElement('span');
        if (det && state.fetchOpts.showPrice) {
            const live = getLivePriceInfo(it);
            priceSpan.textContent = live.label;
            priceSpan.title = live.title;
            if (live.cls) priceSpan.className = live.cls;
        } else {
            priceSpan.textContent = it.price === 0 ? 'Free' : (it.price !== null ? `R$ ${it.price}` : (it.priceRaw || '—'));
        }
        meta.append(typeSpan, priceSpan);

        const badges = document.createElement('div');
        badges.className = 'ruc-badges';
        populateCardBadges(badges, it, det);

        const bgLink = document.createElement('a');
        bgLink.className = 'ruc-card-bg-link';
        bgLink.href = it.url;
        bgLink.target = '_blank';
        bgLink.rel = 'noopener';
        bgLink.tabIndex = -1;
        bgLink.setAttribute('aria-hidden', 'true');

        const bodyLink = document.createElement('a');
        bodyLink.className = 'ruc-card-body-link';
        bodyLink.href = it.url;
        bodyLink.target = '_blank';
        bodyLink.rel = 'noopener';
        bodyLink.tabIndex = -1;
        bodyLink.append(meta, badges);
        syncCardDate(bodyLink, it);

        if (det && state.fetchOpts.showDescription && det.description) {
            const desc = document.createElement('div');
            desc.className = 'ruc-desc';
            desc.textContent = det.description;
            bodyLink.appendChild(desc);
        }

        card.append(bgLink, thumbWrap, title, creatorLine, bodyLink);

        li.appendChild(card);
        return li;
    }

    function populateCardBadges(badges, it, det) {
        badges.textContent = '';
        const assetInfo = state.assetCache.get(it.key);
        if (assetInfo && state.fetchOpts.showTransparency) {
            const pill = document.createElement('span');
            const tKind = getAssetTransparencyKind(assetInfo);
            if (tKind === 'transparent') {
                pill.className = 'ruc-pill ruc-pill-hit';
                pill.textContent = 'Transparent';
                pill.title = `Detected via: ${(assetInfo.reasons || []).join(' · ') || 'Model transparency'}`;
            } else if (tKind === 'texture-alpha') {
                pill.className = 'ruc-pill ruc-pill-texalpha';
                pill.textContent = 'Edge Alpha';
                pill.title = `Minor/edge PNG alpha only (${(assetInfo.reasons || []).join(' · ') || 'TextureEdgeAlpha'}) — usually anti-aliased UV borders rather than a translucent item.`;
            } else if (tKind === 'error') {
                pill.className = 'ruc-pill';
                pill.textContent = 'Inspect Err';
                pill.title = (assetInfo.reasons || []).join(' · ') || 'Failed to inspect model';
            } else {
                pill.className = 'ruc-pill';
                pill.textContent = 'Opaque';
                pill.title = assetInfo.textureAlphaChecked
                    ? 'Opaque (model properties & texture PNG alpha checked)'
                    : 'Opaque (model properties checked; texture PNG alpha not scanned)';
            }
            badges.appendChild(pill);
        }
        if (assetInfo && state.fetchOpts.showMaterials && assetInfo.materials?.length) {
            const pill = document.createElement('span');
            pill.className = 'ruc-pill ruc-pill-warn';
            pill.textContent = assetInfo.materials.join(', ');
            badges.appendChild(pill);
        }
        if (assetInfo && state.fetchOpts.showEffects && assetInfo.effects?.length) {
            const pill = document.createElement('span');
            pill.className = 'ruc-pill';
            pill.textContent = `FX: ${assetInfo.effects.join(', ')}`;
            badges.appendChild(pill);
        }
        if (det && state.fetchOpts.showFavorites && typeof det.favoriteCount === 'number') {
            const pill = document.createElement('span');
            pill.className = 'ruc-pill';
            pill.textContent = `★ ${det.favoriteCount.toLocaleString()}`;
            badges.appendChild(pill);
        }
        if (det && state.fetchOpts.showStock && det.unitsAvailableForConsumption != null) {
            const pill = document.createElement('span');
            pill.className = 'ruc-pill';
            pill.textContent = `Stock: ${det.unitsAvailableForConsumption}`;
            badges.appendChild(pill);
        }
    }

    function patchCardInPlace(li, it) {
        if (!li || !it) return;

        // 1. Thumbnail (leaves link, checkbox & external corner badges intact)
        const thumbWrap = li.querySelector('.ruc-thumb-wrap');
        if (thumbWrap) {
            const thumbHost = thumbWrap.querySelector('.ruc-thumb-link') || thumbWrap;
            const thumb = state.thumbCache.get(it.key);
            const existingImg = thumbHost.querySelector('img');
            const existingPh = thumbHost.querySelector('.ruc-thumb-placeholder');
            const cb = thumbHost === thumbWrap ? thumbWrap.querySelector('.ruc-select-box') : null;
            const makePlaceholder = (label) => {
                const ph = document.createElement('div');
                ph.className = 'ruc-thumb-placeholder';
                ph.textContent = label;
                return ph;
            };
            if (thumb?.url) {
                if (!existingImg || existingImg.getAttribute('src') !== thumb.url) {
                    const img = document.createElement('img');
                    img.src = thumb.url;
                    img.alt = it.name;
                    img.loading = 'lazy';
                    img.addEventListener('error', () => {
                        img.replaceWith(makePlaceholder(`${it.itemType} #${it.id}`));
                    }, { once: true });
                    if (existingImg) existingImg.replaceWith(img);
                    else if (existingPh) existingPh.replaceWith(img);
                    else if (cb) thumbHost.insertBefore(img, cb);
                    else thumbHost.prepend(img);
                }
            } else {
                const phText = thumb?.state ? thumb.state : `${it.itemType} #${it.id}`;
                if (existingImg) existingImg.replaceWith(makePlaceholder(phText));
                else if (existingPh) existingPh.textContent = phText;
            }
        }

        // Creators of items saved without one arrive with the details
        const creatorEl = li.querySelector('.ruc-creator');
        if (creatorEl && it.creatorName && creatorEl.textContent !== it.creatorName) {
            creatorEl.textContent = it.creatorName;
            if (it.creatorUrl) creatorEl.href = it.creatorUrl;
        }

        // 2. Type & Live Price / Sale Status
        const det = state.detailsCache.get(it.key);
        const meta = li.querySelector('.ruc-meta');
        if (meta) {
            const typeSpan = meta.children[0];
            const priceSpan = meta.children[1];
            if (typeSpan) {
                typeSpan.textContent = formatTypeLabel(it.rawType);
                typeSpan.title = it.rawType;
            }
            if (priceSpan) {
                if (det && state.fetchOpts.showPrice) {
                    const live = getLivePriceInfo(it);
                    priceSpan.textContent = live.label;
                    priceSpan.title = live.title;
                    priceSpan.className = live.cls || '';
                } else {
                    priceSpan.textContent = it.price === 0 ? 'Free' : (it.price !== null ? `R$ ${it.price}` : (it.priceRaw || '—'));
                    priceSpan.title = '';
                    priceSpan.className = '';
                }
            }
        }

        // 3. Badges
        const badges = li.querySelector('.ruc-badges');
        if (badges) populateCardBadges(badges, it, det);

        // 4. Post date
        const bodyLink = li.querySelector('.ruc-card-body-link');
        if (bodyLink) syncCardDate(bodyLink, it);

        // 5. Description
        const descHost = li.querySelector('.ruc-card-body-link') || li.querySelector('.ruc-card');
        if (descHost) {
            const existingDesc = descHost.querySelector('.ruc-desc');
            if (det && state.fetchOpts.showDescription && det.description) {
                if (existingDesc) {
                    existingDesc.textContent = det.description;
                } else {
                    const desc = document.createElement('div');
                    desc.className = 'ruc-desc';
                    desc.textContent = det.description;
                    descHost.appendChild(desc);
                }
            } else if (existingDesc) {
                existingDesc.remove();
            }
        }
    }

    function patchRenderedCards(keys) {
        const grid = document.getElementById(GRID_ID);
        if (!grid || !keys.length) return;
        for (const key of keys) {
            const existing = grid.querySelector(`li.ruc-card-wrap[data-key="${CSS.escape(key)}"]`);
            if (!existing) continue;
            const it = state.byKey.get(key);
            if (!it) continue;
            patchCardInPlace(existing, it);
        }
    }

    function patchAllRenderedCards() {
        const grid = document.getElementById(GRID_ID);
        if (!grid) return;
        for (const li of grid.children) {
            const it = state.byKey.get(li.dataset.key);
            if (it) patchCardInPlace(li, it);
        }
    }

    function syncFetchControlsUI(filteredLen = null) {
        const bar = document.getElementById(BAR_ID);
        if (!bar) return;

        const targetSel = bar.querySelector('.ruc-fetch-target');
        const totalMatching = filteredLen !== null ? filteredLen : getFilteredSortedItems().length;
        const renderedCount = Math.min(totalMatching, state.renderedCount || 0);
        const selCount = state.selectedKeys.size;
        const allLabel = hasActiveFilters() ? 'Filtered' : 'All Loaded';

        if (targetSel) {
            const optRendered = targetSel.querySelector('option[value="rendered"]');
            const optSelected = targetSel.querySelector('option[value="selected"]');
            const optAll = targetSel.querySelector('option[value="all"]');
            if (optRendered) optRendered.textContent = `Rendered (${renderedCount.toLocaleString()})`;
            if (optSelected) optSelected.textContent = `Selected (${selCount.toLocaleString()})`;
            if (optAll) optAll.textContent = `${allLabel} (${totalMatching.toLocaleString()})`;
            targetSel.value = state.fetchTarget;
            targetSel.disabled = fetchJob.running || state.items.length === 0;
        }

        const runBtn = bar.querySelector('.ruc-fetch-run-btn');
        if (runBtn) {
            runBtn.classList.toggle('ruc-hidden', fetchJob.running);
            const targetEmpty =
                state.items.length === 0 ||
                (state.fetchTarget === 'selected' && selCount === 0) ||
                (state.fetchTarget !== 'selected' && totalMatching === 0);
            runBtn.disabled = targetEmpty;
        }

        const pauseBtn = bar.querySelector('.ruc-fetch-pause-btn');
        if (pauseBtn) {
            pauseBtn.className = `ruc-btn ruc-fetch-pause-btn ${fetchJob.paused ? 'ruc-btn-ok' : 'ruc-btn-warn'}${fetchJob.running ? '' : ' ruc-hidden'}`;
            pauseBtn.innerHTML = fetchJob.paused
                ? '<span>Resume</span>'
                : '<span class="ruc-dot-pulse"></span><span>Pause</span>';
        }

        const stopBtn = bar.querySelector('.ruc-fetch-stop-btn');
        if (stopBtn) stopBtn.classList.toggle('ruc-hidden', !fetchJob.running);

        const clearSelBtn = bar.querySelector('.ruc-clear-sel-btn');
        if (clearSelBtn) {
            const showClearSel = state.fetchTarget === 'selected' && selCount > 0 && !fetchJob.running;
            clearSelBtn.classList.toggle('ruc-hidden', !showClearSel);
        }

        const optBtn = bar.querySelector('.ruc-fetch-menu-btn');
        if (optBtn) {
            const dot = optBtn.querySelector('.ruc-dot-green');
            if (dot) dot.classList.toggle('ruc-hidden', !state.saveLocal || getTotalCachedKeyCount() === 0);
        }

        const grid = document.getElementById(GRID_ID);
        if (grid) {
            grid.classList.toggle('ruc-select-mode', state.fetchTarget === 'selected');
        }
    }

    function updateFetchProgressUI() {
        const wrap = document.querySelector(`#${BAR_ID} .ruc-prog-wrap`);
        if (!wrap) return;
        wrap.classList.toggle('ruc-hidden', !fetchJob.running);
        if (!fetchJob.running) return;

        const pct = fetchJob.totalSteps > 0
            ? Math.min(100, Math.round((fetchJob.doneSteps / fetchJob.totalSteps) * 100))
            : 0;
        const lbl = wrap.querySelector('.ruc-prog-lbl');
        const pctEl = wrap.querySelector('.ruc-prog-pct');
        const fill = wrap.querySelector('.ruc-prog-fill');
        if (lbl) lbl.textContent = fetchJob.label || 'Fetching…';
        if (pctEl) pctEl.textContent = `${fetchJob.doneSteps.toLocaleString()}/${fetchJob.totalSteps.toLocaleString()} (${pct}%)`;
        if (fill) {
            fill.style.width = `${pct}%`;
            fill.classList.toggle('is-paused', fetchJob.paused);
        }
    }

    function renderChunks(filteredItems, reset = false, batchSize = CHUNK_SIZE) {
        const grid = document.getElementById(GRID_ID);
        if (!grid) return;
        if (reset) {
            activeJumpToken += 1;
            grid.innerHTML = '';
            state.renderedCount = 0;
        }
        const nextSlice = filteredItems.slice(state.renderedCount, state.renderedCount + batchSize);
        const frag = document.createDocumentFragment();
        for (const it of nextSlice) frag.appendChild(buildCardEl(it));
        grid.appendChild(frag);
        state.renderedCount += nextSlice.length;

        syncFetchControlsUI(filteredItems.length);
        refreshDropdownSummaryIfOpen();

        const sentinel = document.getElementById('ruc-sentinel');
        if (sentinel) {
            sentinel.textContent = state.renderedCount < filteredItems.length
                ? `Showing ${state.renderedCount.toLocaleString()} / ${filteredItems.length.toLocaleString()} (scroll for more)`
                : `Showing all ${filteredItems.length.toLocaleString()} matching items`;
        }
    }

    function refreshTypeChips() {
        const chipsEl = document.querySelector(`#${BAR_ID} .ruc-chips`);
        if (!chipsEl) return;
        chipsEl.innerHTML = '';
        const typeCounts = new Map();
        for (const it of state.items) typeCounts.set(it.rawType, (typeCounts.get(it.rawType) || 0) + 1);
        Array.from(typeCounts.entries()).sort((a, b) => b[1] - a[1]).forEach(([t, c]) => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = `ruc-chip ${state.types.has(t) ? 'is-active' : ''}`;
            chip.textContent = `${formatTypeLabel(t)} (${c.toLocaleString()})`;
            chip.title = t;
            chip.addEventListener('click', () => {
                if (state.types.has(t)) state.types.delete(t);
                else state.types.add(t);
                renderArchiveView();
            });
            chipsEl.appendChild(chip);
        });
    }

    function getVisibleScrollAnchors() {
        const grid = document.getElementById(GRID_ID);
        if (!grid) return { anchors: [], scrollY: window.scrollY };
        const dock = document.getElementById('ruc-bar-dock');
        const minTop = dock ? Math.round(dock.getBoundingClientRect().bottom) : 0;
        const anchors = [];
        const cards = grid.children;
        for (let i = 0; i < cards.length && anchors.length < 16; i++) {
            const r = cards[i].getBoundingClientRect();
            if (r.bottom > minTop + 4) {
                anchors.push({ key: cards[i].dataset.key, top: r.top });
            }
        }
        return { anchors, scrollY: window.scrollY };
    }

    function restoreVisibleScrollAnchor(snap) {
        if (!snap) return;
        const grid = document.getElementById(GRID_ID);
        if (grid && snap.anchors.length) {
            for (const a of snap.anchors) {
                const el = grid.querySelector(`li.ruc-card-wrap[data-key="${CSS.escape(a.key)}"]`);
                if (el) {
                    const delta = el.getBoundingClientRect().top - a.top;
                    if (Math.abs(delta) > 1) window.scrollBy(0, delta);
                    return;
                }
            }
        }
        window.scrollTo(0, snap.scrollY);
    }

    function rerenderGridPreserveScroll(forcePatch = true, updateChips = true) {
        const grid = document.getElementById(GRID_ID);
        if (!grid) return;

        const snap = getVisibleScrollAnchors();
        if (updateChips) refreshTypeChips();

        const filtered = getFilteredSortedItems();
        const desiredCount = Math.min(filtered.length, Math.max(CHUNK_SIZE, state.renderedCount || CHUNK_SIZE));
        const desiredSlice = filtered.slice(0, desiredCount);

        // If the rendered items and order are unchanged, patch in place and skip DOM rebuild
        let sameOrder = grid.children.length === desiredSlice.length;
        if (sameOrder) {
            for (let i = 0; i < desiredSlice.length; i++) {
                if (grid.children[i].dataset.key !== desiredSlice[i].key) {
                    sameOrder = false;
                    break;
                }
            }
        }

        if (sameOrder) {
            if (forcePatch) patchAllRenderedCards();
            state.renderedCount = desiredSlice.length;
        } else {
            const existingByKey = new Map();
            for (const li of Array.from(grid.children)) {
                existingByKey.set(li.dataset.key, li);
            }
            const frag = document.createDocumentFragment();
            for (const it of desiredSlice) {
                const reused = existingByKey.get(it.key);
                if (reused) {
                    if (forcePatch) patchCardInPlace(reused, it);
                    frag.appendChild(reused);
                } else {
                    frag.appendChild(buildCardEl(it));
                }
            }
            grid.replaceChildren(frag);
            state.renderedCount = desiredSlice.length;
            restoreVisibleScrollAnchor(snap);
        }

        syncFetchControlsUI(filtered.length);
        refreshDropdownSummaryIfOpen();

        const sentinel = document.getElementById('ruc-sentinel');
        if (sentinel) {
            sentinel.textContent = state.renderedCount < filtered.length
                ? `Showing ${state.renderedCount.toLocaleString()} / ${filtered.length.toLocaleString()} (scroll for more)`
                : `Showing all ${filtered.length.toLocaleString()} matching items`;
        }
    }

    function updateDropdownDynamicSections(dd) {
        if (!dd) return;
        const plan = computeFetchPlan();

        const estBox = dd.querySelector('.ruc-est-box');
        if (estBox) {
            const targetName = state.fetchTarget === 'selected'
                ? 'Selected'
                : (state.fetchTarget === 'all' ? (hasActiveFilters() ? 'Filtered' : 'All Loaded') : 'Rendered');
            const parts = [];
            if (state.fetchOpts.thumbs) parts.push(`${plan.needThumbs.length.toLocaleString()} thumbs (${plan.thumbCalls.toLocaleString()} calls)`);
            if (state.fetchOpts.details) parts.push(`${plan.needDetails.length.toLocaleString()} details (${plan.detailCalls.toLocaleString()} calls)`);
            if (state.fetchOpts.asset) {
                parts.push(plan.assetAutoSkipped
                    ? `models auto-skipped`
                    : `${plan.needAsset.length.toLocaleString()} models (${plan.assetCalls.toLocaleString()} calls)`);
            }
            const workPrefix = state.refetchCached ? 'Re-fetch work' : 'Uncached work';
            const skipHint = state.refetchCached
                ? ' (re-fetching cached items enabled).'
                : ' (already-cached items are skipped).';
            estBox.innerHTML =
                `<b>Target: ${targetName} (${plan.targetCount.toLocaleString()} items)</b><br>` +
                (plan.totalCalls > 0
                    ? `${workPrefix}: ${parts.join(' · ')} — <b>~${plan.totalCalls.toLocaleString()} API requests</b>${skipHint}`
                    : `All items in this target are already cached for the enabled API groups.`);
        }

        const assetGroup = dd.querySelector('.ruc-group-asset');
        const assetWarn = dd.querySelector('.ruc-asset-warn');
        if (assetGroup && assetWarn) {
            assetGroup.classList.toggle('is-autoskipped', plan.assetAutoSkipped);
            if (plan.assetAutoSkipped) {
                assetWarn.className = 'ruc-note is-warn ruc-asset-warn';
                assetWarn.textContent = `Auto-skipped for this target (${plan.rawNeedAssetCount.toLocaleString()} uncached > ${RBXM_AUTO_SKIP_LIMIT.toLocaleString()} limit) to prevent hundreds of thousands of assetdelivery requests, heavy bandwidth, and Roblox rate-limit blocks. Filter down to ≤${RBXM_AUTO_SKIP_LIMIT.toLocaleString()} items to inspect .rbxm models; Thumbnails & Details still run normally.`;
            } else if (state.fetchOpts.asset && plan.needAsset.length >= RBXM_SOFT_WARN_LIMIT) {
                assetWarn.className = 'ruc-note is-warn ruc-asset-warn';
                assetWarn.textContent = `Heads-up: Inspecting ${plan.needAsset.length.toLocaleString()} uncached models makes ~${plan.assetCalls.toLocaleString()} requests (${state.fetchOpts.checkTextureAlpha ? '4/item with texture PNG alpha' : '2/item'}). Consider Cautious pacing or narrowing your filter first.`;
            } else {
                assetWarn.className = 'ruc-note ruc-asset-warn ruc-hidden';
                assetWarn.textContent = '';
            }
        }

        const cacheStatsEl = dd.querySelector('.ruc-cache-stats');
        const totalKeys = getTotalCachedKeyCount();
        if (cacheStatsEl) {
            cacheStatsEl.textContent = `Cached: ${state.thumbCache.size.toLocaleString()} thumbs · ${state.detailsCache.size.toLocaleString()} details · ${state.assetCache.size.toLocaleString()} models (${totalKeys.toLocaleString()} unique items)`;
        }

        const expFetchedBtn = dd.querySelector('.ruc-export-fetched-btn');
        if (expFetchedBtn) expFetchedBtn.disabled = totalKeys === 0;

        const clrCacheBtn = dd.querySelector('.ruc-clear-cache-btn');
        if (clrCacheBtn) {
            clrCacheBtn.disabled = totalKeys === 0 || fetchJob.running;
            clrCacheBtn.classList.toggle('ruc-hidden', state.confirmClearCache);
        }

        const confirmBox = dd.querySelector('.ruc-confirm-box');
        if (confirmBox) confirmBox.classList.toggle('ruc-hidden', !state.confirmClearCache);
    }

    function refreshDropdownSummaryIfOpen() {
        if (!state.dropdownOpen) return;
        const dd = document.querySelector(`#${BAR_ID} .ruc-dropdown`);
        if (dd) updateDropdownDynamicSections(dd);
    }

    function buildFetchDropdown() {
        const dd = document.createElement('div');
        dd.className = 'ruc-dropdown';
        dd.addEventListener('click', (e) => e.stopPropagation());

        dd.innerHTML = `
            <div class="ruc-est-box"></div>
            <div class="ruc-group">
                <div class="ruc-group-head">
                    <span>Archive Info</span>
                    <span class="ruc-cost">already saved, no calls</span>
                </div>
                <div class="ruc-sub-list">
                    <label class="ruc-check" title="When Rolimon's posted the item in Discord, in your time zone. Not Roblox's creation date."><input type="checkbox" data-opt="showDate"> Date Rolimon's posted it</label>
                </div>
            </div>
            <div class="ruc-group">
                <label class="ruc-switch-row">
                    <span class="ruc-group-head">
                        <span>Thumbnails</span>
                        <span class="ruc-cost">1 call / 100 items</span>
                    </span>
                    <input type="checkbox" class="ruc-switch" data-opt="thumbs">
                </label>
            </div>
            <div class="ruc-group">
                <label class="ruc-switch-row">
                    <span class="ruc-group-head">
                        <span>Live Catalog Details</span>
                        <span class="ruc-cost">1 call / 100 items</span>
                    </span>
                    <input type="checkbox" class="ruc-switch" data-opt="details">
                </label>
                <div class="ruc-sub-hdr">Show on cards (no extra API calls)</div>
                <div class="ruc-sub-list">
                    <label class="ruc-check"><input type="checkbox" data-opt="showPrice"> Live price / sale status</label>
                    <label class="ruc-check"><input type="checkbox" data-opt="showStock"> Limited / remaining stock</label>
                    <label class="ruc-check"><input type="checkbox" data-opt="showFavorites"> Favorites count</label>
                    <label class="ruc-check"><input type="checkbox" data-opt="showDescription"> Description text</label>
                </div>
            </div>
            <div class="ruc-group ruc-group-asset">
                <label class="ruc-switch-row">
                    <span class="ruc-group-head">
                        <span>Model / .rbxm Inspection</span>
                        <span class="ruc-cost">1 lookup + 1 CDN / item</span>
                    </span>
                    <input type="checkbox" class="ruc-switch" data-opt="asset">
                </label>
                <div class="ruc-sub-hdr">Show on cards (no extra API calls)</div>
                <div class="ruc-sub-list">
                    <label class="ruc-check"><input type="checkbox" data-opt="showTransparency"> Transparency &amp; SurfaceAppearance AlphaMode</label>
                    <label class="ruc-check"><input type="checkbox" data-opt="showMaterials"> Non-default materials (Glass, ForceField, Neon)</label>
                    <label class="ruc-check"><input type="checkbox" data-opt="showEffects"> Embedded FX (ParticleEmitter, Highlight, Light)</label>
                </div>
                <div class="ruc-extra-api">
                    <label class="ruc-check"><input type="checkbox" data-opt="checkTextureAlpha"> Check texture transparency (PNG alpha) <span class="ruc-cost">(+2 calls/item)</span></label>
                    <div class="ruc-note" style="margin-top:3px;padding-left:20px;">Recommended — real transparent UGC often uses PNG texture alpha with model Transparency = 0. Contiguous translucent areas (≥2% interior pixels) are tagged <b>Transparent</b>, while thin UV edge bleed is separated as <b>Edge Alpha</b>.</div>
                </div>
                <div class="ruc-note ruc-asset-warn ruc-hidden"></div>
            </div>
            <div class="ruc-group">
                <label class="ruc-switch-row">
                    <span>Re-fetch already cached items</span>
                    <input type="checkbox" class="ruc-switch ruc-refetch-toggle">
                </label>
                <div class="ruc-note">Off by default so fetching skips items already in your cache or Library sidecars. Turn on to refresh live prices, off-sale status, or deletions—newer live fetches automatically override older Library sidecars (resets to off on reload).</div>
            </div>
            <div class="ruc-group">
                <div class="ruc-group-title">
                    <span>Bulk Fetch Pacing</span>
                    <select class="ruc-select ruc-pace-sel" style="height:26px;font-size:11.5px;">
                        <option value="cautious">${PACE_PROFILES.cautious.label}</option>
                        <option value="safe">${PACE_PROFILES.safe.label}</option>
                        <option value="faster">${PACE_PROFILES.faster.label}</option>
                    </select>
                </div>
                <div class="ruc-note">Roblox rate-limits catalog and assetdelivery requests. HTTP 429 responses trigger an automatic escalating cooldown countdown instead of retrying immediately.</div>
            </div>
            <div class="ruc-group">
                <label class="ruc-switch-row">
                    <span>Save live fetches in browser (IndexedDB)</span>
                    <input type="checkbox" class="ruc-switch ruc-save-local-toggle">
                </label>
                <div class="ruc-note">Persists thumbnails, catalog details, and .rbxm inspections fetched with the <b>Fetch</b> button across reloads. Imported sidecar files are managed separately in <b>Library</b>.</div>
                <div class="ruc-note ruc-cache-stats" style="font-variant-numeric:tabular-nums;"></div>
                <div class="ruc-cache-actions">
                    <button type="button" class="ruc-btn ruc-export-fetched-btn" title="Export fetched thumbnails, details, and .rbxm summaries as a separate sidecar JSON">Export Fetched</button>
                    <button type="button" class="ruc-btn ruc-btn-danger ruc-clear-cache-btn">Clear Saved Cache</button>
                </div>
                <div class="ruc-confirm-box ruc-hidden">
                    <span>Clear all saved fetched data?</span>
                    <button type="button" class="ruc-btn ruc-confirm-no">No</button>
                    <button type="button" class="ruc-btn ruc-btn-danger-solid ruc-confirm-yes">Yes</button>
                </div>
            </div>
        `;

        dd.querySelectorAll('input[data-opt]').forEach((inp) => {
            const key = inp.dataset.opt;
            inp.checked = Boolean(state.fetchOpts[key]);
            inp.addEventListener('change', () => {
                state.fetchOpts[key] = inp.checked;
                savePrefs();
                updateDropdownDynamicSections(dd);
                if (state.items.length > 0 && key.startsWith('show')) {
                    patchAllRenderedCards();
                }
            });
        });

        const refetchToggle = dd.querySelector('.ruc-refetch-toggle');
        refetchToggle.checked = Boolean(state.refetchCached);
        refetchToggle.addEventListener('change', () => {
            state.refetchCached = Boolean(refetchToggle.checked);
            updateDropdownDynamicSections(dd);
        });

        const paceSel = dd.querySelector('.ruc-pace-sel');
        paceSel.value = state.pace;
        paceSel.addEventListener('change', (e) => {
            if (PACE_PROFILES[e.target.value]) {
                state.pace = e.target.value;
                savePrefs();
            }
        });

        const localToggle = dd.querySelector('.ruc-save-local-toggle');
        localToggle.checked = state.saveLocal;
        localToggle.addEventListener('change', async () => {
            state.saveLocal = localToggle.checked;
            savePrefs();
            if (state.saveLocal) {
                const loaded = await idbLoadAll();
                await idbPersistAllCurrent();
                setBusy(
                    loaded > 0
                        ? `Local browser cache enabled — restored ${loaded.toLocaleString()} saved entries from IndexedDB.`
                        : 'Local browser cache enabled — fetched data will persist in IndexedDB.',
                    'ok',
                );
                if (loaded > 0 && state.items.length > 0) rerenderGridPreserveScroll();
            } else {
                setBusy('Local browser cache paused — new fetches stay in RAM only (existing IndexedDB data kept until cleared).', 'normal');
            }
            syncFetchControlsUI();
            updateDropdownDynamicSections(dd);
        });

        dd.querySelector('.ruc-export-fetched-btn').addEventListener('click', exportFetchedCacheJSON);

        dd.querySelector('.ruc-clear-cache-btn').addEventListener('click', () => {
            state.confirmClearCache = true;
            updateDropdownDynamicSections(dd);
        });
        dd.querySelector('.ruc-confirm-no').addEventListener('click', () => {
            state.confirmClearCache = false;
            updateDropdownDynamicSections(dd);
        });
        dd.querySelector('.ruc-confirm-yes').addEventListener('click', async () => {
            state.confirmClearCache = false;
            state.thumbCache.clear();
            state.detailsCache.clear();
            state.assetCache.clear();
            state.liveFetchedKeys.clear();
            for (const f of state.loadedFetchedFiles) {
                if (f.libraryId) state.loadedLibraryIds.delete(f.libraryId);
            }
            state.loadedFetchedFiles = [];
            await idbClearAll();
            setBusy('Cleared all live fetched cache data (saved Library sidecars remain available in Library).', 'ok');
            syncFetchControlsUI();
            updateDropdownDynamicSections(dd);
            if (state.items.length > 0) rerenderGridPreserveScroll();
        });

        updateDropdownDynamicSections(dd);
        return dd;
    }

    const SALE_FILTER_LABELS = {
        onsale: 'On Sale',
        offsale: 'Off Sale',
        unavailable: 'Hidden / Deleted',
        'not-onsale': 'Not On Sale',
    };
    const SORT_LABELS = {
        newest: 'Sort: Newest',
        oldest: 'Sort: Oldest',
        'price-asc': 'Sort: Price ↑',
        'price-desc': 'Sort: Price ↓',
        creator: 'Sort: Creator',
    };

    function captureCurrentFilters() {
        return {
            search: state.search,
            scope: state.scope,
            wholeWords: state.wholeWords,
            types: Array.from(state.types),
            saleFilter: state.saleFilter,
            priceMode: state.priceMode,
            maxPrice: state.maxPrice,
            dateStart: state.dateStart,
            dateEnd: state.dateEnd,
            transparencyFilter: state.transparencyFilter,
            sort: state.sort,
        };
    }

    function describeBookmarkFilters(f) {
        if (!f || typeof f !== 'object') return ['Sort: Newest'];
        const tags = [];
        if (f.search && f.search.trim()) {
            const scopeTag = f.scope && f.scope !== 'all' ? `${f.scope}: ` : '';
            tags.push(`"${scopeTag}${f.search.trim()}"${f.wholeWords === true ? ' (whole words)' : ''}`);
        }
        if (f.saleFilter && f.saleFilter !== 'all') {
            tags.push(SALE_FILTER_LABELS[f.saleFilter] || f.saleFilter);
        }
        if (f.priceMode === 'free') {
            tags.push('Free only');
        } else if (f.priceMode === 'max' && f.maxPrice !== '' && f.maxPrice != null) {
            tags.push(`Max R$ ${f.maxPrice}`);
        }
        if (f.dateStart || f.dateEnd) {
            tags.push(`${f.dateStart || '…'} → ${f.dateEnd || '…'}`);
        }
        if (f.transparencyFilter && f.transparencyFilter !== 'all') {
            tags.push(`Transp: ${f.transparencyFilter}`);
        }
        if (Array.isArray(f.types) && f.types.length > 0) {
            const shown = f.types.slice(0, 3).map(formatTypeLabel);
            if (f.types.length > 3) shown.push(`+${f.types.length - 3} more`);
            tags.push(shown.join(', '));
        }
        tags.push(SORT_LABELS[f.sort] || 'Sort: Newest');
        return tags;
    }

    function buildDefaultBookmarkName(item, index, filters) {
        const pos = `#${(index + 1).toLocaleString()}`;
        if (filters.search && filters.search.trim()) {
            return `${filters.search.trim().slice(0, 28)} · ${pos}`;
        }
        if (filters.types.length === 1) {
            return `${formatTypeLabel(filters.types[0])} · ${pos}`;
        }
        return `${item.name.slice(0, 30)} · ${pos}`;
    }

    function flashCardEl(cardEl) {
        if (!cardEl || !cardEl.isConnected) return;
        cardEl.classList.remove('ruc-bm-flash');
        void cardEl.offsetWidth;
        cardEl.classList.add('ruc-bm-flash');
        setTimeout(() => cardEl.classList.remove('ruc-bm-flash'), 3300);
    }

    function syncBookmarkPickUI() {
        const mode = state.bookmarkPickMode;
        const grid = document.getElementById(GRID_ID);
        if (grid) grid.classList.toggle('ruc-bm-pick-mode', Boolean(mode));

        const bmBtn = document.querySelector(`#${BAR_ID} .ruc-bm-menu-btn`);
        if (bmBtn) bmBtn.classList.toggle('ruc-btn-primary', Boolean(mode));

        const banner = document.querySelector(`#${BAR_ID} .ruc-pick-banner`);
        if (!banner) return;
        if (!mode) {
            banner.classList.add('ruc-hidden');
            banner.innerHTML = '';
            return;
        }

        let promptHtml;
        if (mode.kind === 'overwrite') {
            const targetBm = state.bookmarks.find((b) => b.id === mode.id);
            const bmName = targetBm ? targetBm.name : 'bookmark';
            promptHtml = `<span><b>Overwrite "${escapeHtml(bmName)}":</b> Click any tile to set its new anchor (saves your current filters &amp; sort too).</span>`;
        } else if (mode.name) {
            promptHtml = `<span><b>Save "${escapeHtml(mode.name)}":</b> Click any tile to anchor this bookmark (links are paused while picking).</span>`;
        } else {
            promptHtml = '<span><b>Bookmark Mode:</b> Click any tile to anchor your position &amp; current filters (links are paused while picking).</span>';
        }

        banner.classList.remove('ruc-hidden');
        banner.innerHTML = `${promptHtml}<button type="button" class="ruc-btn ruc-pick-cancel" style="height:26px;">Cancel (Esc)</button>`;
        banner.querySelector('.ruc-pick-cancel')?.addEventListener('click', () => {
            setBookmarkPickMode(null);
            setBusy('Bookmark picking canceled.', 'normal');
        });
    }

    function setBookmarkPickMode(mode) {
        state.bookmarkPickMode = mode || null;
        if (mode) {
            state.bookmarksOpen = false;
            state.dropdownOpen = false;
            state.libraryOpen = false;
            state.confirmClearCache = false;
            state.confirmBookmarkDeleteId = null;
            state.confirmDeleteLibId = null;
            state.renamingLibId = null;
            document.querySelector(`#${BAR_ID} .ruc-bm-dropdown`)?.remove();
            document.querySelector(`#${BAR_ID} .ruc-lib-dropdown`)?.remove();
            document.querySelector(`#${BAR_ID} .ruc-dropdown:not(.ruc-bm-dropdown):not(.ruc-lib-dropdown)`)?.remove();
        }
        syncBookmarkPickUI();
    }

    function handleBookmarkTilePick(cardEl) {
        const mode = state.bookmarkPickMode;
        if (!mode || !cardEl) return;

        const tileKey = cardEl.dataset.key;
        const filtered = getFilteredSortedItems();
        const index = filtered.findIndex((it) => it.key === tileKey);
        if (index === -1) return;

        const item = filtered[index];
        const total = filtered.length;
        const filters = captureCurrentFilters();

        if (mode.kind === 'overwrite') {
            const idx = state.bookmarks.findIndex((b) => b.id === mode.id);
            if (idx !== -1) {
                const bm = state.bookmarks[idx];
                bm.tileKey = item.key;
                bm.tileName = item.name;
                bm.index = index;
                bm.total = total;
                bm.filters = filters;
                bm.updatedAt = Date.now();
                state.bookmarks.splice(idx, 1);
                state.bookmarks.unshift(bm);
                saveBookmarks();
                setBookmarkPickMode(null);
                flashCardEl(cardEl);
                setBusy(`Updated bookmark "${bm.name}" → ${item.name} (#${(index + 1).toLocaleString()} / ${total.toLocaleString()}).`, 'ok');
                return;
            }
            setBookmarkPickMode(null);
            return;
        }

        const bm = {
            id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: mode.name || buildDefaultBookmarkName(item, index, filters),
            tileKey: item.key,
            tileName: item.name,
            index,
            total,
            filters,
            updatedAt: Date.now(),
        };
        state.bookmarks.unshift(bm);
        saveBookmarks();
        syncBookmarksButton();
        setBookmarkPickMode(null);
        flashCardEl(cardEl);
        setBusy(`Saved bookmark "${bm.name}" → ${item.name} (#${(index + 1).toLocaleString()} / ${total.toLocaleString()}).`, 'ok');
    }

    function formatBookmarkTime(ts) {
        if (!ts) return '';
        try {
            return new Date(ts).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
            });
        } catch {
            return '';
        }
    }

    function syncBookmarksButton() {
        const countEl = document.querySelector(`#${BAR_ID} .ruc-bm-count`);
        if (countEl) {
            countEl.textContent = state.bookmarks.length > 0 ? `(${state.bookmarks.length})` : '';
        }
    }

    function filtersMatchState(f) {
        if (!f) return false;
        const bmTypes = Array.isArray(f.types) ? f.types : [];
        return (
            (f.search || '') === state.search &&
            (f.scope || 'all') === state.scope &&
            (!f.search || (f.wholeWords === true) === state.wholeWords) &&
            (f.saleFilter || 'all') === state.saleFilter &&
            (f.priceMode || 'all') === state.priceMode &&
            String(f.maxPrice ?? '') === String(state.maxPrice ?? '') &&
            (f.dateStart || '') === state.dateStart &&
            (f.dateEnd || '') === state.dateEnd &&
            (f.transparencyFilter || 'all') === state.transparencyFilter &&
            (f.sort || 'newest') === state.sort &&
            bmTypes.length === state.types.size &&
            bmTypes.every((t) => state.types.has(t))
        );
    }

    async function jumpToBookmark(bm) {
        if (!bm) return;
        const f = bm.filters || {};
        const needsFilterChange = !filtersMatchState(f);

        if (state.bookmarkPickMode) setBookmarkPickMode(null);
        state.bookmarksOpen = false;
        state.confirmBookmarkDeleteId = null;
        document.querySelector(`#${BAR_ID} .ruc-bm-dropdown`)?.remove();

        if (needsFilterChange) {
            state.search = f.search || '';
            state.scope = f.scope || 'all';
            if (f.search) state.wholeWords = f.wholeWords === true;
            state.types = new Set(Array.isArray(f.types) ? f.types : []);
            state.saleFilter = f.saleFilter || 'all';
            state.priceMode = f.priceMode || 'all';
            state.maxPrice = f.maxPrice ?? '';
            state.dateStart = f.dateStart || '';
            state.dateEnd = f.dateEnd || '';
            state.transparencyFilter = f.transparencyFilter || 'all';
            state.sort = f.sort || 'newest';
        }

        if (state.items.length === 0) {
            renderArchiveView();
            setBusy(`Restored filters from "${bm.name}" — import an archive JSON, then click Jump to scroll to the saved tile.`, 'warn');
            return;
        }

        if (needsFilterChange) {
            renderArchiveView();
        }

        const token = ++activeJumpToken;
        const filtered = getFilteredSortedItems();
        if (!filtered.length) {
            setBusy(`Restored "${bm.name}", but 0 items match these filters in the loaded archive.`, 'warn');
            return;
        }

        let targetIdx = bm.tileKey ? filtered.findIndex((it) => it.key === bm.tileKey) : -1;
        const exactMatch = targetIdx !== -1;
        if (!exactMatch) {
            targetIdx = Math.max(0, Math.min(filtered.length - 1, Number(bm.index) || 0));
        }

        const neededCount = Math.min(filtered.length, Math.max(CHUNK_SIZE, targetIdx + CHUNK_SIZE));
        if (state.renderedCount < neededCount) {
            setBusy(`Jumping to "${bm.name}" (#${(targetIdx + 1).toLocaleString()})…`, 'normal');
            while (state.renderedCount < neededCount) {
                if (token !== activeJumpToken) return;
                const step = Math.min(400, neededCount - state.renderedCount);
                renderChunks(filtered, false, step);
                await new Promise((r) => requestAnimationFrame(r));
            }
        }

        if (token !== activeJumpToken) return;

        const grid = document.getElementById(GRID_ID);
        const targetItem = filtered[targetIdx];
        const cardEl = grid?.querySelector(`li.ruc-card-wrap[data-key="${CSS.escape(targetItem.key)}"]`);

        if (cardEl) {
            const alignCard = () => {
                if (token !== activeJumpToken || !cardEl.isConnected) return;
                const dock = document.getElementById('ruc-bar-dock');
                const dockBottom = dock ? Math.round(dock.getBoundingClientRect().bottom) : 0;
                const y = window.scrollY + cardEl.getBoundingClientRect().top - (dockBottom + 12);
                window.scrollTo({ top: Math.max(0, y), behavior: 'auto' });
            };
            alignCard();
            requestAnimationFrame(() => {
                alignCard();
                if (token !== activeJumpToken || !cardEl.isConnected) return;
                flashCardEl(cardEl);
            });
            setTimeout(alignCard, 90);
        }

        if (exactMatch) {
            setBusy(`Jumped to "${bm.name}" — ${targetItem.name} (#${(targetIdx + 1).toLocaleString()} / ${filtered.length.toLocaleString()}).`, 'ok');
        } else {
            setBusy(`Restored "${bm.name}" — exact tile wasn't in results, jumped to #${(targetIdx + 1).toLocaleString()} / ${filtered.length.toLocaleString()}.`, 'warn');
        }
    }

    const BOOKMARK_SCOPES = ['all', 'name', 'creator', 'id'];
    const BOOKMARK_PRICE_MODES = ['all', 'free', 'max'];
    const BOOKMARK_TRANSPARENCY = ['all', 'transparent', 'texture-alpha', 'opaque', 'inspected'];
    let bookmarkFileInputEl = null;

    // Bookmark files can come from anyone, so only known fields with expected values are kept
    function sanitizeImportedBookmark(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
        const oneOf = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);
        const count = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
        const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');

        const tileKey = text(raw.tileKey, 100);
        const index = count(raw.index);
        if (!tileKey && index === null) return null;

        const f = raw.filters && typeof raw.filters === 'object' ? raw.filters : {};
        const maxPrice = f.maxPrice === '' || f.maxPrice == null ? NaN : Number(f.maxPrice);
        const tileName = text(raw.tileName, 200);
        return {
            id: typeof raw.id === 'string' && /^[\w-]{1,64}$/.test(raw.id) ? raw.id : `bm_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
            name: text(raw.name, 200) || tileName || 'Imported bookmark',
            tileKey,
            tileName,
            index: index ?? 0,
            total: count(raw.total) ?? 0,
            filters: {
                search: text(f.search, 200),
                scope: oneOf(f.scope, BOOKMARK_SCOPES, 'all'),
                wholeWords: f.wholeWords === true,
                types: Array.isArray(f.types) ? f.types.filter((t) => typeof t === 'string' && t).slice(0, 200) : [],
                saleFilter: oneOf(f.saleFilter, Object.keys(SALE_FILTER_LABELS), 'all'),
                priceMode: oneOf(f.priceMode, BOOKMARK_PRICE_MODES, 'all'),
                maxPrice: maxPrice >= 0 && Number.isFinite(maxPrice) ? String(maxPrice) : '',
                dateStart: day(f.dateStart),
                dateEnd: day(f.dateEnd),
                transparencyFilter: oneOf(f.transparencyFilter, BOOKMARK_TRANSPARENCY, 'all'),
                sort: oneOf(f.sort, Object.keys(SORT_LABELS), 'newest'),
            },
            updatedAt: Math.min(count(raw.updatedAt) ?? 0, Date.now()),
        };
    }

    // Returns null when the file isn't a bookmarks backup. A repeated bookmark keeps its newest copy.
    function parseBookmarkBackup(parsed) {
        if (parsed?.format !== 'ruc-bookmarks' || !Array.isArray(parsed.bookmarks)) return null;
        return mergeBookmarks([], parsed.bookmarks.map(sanitizeImportedBookmark).filter(Boolean));
    }

    function mergeBookmarks(current, incoming) {
        const byId = new Map(current.map((b) => [b.id, b]));
        for (const bm of incoming) {
            const existing = byId.get(bm.id);
            if (!existing || (bm.updatedAt || 0) > (existing.updatedAt || 0)) byId.set(bm.id, bm);
        }
        return Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }

    function formatBookmarkCount(n) {
        return `${n.toLocaleString()} bookmark${n === 1 ? '' : 's'}`;
    }

    function exportBookmarksJSON() {
        if (!state.bookmarks.length) return;
        const payload = {
            format: 'ruc-bookmarks',
            version: SCRIPT_VERSION,
            exportedAt: new Date().toISOString(),
            count: state.bookmarks.length,
            bookmarks: state.bookmarks,
        };
        const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `rolimons-ugc-bookmarks_${payload.exportedAt.slice(0, 10)}_${payload.count}.json`;
        a.click(); // not added to the page, so this click doesn't close the open dropdown
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        setBusy(`Exported ${formatBookmarkCount(payload.count)}.`, 'ok');
    }

    function applyBookmarkImport(incoming, replace) {
        const before = new Map(state.bookmarks.map((b) => [b.id, b]));
        state.pendingBookmarkImport = null;
        state.confirmBookmarkDeleteId = null;
        state.bookmarks = replace ? incoming : mergeBookmarks(state.bookmarks, incoming);
        saveBookmarks();
        syncBookmarksButton();
        if (replace) {
            setBusy(`Replaced your bookmarks with ${formatBookmarkCount(incoming.length)} from the file.`, 'ok');
            return;
        }
        const added = state.bookmarks.filter((b) => !before.has(b.id)).length;
        const updated = state.bookmarks.filter((b) => before.has(b.id) && before.get(b.id) !== b).length;
        setBusy(
            added || updated
                ? `Imported bookmarks: ${added.toLocaleString()} added${updated ? `, ${updated.toLocaleString()} updated` : ''}.`
                : 'You already have every bookmark in that file.',
            'ok',
        );
    }

    // With no bookmarks yet there is nothing to overwrite, so import right away; otherwise ask Merge or Replace
    function stageBookmarkImport(incoming) {
        if (!incoming.length) {
            setBusy('That bookmarks file has no usable bookmarks.', 'warn');
        } else if (!state.bookmarks.length) {
            applyBookmarkImport(incoming, false);
        } else {
            state.pendingBookmarkImport = incoming;
            state.bookmarksOpen = true;
            state.dropdownOpen = false;
            state.libraryOpen = false;
            setBusy(`Found ${formatBookmarkCount(incoming.length)} — choose Merge or Replace in Bookmarks.`, 'normal');
        }
    }

    // Slide open menus left when they would run past the right edge of the window
    function keepDropdownsOnScreen() {
        const margin = 12;
        document.querySelectorAll(`#${BAR_ID} .ruc-dropdown`).forEach((dd) => {
            dd.style.left = '0px';
            const rect = dd.getBoundingClientRect();
            const overflow = rect.right - (document.documentElement.clientWidth - margin);
            if (overflow > 0) dd.style.left = `${-Math.min(overflow, Math.max(0, rect.left - margin))}px`;
        });
    }

    function openDropdown(wrapSelector, dd) {
        document.querySelector(`#${BAR_ID} ${wrapSelector}`)?.appendChild(dd);
        keepDropdownsOnScreen();
    }

    function refreshBookmarksDropdown() {
        document.querySelector(`#${BAR_ID} .ruc-bm-dropdown`)?.remove();
        if (state.bookmarksOpen) {
            openDropdown('.ruc-bm-wrap', buildBookmarksDropdown());
        }
    }

    function pickBookmarkFile() {
        if (!bookmarkFileInputEl) {
            // Kept out of the page so its click doesn't close the open dropdown
            bookmarkFileInputEl = document.createElement('input');
            bookmarkFileInputEl.type = 'file';
            bookmarkFileInputEl.accept = '.json,application/json';
            bookmarkFileInputEl.addEventListener('change', async () => {
                const file = bookmarkFileInputEl.files?.[0];
                bookmarkFileInputEl.value = '';
                if (!file) return;
                let incoming = null;
                try {
                    incoming = parseBookmarkBackup(JSON.parse(await file.text()));
                } catch {}
                if (incoming) {
                    stageBookmarkImport(incoming);
                } else {
                    setBusy(`"${file.name}" isn't a bookmarks file. Use Import JSONs for archives and fetched data.`, 'error');
                }
                refreshBookmarksDropdown();
            });
        }
        bookmarkFileInputEl.click();
    }

    function buildBookmarksDropdown() {
        const dd = document.createElement('div');
        dd.className = 'ruc-dropdown ruc-bm-dropdown';
        dd.addEventListener('click', (e) => e.stopPropagation());

        const renderContent = () => {
            const hasTiles = state.items.length > 0 && getFilteredSortedItems().length > 0;
            const currentFilters = captureCurrentFilters();
            const currentTags = describeBookmarkFilters(currentFilters);

            const saveInfoHtml = !state.items.length
                ? '<div class="ruc-note">Import an archive JSON to save a bookmarked tile &amp; filter position.</div>'
                : (!hasTiles
                    ? '<div class="ruc-note">No matching tiles under current filters to bookmark.</div>'
                    : `
                        <div class="ruc-note">Click <b>Pick Tile</b>, then click any item tile to anchor this bookmark along with your active filters:</div>
                        <div class="ruc-bm-pills">${currentTags.map((t) => `<span class="ruc-pill">${escapeHtml(t)}</span>`).join('')}</div>
                    `);

            const listHtml = state.bookmarks.length === 0
                ? '<div class="ruc-bm-empty">No saved bookmarks yet. Click <b>Pick Tile</b> above and click the tile where you left off.</div>'
                : state.bookmarks.map((bm) => {
                    const tags = describeBookmarkFilters(bm.filters);
                    const posText = Number.isFinite(bm.index)
                        ? `#${(bm.index + 1).toLocaleString()}${bm.total ? ` / ${Number(bm.total).toLocaleString()}` : ''}`
                        : '';
                    const confirmingDel = state.confirmBookmarkDeleteId === bm.id;
                    const actionsHtml = confirmingDel
                        ? `
                            <div class="ruc-confirm-box">
                                <span>Delete this bookmark?</span>
                                <button type="button" class="ruc-btn ruc-bm-cancel" data-id="${escapeHtml(bm.id)}">Cancel</button>
                                <button type="button" class="ruc-btn ruc-btn-danger-solid ruc-bm-confirm-del" data-id="${escapeHtml(bm.id)}">Delete</button>
                            </div>
                        `
                        : `
                            <div class="ruc-bm-actions">
                                <button type="button" class="ruc-btn ruc-btn-primary ruc-bm-jump" data-id="${escapeHtml(bm.id)}" title="Restore filters &amp; scroll to this tile">Jump</button>
                                <button type="button" class="ruc-btn ruc-bm-overwrite" data-id="${escapeHtml(bm.id)}" ${hasTiles ? '' : 'disabled'} style="margin-left:auto;" title="Pick a new tile to overwrite this bookmark's position &amp; filters">Overwrite</button>
                                <button type="button" class="ruc-btn ruc-btn-danger ruc-bm-del" data-id="${escapeHtml(bm.id)}" title="Delete this bookmark">Del</button>
                            </div>
                        `;
                    return `
                        <div class="ruc-bm-item">
                            <div class="ruc-bm-item-head">
                                <span class="ruc-bm-item-name" title="${escapeHtml(bm.name)}">${escapeHtml(bm.name)}</span>
                                <span class="ruc-bm-item-time">${escapeHtml(formatBookmarkTime(bm.updatedAt))}</span>
                            </div>
                            <div class="ruc-bm-item-tile" title="${escapeHtml(bm.tileName || '')}">Tile: ${escapeHtml(bm.tileName || bm.tileKey || 'Unknown')}${posText ? ` · ${posText}` : ''}</div>
                            <div class="ruc-bm-pills">${tags.map((t) => `<span class="ruc-pill">${escapeHtml(t)}</span>`).join('')}</div>
                            ${actionsHtml}
                        </div>
                    `;
                }).join('');

            const pendingHtml = state.pendingBookmarkImport
                ? `
                    <div class="ruc-confirm-box">
                        <span>Import ${formatBookmarkCount(state.pendingBookmarkImport.length)}? <b>Replace</b> deletes your current ones.</span>
                        <button type="button" class="ruc-btn ruc-bm-import-cancel">Cancel</button>
                        <button type="button" class="ruc-btn ruc-btn-primary ruc-bm-import-merge" title="Keep your bookmarks and add the ones from the file">Merge</button>
                        <button type="button" class="ruc-btn ruc-btn-danger-solid ruc-bm-import-replace" title="Delete your current bookmarks and use the ones from the file">Replace</button>
                    </div>
                `
                : '';

            dd.innerHTML = `
                <div class="ruc-group">
                    <div class="ruc-group-title"><span>Save Position Bookmark</span></div>
                    ${saveInfoHtml}
                    <div class="ruc-bm-save-row" style="margin-top:3px;">
                        <input type="text" class="ruc-input ruc-bm-name" style="flex:1;min-width:0;" placeholder="Bookmark name (optional)..." ${hasTiles ? '' : 'disabled'}>
                        <button type="button" class="ruc-btn ruc-btn-primary ruc-bm-pick-btn" ${hasTiles ? '' : 'disabled'}>Pick Tile</button>
                    </div>
                </div>
                ${pendingHtml}
                <div class="ruc-bm-tools">
                    <div class="ruc-group-title"><span>Saved Bookmarks</span></div>
                    <button type="button" class="ruc-btn ruc-bm-import" title="Import bookmarks from a bookmarks JSON file">Import</button>
                    <button type="button" class="ruc-btn ruc-bm-export" ${state.bookmarks.length ? '' : 'disabled'} title="Save all bookmarks to a JSON file">Export</button>
                </div>
                <div class="ruc-bm-list">${listHtml}</div>
            `;

            dd.querySelector('.ruc-bm-import').addEventListener('click', pickBookmarkFile);
            dd.querySelector('.ruc-bm-export').addEventListener('click', exportBookmarksJSON);
            dd.querySelector('.ruc-bm-import-cancel')?.addEventListener('click', () => {
                state.pendingBookmarkImport = null;
                setBusy('Bookmark import canceled.', 'normal');
                renderContent();
            });
            dd.querySelector('.ruc-bm-import-merge')?.addEventListener('click', () => {
                applyBookmarkImport(state.pendingBookmarkImport, false);
                renderContent();
            });
            dd.querySelector('.ruc-bm-import-replace')?.addEventListener('click', () => {
                applyBookmarkImport(state.pendingBookmarkImport, true);
                renderContent();
            });

            const nameInput = dd.querySelector('.ruc-bm-name');
            const startNewPick = () => {
                if (!hasTiles) return;
                const customName = (nameInput?.value || '').trim();
                setBookmarkPickMode({ kind: 'new', name: customName });
            };

            dd.querySelector('.ruc-bm-pick-btn')?.addEventListener('click', startNewPick);
            nameInput?.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    startNewPick();
                }
            });

            dd.querySelectorAll('.ruc-bm-jump').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const bm = state.bookmarks.find((b) => b.id === btn.dataset.id);
                    if (bm) jumpToBookmark(bm);
                });
            });

            dd.querySelectorAll('.ruc-bm-overwrite').forEach((btn) => {
                btn.addEventListener('click', () => {
                    if (!hasTiles) return;
                    setBookmarkPickMode({ kind: 'overwrite', id: btn.dataset.id });
                });
            });

            dd.querySelectorAll('.ruc-bm-del').forEach((btn) => {
                btn.addEventListener('click', () => {
                    state.confirmBookmarkDeleteId = btn.dataset.id;
                    renderContent();
                });
            });

            dd.querySelectorAll('.ruc-bm-cancel').forEach((btn) => {
                btn.addEventListener('click', () => {
                    state.confirmBookmarkDeleteId = null;
                    renderContent();
                });
            });

            dd.querySelectorAll('.ruc-bm-confirm-del').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const idx = state.bookmarks.findIndex((b) => b.id === btn.dataset.id);
                    state.confirmBookmarkDeleteId = null;
                    if (idx !== -1) {
                        const removed = state.bookmarks.splice(idx, 1)[0];
                        saveBookmarks();
                        syncBookmarksButton();
                        setBusy(`Deleted bookmark "${removed.name}".`, 'ok');
                    }
                    renderContent();
                });
            });
        };

        renderContent();
        return dd;
    }

    function syncLibraryButton() {
        const btn = document.querySelector(`#${BAR_ID} .ruc-lib-menu-btn`);
        if (!btn) return;
        const countEl = btn.querySelector('.ruc-lib-count');
        if (countEl) {
            countEl.textContent = state.libraryFiles.length > 0 ? `(${state.libraryFiles.length})` : '';
        }
        const dot = btn.querySelector('.ruc-dot-green');
        if (dot) {
            dot.classList.toggle('ruc-hidden', !state.libraryFiles.some((f) => f.autoLoad));
        }
    }

    function renderLibraryPanel(container, { inDropdown = false } = {}) {
        if (!container) return;

        const archives = state.libraryFiles.filter((f) => f.kind === 'archive');
        const fetched = state.libraryFiles.filter((f) => f.kind === 'fetched');
        const ramOnlyArchives = state.loadedFiles.filter((f) => !f.libraryId || !state.libraryFiles.some((m) => m.id === f.libraryId));
        const ramOnlyFetched = state.loadedFetchedFiles.filter((f) => !f.libraryId || !state.libraryFiles.some((m) => m.id === f.libraryId));

        const unloadedIds = state.libraryFiles
            .filter((f) => !state.loadedLibraryIds.has(f.id))
            .map((f) => f.id);
        for (const id of Array.from(state.librarySelectedIds)) {
            if (!unloadedIds.includes(id)) state.librarySelectedIds.delete(id);
        }
        const selectedCount = state.librarySelectedIds.size;

        const renderSavedRow = (f) => {
            const loaded = state.loadedLibraryIds.has(f.id);
            const checked = !loaded && state.librarySelectedIds.has(f.id);
            const confirmingDel = state.confirmDeleteLibId === f.id;
            const renaming = state.renamingLibId === f.id;
            const nameTip = (f.fileName && f.fileName !== f.name) ? `${f.name} (${f.fileName})` : f.name;
            const metaText = `${Number(f.count || 0).toLocaleString()} items${f.sizeBytes ? ` · ${formatBytes(f.sizeBytes)}` : ''}`;

            return `
                <div class="ruc-lib-row ${loaded ? 'is-loaded' : ''}">
                    <div class="ruc-lib-row-main">
                        <input type="checkbox" class="ruc-lib-cb" data-id="${escapeHtml(f.id)}" ${checked ? 'checked' : ''} ${loaded ? 'disabled' : ''} title="${loaded ? 'Already loaded in RAM' : 'Select to load'}">
                        <div class="ruc-lib-info">
                            <div class="ruc-lib-name-line">
                                <span class="ruc-lib-name" title="${escapeHtml(nameTip)}">${escapeHtml(f.name)}</span>
                                <span class="ruc-lib-status ${loaded ? 'is-loaded' : ''}">${loaded ? 'Loaded' : 'Not loaded'}</span>
                            </div>
                            <span class="ruc-lib-meta">${escapeHtml(metaText)}</span>
                        </div>
                        <div class="ruc-lib-row-btns">
                            <button type="button" class="ruc-btn ruc-lib-auto-btn ${f.autoLoad ? 'is-on' : ''}" data-id="${escapeHtml(f.id)}" title="Automatically load this file when opening UGC Archive on page reload">Auto${f.autoLoad ? ': On' : ''}</button>
                            <button type="button" class="ruc-btn ${loaded ? '' : 'ruc-btn-primary'} ruc-lib-load-one" data-id="${escapeHtml(f.id)}" ${loaded ? 'disabled' : ''}>${loaded ? 'Loaded' : 'Load'}</button>
                            <button type="button" class="ruc-btn ruc-lib-rename-btn" data-id="${escapeHtml(f.id)}" title="Rename display label (keeps file data intact)">Rename</button>
                            <button type="button" class="ruc-btn ruc-btn-danger ruc-lib-del-btn" data-id="${escapeHtml(f.id)}" title="Remove from browser IndexedDB storage">Del</button>
                        </div>
                    </div>
                    ${renaming ? `
                        <div class="ruc-bm-save-row">
                            <input type="text" class="ruc-input ruc-lib-rename-input" style="flex:1;min-width:0;height:26px;" value="${escapeHtml(f.name)}" data-id="${escapeHtml(f.id)}" placeholder="Display name...">
                            <button type="button" class="ruc-btn ruc-btn-primary ruc-lib-rename-save" style="height:26px;font-size:11px;" data-id="${escapeHtml(f.id)}">Save</button>
                            <button type="button" class="ruc-btn ruc-lib-rename-cancel" style="height:26px;font-size:11px;">Cancel</button>
                        </div>
                    ` : ''}
                    ${confirmingDel ? `
                        <div class="ruc-confirm-box">
                            <span>Delete "${escapeHtml(f.name)}" from browser storage?</span>
                            <button type="button" class="ruc-btn ruc-lib-del-cancel">Cancel</button>
                            <button type="button" class="ruc-btn ruc-btn-danger-solid ruc-lib-del-confirm" data-id="${escapeHtml(f.id)}">Delete</button>
                        </div>
                    ` : ''}
                </div>
            `;
        };

        const renderRamOnlyRow = (f) => `
            <div class="ruc-lib-row is-loaded">
                <div class="ruc-lib-row-main">
                    <div class="ruc-lib-info">
                        <div class="ruc-lib-name-line">
                            <span class="ruc-lib-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
                            <span class="ruc-lib-status is-loaded">RAM only</span>
                        </div>
                        <span class="ruc-lib-meta">${Number(f.count || 0).toLocaleString()} items · not saved to browser Library</span>
                    </div>
                </div>
            </div>
        `;

        const renderSection = (title, savedList, ramList) => {
            if (!savedList.length && !ramList.length) return '';
            return `
                <div>
                    <div class="ruc-lib-sec-title">${title}</div>
                    <div class="ruc-lib-list">
                        ${savedList.map(renderSavedRow).join('')}
                        ${ramList.map(renderRamOnlyRow).join('')}
                    </div>
                </div>
            `;
        };

        const saveToggleHtml = inDropdown ? `
            <div class="ruc-group">
                <label class="ruc-switch-row">
                    <span>Save imported files to browser Library</span>
                    <input type="checkbox" class="ruc-switch ruc-save-lib-toggle" ${state.saveImportedToLibrary ? 'checked' : ''}>
                </label>
                <div class="ruc-note">When enabled, imported archive and fetched-cache JSONs are stored in IndexedDB so you can load or auto-load them without re-dragging on reload.</div>
            </div>
        ` : '';

        const hasAnyRows = archives.length || fetched.length || ramOnlyArchives.length || ramOnlyFetched.length;

        container.innerHTML = `
            ${saveToggleHtml}
            <div class="ruc-lib-head">
                <span class="ruc-lib-head-title">Saved Browser Library${state.libraryFiles.length ? ` (${state.libraryFiles.length})` : ''}</span>
                <div class="ruc-lib-head-actions">
                    ${unloadedIds.length > 1 ? `<button type="button" class="ruc-btn ruc-lib-sel-all" style="height:26px;font-size:11.5px;">${selectedCount === unloadedIds.length ? 'Select None' : 'Select All'}</button>` : ''}
                    ${unloadedIds.length > 0 ? `<button type="button" class="ruc-btn ruc-btn-primary ruc-lib-load-sel" style="height:26px;font-size:11.5px;" ${selectedCount === 0 ? 'disabled' : ''}>Load Selected${selectedCount > 0 ? ` (${selectedCount})` : ''}</button>` : ''}
                </div>
            </div>
            ${hasAnyRows ? `
                ${renderSection('Tile Archives', archives, ramOnlyArchives)}
                ${renderSection('Fetched Caches', fetched, ramOnlyFetched)}
            ` : `
                <div class="ruc-bm-empty">No files saved in browser Library yet. Enable <b>Save imported files to browser Library</b> and import or drop your JSON files.</div>
            `}
        `;

        const refreshThis = () => {
            renderLibraryPanel(container, { inDropdown });
            // Keep inline empty-state panel and dropdown in sync if both exist
            const other = inDropdown
                ? document.querySelector(`#${SHELL_ID} .ruc-lib-panel`)
                : document.querySelector(`#${BAR_ID} .ruc-lib-dropdown`);
            if (other && other !== container) {
                renderLibraryPanel(other, { inDropdown: !inDropdown });
            }
            const emptyToggle = document.querySelector(`#${SHELL_ID} .ruc-empty-drop .ruc-save-lib-toggle`);
            if (emptyToggle) emptyToggle.checked = state.saveImportedToLibrary;
        };

        container.querySelector('.ruc-save-lib-toggle')?.addEventListener('change', (e) => {
            state.saveImportedToLibrary = Boolean(e.target.checked);
            savePrefs();
            refreshThis();
        });

        container.querySelectorAll('.ruc-lib-cb').forEach((cb) => {
            cb.addEventListener('change', () => {
                if (cb.checked) state.librarySelectedIds.add(cb.dataset.id);
                else state.librarySelectedIds.delete(cb.dataset.id);
                refreshThis();
            });
        });

        container.querySelector('.ruc-lib-sel-all')?.addEventListener('click', () => {
            if (state.librarySelectedIds.size === unloadedIds.length) {
                state.librarySelectedIds.clear();
            } else {
                unloadedIds.forEach((id) => state.librarySelectedIds.add(id));
            }
            refreshThis();
        });

        container.querySelector('.ruc-lib-load-sel')?.addEventListener('click', () => {
            const ids = Array.from(state.librarySelectedIds);
            if (!ids.length) return;
            if (inDropdown) {
                state.libraryOpen = false;
                document.querySelector(`#${BAR_ID} .ruc-lib-dropdown`)?.remove();
            }
            loadLibraryFileIds(ids, false);
        });

        container.querySelectorAll('.ruc-lib-load-one').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.dataset.id;
                if (!id) return;
                if (inDropdown) {
                    state.libraryOpen = false;
                    document.querySelector(`#${BAR_ID} .ruc-lib-dropdown`)?.remove();
                }
                loadLibraryFileIds([id], false);
            });
        });

        container.querySelectorAll('.ruc-lib-auto-btn').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const f = state.libraryFiles.find((x) => x.id === btn.dataset.id);
                if (!f) return;
                await idbSetLibraryAutoLoad(f.id, !f.autoLoad);
                refreshThis();
            });
        });

        container.querySelectorAll('.ruc-lib-rename-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.confirmDeleteLibId = null;
                state.renamingLibId = state.renamingLibId === btn.dataset.id ? null : btn.dataset.id;
                refreshThis();
                const inp = container.querySelector('.ruc-lib-rename-input');
                if (inp) {
                    inp.focus();
                    inp.select();
                }
            });
        });

        const commitRename = async (id) => {
            const inp = container.querySelector('.ruc-lib-rename-input');
            const nextName = (inp?.value || '').trim();
            state.renamingLibId = null;
            if (id && nextName) {
                const ok = await idbRenameLibraryFile(id, nextName);
                if (ok) setBusy(`Renamed saved file to "${nextName}".`, 'ok');
            }
            refreshThis();
        };

        container.querySelector('.ruc-lib-rename-save')?.addEventListener('click', (e) => {
            commitRename(e.currentTarget.dataset.id);
        });

        container.querySelector('.ruc-lib-rename-cancel')?.addEventListener('click', () => {
            state.renamingLibId = null;
            refreshThis();
        });

        container.querySelector('.ruc-lib-rename-input')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                commitRename(e.currentTarget.dataset.id);
            } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                state.renamingLibId = null;
                refreshThis();
            }
        });

        container.querySelectorAll('.ruc-lib-del-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.renamingLibId = null;
                state.confirmDeleteLibId = btn.dataset.id;
                refreshThis();
            });
        });

        container.querySelector('.ruc-lib-del-cancel')?.addEventListener('click', () => {
            state.confirmDeleteLibId = null;
            refreshThis();
        });

        container.querySelector('.ruc-lib-del-confirm')?.addEventListener('click', async (e) => {
            const id = e.currentTarget.dataset.id;
            const target = state.libraryFiles.find((x) => x.id === id);
            state.confirmDeleteLibId = null;
            if (id) {
                await idbDeleteLibraryFile(id);
                if (target) setBusy(`Removed "${target.name}" from browser Library.`, 'ok');
            }
            refreshThis();
        });
    }

    function buildLibraryDropdown() {
        const dd = document.createElement('div');
        dd.className = 'ruc-dropdown ruc-lib-dropdown';
        dd.addEventListener('click', (e) => e.stopPropagation());
        renderLibraryPanel(dd, { inDropdown: true });
        return dd;
    }

    // Days between the first and last item that have no items at all, as readable ranges.
    // Uses local days because Discord date filters (and so the Cacher's splits) do too.
    function findEmptyDayRanges(items) {
        const daysWithItems = new Set();
        let minTs = Infinity;
        let maxTs = 0;
        for (const it of items) {
            if (!(it.ts > 0)) continue;
            daysWithItems.add(new Date(it.ts).toDateString());
            if (it.ts < minTs) minTs = it.ts;
            if (it.ts > maxTs) maxTs = it.ts;
        }

        const ranges = [];
        let open = null;
        const day = new Date(minTs);
        day.setHours(12, 0, 0, 0); // noon, so daylight saving changes can't skip or repeat a day
        for (; day.getTime() < maxTs; day.setDate(day.getDate() + 1)) {
            if (daysWithItems.has(day.toDateString())) {
                open = null;
            } else if (open) {
                open.end = new Date(day);
            } else {
                open = { start: new Date(day), end: new Date(day) };
                ranges.push(open);
            }
        }

        const fmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        return ranges.map((r) => fmt.formatRange(r.start, r.end));
    }

    function describeEmptyDays(items) {
        const ranges = findEmptyDayRanges(items);
        if (!ranges.length) return '';
        const shown = ranges.slice(0, 3).join('; ');
        const more = ranges.length > 3 ? `; and ${(ranges.length - 3).toLocaleString()} more` : '';
        return ` No items for ${shown}${more}. Check that you imported every file.`;
    }

    let isExportingMerged = false;

    async function exportMergedArchiveJSON() {
        if (!state.items.length || isExportingMerged) return;
        isExportingMerged = true;

        try {
            const sorted = [...state.items].sort((a, b) => (b.ts || 0) - (a.ts || 0));
            const partCount = Math.max(1, Math.min(50, sorted.length, Math.floor(Number(state.exportParts) || 1)));
            const toIsoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
            const exportedAt = new Date().toISOString();
            const BATCH = 1000;
            const partSizes = [];
            let totalBytes = 0;

            for (let p = 0; p < partCount; p++) {
                const start = Math.floor((p * sorted.length) / partCount);
                const end = Math.floor(((p + 1) * sorted.length) / partCount);
                const partItems = sorted.slice(start, end);
                if (!partItems.length) continue;

                setBusy(`Building merged export${partCount > 1 ? ` (part ${p + 1}/${partCount})` : ''}…`, 'normal');

                let minTs = Infinity;
                let maxTs = 0;
                for (const it of partItems) {
                    if (it.ts > 0) {
                        if (it.ts < minTs) minTs = it.ts;
                        if (it.ts > maxTs) maxTs = it.ts;
                    }
                }
                const dateSpan = (minTs !== Infinity && maxTs > 0)
                    ? `${toIsoDay(minTs)}_to_${toIsoDay(maxTs)}`
                    : '';

                const meta = {
                    version: SCRIPT_VERSION,
                    exportedAt,
                    mergedFiles: state.loadedFiles.length,
                    ...(partCount > 1 ? { partNumber: p + 1, totalParts: partCount } : {}),
                    dateSpan,
                    count: partItems.length,
                };

                const header = JSON.stringify(meta);
                const chunks = [`${header.slice(0, -1)},"items":[`];
                for (let i = 0; i < partItems.length; i += BATCH) {
                    const slice = partItems.slice(i, i + BATCH);
                    const chunkStr = slice.map((it, idx) => {
                        const clean = {
                            key: it.key,
                            id: it.id,
                            itemType: it.itemType,
                            name: it.name,
                            rawType: it.rawType,
                            price: it.price,
                            priceRaw: it.priceRaw,
                            creatorName: it.creatorName,
                            creatorType: it.creatorType,
                            creatorId: it.creatorId,
                            creatorUrl: it.creatorUrl,
                            publishedAt: it.publishedAt,
                            url: it.url,
                            ...(it.source ? { source: it.source } : {}),
                        };
                        return `${(i === 0 && idx === 0) ? '' : ','}${JSON.stringify(clean)}`;
                    }).join('');
                    chunks.push(chunkStr);
                }
                chunks.push(']}');

                const blob = new Blob(chunks, { type: 'application/json' });
                totalBytes += blob.size;
                partSizes.push(`${(blob.size / (1024 * 1024)).toFixed(2)} MB`);

                const url = URL.createObjectURL(blob);
                const spanSlug = dateSpan ? `_${dateSpan}` : '';
                const partSlug = partCount > 1 ? `_part${p + 1}of${partCount}` : '';
                const filename = `${partItems.some((it) => it.source) ? 'item-archive' : 'rolimons-ugc'}-merged${partSlug}${spanSlug}_${partItems.length}items.json`;

                const a = document.createElement('a');
                a.href = url;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 10000);

                if (p + 1 < partCount) {
                    await sleep(450);
                }
            }

            const totalMb = (totalBytes / (1024 * 1024)).toFixed(2);
            const emptyDays = describeEmptyDays(sorted);
            setBusy(
                (partCount === 1
                    ? `Exported ${sorted.length.toLocaleString()} items (${totalMb} MB) into 1 merged JSON.`
                    : `Exported ${sorted.length.toLocaleString()} items into ${partCount} parts (${partSizes.join(' + ')} = ${totalMb} MB).`
                ) + emptyDays,
                emptyDays ? 'warn' : 'ok',
            );
        } finally {
            isExportingMerged = false;
        }
    }

    function exportFetchedCacheJSON() {
        const allKeys = Array.from(new Set([
            ...state.thumbCache.keys(),
            ...state.detailsCache.keys(),
            ...state.assetCache.keys(),
        ]));
        if (!allKeys.length) return;

        setBusy(`Exporting ${allKeys.length.toLocaleString()} fetched cache entries…`, 'normal');
        const meta = {
            format: 'ruc-fetched-cache',
            version: SCRIPT_VERSION,
            exportedAt: new Date().toISOString(),
            count: allKeys.length,
            thumbs: state.thumbCache.size,
            details: state.detailsCache.size,
            models: state.assetCache.size,
        };
        const header = JSON.stringify(meta);
        const chunks = [`${header.slice(0, -1)},"entries":{`];
        const BATCH = 1000;

        for (let i = 0; i < allKeys.length; i += BATCH) {
            const slice = allKeys.slice(i, i + BATCH);
            const str = slice.map((key, idx) => {
                const rec = {};
                const thumb = state.thumbCache.get(key);
                const details = state.detailsCache.get(key);
                const asset = state.assetCache.get(key);
                if (thumb) rec.thumb = thumb;
                if (details) rec.details = details;
                if (asset) rec.asset = asset;
                return `${(i === 0 && idx === 0) ? '' : ','}${JSON.stringify(key)}:${JSON.stringify(rec)}`;
            }).join('');
            chunks.push(str);
        }
        chunks.push('}}');

        const blob = new Blob(chunks, { type: 'application/json' });
        const sizeMb = (blob.size / (1024 * 1024)).toFixed(2);
        const url = URL.createObjectURL(blob);
        const day = new Date().toISOString().slice(0, 10);
        const filename = `rolimons-ugc-fetched-cache_${day}_${allKeys.length}items.json`;

        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);

        setBusy(`Exported ${allKeys.length.toLocaleString()} fetched cache entries (${sizeMb} MB) into sidecar JSON.`, 'ok');
    }

    function unloadArchive() {
        activeJumpToken += 1;
        state.bookmarkPickMode = null;
        state.hasAutoLoadedSession = true;
        if (fetchJob.running) {
            stopFetchJob();
        }
        const hadSidecar = state.loadedFetchedFiles.length > 0;
        state.items = [];
        state.byKey.clear();
        state.loadedFiles = [];
        state.loadedFetchedFiles = [];
        state.loadedLibraryIds.clear();
        state.selectedKeys.clear();
        state.types.clear();
        state.renderedCount = 0;
        if (hadSidecar) {
            state.thumbCache.clear();
            state.detailsCache.clear();
            state.assetCache.clear();
            state.liveFetchedKeys.clear();
            idbHydrated = false;
        }
        const savedLibCount = state.libraryFiles.length;
        state.busyText = savedLibCount > 0
            ? `Unloaded from RAM. Choose from ${savedLibCount} saved file(s) below or drop JSON files.`
            : 'Unloaded from RAM. Import or drop JSON files below.';
        state.busyTone = 'normal';
        if (sentinelObserver) {
            sentinelObserver.disconnect();
            sentinelObserver = null;
        }
        syncSlotButtons();
        renderArchiveView();
    }

    function renderArchiveView() {
        const shell = ensureArchiveShell();
        shell.innerHTML = '';

        const bar = document.createElement('div');
        bar.id = BAR_ID;
        bar.innerHTML = `
            <div class="ruc-row">
                <button type="button" class="ruc-btn ruc-btn-primary ruc-import-btn" title="Import Rolimon's archives, Inventory or Favorites exports, fetched-cache sidecar files, or several together">Import JSONs</button>
                <div class="ruc-menu-wrap ruc-lib-wrap">
                    <button type="button" class="ruc-btn ruc-lib-menu-btn" title="Manage saved archive &amp; fetched-cache files in browser IndexedDB (load, auto-load, delete)">
                        <span class="ruc-dot-green ruc-hidden"></span><span>Library</span><span class="ruc-lib-count"></span><svg class="ruc-caret" viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path fill="currentColor" d="M0 0h10L5 6z"/></svg>
                    </button>
                </div>
                <button type="button" class="ruc-btn ruc-export-merged-btn" ${state.items.length ? '' : 'disabled'} title="Merge everything you imported into one archive, split evenly into the selected part count">Export Merged</button>
                <label class="ruc-check" title="Number of JSON files to split the merged export into">Parts <input type="number" class="ruc-input ruc-export-parts" min="1" max="50" style="width:54px;" value="${state.exportParts}" ${state.items.length ? '' : 'disabled'}></label>
                <div class="ruc-menu-wrap ruc-fetch-wrap">
                    <button type="button" class="ruc-btn ruc-fetch-menu-btn" title="Configure API groups, pacing, and local browser cache">
                        <span class="ruc-dot-green ruc-hidden"></span><span>Fetch Options</span><svg class="ruc-caret" viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path fill="currentColor" d="M0 0h10L5 6z"/></svg>
                    </button>
                </div>
                <div class="ruc-menu-wrap ruc-bm-wrap">
                    <button type="button" class="ruc-btn ruc-bm-menu-btn" title="Save, overwrite, or jump back to bookmarked tiles and filters">
                        <span>Bookmarks</span><span class="ruc-bm-count"></span><svg class="ruc-caret" viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path fill="currentColor" d="M0 0h10L5 6z"/></svg>
                    </button>
                </div>
                <span class="ruc-fetch-join">
                    <select class="ruc-select ruc-fetch-target" title="Choose which tiles to fetch">
                        <option value="rendered">Rendered (0)</option>
                        <option value="selected">Selected (0)</option>
                        <option value="all">All Loaded (0)</option>
                    </select>
                    <button type="button" class="ruc-btn ruc-btn-ok ruc-fetch-run-btn" title="Fetch enabled API groups for the selected target (skips already-cached items)">Fetch</button>
                </span>
                <button type="button" class="ruc-btn ruc-btn-warn ruc-fetch-pause-btn ruc-hidden"><span class="ruc-dot-pulse"></span><span>Pause</span></button>
                <button type="button" class="ruc-btn ruc-btn-danger-solid ruc-fetch-stop-btn ruc-hidden">Stop</button>
                <button type="button" class="ruc-btn ruc-clear-sel-btn ruc-hidden" title="Uncheck all selected tiles">Clear Selected</button>
                <span class="ruc-row-end">
                    <button type="button" class="ruc-btn ruc-btn-primary ruc-close-btn">${ARCHIVE_BTN_HTML}</button>
                    <button type="button" class="ruc-btn ruc-btn-danger ruc-unload-btn" title="Unload imported archive tiles from RAM (does not clear saved fetched cache)">Unload RAM</button>
                </span>
            </div>
            <div class="ruc-row">
                <div class="ruc-field">
                    <input type="search" class="ruc-input ruc-search" placeholder="Search name, creator, or ID..." value="${escapeHtml(state.search)}">
                    <button type="button" class="ruc-whole-words" role="switch" aria-label="Whole words"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="10.5" r="3"/><path d="M10 7.5v6"/><path d="M14 4.5v9"/><circle cx="17" cy="10.5" r="3"/><path d="M3 17v2.5h18V17"/></svg></button>
                </div>
                <select class="ruc-select ruc-scope">
                    <option value="all">All fields</option>
                    <option value="name">Name</option>
                    <option value="creator">Creator</option>
                    <option value="id">Exact ID</option>
                </select>
                <select class="ruc-select ruc-trans">
                    <option value="all">Transparency: Any</option>
                    <option value="transparent">Transparent only</option>
                    <option value="texture-alpha">Edge Alpha only</option>
                    <option value="opaque">Opaque only</option>
                    <option value="inspected">Inspected only</option>
                </select>
                <select class="ruc-select ruc-sort">
                    <option value="newest">Sort: Newest</option>
                    <option value="oldest">Sort: Oldest</option>
                    <option value="price-asc">Sort: Price Low → High</option>
                    <option value="price-desc">Sort: Price High → Low</option>
                    <option value="creator">Sort: Creator A–Z</option>
                </select>
            </div>
            <div class="ruc-row">
                <select class="ruc-select ruc-sale-filter">
                    <option value="all">Sale: Any</option>
                    <option value="onsale">On Sale only</option>
                    <option value="offsale">Off Sale only</option>
                    <option value="unavailable">Hidden / Deleted</option>
                    <option value="not-onsale">Not On Sale</option>
                </select>
                <select class="ruc-select ruc-price-mode">
                    <option value="all">Price: Any</option>
                    <option value="free">Free only</option>
                    <option value="max">Max R$</option>
                </select>
                <input type="number" class="ruc-input ruc-max-price" style="width:90px;" placeholder="Max R$" value="${escapeHtml(state.maxPrice)}">
                <label class="ruc-check">From <input type="date" class="ruc-input ruc-date-start" value="${escapeHtml(state.dateStart)}"></label>
                <label class="ruc-check">To <input type="date" class="ruc-input ruc-date-end" value="${escapeHtml(state.dateEnd)}"></label>
            </div>
            <div class="ruc-chips"></div>
            <div class="ruc-pick-banner ruc-hidden"></div>
            <div class="ruc-prog-wrap ruc-hidden">
                <div class="ruc-prog-head">
                    <span class="ruc-prog-lbl">Fetching…</span>
                    <span class="ruc-prog-pct">0%</span>
                </div>
                <div class="ruc-prog-track"><div class="ruc-prog-fill"></div></div>
            </div>
            <div class="ruc-status ruc-status-main ${state.busyTone !== 'normal' ? `is-${state.busyTone}` : ''}">${escapeHtml(state.busyText || (state.items.length ? `RAM Archive: ${state.items.length.toLocaleString()} items across ${state.loadedFiles.length} file(s). Drop archive or fetched-cache .json files here.` : 'No archive JSON files loaded yet. Click Import JSONs or drop archive / fetched-cache .json files here.'))}</div>
        `;

        const dock = document.createElement('div');
        dock.id = 'ruc-bar-dock';
        dock.appendChild(bar);
        shell.appendChild(dock);
        syncSlotButtons();
        syncStickyOffset();

        bar.querySelector('.ruc-scope').value = state.scope;
        const wholeWordsBtn = bar.querySelector('.ruc-whole-words');
        const syncWholeWordsBtn = () => {
            wholeWordsBtn.setAttribute('aria-checked', String(state.wholeWords));
            wholeWordsBtn.title = `Whole words: ${state.wholeWords ? 'On' : 'Off'}\nOn: "sign" finds Stop Sign, but not Signs or Designer.\nOff: it finds all three.`;
        };
        syncWholeWordsBtn();
        bar.querySelector('.ruc-trans').value = state.transparencyFilter;
        bar.querySelector('.ruc-sort').value = state.sort;
        bar.querySelector('.ruc-sale-filter').value = state.saleFilter;
        bar.querySelector('.ruc-price-mode').value = state.priceMode;
        bar.querySelector('.ruc-fetch-target').value = state.fetchTarget;

        syncLibraryButton();
        syncBookmarksButton();
        if (state.dropdownOpen) {
            openDropdown('.ruc-fetch-wrap', buildFetchDropdown());
        }
        if (state.bookmarksOpen) {
            openDropdown('.ruc-bm-wrap', buildBookmarksDropdown());
        }
        if (state.libraryOpen) {
            openDropdown('.ruc-lib-wrap', buildLibraryDropdown());
        }

        const closeOtherDropdowns = (keep) => {
            if (keep !== 'fetch') {
                state.dropdownOpen = false;
                state.confirmClearCache = false;
                bar.querySelector('.ruc-dropdown:not(.ruc-bm-dropdown):not(.ruc-lib-dropdown)')?.remove();
            }
            if (keep !== 'bm') {
                state.bookmarksOpen = false;
                state.confirmBookmarkDeleteId = null;
                bar.querySelector('.ruc-bm-dropdown')?.remove();
            }
            if (keep !== 'lib') {
                state.libraryOpen = false;
                state.confirmDeleteLibId = null;
                state.renamingLibId = null;
                bar.querySelector('.ruc-lib-dropdown')?.remove();
            }
        };

        const wireDropTarget = (el) => {
            el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('ruc-drop'); });
            el.addEventListener('dragleave', () => el.classList.remove('ruc-drop'));
            el.addEventListener('drop', (e) => {
                e.preventDefault();
                el.classList.remove('ruc-drop');
                handleFiles(e.dataTransfer?.files);
            });
        };
        wireDropTarget(bar);

        bar.querySelector('.ruc-import-btn').addEventListener('click', () => ensureFileInput().click());
        bar.querySelector('.ruc-lib-menu-btn').addEventListener('click', async (e) => {
            e.stopPropagation();
            if (state.bookmarkPickMode) setBookmarkPickMode(null);
            closeOtherDropdowns('lib');

            state.libraryOpen = !state.libraryOpen;
            state.confirmDeleteLibId = null;
            state.renamingLibId = null;
            bar.querySelector('.ruc-lib-dropdown')?.remove();
            if (state.libraryOpen) {
                await idbLoadLibraryMeta();
                openDropdown('.ruc-lib-wrap', buildLibraryDropdown());
            }
        });
        bar.querySelector('.ruc-fetch-menu-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            if (state.bookmarkPickMode) setBookmarkPickMode(null);
            closeOtherDropdowns('fetch');

            state.dropdownOpen = !state.dropdownOpen;
            state.confirmClearCache = false;
            bar.querySelector('.ruc-dropdown:not(.ruc-bm-dropdown):not(.ruc-lib-dropdown)')?.remove();
            if (state.dropdownOpen) openDropdown('.ruc-fetch-wrap', buildFetchDropdown());
        });
        bar.querySelector('.ruc-bm-menu-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            if (state.bookmarkPickMode) {
                setBookmarkPickMode(null);
                return;
            }
            closeOtherDropdowns('bm');

            state.bookmarksOpen = !state.bookmarksOpen;
            state.confirmBookmarkDeleteId = null;
            bar.querySelector('.ruc-bm-dropdown')?.remove();
            if (state.bookmarksOpen) openDropdown('.ruc-bm-wrap', buildBookmarksDropdown());
        });

        bar.querySelector('.ruc-export-merged-btn').addEventListener('click', exportMergedArchiveJSON);
        bar.querySelector('.ruc-export-parts').addEventListener('input', (e) => {
            const n = Math.floor(Number(e.target.value));
            if (Number.isFinite(n) && n >= 1) state.exportParts = Math.min(50, n);
        });
        bar.querySelector('.ruc-fetch-target').addEventListener('change', (e) => {
            state.fetchTarget = e.target.value;
            syncFetchControlsUI();
            refreshDropdownSummaryIfOpen();
        });
        bar.querySelector('.ruc-fetch-run-btn').addEventListener('click', runBulkFetch);
        bar.querySelector('.ruc-fetch-pause-btn').addEventListener('click', togglePauseFetchJob);
        bar.querySelector('.ruc-fetch-stop-btn').addEventListener('click', () => stopFetchJob('Fetch stopped by user.', 'warn'));
        bar.querySelector('.ruc-clear-sel-btn').addEventListener('click', () => {
            if (fetchJob.running || state.selectedKeys.size === 0) return;
            state.selectedKeys.clear();
            document.querySelectorAll(`#${GRID_ID} .ruc-select-box`).forEach((cb) => {
                cb.checked = false;
            });
            syncFetchControlsUI();
            refreshDropdownSummaryIfOpen();
        });
        bar.querySelector('.ruc-close-btn').addEventListener('click', () => setArchiveOpen(false));
        bar.querySelector('.ruc-unload-btn').addEventListener('click', unloadArchive);

        if (state.items.length === 0) {
            syncFetchControlsUI(0);
            updateFetchProgressUI();
            const emptyBox = document.createElement('div');
            emptyBox.className = 'ruc-empty-drop';
            emptyBox.innerHTML = `
                <div>Drop Rolimon's UGC archives, Inventory or Favorites exports, or fetched-cache sidecar <b>.json</b> files here.</div>
                <div class="ruc-empty-actions">
                    <button type="button" class="ruc-btn ruc-btn-primary ruc-empty-choose">Choose JSON Files</button>
                    <label class="ruc-switch-row" style="font-size:11.5px;font-weight:500;">
                        <span>Save imported files to browser Library</span>
                        <input type="checkbox" class="ruc-switch ruc-save-lib-toggle" ${state.saveImportedToLibrary ? 'checked' : ''}>
                    </label>
                </div>
            `;
            emptyBox.querySelector('.ruc-empty-choose').addEventListener('click', () => ensureFileInput().click());
            emptyBox.querySelector('.ruc-save-lib-toggle').addEventListener('change', (e) => {
                state.saveImportedToLibrary = Boolean(e.target.checked);
                savePrefs();
                const ddToggle = document.querySelector(`#${BAR_ID} .ruc-lib-dropdown .ruc-save-lib-toggle`);
                if (ddToggle) ddToggle.checked = state.saveImportedToLibrary;
            });
            wireDropTarget(emptyBox);
            shell.appendChild(emptyBox);

            if (state.libraryFiles.length > 0 || state.loadedFetchedFiles.length > 0) {
                const libPanel = document.createElement('div');
                libPanel.className = 'ruc-lib-panel';
                renderLibraryPanel(libPanel, { inDropdown: false });
                shell.appendChild(libPanel);
            }
            return;
        }

        refreshTypeChips();

        const triggerFilter = () => {
            clearTimeout(searchDebounceTimer);
            searchDebounceTimer = setTimeout(() => {
                renderChunks(getFilteredSortedItems(), true);
            }, 140);
        };

        bar.querySelector('.ruc-search').addEventListener('input', (e) => { state.search = e.target.value; triggerFilter(); });
        bar.querySelector('.ruc-scope').addEventListener('change', (e) => { state.scope = e.target.value; renderChunks(getFilteredSortedItems(), true); });
        wholeWordsBtn.addEventListener('mousedown', (e) => e.preventDefault()); // keep typing in the search box
        wholeWordsBtn.addEventListener('click', () => {
            state.wholeWords = !state.wholeWords;
            syncWholeWordsBtn();
            savedPrefs.wholeWords = state.wholeWords;
            savePrefs();
            renderChunks(getFilteredSortedItems(), true);
        });
        bar.querySelector('.ruc-trans').addEventListener('change', (e) => { state.transparencyFilter = e.target.value; renderChunks(getFilteredSortedItems(), true); });
        bar.querySelector('.ruc-sort').addEventListener('change', (e) => { state.sort = e.target.value; renderChunks(getFilteredSortedItems(), true); });
        bar.querySelector('.ruc-sale-filter').addEventListener('change', (e) => { state.saleFilter = e.target.value; renderChunks(getFilteredSortedItems(), true); });
        bar.querySelector('.ruc-price-mode').addEventListener('change', (e) => { state.priceMode = e.target.value; renderChunks(getFilteredSortedItems(), true); });
        bar.querySelector('.ruc-max-price').addEventListener('input', (e) => { state.maxPrice = e.target.value; triggerFilter(); });
        bar.querySelector('.ruc-date-start').addEventListener('change', (e) => { state.dateStart = e.target.value; renderChunks(getFilteredSortedItems(), true); });
        bar.querySelector('.ruc-date-end').addEventListener('change', (e) => { state.dateEnd = e.target.value; renderChunks(getFilteredSortedItems(), true); });

        // Using ul.organic-items-wrapper lets Duplicate Creator Highlighter watch this grid automatically
        const grid = document.createElement('ul');
        grid.id = GRID_ID;
        grid.className = 'organic-items-wrapper';
        grid.addEventListener('click', (e) => {
            if (!state.bookmarkPickMode) return;
            const cardEl = e.target.closest?.('li.ruc-card-wrap');
            if (!cardEl) return;
            e.preventDefault();
            e.stopPropagation();
            handleBookmarkTilePick(cardEl);
        }, true);
        grid.addEventListener('auxclick', (e) => {
            if (!state.bookmarkPickMode) return;
            if (!e.target.closest?.('li.ruc-card-wrap')) return;
            e.preventDefault();
            e.stopPropagation();
        }, true);
        shell.appendChild(grid);

        const sentinel = document.createElement('div');
        sentinel.id = 'ruc-sentinel';
        sentinel.className = 'ruc-sentinel';
        shell.appendChild(sentinel);

        renderChunks(getFilteredSortedItems(), true);
        updateFetchProgressUI();
        syncBookmarkPickUI();

        if (sentinelObserver) sentinelObserver.disconnect();
        sentinelObserver = new IntersectionObserver((entries) => {
            if (!entries.some((en) => en.isIntersecting)) return;
            const filtered = getFilteredSortedItems();
            if (state.renderedCount < filtered.length) {
                renderChunks(filtered, false);
            }
        }, { rootMargin: '600px' });
        sentinelObserver.observe(sentinel);
    }

    // =========================================================================
    // 8. GLOBAL LISTENERS, IDB PRELOAD & SLOT OBSERVER
    // =========================================================================
    document.addEventListener('click', (e) => {
        if (state.dropdownOpen && !e.target.closest?.('.ruc-dropdown:not(.ruc-bm-dropdown):not(.ruc-lib-dropdown), .ruc-fetch-menu-btn')) {
            state.dropdownOpen = false;
            state.confirmClearCache = false;
            document.querySelector(`#${BAR_ID} .ruc-dropdown:not(.ruc-bm-dropdown):not(.ruc-lib-dropdown)`)?.remove();
        }
        if (state.bookmarksOpen && !e.target.closest?.('.ruc-bm-dropdown, .ruc-bm-menu-btn')) {
            state.bookmarksOpen = false;
            state.confirmBookmarkDeleteId = null;
            document.querySelector(`#${BAR_ID} .ruc-bm-dropdown`)?.remove();
        }
        if (state.libraryOpen && !e.target.closest?.('.ruc-lib-dropdown, .ruc-lib-menu-btn')) {
            state.libraryOpen = false;
            state.confirmDeleteLibId = null;
            state.renamingLibId = null;
            document.querySelector(`#${BAR_ID} .ruc-lib-dropdown`)?.remove();
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (state.bookmarkPickMode) {
            setBookmarkPickMode(null);
            setBusy('Bookmark picking canceled.', 'normal');
            return;
        }
        if (state.bookmarksOpen) {
            state.bookmarksOpen = false;
            state.confirmBookmarkDeleteId = null;
            document.querySelector(`#${BAR_ID} .ruc-bm-dropdown`)?.remove();
        }
        if (state.libraryOpen) {
            state.libraryOpen = false;
            state.confirmDeleteLibId = null;
            state.renamingLibId = null;
            document.querySelector(`#${BAR_ID} .ruc-lib-dropdown`)?.remove();
        }
        if (state.dropdownOpen) {
            state.dropdownOpen = false;
            state.confirmClearCache = false;
            document.querySelector(`#${BAR_ID} .ruc-dropdown:not(.ruc-bm-dropdown):not(.ruc-lib-dropdown)`)?.remove();
        }
    });

    window.addEventListener('resize', () => {
        keepDropdownsOnScreen();
        syncHeaderLayoutMode();
        syncStickyOffset();
    }, { passive: true });

    let mountTimer = null;
    let slotObserverActive = false;
    let idbPreloadStarted = false;

    const slotObserver = new MutationObserver(() => {
        if (mountTimer) return;
        mountTimer = setTimeout(() => {
            mountTimer = null;
            ensureSlotButtonsMounted();
        }, 120);
    });

    function syncBrowseRoute() {
        const onCatalog = isCatalogBrowsePage();
        if (onCatalog) {
            if (!slotObserverActive) {
                slotObserver.observe(document.body, { childList: true, subtree: true });
                slotObserverActive = true;
            }
            ensureSlotButtonsMounted();
            if (!idbPreloadStarted) {
                idbPreloadStarted = true;
                idbLoadLibraryMeta();
                if (state.saveLocal) {
                    idbLoadAll().then(() => {
                        if (state.open) {
                            syncFetchControlsUI();
                            refreshDropdownSummaryIfOpen();
                        }
                    });
                }
            }
        } else {
            if (slotObserverActive) {
                slotObserver.disconnect();
                slotObserverActive = false;
            }
            if (mountTimer) {
                clearTimeout(mountTimer);
                mountTimer = null;
            }
            ensureSlotButtonsMounted();
        }
    }

    const wrapHistory = (method) => {
        const orig = history[method];
        if (typeof orig !== 'function') return;
        history[method] = function (...args) {
            const res = orig.apply(this, args);
            setTimeout(syncBrowseRoute, 60);
            return res;
        };
    };
    wrapHistory('pushState');
    wrapHistory('replaceState');
    window.addEventListener('popstate', () => setTimeout(syncBrowseRoute, 60));

    syncBrowseRoute();
})();
