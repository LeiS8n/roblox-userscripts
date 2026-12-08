// ==UserScript==
// @name         Roblox Catalog Performance Optimizer
// @namespace    roblox-catalog-performance-optimizer
// @version      1.0
// @description  Reduces CPU, GPU, and memory usage during deep Roblox Catalog scrolling using offscreen rendering virtualization and buffered thumbnail hibernation.
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-performance-optimizer.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-performance-optimizer.user.js
// @match        *://*.roblox.com/*
// @noframes
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // =========================================================================
    // 1. CONFIG & SETTINGS
    // =========================================================================
    const SETTINGS_KEY = 'roblox_catalog_perf_optimizer_settings_v1';
    const BLANK_IMG = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

    // ~7-8 rows above & below the 5 visible rows on mobile (smooth scroll-back from disk cache)
    const HIBERNATE_ROOT_MARGIN = '1600px 0px 1600px 0px';

    const SELECTORS = {
        resultsRoot: '#react-items-container',
        card: '.catalog-item-container',
        thumbImg: '.catalog-item-card-thumbnail-2d img, .thumbnail-2d-container img',
    };

    const HIDDEN_TILE_CLASSES = ['rcb-hidden-tile', 'rwci-hidden-tile'];

    function loadSettings() {
        try {
            const raw = GM_getValue(SETTINGS_KEY, null);
            const parsed = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : {};
            return {
                enabled: parsed.enabled !== false,
                hibernateImages: parsed.hibernateImages !== false,
                reduceAnimations: parsed.reduceAnimations !== false,
            };
        } catch {
            return { enabled: true, hibernateImages: true, reduceAnimations: true };
        }
    }

    let settings = loadSettings();

    function saveSettings(partial) {
        settings = { ...settings, ...partial };
        GM_setValue(SETTINGS_KEY, JSON.stringify(settings));
        applyState();
    }

    // =========================================================================
    // 2. STYLES (NATIVE CHROMIUM OFFSCREEN VIRTUALIZATION)
    // =========================================================================
    GM_addStyle(`
        body.rcpo-active #react-items-container .catalog-item-container:not(.rcb-hidden-tile):not(.rwci-hidden-tile) {
            content-visibility: auto !important;
            contain-intrinsic-block-size: 210px !important;
            contain-intrinsic-block-size: auto 210px !important;
            overflow-clip-margin: 8px !important;
        }

        body.rcpo-active.rcpo-no-anim #react-items-container .shimmer,
        body.rcpo-active.rcpo-no-anim #react-items-container .loading-animated,
        body.rcpo-active.rcpo-no-anim #react-items-container .catalog-item-container,
        body.rcpo-active.rcpo-no-anim #react-items-container .catalog-item-container * {
            animation: none !important;
            transition: none !important;
        }
    `);

    // =========================================================================
    // 3. ROUTE & TILE HELPERS
    // =========================================================================
    function isCatalogBrowsePage() {
        return /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(?:catalog|marketplace)\/?$/i.test(window.location.pathname);
    }

    function isCardHiddenByScript(card) {
        return HIDDEN_TILE_CLASSES.some((cls) => card.classList.contains(cls));
    }

    function prepareImage(img) {
        if (img.loading !== 'lazy') img.loading = 'lazy';
        if (img.decoding !== 'async') img.decoding = 'async';
    }

    // =========================================================================
    // 4. BUFFERED OFFSCREEN IMAGE HIBERNATION
    // =========================================================================
    let io = null;
    let observedCards = new WeakSet();
    const hibernatedImgs = new Set();

    function hibernateImage(img, forceIfIncomplete = false) {
        const rawSrc = img.getAttribute('src') || '';
        if (!rawSrc || rawSrc === BLANK_IMG || !/^https?:\/\//i.test(rawSrc)) return;
        // For visible scrolled-past tiles, only hibernate once cached so scrolling back is instant
        if (!forceIfIncomplete && (!img.complete || img.naturalWidth === 0)) return;

        img.dataset.rcpoSrc = rawSrc;
        img.setAttribute('src', BLANK_IMG);
        hibernatedImgs.add(img);
    }

    function restoreImage(img) {
        const saved = img.dataset.rcpoSrc;
        if (!saved) {
            hibernatedImgs.delete(img);
            return;
        }
        // Only restore if React hasn't already replaced src with a newer item's thumbnail
        if (img.getAttribute('src') === BLANK_IMG) {
            img.setAttribute('src', saved);
        }
        delete img.dataset.rcpoSrc;
        hibernatedImgs.delete(img);
    }

    function hibernateCard(card) {
        if (!settings.enabled || !settings.hibernateImages) return;
        const hidden = isCardHiddenByScript(card);
        card.querySelectorAll(SELECTORS.thumbImg).forEach((img) => {
            prepareImage(img);
            hibernateImage(img, hidden);
        });
    }

    function restoreCard(card) {
        card.querySelectorAll(SELECTORS.thumbImg).forEach((img) => {
            restoreImage(img);
        });
    }

    function restoreAllHibernatedImages() {
        for (const img of hibernatedImgs) {
            if (img.isConnected) {
                restoreImage(img);
            } else {
                delete img.dataset.rcpoSrc;
            }
        }
        hibernatedImgs.clear();
    }

    function pruneDisconnectedHibernated() {
        if (hibernatedImgs.size === 0) return;
        for (const img of hibernatedImgs) {
            if (!img.isConnected) hibernatedImgs.delete(img);
        }
    }

    function ensureIntersectionObserver() {
        if (io) return io;
        io = new IntersectionObserver(
            (entries) => {
                if (!settings.enabled || !settings.hibernateImages) return;
                for (const entry of entries) {
                    const card = entry.target;
                    if (!card.isConnected) continue;
                    if (entry.isIntersecting) {
                        card.dataset.rcpoOffscreen = '0';
                        restoreCard(card);
                    } else {
                        card.dataset.rcpoOffscreen = '1';
                        hibernateCard(card);
                    }
                }
            },
            {
                root: null,
                rootMargin: HIBERNATE_ROOT_MARGIN,
                threshold: 0,
            },
        );
        return io;
    }

    function teardownIntersectionObserver() {
        if (io) {
            io.disconnect();
            io = null;
        }
        observedCards = new WeakSet();
        restoreAllHibernatedImages();
    }

    function trackCard(card) {
        if (!card || !card.isConnected) return;
        card.querySelectorAll(SELECTORS.thumbImg).forEach(prepareImage);
        if (!settings.enabled || !settings.hibernateImages) return;

        if (!observedCards.has(card)) {
            observedCards.add(card);
            ensureIntersectionObserver().observe(card);
        }
    }

    function trackAllExistingCards() {
        const root = document.querySelector(SELECTORS.resultsRoot) || document;
        root.querySelectorAll(SELECTORS.card).forEach(trackCard);
    }

    // =========================================================================
    // 5. TARGETED MUTATION OBSERVER & SPA ROUTE WATCHER
    // =========================================================================
    let lastHref = window.location.href;
    let pendingNodes = new Set();
    let rafId = null;

    function processPendingNodes() {
        const nodes = Array.from(pendingNodes);
        pendingNodes.clear();

        if (!settings.enabled || !isCatalogBrowsePage()) return;

        for (const node of nodes) {
            if (!node.isConnected) continue;

            if (node.matches?.(SELECTORS.card)) {
                trackCard(node);
                continue;
            }

            const enclosingCard = node.closest?.(SELECTORS.card);
            if (enclosingCard) {
                trackCard(enclosingCard);
                if (settings.hibernateImages && enclosingCard.dataset.rcpoOffscreen === '1') {
                    hibernateCard(enclosingCard);
                }
                continue;
            }

            if (node.querySelectorAll) {
                const cards = node.querySelectorAll(SELECTORS.card);
                for (const card of cards) trackCard(card);
            }
        }

        pruneDisconnectedHibernated();
    }

    function schedulePendingProcessing() {
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
            rafId = null;
            processPendingNodes();
        });
    }

    function applyState() {
        const active = settings.enabled && isCatalogBrowsePage();
        document.body.classList.toggle('rcpo-active', active);
        document.body.classList.toggle('rcpo-no-anim', active && settings.reduceAnimations);

        if (!active || !settings.hibernateImages) {
            teardownIntersectionObserver();
            pendingNodes.clear();
        }

        if (active) {
            trackAllExistingCards();
        }
    }

    function checkRoute() {
        if (window.location.href === lastHref) return;
        lastHref = window.location.href;
        // Reset observer cleanly on filter/sort/category changes so reused nodes never hold stale images
        teardownIntersectionObserver();
        pendingNodes.clear();
        applyState();
    }

    const origPush = history.pushState;
    history.pushState = function (...args) {
        const res = origPush.apply(this, args);
        checkRoute();
        return res;
    };
    const origReplace = history.replaceState;
    history.replaceState = function (...args) {
        const res = origReplace.apply(this, args);
        checkRoute();
        return res;
    };
    window.addEventListener('popstate', checkRoute);

    const observer = new MutationObserver((mutations) => {
        checkRoute();
        if (!settings.enabled || !isCatalogBrowsePage()) return;

        let queued = false;
        for (const m of mutations) {
            if (m.type !== 'childList' || m.addedNodes.length === 0) continue;
            const targetInResults =
                m.target.id === 'react-items-container' ||
                Boolean(m.target.closest?.(SELECTORS.resultsRoot));

            for (const node of m.addedNodes) {
                if (node.nodeType !== 1) continue;
                if (
                    targetInResults ||
                    node.id === 'react-items-container' ||
                    node.matches?.(SELECTORS.card) ||
                    Boolean(node.querySelector?.(SELECTORS.resultsRoot))
                ) {
                    pendingNodes.add(node);
                    queued = true;
                }
            }
        }

        if (queued) schedulePendingProcessing();
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true,
    });

    // =========================================================================
    // 6. VIOLENTMONKEY MENU COMMANDS
    // =========================================================================
    if (typeof GM_registerMenuCommand === 'function') {
        GM_registerMenuCommand('Toggle Catalog Optimizer (Reload-free)', () => {
            const next = !settings.enabled;
            saveSettings({ enabled: next });
            alert(`Roblox Catalog Performance Optimizer: ${next ? 'ENABLED' : 'DISABLED'}`);
        });
        GM_registerMenuCommand('Toggle Offscreen Image Hibernation', () => {
            const next = !settings.hibernateImages;
            saveSettings({ hibernateImages: next });
            alert(`Offscreen Image Hibernation: ${next ? 'ENABLED' : 'DISABLED'}`);
        });
        GM_registerMenuCommand('Toggle Disable Catalog Animations', () => {
            const next = !settings.reduceAnimations;
            saveSettings({ reduceAnimations: next });
            alert(`Disable Catalog Animations: ${next ? 'ENABLED' : 'DISABLED'}`);
        });
    }

    applyState();
})();