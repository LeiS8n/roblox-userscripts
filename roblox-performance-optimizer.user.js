// ==UserScript==
// @name         Roblox Performance Optimizer
// @namespace    roblox-performance-optimizer
// @version      1.1.0
// @description  Reduces CPU, GPU, and memory usage during deep Roblox Catalog and Avatar Editor scrolling using offscreen rendering virtualization and buffered thumbnail hibernation.
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-performance-optimizer.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-performance-optimizer.user.js
// @match        *://*.roblox.com/*
// @noframes
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // =========================================================================
    // 1. CONFIG & SETTINGS
    // =========================================================================
    const BLANK_IMG = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

    // ~7-8 rows above & below the visible viewport (smooth scroll-back from disk cache)
    const HIBERNATE_ROOT_MARGIN = '1600px 0px 1600px 0px';

    const PAGE_CONFIGS = {
        catalog: {
            rootSelector: '#react-items-container',
            cardSelector: '.catalog-item-container',
            thumbImgSelector: '.catalog-item-card-thumbnail-2d img, .thumbnail-2d-container img',
        },
        avatar: {
            rootSelector: '#avatar-web-app, .items-list',
            cardSelector: '.item-card-container',
            thumbImgSelector: '.item-card-thumb-container img, .thumbnail-2d-container img, .item-card-thumb img',
        },
    };

    const HIDDEN_TILE_CLASSES = ['rcb-hidden-tile', 'rwci-hidden-owned-tile'];

    const settings = {
        enabled: true,
        hibernateImages: true,
        reduceAnimations: true,
    };

    // =========================================================================
    // 2. STYLES (NATIVE CHROMIUM OFFSCREEN VIRTUALIZATION)
    // =========================================================================
    GM_addStyle(`
        body.rcpo-catalog #react-items-container .catalog-item-container:not(.rcb-hidden-tile):not(.rwci-hidden-owned-tile) {
            content-visibility: auto !important;
            contain-intrinsic-block-size: 210px !important;
            contain-intrinsic-block-size: auto 210px !important;
            overflow-clip-margin: 8px !important;
        }

        body.rcpo-avatar #avatar-web-app .item-card-container:not(:has(.popover, .dropdown-menu, .open)),
        body.rcpo-avatar .items-list .item-card-container:not(:has(.popover, .dropdown-menu, .open)) {
            content-visibility: auto !important;
            contain-intrinsic-block-size: 185px !important;
            contain-intrinsic-block-size: auto 185px !important;
            overflow-clip-margin: 8px !important;
        }

        body.rcpo-catalog.rcpo-no-anim #react-items-container .shimmer,
        body.rcpo-catalog.rcpo-no-anim #react-items-container .loading-animated,
        body.rcpo-catalog.rcpo-no-anim #react-items-container .catalog-item-container,
        body.rcpo-catalog.rcpo-no-anim #react-items-container .catalog-item-container *,
        body.rcpo-avatar.rcpo-no-anim #avatar-web-app .shimmer,
        body.rcpo-avatar.rcpo-no-anim #avatar-web-app .loading-animated,
        body.rcpo-avatar.rcpo-no-anim #avatar-web-app .item-card-container,
        body.rcpo-avatar.rcpo-no-anim #avatar-web-app .item-card-container * {
            animation: none !important;
            transition: none !important;
        }
    `);

    // =========================================================================
    // 3. ROUTE & TILE HELPERS
    // =========================================================================
    function getActivePageMode() {
        const path = window.location.pathname;
        if (/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(?:catalog|marketplace)\/?$/i.test(path)) {
            return 'catalog';
        }
        if (/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?my\/avatar(?:\/.*)?$/i.test(path)) {
            return 'avatar';
        }
        return null;
    }

    function getActivePageConfig() {
        const mode = getActivePageMode();
        return mode ? PAGE_CONFIGS[mode] : null;
    }

    function isCardHiddenByScript(card) {
        const li = card.parentElement?.tagName === 'LI' ? card.parentElement : null;
        return HIDDEN_TILE_CLASSES.some(
            (cls) => card.classList.contains(cls) || Boolean(li && li.classList.contains(cls)),
        );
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
    const pendingLoadImgs = new WeakSet();
    const hibernatedImgs = new Set();

    function hibernateImage(img, card, forceIfIncomplete = false) {
        const rawSrc = img.getAttribute('src') || '';
        if (!rawSrc || rawSrc === BLANK_IMG || !/^https?:\/\//i.test(rawSrc)) return;

        // Wait until loaded into disk cache so scroll-back is instant; if still offscreen when
        // it finishes (common during fast scrolling/caching), hibernate it right away
        if (!forceIfIncomplete && (!img.complete || img.naturalWidth === 0)) {
            if (card && !pendingLoadImgs.has(img)) {
                pendingLoadImgs.add(img);
                const onLoad = () => {
                    pendingLoadImgs.delete(img);
                    if (
                        settings.enabled &&
                        settings.hibernateImages &&
                        card.isConnected &&
                        card.dataset.rcpoOffscreen === '1'
                    ) {
                        hibernateImage(img, card, false);
                    }
                };
                const onError = () => pendingLoadImgs.delete(img);
                img.addEventListener('load', onLoad, { once: true });
                img.addEventListener('error', onError, { once: true });
            }
            return;
        }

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
        // Only restore if React/Angular hasn't already replaced src with a newer item's thumbnail
        if (img.getAttribute('src') === BLANK_IMG) {
            img.setAttribute('src', saved);
        }
        delete img.dataset.rcpoSrc;
        hibernatedImgs.delete(img);
    }

    function hibernateCard(card) {
        const cfg = getActivePageConfig();
        if (!cfg || !settings.enabled || !settings.hibernateImages) return;
        const hidden = isCardHiddenByScript(card);
        card.querySelectorAll(cfg.thumbImgSelector).forEach((img) => {
            prepareImage(img);
            hibernateImage(img, card, hidden);
        });
    }

    function restoreCard(card) {
        const cfg = getActivePageConfig();
        if (!cfg) return;
        card.querySelectorAll(cfg.thumbImgSelector).forEach((img) => {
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
        const cfg = getActivePageConfig();
        if (!cfg || !card || !card.isConnected) return;
        card.querySelectorAll(cfg.thumbImgSelector).forEach(prepareImage);
        if (!settings.enabled || !settings.hibernateImages) return;

        if (!observedCards.has(card)) {
            observedCards.add(card);
            ensureIntersectionObserver().observe(card);
        }
    }

    function trackAllExistingCards() {
        const cfg = getActivePageConfig();
        if (!cfg) return;
        const roots = document.querySelectorAll(cfg.rootSelector);
        if (roots.length > 0) {
            roots.forEach((root) => root.querySelectorAll(cfg.cardSelector).forEach(trackCard));
        } else {
            document.querySelectorAll(cfg.cardSelector).forEach(trackCard);
        }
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

        const cfg = getActivePageConfig();
        if (!settings.enabled || !cfg) return;

        for (const node of nodes) {
            if (!node.isConnected) continue;

            if (node.matches?.(cfg.cardSelector)) {
                trackCard(node);
                continue;
            }

            const enclosingCard = node.closest?.(cfg.cardSelector);
            if (enclosingCard) {
                trackCard(enclosingCard);
                if (settings.hibernateImages && enclosingCard.dataset.rcpoOffscreen === '1') {
                    hibernateCard(enclosingCard);
                }
                continue;
            }

            if (node.querySelectorAll) {
                const cards = node.querySelectorAll(cfg.cardSelector);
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
        const mode = settings.enabled ? getActivePageMode() : null;
        const active = Boolean(mode);
        document.body.classList.toggle('rcpo-active', active);
        document.body.classList.toggle('rcpo-catalog', mode === 'catalog');
        document.body.classList.toggle('rcpo-avatar', mode === 'avatar');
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
        // Reset observer cleanly on filter/sort/category/tab changes so reused nodes never hold stale images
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
    window.addEventListener('hashchange', checkRoute);

    const observer = new MutationObserver((mutations) => {
        checkRoute();
        const cfg = getActivePageConfig();
        if (!settings.enabled || !cfg) return;

        let queued = false;
        for (const m of mutations) {
            if (m.type !== 'childList' || m.addedNodes.length === 0) continue;
            const targetInResults = Boolean(
                m.target.matches?.(cfg.rootSelector) ||
                m.target.closest?.(cfg.rootSelector),
            );

            for (const node of m.addedNodes) {
                if (node.nodeType !== 1) continue;
                if (
                    targetInResults ||
                    node.matches?.(cfg.rootSelector) ||
                    node.matches?.(cfg.cardSelector) ||
                    Boolean(node.querySelector?.(cfg.rootSelector))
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

    applyState();
})();
