// ==UserScript==
// @name         Roblox Search by Creator
// @namespace    roblox-search-by-creator
// @version      1.1
// @description  Standalone replacement for RoSeal's Search by Creator magnifying glass button, opening directly to Accessories sorted by Recently Created.
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-search-by-creator.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-search-by-creator.user.js
// @match        *://*.roblox.com/*
// @noframes
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // =========================================================================
    // 1. CONFIG & SELECTORS
    // =========================================================================
    const DEFAULT_PARAMS = {
        taxonomy: 'wNYJso48d1XnhMyFWT3oX3', // Accessories
        salesTypeFilter: '1',               // All sales types
        SortType: '3',                      // Recently Created
    };

    const BTN_ID = 'rsbc-search-by-creator-btn';

    const SELECTORS = {
        creatorContainer: '.item-details-creator-container',
        verifiedBadge: '.verified-badge-icon-item-details',
        groupWrapper: '.community-creator-entrypoint',
        creatorLabel: '.text-label',
        creatorLink: 'a.text-name',
    };

    const SEARCH_ICON_SVG =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<circle cx="11" cy="11" r="7"></circle>' +
        '<line x1="21" y1="21" x2="16.65" y2="16.65"></line>' +
        '</svg>';

    // =========================================================================
    // 2. STYLES
    // =========================================================================
    GM_addStyle(`
        #${BTN_ID} {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            width: 24px !important;
            height: 24px !important;
            margin-left: 5px !important;
            margin-right: 4px !important;
            border-radius: 6px !important;
            color: inherit !important;
            opacity: 0.78 !important;
            text-decoration: none !important;
            vertical-align: middle !important;
            transition: opacity 0.15s ease, background-color 0.15s ease !important;
        }
        #${BTN_ID}:hover,
        #${BTN_ID}:focus-visible {
            opacity: 1 !important;
            background-color: rgba(255, 255, 255, 0.12) !important;
        }
        body.light-theme #${BTN_ID}:hover,
        body.light-theme #${BTN_ID}:focus-visible {
            background-color: rgba(0, 0, 0, 0.08) !important;
        }
        #${BTN_ID} svg {
            width: 15px !important;
            height: 15px !important;
            display: block !important;
        }
    `);

    // =========================================================================
    // 3. ROBLOX CATALOG API & URL BUILDER
    // =========================================================================
    const itemDetailsCache = new Map(); // "Asset_123" -> Promise<details>

    function fetchItemDetails(itemType, itemId) {
        const key = `${itemType}_${itemId}`;
        if (!itemDetailsCache.has(key)) {
            const p = fetch(
                `https://catalog.roblox.com/v1/catalog/items/${itemId}/details?itemType=${encodeURIComponent(itemType)}`,
                { credentials: 'include' },
            )
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null);
            itemDetailsCache.set(key, p);
        }
        return itemDetailsCache.get(key);
    }

    function buildMarketplaceUrl({ creatorName, creatorType }) {
        const params = new URLSearchParams();
        params.set('taxonomy', DEFAULT_PARAMS.taxonomy);
        params.set('CreatorName', creatorName);
        params.set('CreatorType', creatorType);
        params.set('salesTypeFilter', DEFAULT_PARAMS.salesTypeFilter);
        params.set('SortType', DEFAULT_PARAMS.SortType);
        return `https://www.roblox.com/catalog?${params.toString()}`;
    }

    async function resolveSearchUrl(itemType, itemId, domFallback) {
        const details = await fetchItemDetails(itemType, itemId);
        const creatorName = details?.creatorName || domFallback?.creatorName;
        const creatorType = details?.creatorType || domFallback?.creatorType;
        if (!creatorName || !creatorType) return null;

        return buildMarketplaceUrl({ creatorName, creatorType });
    }

    // =========================================================================
    // 4. PAGE DETECTION & BUTTON INJECTION
    // =========================================================================
    function getItemFromUrl() {
        const match = window.location.pathname.match(
            /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(catalog|bundles)\/(\d+)/i,
        );
        if (!match) return null;
        return {
            itemType: match[1].toLowerCase() === 'bundles' ? 'Bundle' : 'Asset',
            itemId: Number(match[2]),
        };
    }

    function parseCreatorFromDom(container) {
        const link = container.querySelector(SELECTORS.creatorLink);
        if (!link) return null;
        const name = link.textContent?.trim();
        const href = link.getAttribute('href') || '';
        if (!name) return null;
        const isGroup = /\/(groups|communities)\//i.test(href);
        return {
            creatorName: name,
            creatorType: isGroup ? 'Group' : 'User',
        };
    }

    function findAnchor(container) {
        return (
            container.querySelector(SELECTORS.verifiedBadge) ||
            container.querySelector(SELECTORS.groupWrapper) ||
            container.querySelector(SELECTORS.creatorLabel)
        );
    }

    function ensureButton() {
        const info = getItemFromUrl();
        const existing = document.getElementById(BTN_ID);

        if (!info) {
            if (existing) existing.remove();
            return;
        }

        const container = document.querySelector(SELECTORS.creatorContainer);
        if (!container) return;

        const anchor = findAnchor(container);
        if (!anchor) return;

        const itemKey = `${info.itemType}_${info.itemId}`;

        // Already mounted for this item — keep positioned after the verified badge if it loads late
        if (existing && existing.dataset.rsbcKey === itemKey) {
            if (anchor.nextElementSibling !== existing) {
                anchor.insertAdjacentElement('afterend', existing);
            }
            return;
        }

        if (existing) existing.remove();

        const domFallback = parseCreatorFromDom(container);
        const btn = document.createElement('a');
        btn.id = BTN_ID;
        btn.dataset.rsbcKey = itemKey;
        btn.target = '_blank';
        btn.rel = 'noopener noreferrer';
        btn.setAttribute('aria-label', 'Search accessories by this creator');
        btn.title = domFallback
            ? `Search Accessories by ${domFallback.creatorName} (Recently Created)`
            : 'Search Accessories by this creator (Recently Created)';
        btn.innerHTML = SEARCH_ICON_SVG;

        if (domFallback) {
            btn.href = buildMarketplaceUrl(domFallback);
        }

        anchor.insertAdjacentElement('afterend', btn);

        resolveSearchUrl(info.itemType, info.itemId, domFallback).then((url) => {
            if (!btn.isConnected || btn.dataset.rsbcKey !== itemKey) return;
            if (url) btn.href = url;
        });
    }

    // =========================================================================
    // 5. ROUTE & DOM WATCHER
    // =========================================================================
    let lastHref = window.location.href;
    let rafId = null;

    function scheduleCheck() {
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
            rafId = null;
            ensureButton();
        });
    }

    function checkHref() {
        if (window.location.href !== lastHref) {
            lastHref = window.location.href;
            scheduleCheck();
        }
    }

    const origPush = history.pushState;
    history.pushState = function (...args) {
        const res = origPush.apply(this, args);
        checkHref();
        return res;
    };
    const origReplace = history.replaceState;
    history.replaceState = function (...args) {
        const res = origReplace.apply(this, args);
        checkHref();
        return res;
    };
    window.addEventListener('popstate', checkHref);

    const observer = new MutationObserver((mutations) => {
        if (!getItemFromUrl()) return;
        for (const m of mutations) {
            if (m.target.id === BTN_ID || m.target.closest?.(`#${BTN_ID}`)) continue;
            scheduleCheck();
            return;
        }
    });

    observer.observe(document.body, { childList: true, subtree: true });
    scheduleCheck();
})();