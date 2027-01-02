// ==UserScript==
// @name         Roblox Catalog Uncapper
// @namespace    https://github.com/LeiS8n/roblox-userscripts
// @version      1.0.8
// @description  Bypass Roblox's 1,000-item catalog scroll cap using adaptive price-bracket splits with native card rendering, deduplication, and rate-limit protection.
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-uncapper.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-uncapper.user.js
// @match        *://*.roblox.com/*
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// ==/UserScript==

(() => {
    'use strict';

    // =========================================================================
    // 1. Constants & Settings
    // =========================================================================

    const SETTINGS_KEY = 'roblox_catalog_uncapper_settings_v1';
    const SEARCH_API = 'https://catalog.roblox.com/v2/search/items/details';
    const ASSET_THUMB_API = 'https://thumbnails.roblox.com/v1/assets';
    const BUNDLE_THUMB_API = 'https://thumbnails.roblox.com/v1/bundles/thumbnails';

    const PAGE_LIMIT = 120;
    const TARGET_UNSEEN_PER_BATCH = 48;
    const MAX_AUTO_SKIP_PAGES = 10;
    const PAGE_DELAY_MS = 420;
    const THUMB_BATCH_SIZE = 100;
    const API_CAP_THRESHOLD = 900;
    const NATIVE_CAP_AUTO_EXPAND = 950;

    const DEFAULT_SETTINGS = {
        autoLoad: false,
    };

    function loadSettings() {
        try {
            const raw = GM_getValue(SETTINGS_KEY, null);
            const parsed = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : null;
            return { ...DEFAULT_SETTINGS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
        } catch {
            return { ...DEFAULT_SETTINGS };
        }
    }

    function saveSettings() {
        try {
            GM_setValue(SETTINGS_KEY, JSON.stringify(settings));
        } catch {}
    }

    const settings = loadSettings();

    // =========================================================================
    // 2. Styles (Roblox Dark & Light Theme Compatible)
    // =========================================================================

    function injectStyles() {
        if (document.getElementById('rcu-styles')) return;
        const style = document.createElement('style');
        style.id = 'rcu-styles';
        style.textContent = `
            :root {
                --rcu-bg: #f2f4f5;
                --rcu-surface: #ffffff;
                --rcu-border: rgba(0, 0, 0, 0.12);
                --rcu-text: #191b1d;
                --rcu-muted: #606162;
                --rcu-pill-bg: #e8eaec;
                --rcu-pill-hover: #dce0e3;
                --rcu-accent: #335fff;
                --rcu-accent-hover: #254de6;
                --rcu-accent-text: #ffffff;
                --rcu-warn: #c46a00;
                --rcu-danger: #d83b3b;
                --rcu-cutoff-ring: rgba(51, 95, 255, 0.55);
            }

            .dark-theme {
                --rcu-bg: #1b1d1f;
                --rcu-surface: #232527;
                --rcu-border: rgba(255, 255, 255, 0.12);
                --rcu-text: #f2f4f5;
                --rcu-muted: #a6abb0;
                --rcu-pill-bg: #2e3135;
                --rcu-pill-hover: #3a3e44;
                --rcu-accent: #4c74ff;
                --rcu-accent-hover: #6286ff;
                --rcu-accent-text: #ffffff;
                --rcu-warn: #f5a623;
                --rcu-danger: #ff5d5d;
                --rcu-cutoff-ring: rgba(76, 116, 255, 0.65);
            }

            .rcu-last-native-card > .item-card-container {
                position: relative;
                box-shadow: 0 0 0 2px var(--rcu-cutoff-ring);
                border-radius: 8px;
            }

            #rcu-root {
                width: 100%;
                margin: 18px 0 36px;
                color: var(--rcu-text);
                font-family: inherit;
                box-sizing: border-box;
            }

            .rcu-divider {
                display: flex;
                align-items: center;
                gap: 12px;
                margin: 10px 0 14px;
            }

            .rcu-divider-line {
                flex: 1;
                height: 1px;
                background: var(--rcu-border);
            }

            .rcu-divider-badge {
                display: inline-flex;
                align-items: center;
                gap: 8px;
                padding: 5px 12px;
                border-radius: 999px;
                background: var(--rcu-surface);
                border: 1px solid var(--rcu-border);
                font-size: 12px;
                font-weight: 600;
                color: var(--rcu-muted);
                white-space: nowrap;
            }

            .rcu-divider-badge.is-capped {
                border-color: var(--rcu-accent);
                color: var(--rcu-text);
            }

            .rcu-dot {
                width: 7px;
                height: 7px;
                border-radius: 50%;
                background: var(--rcu-muted);
                flex-shrink: 0;
            }

            .rcu-divider-badge.is-capped .rcu-dot {
                background: var(--rcu-accent);
            }

            body.rcu-sticky-active .catalog-container,
            body.rcu-sticky-active .catalog-content,
            body.rcu-sticky-active .catalog-results-container,
            body.rcu-sticky-active .results-container,
            body.rcu-sticky-active #react-items-container {
                overflow: visible !important;
            }

            .catalog-header > .catalog-heading-container {
                transition: opacity 0.14s ease;
            }

            body.rcu-overtake-filters .catalog-header {
                background: transparent !important;
                box-shadow: none !important;
                pointer-events: none !important;
            }

            body.rcu-overtake-filters .catalog-header > .search-bars {
                background: var(--rcu-header-bg, var(--rcu-bg)) !important;
                box-shadow: 0 -24px 0 0 var(--rcu-header-bg, var(--rcu-bg));
                pointer-events: auto !important;
            }

            body.rcu-overtake-filters .catalog-header > .catalog-heading-container {
                opacity: 0 !important;
                visibility: hidden !important;
                pointer-events: none !important;
            }

            .rcu-panel-dock {
                position: relative;
                z-index: 900;
                margin-bottom: 14px;
            }

            .rcu-panel-dock.is-sticky-enabled {
                position: sticky;
                top: var(--rcu-sticky-top, 96px);
            }

            .rcu-panel-dock.is-stuck::before {
                content: '';
                position: absolute;
                left: -8px;
                right: -8px;
                top: -28px;
                bottom: 50%;
                background: var(--rcu-page-bg, var(--rcu-bg));
                pointer-events: none;
                z-index: 0;
            }

            .rcu-panel {
                position: relative;
                z-index: 1;
                background: var(--rcu-surface);
                border: 1px solid var(--rcu-border);
                border-radius: 10px;
                padding: 12px 14px;
                margin: 0;
                transition: box-shadow 0.14s ease;
            }

            .rcu-panel-dock.is-stuck .rcu-panel {
                box-shadow: 0 6px 18px rgba(0, 0, 0, 0.38);
            }

            body.light-theme .rcu-panel-dock.is-stuck .rcu-panel {
                box-shadow: 0 6px 18px rgba(0, 0, 0, 0.14);
            }

            .rcu-header-row {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
            }

            .rcu-title-group {
                display: flex;
                align-items: center;
                gap: 10px;
                flex-wrap: wrap;
            }

            .rcu-title {
                font-size: 14px;
                font-weight: 700;
                color: var(--rcu-text);
            }

            .rcu-subtitle {
                font-size: 12px;
                color: var(--rcu-muted);
            }

            .rcu-actions {
                display: flex;
                align-items: center;
                gap: 8px;
                flex-wrap: wrap;
            }

            .rcu-btn {
                appearance: none;
                border: 1px solid var(--rcu-border);
                background: var(--rcu-pill-bg);
                color: var(--rcu-text);
                border-radius: 8px;
                padding: 6px 12px;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                transition: background 0.14s ease, border-color 0.14s ease, opacity 0.14s ease;
                line-height: 1.25;
            }

            .rcu-btn:hover:not(:disabled) {
                background: var(--rcu-pill-hover);
            }

            .rcu-btn:disabled {
                opacity: 0.55;
                cursor: not-allowed;
            }

            .rcu-btn-primary {
                background: var(--rcu-accent);
                border-color: var(--rcu-accent);
                color: var(--rcu-accent-text);
            }

            .rcu-btn-primary:hover:not(:disabled) {
                background: var(--rcu-accent-hover);
                border-color: var(--rcu-accent-hover);
            }

            .rcu-btn-danger {
                border-color: var(--rcu-danger);
                color: var(--rcu-danger);
                background: transparent;
            }

            .rcu-btn-danger:hover:not(:disabled) {
                background: rgba(216, 59, 59, 0.12);
            }

            .rcu-toggle {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                font-size: 12px;
                font-weight: 600;
                color: var(--rcu-muted);
                cursor: pointer;
                user-select: none;
                padding: 4px 8px;
                border-radius: 8px;
                border: 1px solid var(--rcu-border);
                background: var(--rcu-bg);
            }

            .rcu-toggle input {
                margin: 0;
                cursor: pointer;
                accent-color: var(--rcu-accent);
            }

            .rcu-pills-wrap {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 6px;
                margin-top: 12px;
            }

            .rcu-pill {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                padding: 6px 11px;
                border-radius: 999px;
                border: 1px solid var(--rcu-border);
                background: var(--rcu-pill-bg);
                color: var(--rcu-text);
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                transition: background 0.14s ease, border-color 0.14s ease;
                font-variant-numeric: tabular-nums;
            }

            .rcu-pill:hover {
                background: var(--rcu-pill-hover);
            }

            .rcu-pill.is-active {
                background: var(--rcu-accent);
                border-color: var(--rcu-accent);
                color: var(--rcu-accent-text);
            }

            .rcu-pill-count {
                font-size: 11px;
                font-weight: 700;
                padding: 1px 6px;
                border-radius: 999px;
                background: rgba(0, 0, 0, 0.14);
            }

            .dark-theme .rcu-pill-count {
                background: rgba(255, 255, 255, 0.14);
            }

            .rcu-pill.is-active .rcu-pill-count {
                background: rgba(255, 255, 255, 0.22);
                color: #ffffff;
            }

            .rcu-pill-tag {
                font-size: 10px;
                opacity: 0.8;
            }

            .rcu-custom-bar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 10px;
                margin-top: 10px;
                padding-top: 10px;
                border-top: 1px solid var(--rcu-border);
            }

            .rcu-field {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                font-size: 12px;
                color: var(--rcu-muted);
                font-weight: 600;
            }

            .rcu-input {
                width: 82px;
                padding: 5px 8px;
                border-radius: 6px;
                border: 1px solid var(--rcu-border);
                background: var(--rcu-bg);
                color: var(--rcu-text);
                font-size: 12px;
                font-variant-numeric: tabular-nums;
            }

            .rcu-input-sm {
                width: 58px;
            }

            .rcu-status-row {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                margin-top: 10px;
                padding-top: 10px;
                border-top: 1px solid var(--rcu-border);
                font-size: 12px;
                color: var(--rcu-muted);
                font-variant-numeric: tabular-nums;
            }

            .rcu-status-text.is-warn {
                color: var(--rcu-warn);
                font-weight: 600;
            }

            .rcu-status-text.is-error {
                color: var(--rcu-danger);
                font-weight: 600;
            }

            .rcu-grid-host {
                width: 100%;
            }

            .rcu-uncapped-grid {
                display: grid !important;
                grid-template-columns: var(--rcu-grid-template, repeat(auto-fill, minmax(160px, 1fr))) !important;
                gap: var(--rcu-grid-gap-y, 16px) var(--rcu-grid-gap-x, 12px) !important;
                padding: 0 !important;
                margin: 4px 0 0 !important;
                list-style: none !important;
                width: 100% !important;
                box-sizing: border-box;
            }

            .rcu-uncapped-grid::before,
            .rcu-uncapped-grid::after {
                content: none !important;
                display: none !important;
            }

            .rcu-uncapped-grid > .catalog-item-container {
                width: 100% !important;
                min-width: 0 !important;
                max-width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
                float: none !important;
                display: block;
                box-sizing: border-box;
            }

            .rcu-uncapped-grid .item-card-container {
                width: 100% !important;
                min-width: 0 !important;
                margin: 0 !important;
            }

            .rcu-uncapped-grid .item-card-thumb-container {
                width: 100% !important;
                height: auto !important;
                aspect-ratio: 1 / 1;
                position: relative;
                overflow: hidden;
                border-radius: 8px;
            }

            .rcu-uncapped-grid .item-card-thumb-container-inner,
            .rcu-uncapped-grid .catalog-item-card-thumbnail-2d,
            .rcu-uncapped-grid .thumbnail-2d-container {
                width: 100% !important;
                height: 100% !important;
                display: block;
            }

            .rcu-uncapped-grid .thumbnail-2d-container img {
                width: 100% !important;
                height: 100% !important;
                object-fit: cover;
                display: block;
            }

            .rcu-empty-state {
                padding: 28px 16px;
                text-align: center;
                font-size: 13px;
                color: var(--rcu-muted);
                background: var(--rcu-surface);
                border: 1px dashed var(--rcu-border);
                border-radius: 10px;
            }

            .rcu-footer {
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                gap: 8px;
                margin-top: 16px;
            }

            .rcu-load-more-btn {
                min-width: 220px;
                padding: 9px 18px;
                font-size: 13px;
            }

            .rcu-thumb-placeholder {
                width: 100%;
                height: 100%;
                background: var(--rcu-pill-bg);
                border-radius: 8px;
            }

            .rcu-hidden {
                display: none !important;
            }
        `;
        document.head.appendChild(style);
    }

    // =========================================================================
    // 3. State & Helpers
    // =========================================================================

    const state = {
        currentUrlKey: '',
        nativeListEl: null,
        lastNativeCardEl: null,
        nativeSeenKeys: new Set(),
        nativePriceCounts: new Map(),
        nativePricedTotal: 0,
        splits: [],
        activeSplitId: null,
        isCustomMode: false,
        customBarOpen: false,
        panelExpanded: false,
        splitsLocked: false,
        loading: false,
        runToken: 0,
        abortController: null,
        statusMessage: '',
        statusTone: 'normal', // 'normal' | 'warn' | 'error'
        cooldownTimer: null,
        gridMetricsSynced: false,
        lastObservedThumbCache: new Map(),
        stickyTop: 96,
        fullHeaderBottom: 140,
    };

    const ui = {
        root: null,
        divider: null,
        dividerBadge: null,
        dividerText: null,
        panelDock: null,
        panel: null,
        panelBody: null,
        togglePanelBtn: null,
        refreshSplitsBtn: null,
        autoLoadCheckbox: null,
        pillsWrap: null,
        customBar: null,
        customMinInput: null,
        customMaxInput: null,
        customCountInput: null,
        customHint: null,
        statusRow: null,
        statusText: null,
        statusActions: null,
        gridHost: null,
        footer: null,
        loadMoreBtn: null,
        sentinel: null,
    };

    let listMutationObserver = null;
    let listResizeObserver = null;
    let bodyMutationObserver = null;
    let autoLoadObserver = null;
    let nativeScanScheduled = false;
    let headerResizeObserver = null;
    let observedHeaderEl = null;
    let stickyTickScheduled = false;

    function isCatalogListingPage() {
        return /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(?:catalog|marketplace)\/?$/i.test(location.pathname);
    }

    function getUrlKey() {
        return `${location.pathname}?${location.search}`;
    }

    function sleep(ms, signal) {
        return new Promise((resolve, reject) => {
            if (signal?.aborted) {
                reject(new DOMException('Aborted', 'AbortError'));
                return;
            }
            const id = setTimeout(() => {
                signal?.removeEventListener('abort', onAbort);
                resolve();
            }, ms);
            function onAbort() {
                clearTimeout(id);
                reject(new DOMException('Aborted', 'AbortError'));
            }
            signal?.addEventListener('abort', onAbort, { once: true });
        });
    }

    function getParamCaseInsensitive(params, name) {
        const target = name.toLowerCase();
        for (const [k, v] of params.entries()) {
            if (k.toLowerCase() === target) return v;
        }
        return null;
    }

    function deleteParamCaseInsensitive(params, name) {
        const target = name.toLowerCase();
        const toDelete = [];
        for (const k of params.keys()) {
            if (k.toLowerCase() === target) toDelete.push(k);
        }
        for (const k of toDelete) params.delete(k);
    }

    function getUrlPriceBounds() {
        const params = new URLSearchParams(location.search);
        const rawMin = getParamCaseInsensitive(params, 'minPrice');
        const rawMax = getParamCaseInsensitive(params, 'maxPrice');
        const min = rawMin !== null && rawMin !== '' && /^\d+$/.test(rawMin) ? parseInt(rawMin, 10) : null;
        const max = rawMax !== null && rawMax !== '' && /^\d+$/.test(rawMax) ? parseInt(rawMax, 10) : null;
        return { urlMin: min, urlMax: max };
    }

    function getUrlSortType() {
        const params = new URLSearchParams(location.search);
        const raw = getParamCaseInsensitive(params, 'SortType');
        return raw !== null && /^\d+$/.test(raw) ? parseInt(raw, 10) : null;
    }

    function isCreatorOrGroupFiltered() {
        const params = new URLSearchParams(location.search);
        const creatorName = getParamCaseInsensitive(params, 'creatorName');
        const creatorTargetId = getParamCaseInsensitive(params, 'creatorTargetId');
        const creatorId = getParamCaseInsensitive(params, 'creatorId');
        return Boolean(
            (creatorName && creatorName.trim() !== '') ||
            (creatorTargetId && creatorTargetId.trim() !== '') ||
            (creatorId && creatorId.trim() !== ''),
        );
    }

    function shouldActivateUncapper() {
        if (!isCatalogListingPage()) return false;
        if (isCreatorOrGroupFiltered()) return false;
        return true;
    }

    function slugify(name) {
        const cleaned = String(name || 'item')
            .normalize('NFKD')
            .replace(/[^\w\s-]/g, '')
            .trim()
            .replace(/[\s_-]+/g, '-');
        return cleaned || 'item';
    }

    function formatPriceLabel(minPrice, maxPrice) {
        if (maxPrice === null) return `${minPrice.toLocaleString()}+ R$`;
        if (minPrice === maxPrice) return minPrice === 0 ? 'Free (0 R$)' : `${minPrice.toLocaleString()} R$`;
        return `${minPrice.toLocaleString()}–${maxPrice.toLocaleString()} R$`;
    }

    function parsePriceText(raw) {
        if (!raw) return null;
        const s = raw.trim().replace(/,/g, '');
        if (!s) return null;
        if (/^free$/i.test(s)) return 0;
        const m = s.match(/^(\d+(?:\.\d+)?)([KM])?$/i);
        if (!m) return null;
        let num = parseFloat(m[1]);
        if (m[2]) {
            const unit = m[2].toUpperCase();
            if (unit === 'K') num *= 1000;
            else if (unit === 'M') num *= 1000000;
        }
        return Math.round(num);
    }

    function getItemKeyFromApi(item) {
        const type = item.itemType === 'Bundle' ? 'Bundle' : 'Asset';
        return `${type}_${item.id}`;
    }

    function getEffectiveItemPrice(item) {
        if (typeof item.lowestResalePrice === 'number' && item.lowestResalePrice > 0) {
            return item.lowestResalePrice;
        }
        if (typeof item.lowestPrice === 'number' && item.lowestPrice >= 0) {
            return item.lowestPrice;
        }
        if (typeof item.price === 'number' && item.price >= 0) {
            return item.price;
        }
        return null;
    }

    // =========================================================================
    // 4. Native Tile Scanner & Cache
    // =========================================================================

    function extractNativeCardMeta(container) {
        const inner = container.querySelector('.item-card-container[data-evaluated-key]');
        let key = inner?.getAttribute('data-evaluated-key') || null;

        if (!key) {
            const link = container.querySelector('a.item-card-link[href]');
            const href = link?.getAttribute('href') || '';
            const assetMatch = href.match(/\/catalog\/(\d+)/i);
            const bundleMatch = href.match(/\/bundles\/(\d+)/i);
            if (assetMatch) key = `Asset_${assetMatch[1]}`;
            else if (bundleMatch) key = `Bundle_${bundleMatch[1]}`;
        }

        if (!key) return null;

        let price = null;
        const robuxTile = container.querySelector('.text-robux-tile');
        if (robuxTile) {
            price = parsePriceText(robuxTile.textContent);
        } else {
            const priceBox = container.querySelector('.item-card-price');
            if (priceBox && /\bfree\b/i.test(priceBox.textContent || '')) {
                price = 0;
            }
        }

        return { key, price };
    }

    function syncGridMetrics() {
        const list = state.nativeListEl;
        if (!list || !list.isConnected || !ui.root) return;

        const cards = list.querySelectorAll('.catalog-item-container:not([data-rcu-uncapped="1"])');
        if (cards.length === 0) return;

        const firstRect = cards[0].getBoundingClientRect();
        if (firstRect.width < 60) return;

        const firstRowRects = [];
        for (const c of cards) {
            const r = c.getBoundingClientRect();
            if (r.width < 60) continue;
            if (Math.abs(r.top - firstRect.top) <= 10) {
                firstRowRects.push(r);
            } else if (firstRowRects.length > 0) {
                break;
            }
        }

        const cardParent = cards[0].parentElement;
        const parentStyle = cardParent ? getComputedStyle(cardParent) : null;
        let colCount = 0;
        let colGap = 12;
        let rowGap = 16;

        if (parentStyle && parentStyle.display.includes('grid')) {
            const tracks = parentStyle.gridTemplateColumns.trim().split(/\s+/).filter(Boolean);
            if (tracks.length >= 2) colCount = tracks.length;
            const cg = parseFloat(parentStyle.columnGap);
            const rg = parseFloat(parentStyle.rowGap);
            if (!Number.isNaN(cg)) colGap = cg;
            if (!Number.isNaN(rg)) rowGap = rg;
        }

        if (firstRowRects.length >= 2) {
            const measuredGap = Math.round(firstRowRects[1].left - firstRowRects[0].right);
            if (measuredGap >= 0 && measuredGap <= 48) colGap = measuredGap;
        }

        if (colCount < 2) {
            const listWidth = list.getBoundingClientRect().width;
            if (listWidth > firstRect.width) {
                colCount = Math.max(2, Math.floor((listWidth + colGap) / (firstRect.width + colGap)));
            }
        }

        if (colCount >= 2) {
            ui.root.style.setProperty('--rcu-grid-template', `repeat(${colCount}, minmax(0, 1fr))`);
        } else {
            ui.root.style.setProperty('--rcu-grid-template', `repeat(auto-fill, minmax(${Math.round(firstRect.width)}px, 1fr))`);
        }
        ui.root.style.setProperty('--rcu-grid-gap-x', `${colGap}px`);
        ui.root.style.setProperty('--rcu-grid-gap-y', `${rowGap}px`);
        state.gridMetricsSynced = true;
    }

    function scanNativeTiles() {
        nativeScanScheduled = false;
        const list = state.nativeListEl;
        if (!list || !list.isConnected) return;

        const cards = list.querySelectorAll('.catalog-item-container:not([data-rcu-uncapped="1"])');
        let addedAny = false;

        for (const card of cards) {
            if (card.dataset.rcuScanned === '1') continue;
            const meta = extractNativeCardMeta(card);
            if (!meta) continue;
            card.dataset.rcuScanned = '1';

            if (!state.nativeSeenKeys.has(meta.key)) {
                state.nativeSeenKeys.add(meta.key);
                addedAny = true;
                if (typeof meta.price === 'number' && !Number.isNaN(meta.price)) {
                    state.nativePriceCounts.set(meta.price, (state.nativePriceCounts.get(meta.price) || 0) + 1);
                    state.nativePricedTotal += 1;
                }
            }
        }

        const lastCard = cards.length > 0 ? cards[cards.length - 1] : null;
        if (state.lastNativeCardEl && state.lastNativeCardEl !== lastCard) {
            state.lastNativeCardEl.classList.remove('rcu-last-native-card');
        }
        state.lastNativeCardEl = lastCard;
        if (lastCard && state.panelExpanded) {
            lastCard.classList.add('rcu-last-native-card');
        }

        const nativeCount = state.nativeSeenKeys.size;
        if (nativeCount >= NATIVE_CAP_AUTO_EXPAND && !state.panelExpanded) {
            state.panelExpanded = true;
            if (lastCard) lastCard.classList.add('rcu-last-native-card');
        }

        if (addedAny || !state.gridMetricsSynced) {
            syncGridMetrics();
        }

        if (addedAny && !state.splitsLocked && !state.isCustomMode) {
            rebuildAdaptiveSplits(false);
        }

        updateDividerAndPanelUI();
    }

    function scheduleNativeScan() {
        if (nativeScanScheduled) return;
        nativeScanScheduled = true;
        requestAnimationFrame(scanNativeTiles);
    }

    // =========================================================================
    // 5. Adaptive & Custom Price-Bracket Splitter
    // =========================================================================

    function makeSplit(minPrice, maxPrice, meta = {}) {
        const id = `split_${minPrice}_${maxPrice === null ? 'inf' : maxPrice}_${Math.random().toString(36).slice(2, 6)}`;
        const gridEl = document.createElement('ul');
        gridEl.className = 'hlist item-cards-stackable rcu-uncapped-grid';

        return {
            id,
            minPrice,
            maxPrice, // number | null (open-ended)
            label: formatPriceLabel(minPrice, maxPrice),
            isHotFloor: Boolean(meta.isHotFloor),
            nativeOverlapHint: meta.nativeOverlapHint || 0,
            cursor: '',
            started: false,
            exhausted: false,
            hitApiCap: false,
            rawFetched: 0,
            skippedDuplicates: 0,
            items: [],
            seenInSplit: new Set(),
            gridEl,
        };
    }

    function countNativeInRange(minP, maxP) {
        let sum = 0;
        for (const [price, cnt] of state.nativePriceCounts.entries()) {
            if (price >= minP && (maxP === null || price <= maxP)) sum += cnt;
        }
        return sum;
    }

    function buildDefaultFallbackSlices(minBound, maxBound) {
        const anchors = [0, 55, 75, 95, 150, 300];
        const slices = [];
        let cursor = minBound;

        for (const a of anchors) {
            if (a < cursor) continue;
            if (maxBound !== null && a >= maxBound) break;
            slices.push({ minPrice: cursor, maxPrice: a });
            cursor = a + 1;
        }
        if (maxBound === null || cursor <= maxBound) {
            slices.push({ minPrice: cursor, maxPrice: maxBound });
        }
        return slices;
    }

    function subdivideGapByDensity(start, end, targetChunkSize) {
        // Collect observed prices strictly inside [start, end]
        const entries = [];
        let total = 0;
        for (const [price, cnt] of state.nativePriceCounts.entries()) {
            if (price >= start && (end === null || price <= end)) {
                entries.push([price, cnt]);
                total += cnt;
            }
        }
        entries.sort((a, b) => a[0] - b[0]);

        // Open-ended tail: split into 1-2 bounded active bands + open tail if items exist
        if (end === null) {
            if (entries.length === 0) {
                return [{ minPrice: start, maxPrice: null }];
            }
            const slices = [];
            let curStart = start;
            let acc = 0;
            const tailTarget = Math.max(80, Math.floor(targetChunkSize));

            // Keep at most 2 bounded slices before the open-ended tail
            for (let i = 0; i < entries.length && slices.length < 2; i++) {
                const [p, cnt] = entries[i];
                acc += cnt;
                const remaining = total - acc;
                if (acc >= tailTarget && remaining >= 20 && p >= curStart) {
                    slices.push({ minPrice: curStart, maxPrice: p });
                    curStart = p + 1;
                    acc = 0;
                }
            }

            if (slices.length === 0) {
                // Still create one bounded slice around active items + an open-ended tail
                const highestObserved = entries[entries.length - 1][0];
                const midCap = highestObserved > curStart
                    ? Math.max(curStart + 25, Math.min(highestObserved, curStart + 200))
                    : curStart + 100;
                slices.push({ minPrice: curStart, maxPrice: midCap });
                slices.push({ minPrice: midCap + 1, maxPrice: null });
            } else {
                slices.push({ minPrice: curStart, maxPrice: null });
            }
            return slices;
        }

        // Bounded gap [start, end]
        if (start === end || total < targetChunkSize * 1.4 || entries.length <= 1) {
            return [{ minPrice: start, maxPrice: end }];
        }

        const slices = [];
        let curStart = start;
        let acc = 0;
        let remaining = total;

        for (let i = 0; i < entries.length && slices.length < 2; i++) {
            const [p, cnt] = entries[i];
            acc += cnt;
            remaining -= cnt;
            if (acc >= targetChunkSize && remaining >= Math.floor(targetChunkSize * 0.4) && p < end) {
                slices.push({ minPrice: curStart, maxPrice: p });
                curStart = p + 1;
                acc = 0;
            }
        }
        slices.push({ minPrice: curStart, maxPrice: end });
        return slices;
    }

    function computeAdaptiveSlices() {
        const { urlMin, urlMax } = getUrlPriceBounds();
        const sortType = getUrlSortType();
        let minBound = urlMin !== null ? urlMin : 0;
        let maxBound = urlMax !== null ? urlMax : null;

        if (maxBound !== null && minBound > maxBound) {
            maxBound = minBound;
        }

        // Single exact price already set by user
        if (maxBound !== null && minBound === maxBound) {
            return [{ minPrice: minBound, maxPrice: maxBound, isHotFloor: false }];
        }

        // Price Low -> High (4) or High -> Low (5) when near cap: start right where native ended
        if (state.nativeSeenKeys.size >= NATIVE_CAP_AUTO_EXPAND && state.nativePriceCounts.size > 0) {
            const prices = [...state.nativePriceCounts.keys()].sort((a, b) => a - b);
            if (sortType === 4) {
                const maxSeen = prices[prices.length - 1];
                if (maxSeen > minBound && (maxBound === null || maxSeen <= maxBound)) {
                    minBound = maxSeen;
                }
            } else if (sortType === 5) {
                const minSeen = prices[0];
                if (minSeen >= minBound && (maxBound === null || minSeen < maxBound)) {
                    maxBound = minSeen;
                }
            }
        }

        const filteredEntries = [];
        let totalInBounds = 0;
        for (const [price, cnt] of state.nativePriceCounts.entries()) {
            if (price >= minBound && (maxBound === null || price <= maxBound)) {
                filteredEntries.push([price, cnt]);
                totalInBounds += cnt;
            }
        }

        if (totalInBounds < 15) {
            return buildDefaultFallbackSlices(minBound, maxBound).map((s) => ({
                ...s,
                isHotFloor: false,
            }));
        }

        // Identify crowded single prices (e.g. dynamic price floor) to isolate into 1-Robux splits
        const hotThreshold = totalInBounds >= 300
            ? Math.max(40, Math.floor(totalInBounds * 0.10))
            : Math.max(12, Math.floor(totalInBounds * 0.15));

        const hotPrices = filteredEntries
            .filter(([, cnt]) => cnt >= hotThreshold)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 4)
            .map(([p]) => p)
            .sort((a, b) => a - b);

        const targetChunkSize = Math.max(90, Math.floor(totalInBounds * 0.22));
        const rawSlices = [];
        let cursor = minBound;

        for (const hotP of hotPrices) {
            if (hotP > cursor) {
                const gapSlices = subdivideGapByDensity(cursor, hotP - 1, targetChunkSize);
                for (const g of gapSlices) rawSlices.push({ ...g, isHotFloor: false });
            }
            rawSlices.push({ minPrice: hotP, maxPrice: hotP, isHotFloor: true });
            cursor = hotP + 1;
        }

        if (maxBound === null || cursor <= maxBound) {
            const tailSlices = subdivideGapByDensity(cursor, maxBound, targetChunkSize);
            for (const t of tailSlices) rawSlices.push({ ...t, isHotFloor: false });
        }

        return rawSlices;
    }

    function computeCustomSlices(minPrice, maxPrice, desiredSplits) {
        const min = Math.max(0, Math.floor(minPrice));
        const max = maxPrice !== null ? Math.max(min, Math.floor(maxPrice)) : null;
        const count = Math.max(1, Math.min(25, Math.floor(desiredSplits || 1)));

        if (max !== null) {
            const totalPrices = max - min + 1;
            const actualSplits = Math.min(count, totalPrices);
            const base = Math.floor(totalPrices / actualSplits);
            const rem = totalPrices % actualSplits;

            const slices = [];
            let cur = min;
            for (let i = 0; i < actualSplits; i++) {
                const size = base + (i < rem ? 1 : 0);
                const sMin = cur;
                const sMax = cur + size - 1;
                slices.push({ minPrice: sMin, maxPrice: sMax, isHotFloor: false });
                cur = sMax + 1;
            }
            return slices;
        }

        // Open-ended custom splits
        if (count === 1) {
            return [{ minPrice: min, maxPrice: null, isHotFloor: false }];
        }

        const slices = [];
        let cur = min;
        let step = 25;
        for (let i = 0; i < count - 1; i++) {
            const sMax = cur + step - 1;
            slices.push({ minPrice: cur, maxPrice: sMax, isHotFloor: false });
            cur = sMax + 1;
            step = Math.min(250, Math.round(step * 1.5));
        }
        slices.push({ minPrice: cur, maxPrice: null, isHotFloor: false });
        return slices;
    }

    function rebuildAdaptiveSplits(resetActive = true) {
        if (resetActive) {
            abortActiveFetch();
            state.activeSplitId = null;
            state.splitsLocked = false;
            state.isCustomMode = false;
            clearActiveGridView();
        }

        const rawSlices = computeAdaptiveSlices();
        state.splits = rawSlices.map((s) =>
            makeSplit(s.minPrice, s.maxPrice, {
                isHotFloor: s.isHotFloor,
                nativeOverlapHint: countNativeInRange(s.minPrice, s.maxPrice),
            }),
        );

        renderPills();
        updateStatusBar();
    }

    function subdivideSplit(splitId) {
        const idx = state.splits.findIndex((s) => s.id === splitId);
        if (idx === -1) return;
        const split = state.splits[idx];

        let leftMin = split.minPrice;
        let leftMax;
        let rightMin;
        let rightMax = split.maxPrice;

        if (split.maxPrice !== null) {
            if (split.maxPrice <= split.minPrice) return;
            leftMax = Math.floor((split.minPrice + split.maxPrice) / 2);
            rightMin = leftMax + 1;
        } else {
            const prices = split.items
                .map((it) => getEffectiveItemPrice(it))
                .filter((p) => typeof p === 'number' && p >= split.minPrice);
            const highest = prices.length ? Math.max(...prices) : split.minPrice + 200;
            leftMax = highest > split.minPrice
                ? Math.max(split.minPrice, Math.floor((split.minPrice + highest) / 2))
                : split.minPrice + 150;
            rightMin = leftMax + 1;
        }

        abortActiveFetch();
        const leftSplit = makeSplit(leftMin, leftMax, {
            nativeOverlapHint: countNativeInRange(leftMin, leftMax),
        });
        const rightSplit = makeSplit(rightMin, rightMax, {
            nativeOverlapHint: countNativeInRange(rightMin, rightMax),
        });

        state.splits.splice(idx, 1, leftSplit, rightSplit);
        state.splitsLocked = true;
        selectSplit(leftSplit.id);
    }

    // =========================================================================
    // 6. Catalog API & Thumbnail Fetchers (Rate-Limit Safe)
    // =========================================================================

    function buildSearchUrl(split, cursor) {
        const params = new URLSearchParams(location.search);
        deleteParamCaseInsensitive(params, 'minPrice');
        deleteParamCaseInsensitive(params, 'maxPrice');
        deleteParamCaseInsensitive(params, 'limit');
        deleteParamCaseInsensitive(params, 'cursor');

        params.set('limit', String(PAGE_LIMIT));
        params.set('minPrice', String(split.minPrice));
        if (split.maxPrice !== null) {
            params.set('maxPrice', String(split.maxPrice));
        }
        if (cursor) {
            params.set('cursor', cursor);
        }

        return `${SEARCH_API}?${params.toString()}`;
    }

    async function fetchJsonWithBackoff(url, signal, onCooldownTick) {
        const backoffSteps = [8, 16, 30, 45];
        let attempt = 0;

        while (true) {
            if (signal.aborted) throw new DOMException('Aborted', 'AbortError');

            const res = await fetch(url, { credentials: 'include', signal });
            if (res.status === 429) {
                const retryHeader = res.headers.get('Retry-After');
                let waitSec = retryHeader && /^\d+$/.test(retryHeader)
                    ? parseInt(retryHeader, 10)
                    : backoffSteps[Math.min(attempt, backoffSteps.length - 1)];
                waitSec = Math.max(3, Math.min(90, waitSec));
                attempt += 1;

                for (let remaining = waitSec; remaining > 0; remaining--) {
                    if (onCooldownTick) onCooldownTick(remaining);
                    await sleep(1000, signal);
                }
                if (onCooldownTick) onCooldownTick(0);
                continue;
            }

            if (!res.ok) {
                let errMsg = `HTTP ${res.status}`;
                try {
                    const errJson = await res.json();
                    if (errJson?.errors?.[0]?.message) {
                        errMsg = `${errMsg}: ${errJson.errors[0].message}`;
                    }
                } catch {}
                throw new Error(errMsg);
            }

            return res.json();
        }
    }

    async function fetchThumbnailsForItems(items, signal) {
        const assetIds = [];
        const bundleIds = [];

        for (const item of items) {
            const key = getItemKeyFromApi(item);
            if (state.lastObservedThumbCache.has(key)) continue;
            if (item.itemType === 'Bundle') bundleIds.push(item.id);
            else assetIds.push(item.id);
        }

        const results = new Map();

        async function fetchChunk(baseUrl, paramName, ids, prefix) {
            for (let i = 0; i < ids.length; i += THUMB_BATCH_SIZE) {
                if (signal.aborted) return;
                const chunk = ids.slice(i, i + THUMB_BATCH_SIZE);
                const url = `${baseUrl}?${paramName}=${chunk.join(',')}&size=420x420&format=Webp&isCircular=false`;
                try {
                    const json = await fetchJsonWithBackoff(url, signal, null);
                    for (const entry of json?.data || []) {
                        if (entry?.imageUrl) {
                            const key = `${prefix}_${entry.targetId}`;
                            results.set(key, entry.imageUrl);
                            state.lastObservedThumbCache.set(key, entry.imageUrl);
                        }
                    }
                } catch (err) {
                    if (err?.name === 'AbortError') throw err;
                }
                if (i + THUMB_BATCH_SIZE < ids.length) {
                    await sleep(220, signal);
                }
            }
        }

        if (assetIds.length > 0) {
            await fetchChunk(ASSET_THUMB_API, 'assetIds', assetIds, 'Asset');
        }
        if (bundleIds.length > 0) {
            await fetchChunk(BUNDLE_THUMB_API, 'bundleIds', bundleIds, 'Bundle');
        }

        return results;
    }

    // =========================================================================
    // 7. Native Roblox Catalog Card Builder (DOM-Safe, Compatible with Extensions)
    // =========================================================================

    function buildCatalogCard(item) {
        const isBundle = item.itemType === 'Bundle';
        const key = getItemKeyFromApi(item);
        const itemUrl = isBundle
            ? `https://www.roblox.com/bundles/${item.id}/${slugify(item.name)}`
            : `https://www.roblox.com/catalog/${item.id}/${slugify(item.name)}`;

        const creatorUrl = item.creatorType === 'Group'
            ? `https://www.roblox.com/groups/${item.creatorTargetId}/${slugify(item.creatorName)}`
            : `https://www.roblox.com/users/${item.creatorTargetId}/profile`;

        const outer = document.createElement('div');
        outer.className = 'catalog-item-container';
        outer.dataset.rcuUncapped = '1';

        const cardContainer = document.createElement('div');
        cardContainer.className = 'item-card-container';
        cardContainer.setAttribute('data-evaluated-key', key);

        const mainLink = document.createElement('a');
        mainLink.href = itemUrl;
        mainLink.target = '_self';
        mainLink.className = 'item-card-link';

        // Thumbnail section
        const thumbLinkWrap = document.createElement('div');
        thumbLinkWrap.className = 'item-card-link';

        const thumbContainer = document.createElement('div');
        thumbContainer.className = 'item-card-thumb-container';

        const thumbInner = document.createElement('div');
        thumbInner.className = 'item-card-thumb-container-inner';

        const thumb2d = document.createElement('div');
        thumb2d.className = 'catalog-item-card-thumbnail-2d';
        thumb2d.setAttribute('aria-hidden', 'false');
        thumb2d.setAttribute('data-animation-preview-key', key);

        const thumbSpan = document.createElement('span');
        thumbSpan.className = 'thumbnail-2d-container';

        const img = document.createElement('img');
        img.alt = item.name || '';
        img.loading = 'lazy';
        img.dataset.rcuThumbKey = key;

        const cachedThumb = state.lastObservedThumbCache.get(key);
        if (cachedThumb) {
            img.src = cachedThumb;
        } else {
            img.className = 'rcu-thumb-placeholder';
        }

        thumbSpan.appendChild(img);
        thumb2d.appendChild(thumbSpan);
        thumbInner.appendChild(thumb2d);
        thumbContainer.appendChild(thumbInner);

        // Limited / Collectible badge (matches native Roblox icon classes)
        const restrictions = Array.isArray(item.itemRestrictions) ? item.itemRestrictions : [];
        const isLimitedUnique = restrictions.includes('LimitedUnique') || restrictions.includes('Collectible');
        const isLimited = restrictions.includes('Limited');
        if (isLimitedUnique || isLimited) {
            const badge = document.createElement('span');
            badge.className = isLimitedUnique
                ? 'restriction-icon icon-limited-unique-label'
                : 'restriction-icon icon-limited-label';
            thumbContainer.appendChild(badge);
        }

        thumbLinkWrap.appendChild(thumbContainer);
        mainLink.appendChild(thumbLinkWrap);

        // Caption section
        const caption = document.createElement('div');
        caption.className = 'item-card-caption';

        const nameLink = document.createElement('div');
        nameLink.className = 'item-card-name-link';

        const nameDiv = document.createElement('div');
        nameDiv.className = 'item-card-name';
        nameDiv.title = item.name || '';
        nameDiv.textContent = item.name || 'Untitled Item';
        nameLink.appendChild(nameDiv);
        caption.appendChild(nameLink);

        // Creator line
        const secondary = document.createElement('div');
        secondary.className = 'item-card-secondary-info text-secondary';

        const creatorWrap = document.createElement('div');
        creatorWrap.className = 'text-overflow item-card-creator';

        const creatorSpan = document.createElement('span');
        creatorSpan.className = 'text-overflow';
        creatorSpan.appendChild(document.createTextNode('By '));

        const creatorLink = document.createElement('a');
        creatorLink.target = '_self';
        creatorLink.className = 'creator-name text-link';
        creatorLink.href = creatorUrl;
        creatorLink.textContent = item.creatorName || 'Unknown';
        creatorLink.addEventListener('click', (e) => {
            e.stopPropagation();
        });

        creatorSpan.appendChild(creatorLink);
        creatorWrap.appendChild(creatorSpan);
        secondary.appendChild(creatorWrap);
        caption.appendChild(secondary);

        // Price line
        const priceDiv = document.createElement('div');
        priceDiv.className = 'text-overflow item-card-price font-header-2 text-subheader margin-top-none';

        const effectivePrice = getEffectiveItemPrice(item);
        const isOffSale = item.priceStatus === 'Off Sale' && effectivePrice === null;

        if (isOffSale) {
            const offSpan = document.createElement('span');
            offSpan.className = 'text-label';
            offSpan.textContent = 'Off Sale';
            priceDiv.appendChild(offSpan);
        } else if (effectivePrice === 0 || item.priceStatus === 'Free') {
            const freeSpan = document.createElement('span');
            freeSpan.className = 'text-robux-tile';
            freeSpan.textContent = 'Free';
            priceDiv.appendChild(freeSpan);
        } else if (typeof effectivePrice === 'number') {
            const icon = document.createElement('span');
            icon.className = 'icon-robux-16x16';
            const val = document.createElement('span');
            val.className = 'text-robux-tile';
            val.textContent = effectivePrice.toLocaleString();
            priceDiv.appendChild(icon);
            priceDiv.appendChild(val);
        } else {
            const fallback = document.createElement('span');
            fallback.className = 'text-label';
            fallback.textContent = item.priceStatus || '—';
            priceDiv.appendChild(fallback);
        }

        caption.appendChild(priceDiv);
        mainLink.appendChild(caption);
        cardContainer.appendChild(mainLink);
        outer.appendChild(cardContainer);

        return outer;
    }

    function applyThumbnailsToGrid(gridEl) {
        const imgs = gridEl.querySelectorAll('img[data-rcu-thumb-key]');
        for (const img of imgs) {
            if (img.src) continue;
            const key = img.dataset.rcuThumbKey;
            const url = state.lastObservedThumbCache.get(key);
            if (url) {
                img.src = url;
                img.classList.remove('rcu-thumb-placeholder');
            }
        }
    }

    // =========================================================================
    // 8. Split Loading Engine
    // =========================================================================

    function getActiveSplit() {
        return state.splits.find((s) => s.id === state.activeSplitId) || null;
    }

    function abortActiveFetch() {
        state.runToken += 1;
        if (state.abortController) {
            state.abortController.abort();
            state.abortController = null;
        }
        state.loading = false;
    }

    function setStatus(msg, tone = 'normal') {
        state.statusMessage = msg;
        state.statusTone = tone;
        updateStatusBar();
    }

    function clearActiveGridView() {
        if (ui.gridHost) {
            ui.gridHost.textContent = '';
        }
    }

    function mountActiveSplitGrid(split) {
        if (!ui.gridHost) return;
        ui.gridHost.textContent = '';
        if (!split) return;

        if (split.items.length === 0 && split.exhausted) {
            const empty = document.createElement('div');
            empty.className = 'rcu-empty-state';
            empty.textContent = split.skippedDuplicates > 0
                ? `No unseen items in ${split.label} (all ${split.skippedDuplicates.toLocaleString()} items were already shown above).`
                : `No items found in ${split.label} for your current filters.`;
            ui.gridHost.appendChild(empty);
            return;
        }

        ui.gridHost.appendChild(split.gridEl);
    }

    async function loadNextBatchForSplit(split) {
        if (!split || split.exhausted || state.loading) return;

        abortActiveFetch();
        const myToken = state.runToken;
        const controller = new AbortController();
        state.abortController = controller;
        state.loading = true;
        state.splitsLocked = true;
        split.started = true;

        updateControlsLoadingState();

        const newlyAdded = [];
        let pagesThisRun = 0;
        let finished = false;

        try {
            while (!split.exhausted && newlyAdded.length < TARGET_UNSEEN_PER_BATCH && pagesThisRun < MAX_AUTO_SKIP_PAGES) {
                if (myToken !== state.runToken || controller.signal.aborted) return;

                if (pagesThisRun > 0) {
                    setStatus(
                        `Scanning ${split.label}… skipped ${split.skippedDuplicates.toLocaleString()} duplicates (page ${pagesThisRun + 1})`,
                        'normal',
                    );
                    await sleep(PAGE_DELAY_MS, controller.signal);
                } else {
                    setStatus(`Loading ${split.label}…`, 'normal');
                }

                const url = buildSearchUrl(split, split.cursor || '');
                const json = await fetchJsonWithBackoff(url, controller.signal, (secsLeft) => {
                    if (myToken !== state.runToken) return;
                    if (secsLeft > 0) {
                        setStatus(`Rate limited (429) on ${split.label} — retrying in ${secsLeft}s…`, 'warn');
                    } else {
                        setStatus(`Resuming ${split.label}…`, 'normal');
                    }
                });

                if (myToken !== state.runToken || controller.signal.aborted) return;

                const data = Array.isArray(json?.data) ? json.data : [];
                pagesThisRun += 1;
                split.rawFetched += data.length;

                const pageNewItems = [];
                for (const item of data) {
                    const key = getItemKeyFromApi(item);
                    if (state.nativeSeenKeys.has(key) || split.seenInSplit.has(key)) {
                        split.skippedDuplicates += 1;
                        continue;
                    }
                    split.seenInSplit.add(key);
                    split.items.push(item);
                    newlyAdded.push(item);
                    pageNewItems.push(item);
                }

                if (pageNewItems.length > 0) {
                    const frag = document.createDocumentFragment();
                    for (const item of pageNewItems) {
                        frag.appendChild(buildCatalogCard(item));
                    }
                    split.gridEl.appendChild(frag);
                    if (state.activeSplitId === split.id && !split.gridEl.isConnected) {
                        mountActiveSplitGrid(split);
                    }
                }

                const nextCursor = json?.nextPageCursor || null;
                split.cursor = nextCursor;

                if (!nextCursor || data.length === 0) {
                    split.exhausted = true;
                    split.hitApiCap = split.rawFetched >= API_CAP_THRESHOLD;
                    break;
                }
            }

            if (newlyAdded.length > 0 && myToken === state.runToken) {
                setStatus(`Loading thumbnails for ${newlyAdded.length} new items in ${split.label}…`, 'normal');
                await fetchThumbnailsForItems(newlyAdded, controller.signal);
                if (myToken === state.runToken) {
                    applyThumbnailsToGrid(split.gridEl);
                }
            }

            if (myToken !== state.runToken) return;

            state.loading = false;
            state.abortController = null;

            if (state.activeSplitId === split.id) {
                mountActiveSplitGrid(split);
            }

            setStatus(buildSplitSummaryText(split), split.hitApiCap ? 'warn' : 'normal');
            finished = true;
        } catch (err) {
            if (err?.name === 'AbortError') {
                if (myToken === state.runToken) {
                    state.loading = false;
                    state.abortController = null;
                    setStatus(`Paused ${split.label}.`, 'normal');
                }
            } else {
                if (myToken === state.runToken) {
                    state.loading = false;
                    state.abortController = null;
                    setStatus(`Error loading ${split.label}: ${err?.message || 'Request failed'}`, 'error');
                }
            }
        } finally {
            if (myToken === state.runToken) {
                renderPills();
                updateControlsLoadingState();
                updateStatusBar();
                updateStickyState();
                // Not after an error or Stop, so a failing request can't loop
                if (finished) recheckAutoLoad();
            }
        }
    }

    function buildSplitSummaryText(split) {
        if (!split) return 'Pick a price split above to load unseen items past Roblox’s cutoff.';
        if (!split.started) {
            return `Ready to load ${split.label} (~${split.nativeOverlapHint.toLocaleString()} native items in this range will be skipped).`;
        }

        const base = `Showing ${split.items.length.toLocaleString()} unseen in ${split.label} (skipped ${split.skippedDuplicates.toLocaleString()} duplicates)`;
        if (split.exhausted && split.hitApiCap) {
            const canSubdivide = split.maxPrice === null || split.maxPrice > split.minPrice;
            return canSubdivide
                ? `${base} · Hit Roblox's 1,000-item split cap — click "Split Further" to dig deeper.`
                : `${base} · Reached Roblox's 1,000-item ceiling for this exact 1 R$ price.`;
        }
        if (split.exhausted) {
            return `${base} · Reached end of ${split.label}.`;
        }
        return base;
    }

    function selectSplit(splitId) {
        const split = state.splits.find((s) => s.id === splitId);
        if (!split) return;

        if (state.activeSplitId === split.id && split.started && !state.loading) {
            return;
        }

        const wasStuck = Boolean(ui.panelDock?.classList.contains('is-stuck'));

        abortActiveFetch();
        state.activeSplitId = split.id;
        state.panelExpanded = true;
        state.splitsLocked = true;

        if (state.lastNativeCardEl) {
            state.lastNativeCardEl.classList.add('rcu-last-native-card');
        }

        mountActiveSplitGrid(split);
        renderPills();
        setStatus(buildSplitSummaryText(split), split.hitApiCap ? 'warn' : 'normal');
        updateControlsLoadingState();

        if (wasStuck && ui.divider) {
            const dividerBottom = Math.round(ui.divider.getBoundingClientRect().bottom + window.scrollY);
            const targetY = Math.max(0, dividerBottom + 14 - state.stickyTop);
            if (window.scrollY > targetY) {
                window.scrollTo({ top: targetY, behavior: 'auto' });
            }
        }
        updateStickyState();

        if (!split.started) {
            loadNextBatchForSplit(split);
        } else {
            recheckAutoLoad();
        }
    }

    // =========================================================================
    // 9. UI Construction & Updates
    // =========================================================================

    function buildUI() {
        const root = document.createElement('div');
        root.id = 'rcu-root';

        // Divider
        const divider = document.createElement('div');
        divider.className = 'rcu-divider';

        const lineLeft = document.createElement('div');
        lineLeft.className = 'rcu-divider-line';

        const badge = document.createElement('div');
        badge.className = 'rcu-divider-badge';
        const dot = document.createElement('span');
        dot.className = 'rcu-dot';
        const badgeText = document.createElement('span');
        badgeText.textContent = 'Roblox Cutoff · 0 native items cached';
        badge.appendChild(dot);
        badge.appendChild(badgeText);

        const lineRight = document.createElement('div');
        lineRight.className = 'rcu-divider-line';

        divider.appendChild(lineLeft);
        divider.appendChild(badge);
        divider.appendChild(lineRight);
        root.appendChild(divider);

        // Sticky dock + main panel
        const panelDock = document.createElement('div');
        panelDock.className = 'rcu-panel-dock';
        const panel = document.createElement('div');
        panel.className = 'rcu-panel';

        const headerRow = document.createElement('div');
        headerRow.className = 'rcu-header-row';

        const titleGroup = document.createElement('div');
        titleGroup.className = 'rcu-title-group';
        const title = document.createElement('span');
        title.className = 'rcu-title';
        title.textContent = 'Catalog Uncapper';
        const subtitle = document.createElement('span');
        subtitle.className = 'rcu-subtitle';
        subtitle.textContent = 'Keeps all active filters & skips items shown above';
        titleGroup.appendChild(title);
        titleGroup.appendChild(subtitle);

        const actions = document.createElement('div');
        actions.className = 'rcu-actions';

        const autoLoadLabel = document.createElement('label');
        autoLoadLabel.className = 'rcu-toggle';
        const autoLoadCheckbox = document.createElement('input');
        autoLoadCheckbox.type = 'checkbox';
        autoLoadCheckbox.checked = Boolean(settings.autoLoad);
        autoLoadCheckbox.addEventListener('change', () => {
            settings.autoLoad = autoLoadCheckbox.checked;
            saveSettings();
            if (settings.autoLoad) recheckAutoLoad();
        });
        autoLoadLabel.appendChild(autoLoadCheckbox);
        autoLoadLabel.appendChild(document.createTextNode('Auto-Load'));

        const refreshBtn = document.createElement('button');
        refreshBtn.type = 'button';
        refreshBtn.className = 'rcu-btn';
        refreshBtn.textContent = 'Rebuild Splits';
        refreshBtn.title = 'Recalculate adaptive price splits from all currently loaded native items';
        refreshBtn.addEventListener('click', () => {
            rebuildAdaptiveSplits(true);
            state.panelExpanded = true;
            updateDividerAndPanelUI();
        });

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'rcu-btn rcu-btn-primary';
        toggleBtn.textContent = 'Open Uncapper';
        toggleBtn.addEventListener('click', () => {
            state.panelExpanded = !state.panelExpanded;
            if (state.panelExpanded && state.splits.length === 0) {
                rebuildAdaptiveSplits(false);
            }
            if (state.lastNativeCardEl) {
                state.lastNativeCardEl.classList.toggle('rcu-last-native-card', state.panelExpanded);
            }
            updateDividerAndPanelUI();
        });

        actions.appendChild(autoLoadLabel);
        actions.appendChild(refreshBtn);
        actions.appendChild(toggleBtn);
        headerRow.appendChild(titleGroup);
        headerRow.appendChild(actions);
        panel.appendChild(headerRow);

        // Collapsible panel body
        const panelBody = document.createElement('div');
        panelBody.className = 'rcu-hidden';

        const pillsWrap = document.createElement('div');
        pillsWrap.className = 'rcu-pills-wrap';
        panelBody.appendChild(pillsWrap);

        // Custom range editor
        const customBar = document.createElement('div');
        customBar.className = 'rcu-custom-bar rcu-hidden';

        const minField = document.createElement('label');
        minField.className = 'rcu-field';
        minField.textContent = 'Min R$';
        const minInput = document.createElement('input');
        minInput.type = 'number';
        minInput.min = '0';
        minInput.placeholder = '0';
        minInput.className = 'rcu-input';
        minField.appendChild(minInput);

        const maxField = document.createElement('label');
        maxField.className = 'rcu-field';
        maxField.textContent = 'Max R$';
        const maxInput = document.createElement('input');
        maxInput.type = 'number';
        maxInput.min = '0';
        maxInput.placeholder = 'Any';
        maxInput.className = 'rcu-input';
        maxField.appendChild(maxInput);

        const countField = document.createElement('label');
        countField.className = 'rcu-field';
        countField.textContent = 'Splits';
        const countInput = document.createElement('input');
        countInput.type = 'number';
        countInput.min = '1';
        countInput.max = '25';
        countInput.value = '5';
        countInput.className = 'rcu-input rcu-input-sm';
        countField.appendChild(countInput);

        const applyCustomBtn = document.createElement('button');
        applyCustomBtn.type = 'button';
        applyCustomBtn.className = 'rcu-btn rcu-btn-primary';
        applyCustomBtn.textContent = 'Apply Range';
        applyCustomBtn.addEventListener('click', applyCustomRange);

        const resetAdaptiveBtn = document.createElement('button');
        resetAdaptiveBtn.type = 'button';
        resetAdaptiveBtn.className = 'rcu-btn';
        resetAdaptiveBtn.textContent = 'Use Adaptive';
        resetAdaptiveBtn.addEventListener('click', () => {
            state.customBarOpen = false;
            rebuildAdaptiveSplits(true);
            updateCustomBarUI();
        });

        const customHint = document.createElement('span');
        customHint.className = 'rcu-subtitle';

        const syncCustomHint = () => {
            const minVal = minInput.value === '' ? 0 : Math.max(0, parseInt(minInput.value, 10) || 0);
            const maxVal = maxInput.value === '' ? null : Math.max(minVal, parseInt(maxInput.value, 10) || minVal);
            if (maxVal !== null) {
                const maxAllowed = Math.min(25, maxVal - minVal + 1);
                countInput.max = String(maxAllowed);
                customHint.textContent = `Up to ${maxAllowed} exact split${maxAllowed === 1 ? '' : 's'} for ${minVal}–${maxVal} R$`;
            } else {
                countInput.max = '25';
                customHint.textContent = 'Leave Max blank for open-ended upper split';
            }
        };
        minInput.addEventListener('input', syncCustomHint);
        maxInput.addEventListener('input', syncCustomHint);

        customBar.appendChild(minField);
        customBar.appendChild(maxField);
        customBar.appendChild(countField);
        customBar.appendChild(applyCustomBtn);
        customBar.appendChild(resetAdaptiveBtn);
        customBar.appendChild(customHint);
        panelBody.appendChild(customBar);

        // Status row
        const statusRow = document.createElement('div');
        statusRow.className = 'rcu-status-row';
        const statusText = document.createElement('span');
        statusText.className = 'rcu-status-text';
        const statusActions = document.createElement('div');
        statusActions.className = 'rcu-actions';
        statusRow.appendChild(statusText);
        statusRow.appendChild(statusActions);
        panelBody.appendChild(statusRow);

        panel.appendChild(panelBody);
        panelDock.appendChild(panel);
        root.appendChild(panelDock);

        // Grid host for active split
        const gridHost = document.createElement('div');
        gridHost.className = 'rcu-grid-host';
        root.appendChild(gridHost);

        // Footer (Load More + Auto-load sentinel)
        const footer = document.createElement('div');
        footer.className = 'rcu-footer rcu-hidden';
        const loadMoreBtn = document.createElement('button');
        loadMoreBtn.type = 'button';
        loadMoreBtn.className = 'rcu-btn rcu-btn-primary rcu-load-more-btn';
        loadMoreBtn.textContent = 'Load More';
        loadMoreBtn.addEventListener('click', () => {
            const active = getActiveSplit();
            if (active && !active.exhausted && !state.loading) {
                loadNextBatchForSplit(active);
            }
        });
        const sentinel = document.createElement('div');
        sentinel.style.height = '1px';
        sentinel.style.width = '100%';
        footer.appendChild(loadMoreBtn);
        footer.appendChild(sentinel);
        root.appendChild(footer);

        // Store refs
        ui.root = root;
        ui.divider = divider;
        ui.dividerBadge = badge;
        ui.dividerText = badgeText;
        ui.panelDock = panelDock;
        ui.panel = panel;
        ui.panelBody = panelBody;
        ui.togglePanelBtn = toggleBtn;
        ui.refreshSplitsBtn = refreshBtn;
        ui.autoLoadCheckbox = autoLoadCheckbox;
        ui.pillsWrap = pillsWrap;
        ui.customBar = customBar;
        ui.customMinInput = minInput;
        ui.customMaxInput = maxInput;
        ui.customCountInput = countInput;
        ui.customHint = customHint;
        ui.statusRow = statusRow;
        ui.statusText = statusText;
        ui.statusActions = statusActions;
        ui.gridHost = gridHost;
        ui.footer = footer;
        ui.loadMoreBtn = loadMoreBtn;
        ui.sentinel = sentinel;

        setupAutoLoadObserver();
        syncCustomHint();
        return root;
    }

    function applyCustomRange() {
        const { urlMin, urlMax } = getUrlPriceBounds();
        let minVal = ui.customMinInput.value === '' ? (urlMin ?? 0) : parseInt(ui.customMinInput.value, 10);
        let maxVal = ui.customMaxInput.value === '' ? urlMax : parseInt(ui.customMaxInput.value, 10);
        let splitCount = parseInt(ui.customCountInput.value, 10) || 5;

        if (Number.isNaN(minVal) || minVal < 0) minVal = 0;
        if (maxVal !== null && (Number.isNaN(maxVal) || maxVal < minVal)) maxVal = minVal;
        if (urlMin !== null && minVal < urlMin) minVal = urlMin;
        if (urlMax !== null && (maxVal === null || maxVal > urlMax)) maxVal = urlMax;

        const slices = computeCustomSlices(minVal, maxVal, splitCount);
        ui.customMinInput.value = String(minVal);
        ui.customMaxInput.value = maxVal !== null ? String(maxVal) : '';
        ui.customCountInput.value = String(slices.length);

        abortActiveFetch();
        state.isCustomMode = true;
        state.splitsLocked = true;
        state.activeSplitId = null;
        clearActiveGridView();

        state.splits = slices.map((s) =>
            makeSplit(s.minPrice, s.maxPrice, {
                isHotFloor: false,
                nativeOverlapHint: countNativeInRange(s.minPrice, s.maxPrice),
            }),
        );

        renderPills();
        setStatus(`Created ${state.splits.length} custom split${state.splits.length === 1 ? '' : 's'}. Pick a pill to start loading.`, 'normal');
        updateControlsLoadingState();
    }

    function renderPills() {
        if (!ui.pillsWrap) return;
        ui.pillsWrap.textContent = '';

        for (const split of state.splits) {
            const pill = document.createElement('button');
            pill.type = 'button';
            pill.className = 'rcu-pill';
            if (split.id === state.activeSplitId) pill.classList.add('is-active');

            pill.appendChild(document.createTextNode(split.label));

            if (split.isHotFloor) {
                const tag = document.createElement('span');
                tag.className = 'rcu-pill-tag';
                tag.textContent = '★';
                tag.title = 'Isolated crowded price floor';
                pill.appendChild(tag);
            }

            if (split.started) {
                const count = document.createElement('span');
                count.className = 'rcu-pill-count';
                count.textContent = split.exhausted && split.items.length === 0
                    ? '0'
                    : `+${split.items.length.toLocaleString()}`;
                pill.appendChild(count);
            }

            pill.addEventListener('click', () => selectSplit(split.id));
            ui.pillsWrap.appendChild(pill);
        }

        // Custom range toggle pill
        const customPill = document.createElement('button');
        customPill.type = 'button';
        customPill.className = 'rcu-pill';
        if (state.customBarOpen || state.isCustomMode) {
            customPill.style.borderStyle = 'dashed';
        }
        customPill.textContent = state.customBarOpen ? 'Hide Custom' : 'Custom Range';
        customPill.addEventListener('click', () => {
            state.customBarOpen = !state.customBarOpen;
            if (state.customBarOpen) {
                const { urlMin, urlMax } = getUrlPriceBounds();
                if (ui.customMinInput.value === '' && urlMin !== null) ui.customMinInput.value = String(urlMin);
                if (ui.customMaxInput.value === '' && urlMax !== null) ui.customMaxInput.value = String(urlMax);
            }
            updateCustomBarUI();
            renderPills();
        });
        ui.pillsWrap.appendChild(customPill);
    }

    function updateCustomBarUI() {
        if (!ui.customBar) return;
        ui.customBar.classList.toggle('rcu-hidden', !state.customBarOpen);
    }

    function updateDividerAndPanelUI() {
        if (!ui.root) return;
        const count = state.nativeSeenKeys.size;
        const isCapped = count >= NATIVE_CAP_AUTO_EXPAND;

        ui.dividerBadge.classList.toggle('is-capped', isCapped);
        ui.dividerText.textContent = isCapped
            ? `Roblox Cutoff · ${count.toLocaleString()} native items cached`
            : `Roblox Grid End · ${count.toLocaleString()} native items cached`;

        ui.panelBody.classList.toggle('rcu-hidden', !state.panelExpanded);
        ui.togglePanelBtn.textContent = state.panelExpanded ? 'Hide Uncapper' : 'Open Uncapper';
        ui.togglePanelBtn.classList.toggle('rcu-btn-primary', !state.panelExpanded);
        ui.refreshSplitsBtn.classList.toggle('rcu-hidden', !state.panelExpanded);

        if (!state.panelExpanded) {
            ui.gridHost.classList.add('rcu-hidden');
            ui.footer.classList.add('rcu-hidden');
        } else {
            ui.gridHost.classList.remove('rcu-hidden');
            updateControlsLoadingState();
            updateStatusBar();
        }
        updateStickyState();
    }

    function updateStatusBar() {
        if (!ui.statusText || !ui.statusActions) return;
        const active = getActiveSplit();

        ui.statusText.textContent = state.statusMessage || buildSplitSummaryText(active);
        ui.statusText.classList.toggle('is-warn', state.statusTone === 'warn');
        ui.statusText.classList.toggle('is-error', state.statusTone === 'error');

        ui.statusActions.textContent = '';

        if (state.loading) {
            const stopBtn = document.createElement('button');
            stopBtn.type = 'button';
            stopBtn.className = 'rcu-btn rcu-btn-danger';
            stopBtn.textContent = 'Stop';
            stopBtn.addEventListener('click', () => abortActiveFetch());
            ui.statusActions.appendChild(stopBtn);
        } else if (active && active.hitApiCap && (active.maxPrice === null || active.maxPrice > active.minPrice)) {
            const splitBtn = document.createElement('button');
            splitBtn.type = 'button';
            splitBtn.className = 'rcu-btn rcu-btn-primary';
            splitBtn.textContent = 'Split Further';
            splitBtn.title = 'Halve this price range into two fresh 1,000-item queries';
            splitBtn.addEventListener('click', () => subdivideSplit(active.id));
            ui.statusActions.appendChild(splitBtn);
        }
    }

    function updateControlsLoadingState() {
        if (!ui.footer || !ui.loadMoreBtn) return;
        const active = getActiveSplit();

        if (!state.panelExpanded || !active || !active.started) {
            ui.footer.classList.add('rcu-hidden');
            return;
        }

        if (active.exhausted) {
            ui.footer.classList.add('rcu-hidden');
            return;
        }

        ui.footer.classList.remove('rcu-hidden');
        ui.loadMoreBtn.disabled = state.loading;
        ui.loadMoreBtn.textContent = state.loading
            ? `Loading ${active.label}…`
            : `Load More (${active.label})`;
    }

    function setupAutoLoadObserver() {
        if (autoLoadObserver) autoLoadObserver.disconnect();
        if (!ui.sentinel || typeof IntersectionObserver !== 'function') return;

        autoLoadObserver = new IntersectionObserver(
            (entries) => {
                if (!settings.autoLoad || state.loading || !state.panelExpanded) return;
                const active = getActiveSplit();
                if (!active || !active.started || active.exhausted) return;
                for (const entry of entries) {
                    if (entry.isIntersecting) {
                        loadNextBatchForSplit(active);
                        break;
                    }
                }
            },
            { rootMargin: '400px 0px' },
        );
        autoLoadObserver.observe(ui.sentinel);
    }

    // The observer only reports changes, so reaching the bottom mid-load would otherwise be missed.
    // Observing again makes it report the current position.
    function recheckAutoLoad() {
        if (!settings.autoLoad || !autoLoadObserver || !ui.sentinel) return;
        const myToken = state.runToken;
        setTimeout(() => {
            if (myToken !== state.runToken || state.loading || !autoLoadObserver) return;
            autoLoadObserver.unobserve(ui.sentinel);
            autoLoadObserver.observe(ui.sentinel);
        }, PAGE_DELAY_MS);
    }

    // =========================================================================
    // 10. Sticky Dock Sync, Mounting & SPA Navigation Handling
    // =========================================================================

    function detectBgColor(startEl) {
        let el = startEl || document.querySelector('.catalog-content, .content, #container-main') || document.body;
        while (el) {
            const bg = getComputedStyle(el).backgroundColor;
            if (bg && bg !== 'transparent' && !/^rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)$/i.test(bg)) {
                return bg;
            }
            el = el.parentElement;
        }
        return document.body.classList.contains('light-theme') ? '#ffffff' : '#121215';
    }

    function syncStickyMetrics() {
        const header = document.querySelector('.catalog-header');
        let stickyTop = 44;
        let fullHeaderBottom = 96;

        if (header) {
            const cs = getComputedStyle(header);
            const headerRect = header.getBoundingClientRect();
            const searchBars = header.querySelector(':scope > .search-bars');

            if (cs.position === 'sticky' || cs.position === 'fixed') {
                const headerStickyTop = parseFloat(cs.top) || 0;
                fullHeaderBottom = Math.max(0, Math.round(headerStickyTop + headerRect.height));
                if (searchBars) {
                    const searchRect = searchBars.getBoundingClientRect();
                    stickyTop = Math.max(0, Math.round(headerStickyTop + (searchRect.bottom - headerRect.top) + 4));
                } else {
                    stickyTop = fullHeaderBottom + 4;
                }
            } else {
                const nav = document.querySelector('#header, .rbx-header');
                stickyTop = (nav ? Math.round(nav.getBoundingClientRect().height) : 40) + 4;
                fullHeaderBottom = stickyTop;
            }

            if (typeof ResizeObserver === 'function' && observedHeaderEl !== header) {
                if (headerResizeObserver) headerResizeObserver.disconnect();
                headerResizeObserver = new ResizeObserver(() => {
                    syncStickyMetrics();
                    updateStickyState();
                });
                headerResizeObserver.observe(header);
                observedHeaderEl = header;
            }
        }

        state.stickyTop = stickyTop;
        state.fullHeaderBottom = Math.max(stickyTop, fullHeaderBottom);

        const pageBg = detectBgColor(ui.root?.parentElement);
        document.documentElement.style.setProperty('--rcu-sticky-top', `${state.stickyTop}px`);
        document.documentElement.style.setProperty('--rcu-page-bg', pageBg);
        if (!document.body.classList.contains('rcu-overtake-filters')) {
            const headerBg = header ? detectBgColor(header) : pageBg;
            document.documentElement.style.setProperty('--rcu-header-bg', headerBg);
        }
    }

    function clearStickyState() {
        document.body.classList.remove('rcu-sticky-active', 'rcu-overtake-filters');
        if (ui.panelDock) {
            ui.panelDock.classList.remove('is-sticky-enabled', 'is-stuck');
        }
    }

    function updateStickyState() {
        stickyTickScheduled = false;

        if (
            !ui.root ||
            !ui.root.isConnected ||
            !ui.panelDock ||
            !state.panelExpanded ||
            document.body.classList.contains('ruc-archive-open')
        ) {
            clearStickyState();
            return;
        }

        const active = getActiveSplit();
        const hasLoadedTiles = Boolean(active && active.started && active.items.length > 0);
        const dockHeight = ui.panelDock.offsetHeight || 0;
        const fitsViewport = dockHeight > 0 && dockHeight < window.innerHeight * 0.5;
        const canStick = hasLoadedTiles && fitsViewport;

        document.body.classList.toggle('rcu-sticky-active', canStick);
        ui.panelDock.classList.toggle('is-sticky-enabled', canStick);

        if (!canStick) {
            document.body.classList.remove('rcu-overtake-filters');
            ui.panelDock.classList.remove('is-stuck');
            return;
        }

        const dockRect = ui.panelDock.getBoundingClientRect();
        const rootRect = ui.root.getBoundingClientRect();
        const hasVisibleUncappedArea = rootRect.bottom > state.stickyTop + 24;
        const hasFilterRow = state.fullHeaderBottom > state.stickyTop + 12;
        const overtakeThreshold = hasFilterRow ? state.fullHeaderBottom - 4 : state.stickyTop + 4;

        const overtake = hasVisibleUncappedArea
            && dockRect.top <= overtakeThreshold
            && dockRect.bottom > state.stickyTop + 8;

        const stuck = overtake && dockRect.top <= state.stickyTop + 4;

        document.body.classList.toggle('rcu-overtake-filters', overtake);
        ui.panelDock.classList.toggle('is-stuck', stuck);
    }

    function scheduleStickyUpdate() {
        if (stickyTickScheduled) return;
        stickyTickScheduled = true;
        requestAnimationFrame(updateStickyState);
    }

    function mountUnderNativeList(listEl) {
        if (!listEl || !listEl.parentElement) return;
        state.nativeListEl = listEl;

        if (!ui.root) {
            buildUI();
        }

        // Keep our root right after Roblox's ul.organic-items-wrapper (never inside React's list)
        if (listEl.nextElementSibling !== ui.root) {
            listEl.insertAdjacentElement('afterend', ui.root);
        }

        if (listMutationObserver) listMutationObserver.disconnect();
        listMutationObserver = new MutationObserver(() => {
            if (listEl.nextElementSibling !== ui.root && listEl.parentElement) {
                listEl.insertAdjacentElement('afterend', ui.root);
            }
            scheduleNativeScan();
        });
        listMutationObserver.observe(listEl, { childList: true, subtree: true });

        if (listResizeObserver) listResizeObserver.disconnect();
        if (typeof ResizeObserver === 'function') {
            listResizeObserver = new ResizeObserver(() => syncGridMetrics());
            listResizeObserver.observe(listEl);
        }

        state.gridMetricsSynced = false;
        scanNativeTiles();
        syncStickyMetrics();
        updateStickyState();
    }

    function resetForNewQuery() {
        abortActiveFetch();

        if (state.lastNativeCardEl) {
            state.lastNativeCardEl.classList.remove('rcu-last-native-card');
            state.lastNativeCardEl = null;
        }

        // Clear scanned markers if Roblox reused the same <ul> element
        if (state.nativeListEl) {
            for (const el of state.nativeListEl.querySelectorAll('[data-rcu-scanned]')) {
                delete el.dataset.rcuScanned;
            }
        }

        state.nativeSeenKeys.clear();
        state.nativePriceCounts.clear();
        state.nativePricedTotal = 0;
        state.splits = [];
        state.activeSplitId = null;
        state.isCustomMode = false;
        state.customBarOpen = false;
        state.panelExpanded = false;
        state.splitsLocked = false;
        state.statusMessage = '';
        state.statusTone = 'normal';

        if (ui.customMinInput) ui.customMinInput.value = '';
        if (ui.customMaxInput) ui.customMaxInput.value = '';
        if (ui.customCountInput) ui.customCountInput.value = '5';

        clearStickyState();
        clearActiveGridView();
        updateCustomBarUI();
        renderPills();
        updateDividerAndPanelUI();
    }

    function teardownUI() {
        abortActiveFetch();
        if (listMutationObserver) {
            listMutationObserver.disconnect();
            listMutationObserver = null;
        }
        if (listResizeObserver) {
            listResizeObserver.disconnect();
            listResizeObserver = null;
        }
        if (headerResizeObserver) {
            headerResizeObserver.disconnect();
            headerResizeObserver = null;
            observedHeaderEl = null;
        }
        clearStickyState();
        if (state.lastNativeCardEl) {
            state.lastNativeCardEl.classList.remove('rcu-last-native-card');
            state.lastNativeCardEl = null;
        }
        if (state.nativeListEl) {
            for (const el of state.nativeListEl.querySelectorAll('[data-rcu-scanned]')) {
                delete el.dataset.rcuScanned;
            }
        }
        if (ui.root && ui.root.isConnected) {
            ui.root.remove();
        }
        state.nativeListEl = null;
        state.nativeSeenKeys.clear();
        state.nativePriceCounts.clear();
        state.nativePricedTotal = 0;
        state.splits = [];
        state.activeSplitId = null;
        state.splitsLocked = false;
    }

    function syncPage() {
        if (!shouldActivateUncapper()) {
            state.currentUrlKey = '';
            teardownUI();
            return;
        }

        injectStyles();

        const key = getUrlKey();
        if (key !== state.currentUrlKey) {
            state.currentUrlKey = key;
            resetForNewQuery();
        }

        const listEl = document.querySelector('ul.organic-items-wrapper:not(#ruc-archive-grid)');
        if (listEl) {
            if (listEl !== state.nativeListEl || !ui.root?.isConnected) {
                mountUnderNativeList(listEl);
            } else {
                scheduleNativeScan();
            }
        }
    }

    function hookHistoryNavigation() {
        const wrap = (method) => {
            const orig = history[method];
            if (typeof orig !== 'function') return;
            history[method] = function (...args) {
                const res = orig.apply(this, args);
                setTimeout(syncPage, 60);
                return res;
            };
        };
        wrap('pushState');
        wrap('replaceState');
        window.addEventListener('popstate', () => setTimeout(syncPage, 60));
    }

    function init() {
        hookHistoryNavigation();
        syncPage();

        window.addEventListener('scroll', scheduleStickyUpdate, { passive: true });
        window.addEventListener('resize', () => {
            syncStickyMetrics();
            scheduleStickyUpdate();
        }, { passive: true });

        bodyMutationObserver = new MutationObserver(() => {
            if (document.body.classList.contains('ruc-archive-open')) {
                if (document.body.classList.contains('rcu-overtake-filters')) clearStickyState();
                return;
            }
            if (!shouldActivateUncapper()) return;
            const listEl = document.querySelector('ul.organic-items-wrapper:not(#ruc-archive-grid)');
            if (listEl && (listEl !== state.nativeListEl || !ui.root?.isConnected)) {
                mountUnderNativeList(listEl);
            }
        });
        bodyMutationObserver.observe(document.body, { childList: true, subtree: true });

        // Fallback URL check in case Roblox updates history before hook or via another frame
        setInterval(() => {
            const active = shouldActivateUncapper();
            if (active && getUrlKey() !== state.currentUrlKey) {
                syncPage();
            } else if (!active && (state.currentUrlKey !== '' || ui.root?.isConnected)) {
                syncPage();
            }
        }, 700);
    }

    init();
})();
