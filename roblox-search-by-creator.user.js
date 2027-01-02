// ==UserScript==
// @name         Roblox Search by Creator
// @namespace    roblox-search-by-creator
// @version      1.3.0
// @description  Standalone replacement for RoSeal's Search by Creator magnifying glass button, opening directly to Accessories sorted by Recently Created. The See All button on a group's Store tab opens the same page.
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
        infoHeader: '.item-details-info-header',
        creatorContainer: '.item-details-creator-container',
        creatorLink: 'a.text-name',
    };

    const SEARCH_ICON_SVG =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<circle cx="11" cy="11" r="7"></circle>' +
        '<line x1="21" y1="21" x2="16.65" y2="16.65"></line>' +
        '</svg>';

    // =========================================================================
    // 2. STYLES
    // =========================================================================
    GM_addStyle(`
        #${BTN_ID} {
            position: relative !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            padding: 0 !important;
            margin: 13px 0 0 4px !important;
            width: 36px !important;
            min-width: 36px !important;
            height: 36px !important;
            border-radius: 8px !important;
            flex-shrink: 0 !important;
            text-decoration: none !important;
            vertical-align: middle !important;
            cursor: pointer !important;
            transition: color 0.15s ease, opacity 0.15s ease !important;
        }
        /* Drawn size, so the icon looks as tall as Roblox's cart */
        #${BTN_ID} svg {
            width: 26px !important;
            height: 26px !important;
            display: block !important;
            pointer-events: none !important;
        }

        /* Mobile stacked header: keep .left full-width and flow action buttons side-by-side */
        .item-details-info-header.rsbc-mobile-row {
            display: flex !important;
            flex-direction: row !important;
            flex-wrap: wrap !important;
            align-items: center !important;
            column-gap: 6px !important;
            row-gap: 6px !important;
        }
        .item-details-info-header.rsbc-mobile-row > .left {
            flex: 0 0 100% !important;
            width: 100% !important;
        }
        .item-details-info-header.rsbc-mobile-row > :not(.left):not(.right) {
            width: auto !important;
            flex: 0 0 auto !important;
            margin-left: 0 !important;
            margin-top: 0 !important;
            margin-bottom: 0 !important;
            padding-top: 0 !important;
            padding-bottom: 0 !important;
        }
        .item-details-info-header.rsbc-mobile-row > .right {
            margin-left: auto !important;
        }
        .item-details-info-header.rsbc-mobile-row #${BTN_ID} {
            margin: 0 !important;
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

    async function resolveSearchInfo(itemType, itemId, domFallback) {
        const details = await fetchItemDetails(itemType, itemId);
        const creatorName = details?.creatorName || domFallback?.creatorName;
        const creatorType = details?.creatorType || domFallback?.creatorType;
        if (!creatorName || !creatorType) return null;

        return {
            creatorName,
            url: buildMarketplaceUrl({ creatorName, creatorType }),
        };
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

    let needsLayoutCheck = true;

    function syncHeaderLayoutMode(header, btn) {
        if (!header || !btn || !btn.isConnected) return;

        const thumbEl = document.getElementById('item-thumbnail-container-frontend');
        const infoEl = document.getElementById('item-info-container-frontend');
        if (thumbEl && infoEl) {
            const thumbRect = thumbEl.getBoundingClientRect();
            const infoRect = infoEl.getBoundingClientRect();
            if (thumbRect.height > 0 && infoRect.height > 0) {
                header.classList.toggle('rsbc-mobile-row', infoRect.top >= thumbRect.bottom - 20);
                return;
            }
        }

        header.classList.remove('rsbc-mobile-row');
        const leftEl = header.querySelector(':scope > .left');
        if (!leftEl) return;
        const leftRect = leftEl.getBoundingClientRect();
        const btnRect = btn.getBoundingClientRect();
        if (leftRect.height > 0 && btnRect.height > 0) {
            header.classList.toggle('rsbc-mobile-row', btnRect.top >= leftRect.bottom - 2);
        }
    }

    // Roblox's cart icon decides the height, so the buttons stay level with it wherever the page puts it
    function alignWithCart(header, buttons) {
        const cart = header.querySelector('.shopping-cart-icon')?.getBoundingClientRect();
        for (const btn of buttons) {
            const rect = btn.getBoundingClientRect();
            const now = parseFloat(btn.style.top) || 0;
            let top = 0;
            if (cart?.height && rect.height) {
                const gap = (cart.top + cart.height / 2) - (rect.top + rect.height / 2 - now);
                // Further apart than this means the cart is on another row
                if (Math.abs(gap) <= 24) top = Math.round(gap * 2) / 2;
            }
            if (top !== now) btn.style.top = `${top}px`;
        }
    }

    function placeInHeader(header, btn) {
        const rightContainer = header.querySelector(':scope > .right');
        const isPlacedBeforeRight =
            btn.parentElement === header &&
            (!rightContainer ||
                Boolean(btn.compareDocumentPosition(rightContainer) & Node.DOCUMENT_POSITION_FOLLOWING));
        if (isPlacedBeforeRight) return false;

        if (rightContainer) {
            rightContainer.insertAdjacentElement('beforebegin', btn);
        } else {
            header.appendChild(btn);
        }
        return true;
    }

    function ensureButton() {
        const info = getItemFromUrl();
        const existing = document.getElementById(BTN_ID);

        if (!info) {
            if (existing) existing.remove();
            document.querySelectorAll('.item-details-info-header.rsbc-mobile-row')
                .forEach((el) => el.classList.remove('rsbc-mobile-row'));
            return;
        }

        const header = document.querySelector(SELECTORS.infoHeader);
        if (!header) return;

        const itemKey = `${info.itemType}_${info.itemId}`;
        if (existing && existing.dataset.rsbcKey === itemKey) {
            const moved = placeInHeader(header, existing);
            if (moved || needsLayoutCheck) {
                needsLayoutCheck = false;
                syncHeaderLayoutMode(header, existing);
            }
            alignWithCart(header, [existing]);
            return;
        }

        if (existing) existing.remove();

        const container = header.querySelector(SELECTORS.creatorContainer);
        const domFallback = container ? parseCreatorFromDom(container) : null;

        const btn = document.createElement('a');
        btn.id = BTN_ID;
        btn.className = 'rbx-menu-item btn-generic-more-sm';
        btn.dataset.rsbcKey = itemKey;
        btn.target = '_blank';
        btn.rel = 'noopener noreferrer';
        btn.setAttribute('aria-label', 'Creator Store');
        btn.title = 'Creator Store';
        btn.innerHTML = SEARCH_ICON_SVG;

        if (domFallback) {
            btn.href = buildMarketplaceUrl(domFallback);
        }

        placeInHeader(header, btn);
        needsLayoutCheck = false;
        syncHeaderLayoutMode(header, btn);
        alignWithCart(header, [btn]);
        watchHeaderSize(header);

        resolveSearchInfo(info.itemType, info.itemId, domFallback).then((resolved) => {
            if (!btn.isConnected || btn.dataset.rsbcKey !== itemKey) return;
            if (resolved?.url) btn.href = resolved.url;
        });
    }

    // =========================================================================
    // 5. "SEE ALL" ON A GROUP'S STORE TAB
    // =========================================================================
    const SEE_ALL_SELECTOR = '.container-header a.see-all-link-icon[href*="/catalog?"]';

    function updateSeeAllLink() {
        if (!/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(?:groups|communities)\/\d+/i.test(window.location.pathname)) return;
        for (const link of document.querySelectorAll(SEE_ALL_SELECTOR)) {
            // Roblox's own link already has the group's name in it
            const params = new URL(link.href).searchParams;
            const creatorName = params.get('CreatorName');
            if (!creatorName || params.get('CreatorType') !== 'Group') continue;
            const url = buildMarketplaceUrl({ creatorName, creatorType: 'Group' });
            if (link.getAttribute('href') !== url) link.setAttribute('href', url);
        }
    }

    // Roblox adds the button when you open the Store tab, and sets its link again for another group
    new MutationObserver(updateSeeAllLink)
        .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
    updateSeeAllLink();

    // =========================================================================
    // 6. ROUTE & DOM WATCHER
    // =========================================================================
    let lastHref = window.location.href;
    let rafId = null;

    // Fonts, badges, and other scripts can change the header after the button is in
    const headerSizeObserver = new ResizeObserver(() => scheduleCheck());
    function watchHeaderSize(header) {
        headerSizeObserver.disconnect();
        headerSizeObserver.observe(header);
    }

    function scheduleCheck(recheckLayout = false) {
        if (recheckLayout) needsLayoutCheck = true;
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
            rafId = null;
            ensureButton();
        });
    }

    function checkHref() {
        if (window.location.href !== lastHref) {
            lastHref = window.location.href;
            scheduleCheck(true);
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
    window.addEventListener('resize', () => scheduleCheck(true), { passive: true });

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
