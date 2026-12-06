// ==UserScript==
// @name         Roblox Catalog Duplicate Creator Highlighter
// @namespace    roblox-duplicate-creator-highlighter
// @version      1.2.1
// @description  Highlights duplicate creators with matching outer borders around duplicate items, spaces out colors, resets cleanly on filter/route changes, and dismisses tile borders via right-click/long-press.
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-duplicate-creator-highlighter.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-duplicate-creator-highlighter.user.js
// @match        *://*.roblox.com/*
// @noframes
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

(function() {
    'use strict';

    // ==========================================
    // 1. CONFIG & STYLES
    // ==========================================
    // 'tile'  = colored outer border around the entire item card
    // 'title' = colored border around just the item title text
    const BORDER_TARGET = 'tile';

    GM_addStyle(`
        .custom-duplicate-creator {
            font-weight: 800 !important;
            padding: 2px 6px;
            border-radius: 4px;
            border: 1px solid transparent;
            display: inline-block;
            max-width: 100%;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            vertical-align: middle;
        }

        .custom-duplicate-creator::before {
            content: attr(data-count);
            display: inline-block;
            margin-right: 6px;
            padding: 1px 6px;
            border-radius: 12px;
            background-color: var(--badge-bg);
            color: #111 !important;
            font-size: 12px;
            font-weight: 900;
            line-height: 1.1;
            vertical-align: middle;
        }

        .catalog-item-container.custom-duplicate-wrap,
        .custom-duplicate-wrap {
            overflow: visible !important;
        }

        .custom-duplicate-tile {
            border-radius: 8px !important;
            outline: 2px solid var(--dup-border) !important;
            outline-offset: 3px !important;
        }

        .custom-duplicate-title {
            border: 1.5px solid var(--dup-border) !important;
            background-color: var(--dup-bg) !important;
            border-radius: 4px !important;
            padding: 1px 5px !important;
            box-sizing: border-box !important;
        }
    `);

    // ==========================================
    // 2. STATE & ROUTE MANAGEMENT
    // ==========================================
    const creatorRegistry = new Map(); // cleanName -> Array<{ creatorEl, tileEl, wrapEl }>
    const creatorColors = new Map();
    const dismissedTileBorders = new Set();

    let currentHue = Math.floor(Math.random() * 360);
    let lastUrl = window.location.href;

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
            creatorColors.set(cleanName, {
                text: `hsl(${currentHue}, 100%, 70%)`,
                bg: `hsla(${currentHue}, 100%, 70%, 0.15)`,
                border: `hsla(${currentHue}, 100%, 70%, 0.55)`,
                tileBorder: `hsla(${currentHue}, 100%, 70%, 0.85)`
            });
        }
        return creatorColors.get(cleanName);
    }

    function clearTileBorder(entry) {
        const { tileEl, wrapEl } = entry;
        if (wrapEl) {
            wrapEl.classList.remove('custom-duplicate-wrap');
        }
        if (tileEl) {
            tileEl.classList.remove('custom-duplicate-tile');
            tileEl.style.removeProperty('--dup-border');
            const titleEl = tileEl.querySelector('.item-card-name');
            if (titleEl) {
                titleEl.classList.remove('custom-duplicate-title');
                titleEl.style.removeProperty('--dup-border');
                titleEl.style.removeProperty('--dup-bg');
            }
        }
    }

    function applyHighlight(entry, count, colors, hideTileBorder = false) {
        const { creatorEl, tileEl, wrapEl } = entry;
        creatorEl.setAttribute('data-count', count);

        if (!creatorEl.classList.contains('custom-duplicate-creator')) {
            creatorEl.classList.add('custom-duplicate-creator');
            creatorEl.style.color = colors.text;
            creatorEl.style.backgroundColor = colors.bg;
            creatorEl.style.borderColor = colors.border;
            creatorEl.style.setProperty('--badge-bg', colors.text);
        }

        if (tileEl && !hideTileBorder) {
            if (BORDER_TARGET === 'title') {
                const titleEl = tileEl.querySelector('.item-card-name');
                if (titleEl && !titleEl.classList.contains('custom-duplicate-title')) {
                    titleEl.classList.add('custom-duplicate-title');
                    titleEl.style.setProperty('--dup-border', colors.tileBorder);
                    titleEl.style.setProperty('--dup-bg', colors.bg);
                }
            } else {
                if (wrapEl && !wrapEl.classList.contains('custom-duplicate-wrap')) {
                    wrapEl.classList.add('custom-duplicate-wrap');
                }
                if (!tileEl.classList.contains('custom-duplicate-tile')) {
                    tileEl.classList.add('custom-duplicate-tile');
                    tileEl.style.setProperty('--dup-border', colors.tileBorder);
                }
            }
        }
    }

    function clearHighlight(el) {
        el.classList.remove('custom-duplicate-creator');
        el.style.color = '';
        el.style.backgroundColor = '';
        el.style.borderColor = '';
        el.style.removeProperty('--badge-bg');
        el.removeAttribute('data-count');
    }

    function resetStateAndRescan() {
        creatorRegistry.clear();
        creatorColors.clear();
        dismissedTileBorders.clear();

        document.querySelectorAll('[data-counted]').forEach(el => {
            delete el.dataset.counted;
            clearHighlight(el);
        });

        document.querySelectorAll('.custom-duplicate-tile, .custom-duplicate-title, .custom-duplicate-wrap').forEach(el => {
            el.classList.remove('custom-duplicate-tile', 'custom-duplicate-title', 'custom-duplicate-wrap');
            el.style.removeProperty('--dup-border');
            el.style.removeProperty('--dup-bg');
        });

        isDisabledRoute = isDisabledCatalogRoute(window.location.href);
        if (!isDisabledRoute) {
            document.querySelectorAll('.item-card, .item-card-container').forEach(scanForDuplicates);
        }
    }

    function handleUrlChange() {
        if (window.location.href === lastUrl) return;
        lastUrl = window.location.href;
        resetStateAndRescan();
    }

    const origPushState = history.pushState;
    history.pushState = function(...args) {
        const result = origPushState.apply(this, args);
        handleUrlChange();
        return result;
    };

    const origReplaceState = history.replaceState;
    history.replaceState = function(...args) {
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

    function scanForDuplicates(card) {
        if (isDisabledRoute) return;

        const creatorEl = findCreatorElement(card);
        if (!creatorEl || creatorEl.dataset.counted) return;
        creatorEl.dataset.counted = 'true';

        const rawText = creatorEl.textContent || '';
        const cleanName = rawText.replace(/^By\s+/i, '').trim().toLowerCase();
        if (!cleanName) return;

        const tileEl = creatorEl.closest('.item-card-container, .item-card') || card;
        const wrapEl = tileEl.closest('.catalog-item-container') || tileEl.parentElement;

        // Prune detached DOM nodes so counts stay accurate to visible cards
        const existing = (creatorRegistry.get(cleanName) || []).filter(entry => entry.creatorEl.isConnected);
        existing.push({ creatorEl, tileEl, wrapEl });
        creatorRegistry.set(cleanName, existing);

        if (existing.length > 1) {
            const colors = getCreatorColor(cleanName);
            const hideBorder = dismissedTileBorders.has(cleanName);
            existing.forEach(entry => applyHighlight(entry, existing.length, colors, hideBorder));
        }
    }

    // Dismiss only the tile border on right-click / mobile long-press (keeps creator pill intact)
    document.body.addEventListener('contextmenu', (e) => {
        const creatorEl = e.target.closest('.custom-duplicate-creator');
        if (!creatorEl) return;

        const rawText = creatorEl.textContent || '';
        const cleanName = rawText.replace(/^By\s+/i, '').trim().toLowerCase();
        if (!cleanName || dismissedTileBorders.has(cleanName)) return;

        dismissedTileBorders.add(cleanName);
        const entries = creatorRegistry.get(cleanName) || [];
        entries.forEach(clearTileBorder);
    });

    // ==========================================
    // 4. DOM OBSERVERS (INFINITE SCROLL)
    // ==========================================
    const observer = new MutationObserver((mutations) => {
        if (isDisabledRoute) return;

        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                if (node.nodeType === 1) {
                    if (node.matches?.('.item-card, .item-card-container')) {
                        scanForDuplicates(node);
                    }
                    node.querySelectorAll?.('.item-card, .item-card-container').forEach(scanForDuplicates);
                }
            }
        }
    });

    observer.observe(document.body, { childList: true, subtree: true });
    if (!isDisabledRoute) {
        document.querySelectorAll('.item-card, .item-card-container').forEach(scanForDuplicates);
    }
})();