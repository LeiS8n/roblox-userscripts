// ==UserScript==
// @name         Roblox Catalog Duplicate Creator Highlighter
// @namespace    roblox-duplicate-creator-highlighter
// @version      1.4.6
// @description  Highlights duplicate creators on the catalog with tilted gradient tile highlights, color-coded count bubbles, and right-click/long-press dismissal.
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-duplicate-creator-highlighter.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-duplicate-creator-highlighter.user.js
// @match        *://*.roblox.com/*
// @noframes
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // ==========================================
    // 1. STYLES
    // ==========================================
    GM_addStyle(`
        /* Creator name: count bubble + solid matching color (unchanged on dismiss) */
        .custom-duplicate-creator {
            font-weight: 800 !important;
            color: var(--dup-text) !important;
            display: inline !important;
        }

        body.light-theme .custom-duplicate-creator {
            color: var(--dup-text-light) !important;
        }

        .custom-duplicate-creator::before {
            content: attr(data-count);
            display: inline-block;
            margin-right: 5px;
            padding: 1px 5px;
            border-radius: 999px;
            background-color: var(--dup-badge-bg);
            color: #111111 !important;
            font-size: 11px;
            font-weight: 900;
            line-height: 1.15;
            vertical-align: middle;
            text-shadow: none !important;
        }

        /* Allow the -4px gradient backdrop to extend cleanly around the card */
        .catalog-item-container.custom-duplicate-wrap,
        .custom-duplicate-wrap {
            overflow: visible !important;
        }

        /* Tilted dark-glass gradient backdrop behind the tile (zero layout shift) */
        .custom-duplicate-tile {
            position: relative !important;
            z-index: 0 !important;
            border-radius: 8px !important;
        }

        .custom-duplicate-tile::before {
            content: '' !important;
            position: absolute !important;
            inset: -4px !important;
            z-index: -1 !important;
            border-radius: 10px !important;
            background: linear-gradient(145deg, var(--dup-grad-start) 0%, var(--dup-grad-end) 100%) !important;
            border: 1px solid var(--dup-edge) !important;
            pointer-events: none !important;
            box-sizing: border-box !important;
        }

        body.light-theme .custom-duplicate-tile::before {
            background: linear-gradient(145deg, var(--dup-grad-start-light) 0%, var(--dup-grad-end-light) 100%) !important;
            border-color: var(--dup-edge-light) !important;
        }

        /* Let the tilted gradient glow softly behind transparent item thumbnails */
        .custom-duplicate-tile .item-card-thumb-container {
            background-color: rgba(15, 17, 21, 0.42) !important;
            border-radius: 8px !important;
        }

        body.light-theme .custom-duplicate-tile .item-card-thumb-container {
            background-color: rgba(255, 255, 255, 0.55) !important;
        }

        .custom-duplicate-tile .thumbnail-2d-container {
            background-color: transparent !important;
        }

        /* Keep titles, creator lines, and Robux prices crisp over any hue */
        .custom-duplicate-tile .item-card-name,
        .custom-duplicate-tile .item-card-secondary-info,
        .custom-duplicate-tile .item-card-price {
            text-shadow: 0 1px 2px rgba(0, 0, 0, 0.82) !important;
        }

        body.light-theme .custom-duplicate-tile .item-card-name,
        body.light-theme .custom-duplicate-tile .item-card-secondary-info,
        body.light-theme .custom-duplicate-tile .item-card-price {
            text-shadow: none !important;
        }
    `);

    // ==========================================
    // 2. STATE & ROUTE MANAGEMENT
    // ==========================================
    const RESULTS_ROOT_SELECTOR = '#react-items-container, ul.organic-items-wrapper, #rcu-root';
    const CARD_SELECTOR = '.item-card, .item-card-container';
    const BATCH_DELAY_MS = 60;

    const creatorRegistry = new Map(); // cleanName -> Array<{ creatorEl, tileEl, wrapEl }>
    const creatorColors = new Map();
    const dismissedTileHighlights = new Set();
    const pendingCards = new Set();
    let countedElements = new WeakSet();

    let currentHue = Math.floor(Math.random() * 360);
    let lastUrl = window.location.href;
    let batchTimer = null;
    let needsPrune = false;
    let lastVisibleRootsSig = '';

    function isCatalogBrowsePage(urlObj) {
        return /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(?:catalog|marketplace)\/?$/i.test(urlObj.pathname);
    }

    function isDisabledCatalogRoute(urlStr) {
        const urlObj = new URL(urlStr);
        if (!isCatalogBrowsePage(urlObj)) return true;

        for (const [key, val] of urlObj.searchParams.entries()) {
            const lower = key.toLowerCase();
            if ((lower === 'creatorname' || lower === 'creatortargetid') && val.trim() !== '') {
                return true;
            }
        }
        return false;
    }

    let isDisabledRoute = isDisabledCatalogRoute(lastUrl);

    function getCreatorColor(cleanName) {
        if (!creatorColors.has(cleanName)) {
            currentHue = (currentHue + 137.5) % 360;
            const h1 = Math.round(currentHue * 10) / 10;
            const h2 = Math.round(((currentHue + 30) % 360) * 10) / 10;

            creatorColors.set(cleanName, {
                text: `hsl(${h1}, 95%, 74%)`,
                textLight: `hsl(${h1}, 82%, 34%)`,
                badgeBg: `hsl(${h1}, 95%, 70%)`,
                gradStart: `hsla(${h1}, 85%, 48%, 0.34)`,
                gradEnd: `hsla(${h2}, 80%, 34%, 0.12)`,
                edge: `hsla(${h1}, 90%, 65%, 0.45)`,
                gradStartLight: `hsla(${h1}, 85%, 52%, 0.24)`,
                gradEndLight: `hsla(${h2}, 80%, 45%, 0.08)`,
                edgeLight: `hsla(${h1}, 78%, 42%, 0.45)`,
            });
        }
        return creatorColors.get(cleanName);
    }

    function clearTileHighlight(entry) {
        const { tileEl, wrapEl } = entry;
        if (wrapEl) {
            wrapEl.classList.remove('custom-duplicate-wrap');
        }
        if (tileEl) {
            tileEl.classList.remove('custom-duplicate-tile');
            tileEl.style.removeProperty('--dup-grad-start');
            tileEl.style.removeProperty('--dup-grad-end');
            tileEl.style.removeProperty('--dup-edge');
            tileEl.style.removeProperty('--dup-grad-start-light');
            tileEl.style.removeProperty('--dup-grad-end-light');
            tileEl.style.removeProperty('--dup-edge-light');
        }
    }

    function applyHighlight(entry, count, colors, hideTileHighlight = false) {
        const { creatorEl, tileEl, wrapEl } = entry;
        creatorEl.setAttribute('data-count', count);

        if (!creatorEl.classList.contains('custom-duplicate-creator')) {
            creatorEl.classList.add('custom-duplicate-creator');
            creatorEl.style.setProperty('--dup-text', colors.text);
            creatorEl.style.setProperty('--dup-text-light', colors.textLight);
            creatorEl.style.setProperty('--dup-badge-bg', colors.badgeBg);
        }

        if (tileEl && !hideTileHighlight) {
            if (wrapEl && !wrapEl.classList.contains('custom-duplicate-wrap')) {
                wrapEl.classList.add('custom-duplicate-wrap');
            }
            if (!tileEl.classList.contains('custom-duplicate-tile')) {
                tileEl.classList.add('custom-duplicate-tile');
                tileEl.style.setProperty('--dup-grad-start', colors.gradStart);
                tileEl.style.setProperty('--dup-grad-end', colors.gradEnd);
                tileEl.style.setProperty('--dup-edge', colors.edge);
                tileEl.style.setProperty('--dup-grad-start-light', colors.gradStartLight);
                tileEl.style.setProperty('--dup-grad-end-light', colors.gradEndLight);
                tileEl.style.setProperty('--dup-edge-light', colors.edgeLight);
            }
        }
    }

    function clearCreatorHighlight(el) {
        el.classList.remove('custom-duplicate-creator');
        el.style.removeProperty('--dup-text');
        el.style.removeProperty('--dup-text-light');
        el.style.removeProperty('--dup-badge-bg');
        el.removeAttribute('data-count');
    }

    function isDisplayNoneTree(el, cache = null) {
        if (!el || el.nodeType !== 1) return false;
        if (cache && cache.has(el)) return cache.get(el);

        let cur = el;
        let hidden = false;
        while (cur && cur.nodeType === 1 && cur !== document.documentElement) {
            if (cur.getClientRects().length > 0) {
                hidden = false;
                break;
            }
            if (getComputedStyle(cur).display === 'none') {
                hidden = true;
                break;
            }
            cur = cur.parentElement;
        }
        if (cache) cache.set(el, hidden);
        return hidden;
    }

    function isHiddenTile(card, cache = null) {
        const wrap = card.closest?.('.catalog-item-container') || card;
        const li = wrap.parentElement?.tagName === 'LI' ? wrap.parentElement : null;
        if (
            wrap.classList.contains('rcb-hidden-tile') ||
            wrap.classList.contains('rwci-hidden-owned-tile') ||
            Boolean(li && (li.classList.contains('rcb-hidden-tile') || li.classList.contains('rwci-hidden-owned-tile')))
        ) {
            return true;
        }
        const listParent = (li || wrap).parentElement;
        return Boolean(listParent && isDisplayNoneTree(listParent, cache));
    }

    function getVisibleRootsSignature() {
        const roots = document.querySelectorAll(RESULTS_ROOT_SELECTOR);
        const visible = [];
        roots.forEach((root, idx) => {
            if (!isDisplayNoneTree(root)) {
                visible.push(root.id || `${root.tagName}_${idx}`);
            }
        });
        return visible.join('|');
    }

    function scheduleBatch() {
        if (batchTimer) return;
        batchTimer = setTimeout(flushPendingCards, BATCH_DELAY_MS);
    }

    function queueAllExistingCards() {
        const roots = document.querySelectorAll(RESULTS_ROOT_SELECTOR);
        if (roots.length > 0) {
            roots.forEach((root) => {
                if (isDisplayNoneTree(root)) return;
                root.querySelectorAll(CARD_SELECTOR).forEach((card) => pendingCards.add(card));
            });
        } else {
            document.querySelectorAll(CARD_SELECTOR).forEach((card) => pendingCards.add(card));
        }
        if (pendingCards.size > 0) scheduleBatch();
    }

    function resetStateAndRescan() {
        if (batchTimer) {
            clearTimeout(batchTimer);
            batchTimer = null;
        }
        pendingCards.clear();
        creatorRegistry.clear();
        creatorColors.clear();
        dismissedTileHighlights.clear();
        countedElements = new WeakSet();

        document.querySelectorAll('.custom-duplicate-creator').forEach((el) => {
            clearCreatorHighlight(el);
        });

        document.querySelectorAll('.custom-duplicate-tile, .custom-duplicate-wrap').forEach((el) => {
            el.classList.remove('custom-duplicate-tile', 'custom-duplicate-wrap');
            el.style.removeProperty('--dup-grad-start');
            el.style.removeProperty('--dup-grad-end');
            el.style.removeProperty('--dup-edge');
            el.style.removeProperty('--dup-grad-start-light');
            el.style.removeProperty('--dup-grad-end-light');
            el.style.removeProperty('--dup-edge-light');
        });

        needsPrune = false;
        isDisabledRoute = isDisabledCatalogRoute(window.location.href);
        lastVisibleRootsSig = getVisibleRootsSignature();
        if (!isDisabledRoute) {
            queueAllExistingCards();
        }
    }

    function handleUrlChange() {
        if (window.location.href === lastUrl) return;
        lastUrl = window.location.href;
        resetStateAndRescan();
    }

    const origPushState = history.pushState;
    history.pushState = function (...args) {
        const result = origPushState.apply(this, args);
        handleUrlChange();
        return result;
    };

    const origReplaceState = history.replaceState;
    history.replaceState = function (...args) {
        const result = origReplaceState.apply(this, args);
        handleUrlChange();
        return result;
    };

    window.addEventListener('popstate', handleUrlChange);

    // ==========================================
    // 3. DUPLICATE SCANNING
    // ==========================================
    function findCreatorElement(card) {
        return card.querySelector('.creator-name')
            || card.querySelector('.item-card-caption a[href*="/users/"], .item-card-caption a[href*="/groups/"], .item-card-caption a[href*="/communities/"]');
    }

    function registerCard(card, dirtyCreators, visCache) {
        if (isDisabledRoute || !card || !card.isConnected || isHiddenTile(card, visCache)) return;

        const creatorEl = findCreatorElement(card);
        if (!creatorEl || countedElements.has(creatorEl)) return;
        countedElements.add(creatorEl);

        const rawText = creatorEl.textContent || '';
        const cleanName = rawText.replace(/^By\s+/i, '').trim().toLowerCase();
        if (!cleanName) return;

        const tileEl = creatorEl.closest('.item-card-container, .item-card') || card;
        const wrapEl = tileEl.closest('.catalog-item-container') || tileEl.parentElement;

        if (creatorEl.classList.contains('custom-duplicate-creator')) {
            clearCreatorHighlight(creatorEl);
            clearTileHighlight({ tileEl, wrapEl });
        }

        // Prune detached or hidden nodes so counts reflect visible cards only
        const existing = (creatorRegistry.get(cleanName) || []).filter(
            (entry) => entry.creatorEl !== creatorEl && entry.creatorEl.isConnected && !isHiddenTile(entry.tileEl, visCache),
        );
        existing.push({ creatorEl, tileEl, wrapEl });
        creatorRegistry.set(cleanName, existing);
        dirtyCreators.add(cleanName);
    }

    function flushPendingCards() {
        batchTimer = null;
        if (isDisabledRoute) {
            pendingCards.clear();
            needsPrune = false;
            return;
        }

        const visCache = new Map();
        const dirtyCreators = new Set();
        for (const card of pendingCards) {
            registerCard(card, dirtyCreators, visCache);
        }
        pendingCards.clear();

        if (needsPrune) {
            needsPrune = false;
            for (const [cleanName, list] of creatorRegistry.entries()) {
                if (list.some((entry) => !entry.creatorEl.isConnected || isHiddenTile(entry.tileEl, visCache))) {
                    dirtyCreators.add(cleanName);
                }
            }
        }

        for (const cleanName of dirtyCreators) {
            const existing = (creatorRegistry.get(cleanName) || []).filter(
                (entry) => entry.creatorEl.isConnected && !isHiddenTile(entry.tileEl, visCache),
            );
            if (existing.length === 0) {
                creatorRegistry.delete(cleanName);
                continue;
            }
            creatorRegistry.set(cleanName, existing);

            if (existing.length === 1) {
                clearCreatorHighlight(existing[0].creatorEl);
                clearTileHighlight(existing[0]);
            } else {
                const colors = getCreatorColor(cleanName);
                const hideTileHighlight = dismissedTileHighlights.has(cleanName);
                existing.forEach((entry) => applyHighlight(entry, existing.length, colors, hideTileHighlight));
            }
        }
    }

    // Dismiss only the tile gradient on right-click / mobile long-press (keeps bubble & colored name intact)
    document.body.addEventListener('contextmenu', (e) => {
        const creatorEl = e.target.closest('.custom-duplicate-creator');
        if (!creatorEl) return;

        const rawText = creatorEl.textContent || '';
        const cleanName = rawText.replace(/^By\s+/i, '').trim().toLowerCase();
        if (!cleanName || dismissedTileHighlights.has(cleanName)) return;

        dismissedTileHighlights.add(cleanName);
        const entries = creatorRegistry.get(cleanName) || [];
        entries.forEach(clearTileHighlight);
    });

    // Recalculate visible duplicate counts when the Uncapper split changes
    document.addEventListener('click', (e) => {
        if (isDisabledRoute) return;
        if (e.target.closest?.('.rcu-pill')) {
            setTimeout(resetStateAndRescan, 50);
        }
    }, true);

    // Recount whenever Creator Blocker or Owned Indicators hides or reveals a tile, whatever triggered it
    const HIDDEN_TILE_CLASS_REGEX = /(?:^|\s)(?:rcb-hidden-tile|rwci-hidden-owned-tile)(?:\s|$)/;
    const hiddenTileObserver = new MutationObserver((mutations) => {
        if (isDisabledRoute) return;
        let queued = false;
        for (const m of mutations) {
            const isHidden = HIDDEN_TILE_CLASS_REGEX.test(m.target.getAttribute('class') || '');
            if (HIDDEN_TILE_CLASS_REGEX.test(m.oldValue || '') === isHidden) continue;

            queued = true;
            if (isHidden) {
                needsPrune = true;
                continue;
            }
            const cards = m.target.matches(CARD_SELECTOR) ? [m.target] : m.target.querySelectorAll(CARD_SELECTOR);
            cards.forEach((card) => {
                const creatorEl = findCreatorElement(card);
                if (creatorEl) countedElements.delete(creatorEl);
                pendingCards.add(card);
            });
        }
        if (queued) scheduleBatch();
    });
    hiddenTileObserver.observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ['class'],
        attributeOldValue: true,
    });

    // ==========================================
    // 4. DOM OBSERVERS (INFINITE SCROLL)
    // ==========================================
    const observer = new MutationObserver((mutations) => {
        handleUrlChange();
        if (isDisabledRoute) return;

        let queued = false;
        for (const mutation of mutations) {
            const targetInResults = Boolean(
                mutation.target.matches?.(RESULTS_ROOT_SELECTOR) ||
                mutation.target.closest?.(RESULTS_ROOT_SELECTOR),
            );

            if (mutation.removedNodes.length > 0 && targetInResults) {
                needsPrune = true;
                queued = true;
            }

            if (mutation.addedNodes.length === 0) continue;

            for (const node of mutation.addedNodes) {
                if (node.nodeType !== 1) continue;

                if (!targetInResults) {
                    const matchedRoots = [];
                    if (node.matches?.(RESULTS_ROOT_SELECTOR)) {
                        matchedRoots.push(node);
                    } else if (node.querySelectorAll) {
                        matchedRoots.push(...node.querySelectorAll(RESULTS_ROOT_SELECTOR));
                    }
                    for (const root of matchedRoots) {
                        root.querySelectorAll(CARD_SELECTOR).forEach((card) => {
                            pendingCards.add(card);
                            queued = true;
                        });
                    }
                    continue;
                }

                if (node.matches?.(CARD_SELECTOR)) {
                    pendingCards.add(node);
                    queued = true;
                    continue;
                }

                const enclosingCard = node.closest?.(CARD_SELECTOR);
                if (enclosingCard) {
                    pendingCards.add(enclosingCard);
                    queued = true;
                    continue;
                }

                node.querySelectorAll?.(CARD_SELECTOR).forEach((card) => {
                    pendingCards.add(card);
                    queued = true;
                });
            }
        }

        if (queued) scheduleBatch();
    });

    const bodyClassObserver = new MutationObserver(() => {
        if (isDisabledRoute) return;
        const sig = getVisibleRootsSignature();
        if (sig !== lastVisibleRootsSig) {
            resetStateAndRescan();
        }
    });
    bodyClassObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

    observer.observe(document.body, { childList: true, subtree: true });
    lastVisibleRootsSig = getVisibleRootsSignature();
    if (!isDisabledRoute) {
        queueAllExistingCards();
    }
})();
