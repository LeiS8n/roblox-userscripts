// ==UserScript==
// @name         Roblox Misc Features
// @namespace    roblox-misc-features
// @version      1.0.3
// @description  Modular collection of small quality-of-life features for Roblox: Inventory Acquired Dates and Estimated Last Active in profile About dialogs.
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-misc-features.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-misc-features.user.js
// @match        *://*.roblox.com/*
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // =========================================================================
    // 1. SHARED SETTINGS, FEATURE REGISTRY & MENU TOGGLES
    // =========================================================================
    const SETTINGS_KEY = 'roblox_misc_features_settings_v1';

    const DEFAULT_SETTINGS = {
        inventoryAcquiredDates: true,
        profileEstimatedLastActive: true,
    };

    function loadSettings() {
        try {
            const raw = GM_getValue(SETTINGS_KEY, null);
            const parsed = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : {};
            return { ...DEFAULT_SETTINGS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
        } catch {
            return { ...DEFAULT_SETTINGS };
        }
    }

    let settings = loadSettings();

    function saveSettings(partial) {
        settings = { ...settings, ...partial };
        GM_setValue(SETTINGS_KEY, JSON.stringify(settings));
        syncAllFeatures();
        rebuildMenu();
    }

    // Shared Roblox fetch helper (cookie auth + automatic CSRF token retry)
    let csrfToken = '';
    async function rbxFetch(url, options = {}) {
        const method = (options.method || 'GET').toUpperCase();
        const headers = { ...(options.headers || {}) };
        if (options.body && !headers['Content-Type']) {
            headers['Content-Type'] = 'application/json';
        }
        if (method !== 'GET' && csrfToken) {
            headers['x-csrf-token'] = csrfToken;
        }

        let res = await fetch(url, { credentials: 'include', ...options, method, headers });
        if (res.status === 403 && res.headers.has('x-csrf-token')) {
            csrfToken = res.headers.get('x-csrf-token');
            headers['x-csrf-token'] = csrfToken;
            res = await fetch(url, { credentials: 'include', ...options, method, headers });
        }
        return res;
    }

    // =========================================================================
    // 2. FEATURE MODULE: INVENTORY ACQUIRED DATES
    // =========================================================================
    const InventoryAcquiredDatesFeature = (() => {
        const CARD_SELECTOR = '.item-card-container, .item-card';
        const MAX_PAGES_PER_SWEEP = 15;

        // Maps Roblox inventory URL hash / active category labels -> AssetTypeId
        const HASH_TO_ASSET_TYPE = new Map([
            // Accessories
            ['accessories', 8],
            ['hat', 8],
            ['hats', 8],
            ['hair', 41],
            ['hair-accessory', 41],
            ['face', 42],
            ['face-accessory', 42],
            ['neck', 43],
            ['neck-accessory', 43],
            ['shoulder', 44],
            ['shoulder-accessory', 44],
            ['front', 45],
            ['front-accessory', 45],
            ['back', 46],
            ['back-accessory', 46],
            ['waist', 47],
            ['waist-accessory', 47],
            // Classic Clothing
            ['classic-t-shirts', 2],
            ['t-shirts', 2],
            ['classic-shirts', 11],
            ['shirts', 11],
            ['classic-pants', 12],
            ['pants', 12],
            // Layered Clothing
            ['t-shirt-accessories', 64],
            ['shirt-accessories', 65],
            ['pants-accessories', 66],
            ['jackets', 67],
            ['sweaters', 68],
            ['shorts', 69],
            ['left-shoes', 70],
            ['right-shoes', 71],
            ['dresses-and-skirts', 72],
            ['dresses-skirts', 72],
            // Body & Animations
            ['heads', 17],
            ['dynamic-heads', 79],
            ['faces', 18],
            ['gear', 19],
            ['gears', 19],
            ['animations', 24],
            ['avatar-animations', 24],
            ['emotes', 61],
            ['eyebrows', 76],
            ['eyelashes', 77],
            ['moods', 78],
            // Creator / Library Assets
            ['audio', 3],
            ['models', 10],
            ['decals', 13],
            ['plugins', 38],
            ['meshes', 40],
            ['video', 62],
            ['videos', 62],
        ]);

        const shortDateFmt = new Intl.DateTimeFormat(undefined, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
        });

        let styleInjected = false;
        let active = false;
        let observer = null;
        let scanTimer = null;
        let cachedLoggedInUserId = null;
        let lastUrl = window.location.href;

        // Per-session caches
        // userId -> Map<assetId, { created: string, earliest: string }>
        const assetDateCache = new Map();
        // userId -> Map<badgeId, string>
        const badgeDateCache = new Map();
        // `${userId}_${assetTypeId}` -> { cursor: string|null, done: boolean, blocked: boolean, running: Promise|null }
        const typePageState = new Map();
        // assetId -> assetTypeId (discovered via catalog details fallback)
        const assetTypeCache = new Map();
        const inFlightBadges = new Set();

        function ensureStyles() {
            if (styleInjected) return;
            styleInjected = true;
            GM_addStyle(`
                .rmisc-thumb-host {
                    position: relative !important;
                }
                .rmisc-acquired-date {
                    position: absolute !important;
                    left: 0 !important;
                    right: 0 !important;
                    bottom: 0 !important;
                    z-index: 22 !important;
                    display: flex !important;
                    flex-direction: column !important;
                    align-items: center !important;
                    justify-content: center !important;
                    padding: 5px 6px 4px !important;
                    border-radius: 0 0 8px 8px !important;
                    background: rgba(18, 20, 24, 0.86) !important;
                    color: #ffffff !important;
                    text-align: center !important;
                    pointer-events: none !important;
                    opacity: 0 !important;
                    transition: opacity 0.14s ease !important;
                    box-sizing: border-box !important;
                }
                .rmisc-thumb-host:hover > .rmisc-acquired-date {
                    opacity: 1 !important;
                }
                .rmisc-acquired-label {
                    font-size: 9.5px !important;
                    font-weight: 600 !important;
                    line-height: 1.15 !important;
                    letter-spacing: 0.03em !important;
                    text-transform: uppercase !important;
                    color: rgba(255, 255, 255, 0.72) !important;
                }
                .rmisc-acquired-value {
                    font-size: 11.5px !important;
                    font-weight: 700 !important;
                    line-height: 1.25 !important;
                    color: #ffffff !important;
                    white-space: nowrap !important;
                    overflow: hidden !important;
                    text-overflow: ellipsis !important;
                    max-width: 100% !important;
                }
            `);
        }

        function isInventoryPage() {
            return /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?users\/(?:\d+\/)?inventory(?:\/|$)/i.test(window.location.pathname);
        }

        async function resolveTargetUserId() {
            const pathMatch = window.location.pathname.match(/\/users\/(\d+)\/inventory(?:\/|$)/i);
            if (pathMatch) return pathMatch[1];

            if (cachedLoggedInUserId) return cachedLoggedInUserId;

            const metaId = document.querySelector('meta[name="user-data"]')?.getAttribute('data-userid');
            if (metaId && /^\d+$/.test(metaId)) {
                cachedLoggedInUserId = metaId;
                return cachedLoggedInUserId;
            }

            const navProfile = document.querySelector('#navigation a[href*="/users/"][href*="/profile"], .navbar a[href*="/users/"][href*="/profile"]');
            const navMatch = navProfile?.getAttribute('href')?.match(/\/users\/(\d+)\/profile/i);
            if (navMatch) {
                cachedLoggedInUserId = navMatch[1];
                return cachedLoggedInUserId;
            }

            try {
                const res = await rbxFetch('https://users.roblox.com/v1/users/authenticated');
                if (res.ok) {
                    const data = await res.json();
                    if (data?.id) {
                        cachedLoggedInUserId = String(data.id);
                        return cachedLoggedInUserId;
                    }
                }
            } catch {}
            return null;
        }

        function formatDateLabel(isoStr, latestIsoStr = null) {
            const d = new Date(isoStr);
            if (Number.isNaN(d.getTime())) return null;
            return {
                label: (latestIsoStr && latestIsoStr !== isoStr) ? 'First acquired' : 'Acquired',
                dateText: shortDateFmt.format(d),
            };
        }

        function normalizeCard(node) {
            if (node.matches('.item-card-container')) return node;
            return node.querySelector('.item-card-container') || node;
        }

        function extractInventoryCardInfo(card) {
            if (card.closest('.recommendations-container, #sponsored-catalog-items')) return null;

            const link = card.querySelector('a.item-card-link, a[href*="/catalog/"], a[href*="/library/"], a[href*="/badges/"], a[href*="/bundles/"], a[href*="/game-pass/"], a.item-card-thumb-container');
            if (link) {
                const href = link.getAttribute('href') || '';
                const badgeMatch = href.match(/\/badges\/(\d+)/i);
                if (badgeMatch) return { id: Number(badgeMatch[1]), kind: 'Badge' };

                const bundleMatch = href.match(/\/bundles\/(\d+)/i);
                if (bundleMatch) return { id: Number(bundleMatch[1]), kind: 'Bundle' };

                const passMatch = href.match(/\/game-pass\/(\d+)/i);
                if (passMatch) return { id: Number(passMatch[1]), kind: 'GamePass' };

                const assetMatch = href.match(/\/(?:catalog|library)\/(\d+)/i);
                if (assetMatch) return { id: Number(assetMatch[1]), kind: 'Asset' };
            }

            const thumb = card.querySelector('.item-card-thumb, [data-thumbnail-target-id]');
            if (thumb) {
                const tid = Number(thumb.getAttribute('data-thumbnail-target-id'));
                const tType = (thumb.getAttribute('data-thumbnail-type') || '').toLowerCase();
                if (Number.isFinite(tid) && tid > 0) {
                    if (tType === 'badge' || tType === 'badgeicon') return { id: tid, kind: 'Badge' };
                    if (tType === 'bundle' || tType === 'outfit' || tType === 'gamepass') return null;
                    return { id: tid, kind: 'Asset' };
                }
            }

            return null;
        }

        function renderCardDate(card, isoStr, latestIsoStr = null) {
            const formatted = formatDateLabel(isoStr, latestIsoStr);
            if (!formatted) return;

            const host = card.querySelector('.item-card-thumb-container')
                || card.querySelector('.thumbnail-2d-container')
                || card;

            host.classList.add('rmisc-thumb-host');

            let el = host.querySelector(':scope > .rmisc-acquired-date');
            if (!el) {
                el = document.createElement('div');
                el.className = 'rmisc-acquired-date';
                const labelEl = document.createElement('span');
                labelEl.className = 'rmisc-acquired-label';
                const valueEl = document.createElement('span');
                valueEl.className = 'rmisc-acquired-value';
                el.appendChild(labelEl);
                el.appendChild(valueEl);
                host.appendChild(el);
            }

            const sig = `${formatted.label}|${formatted.dateText}`;
            if (el.dataset.rmiscDate !== sig) {
                el.dataset.rmiscDate = sig;
                el.querySelector('.rmisc-acquired-label').textContent = formatted.label;
                el.querySelector('.rmisc-acquired-value').textContent = formatted.dateText;
            }
        }

        function removeAllRenderedDates() {
            document.querySelectorAll('.rmisc-acquired-date').forEach((el) => el.remove());
            document.querySelectorAll('.rmisc-thumb-host').forEach((el) => el.classList.remove('rmisc-thumb-host'));
        }

        function guessAssetTypeIdFromPage() {
            const rawHash = decodeURIComponent(window.location.hash || '').replace(/^#!?\/?/, '').toLowerCase().trim();
            if (rawHash) {
                const parts = rawHash.split(/[/?&]+/).filter(Boolean);
                // Prefer most specific segment (e.g. accessories/hair -> hair)
                for (let i = parts.length - 1; i >= 0; i--) {
                    const hit = HASH_TO_ASSET_TYPE.get(parts[i]);
                    if (hit) return hit;
                }
            }

            // Fallback: check active subcategory or category label in the DOM
            const activeSub = document.querySelector('.inventory-menu .active a, .menu-vertical .active a, .subcategories-container .active, .dropdown-menu .active')?.textContent?.trim().toLowerCase();
            if (activeSub) {
                const slug = activeSub.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                const hit = HASH_TO_ASSET_TYPE.get(slug);
                if (hit) return hit;
            }
            return null;
        }

        async function discoverAssetTypesForIds(assetIds) {
            const unknown = assetIds.filter((id) => !assetTypeCache.has(id));
            if (unknown.length > 0) {
                try {
                    const res = await rbxFetch('https://catalog.roblox.com/v1/catalog/items/details', {
                        method: 'POST',
                        body: JSON.stringify({
                            items: unknown.slice(0, 50).map((id) => ({ itemType: 'Asset', id })),
                        }),
                    });
                    if (res.ok) {
                        const json = await res.json();
                        for (const d of json.data || []) {
                            if (d?.id && Number.isFinite(Number(d.assetType))) {
                                assetTypeCache.set(Number(d.id), Number(d.assetType));
                            }
                        }
                    }
                } catch {}
            }

            const types = new Set();
            for (const id of assetIds) {
                const t = assetTypeCache.get(id);
                if (t) types.add(t);
            }
            return Array.from(types);
        }

        async function fetchAssetTypeUntilFound(userId, assetTypeId, neededIds) {
            const stateKey = `${userId}_${assetTypeId}`;
            let st = typePageState.get(stateKey);
            if (!st) {
                st = { cursor: '', done: false, blocked: false, running: null };
                typePageState.set(stateKey, st);
            }
            if (st.done || st.blocked) return;
            if (st.running) {
                await st.running;
                return;
            }

            if (!assetDateCache.has(userId)) assetDateCache.set(userId, new Map());
            const userMap = assetDateCache.get(userId);

            st.running = (async () => {
                let pagesFetched = 0;

                while (!st.done && !st.blocked && pagesFetched < MAX_PAGES_PER_SWEEP) {
                    if (!active || !isInventoryPage()) break;
                    if (neededIds.every((id) => userMap.has(id))) break;

                    const cursorParam = st.cursor ? `&cursor=${encodeURIComponent(st.cursor)}` : '';
                    const url = `https://inventory.roblox.com/v2/users/${userId}/inventory/${assetTypeId}?limit=100&sortOrder=Desc${cursorParam}`;

                    try {
                        const res = await rbxFetch(url);
                        if (res.status === 403 || res.status === 400 || res.status === 404) {
                            st.blocked = true;
                            break;
                        }
                        if (res.status === 429) {
                            await new Promise((r) => setTimeout(r, 2000));
                            break;
                        }
                        if (!res.ok) break;

                        const json = await res.json();
                        for (const item of json.data || []) {
                            const aid = Number(item.assetId);
                            if (!Number.isFinite(aid) || !item.created) continue;
                            assetTypeCache.set(aid, assetTypeId);

                            const prev = userMap.get(aid);
                            if (!prev) {
                                userMap.set(aid, { earliest: item.created, latest: item.created });
                            } else {
                                // Since sortOrder=Desc returns newest first, later hits are older (first acquired)
                                const prevEarliestMs = Date.parse(prev.earliest);
                                const curMs = Date.parse(item.created);
                                if (Number.isFinite(curMs) && (!Number.isFinite(prevEarliestMs) || curMs < prevEarliestMs)) {
                                    prev.earliest = item.created;
                                }
                            }
                        }

                        pagesFetched++;
                        if (json.nextPageCursor) {
                            st.cursor = json.nextPageCursor;
                        } else {
                            st.done = true;
                            break;
                        }

                        if (!neededIds.every((id) => userMap.has(id))) {
                            await new Promise((r) => setTimeout(r, 150));
                        }
                    } catch {
                        break;
                    }
                }
            })();

            try {
                await st.running;
            } finally {
                st.running = null;
            }
        }

        async function fetchBadgeDates(userId, badgeIds) {
            if (!badgeDateCache.has(userId)) badgeDateCache.set(userId, new Map());
            const bMap = badgeDateCache.get(userId);
            const missing = badgeIds.filter((id) => !bMap.has(id) && !inFlightBadges.has(`${userId}_${id}`));
            if (missing.length === 0) return;

            const batch = missing.slice(0, 100);
            batch.forEach((id) => inFlightBadges.add(`${userId}_${id}`));
            try {
                const url = `https://badges.roblox.com/v1/users/${userId}/badges/awarded-dates?badgeIds=${batch.join(',')}`;
                const res = await rbxFetch(url);
                if (res.ok) {
                    const json = await res.json();
                    for (const entry of json.data || []) {
                        if (entry?.badgeId && entry?.awardedDate) {
                            bMap.set(Number(entry.badgeId), entry.awardedDate);
                        }
                    }
                }
            } catch {} finally {
                batch.forEach((id) => inFlightBadges.delete(`${userId}_${id}`));
            }
        }

        function paintVisibleCards(userId, cardsWithInfo) {
            const aMap = assetDateCache.get(userId);
            const bMap = badgeDateCache.get(userId);

            for (const { card, info } of cardsWithInfo) {
                if (!card.isConnected) continue;
                if (info.kind === 'Asset' && aMap?.has(info.id)) {
                    const rec = aMap.get(info.id);
                    renderCardDate(card, rec.earliest, rec.latest);
                } else if (info.kind === 'Badge' && bMap?.has(info.id)) {
                    renderCardDate(card, bMap.get(info.id));
                }
            }
        }

        async function scanVisibleInventory() {
            if (!active || !isInventoryPage()) return;

            const userId = await resolveTargetUserId();
            if (!userId || !active) return;

            const seenCards = new Set();
            const cardsWithInfo = [];
            for (const raw of document.querySelectorAll(CARD_SELECTOR)) {
                const card = normalizeCard(raw);
                if (seenCards.has(card)) continue;
                seenCards.add(card);
                const info = extractInventoryCardInfo(card);
                if (info && (info.kind === 'Asset' || info.kind === 'Badge')) {
                    cardsWithInfo.push({ card, info });
                }
            }
            if (cardsWithInfo.length === 0) return;

            // Paint anything already cached immediately
            paintVisibleCards(userId, cardsWithInfo);

            const aMap = assetDateCache.get(userId) || new Map();
            const bMap = badgeDateCache.get(userId) || new Map();

            const missingAssetIds = [...new Set(
                cardsWithInfo.filter((x) => x.info.kind === 'Asset' && !aMap.has(x.info.id)).map((x) => x.info.id),
            )];
            const missingBadgeIds = [...new Set(
                cardsWithInfo.filter((x) => x.info.kind === 'Badge' && !bMap.has(x.info.id)).map((x) => x.info.id),
            )];

            if (missingBadgeIds.length > 0) {
                await fetchBadgeDates(userId, missingBadgeIds);
                if (active) paintVisibleCards(userId, cardsWithInfo);
            }

            if (missingAssetIds.length > 0) {
                const guessedType = guessAssetTypeIdFromPage();
                if (guessedType) {
                    await fetchAssetTypeUntilFound(userId, guessedType, missingAssetIds);
                    if (active) paintVisibleCards(userId, cardsWithInfo);
                }

                // If any assets are still unmatched (e.g., new/unmapped category hash or mixed subcategory),
                // resolve their exact assetType IDs via Catalog Details and fetch those types
                const updatedMap = assetDateCache.get(userId) || new Map();
                const stillMissing = missingAssetIds.filter((id) => !updatedMap.has(id));
                if (stillMissing.length > 0 && active) {
                    const discoveredTypes = await discoverAssetTypesForIds(stillMissing);
                    for (const tId of discoveredTypes) {
                        if (tId === guessedType) continue;
                        await fetchAssetTypeUntilFound(userId, tId, stillMissing);
                        if (active) paintVisibleCards(userId, cardsWithInfo);
                    }
                }
            }
        }

        function scheduleScan(delayMs = 150) {
            if (!active) return;
            if (scanTimer) clearTimeout(scanTimer);
            scanTimer = setTimeout(() => {
                scanTimer = null;
                scanVisibleInventory();
            }, delayMs);
        }

        function onNavigation() {
            if (window.location.href === lastUrl) return;
            lastUrl = window.location.href;
            if (isInventoryPage()) scheduleScan(200);
        }

        const onHashChange = () => scheduleScan(200);
        const onPopState = () => onNavigation();

        function enable() {
            if (active) return;
            active = true;
            ensureStyles();

            observer = new MutationObserver((mutations) => {
                if (!isInventoryPage()) return;
                for (const m of mutations) {
                    if (m.target?.closest?.('.rmisc-acquired-date')) continue;
                    for (const node of m.addedNodes) {
                        if (node.nodeType !== 1 || node.closest?.('.rmisc-acquired-date')) continue;
                        if (node.matches?.(CARD_SELECTOR) || node.querySelector?.(CARD_SELECTOR)) {
                            scheduleScan(180);
                            return;
                        }
                    }
                }
            });
            observer.observe(document.body, { childList: true, subtree: true });

            window.addEventListener('hashchange', onHashChange);
            window.addEventListener('popstate', onPopState);

            if (isInventoryPage()) scheduleScan(120);
        }

        function disable() {
            if (!active) return;
            active = false;
            if (scanTimer) {
                clearTimeout(scanTimer);
                scanTimer = null;
            }
            if (observer) {
                observer.disconnect();
                observer = null;
            }
            window.removeEventListener('hashchange', onHashChange);
            window.removeEventListener('popstate', onPopState);
            removeAllRenderedDates();
        }

        return {
            key: 'inventoryAcquiredDates',
            label: 'Inventory Acquired Dates',
            enable,
            disable,
            onNavigate: onNavigation,
        };
    })();

    // =========================================================================
    // 2B. FEATURE MODULE: ESTIMATED LAST ACTIVE (PROFILE ABOUT DIALOG)
    // =========================================================================
    const ProfileLastActiveFeature = (() => {
        const DIALOG_SEL = '[role="dialog"].foundation-web-dialog-content';
        const CACHE_TTL_MS = 2 * 60 * 1000;

        // Single-call multi-asset-type list (all standard avatar & creator asset types)
        const FULL_ASSET_TYPES = '2,3,8,10,11,12,13,17,18,19,24,38,40,41,42,43,44,45,46,47,61,62,64,65,66,67,68,69,70,71,72,76,77,78,79';
        const CORE_ASSET_TYPES = '2,8,11,12,17,18,19,41,42,43,44,45,46,47,61';

        const ASSET_TYPE_LABELS = {
            2: 'T-Shirt',
            3: 'Audio',
            8: 'Hat',
            10: 'Model',
            11: 'Shirt',
            12: 'Pants',
            13: 'Decal',
            17: 'Head',
            18: 'Face',
            19: 'Gear',
            24: 'Animation',
            38: 'Plugin',
            40: 'Mesh',
            41: 'Hair',
            42: 'Face Accessory',
            43: 'Neck Accessory',
            44: 'Shoulder Accessory',
            45: 'Front Accessory',
            46: 'Back Accessory',
            47: 'Waist Accessory',
            61: 'Emote',
            62: 'Video',
            64: 'Layered T-Shirt',
            65: 'Layered Shirt',
            66: 'Layered Pants',
            67: 'Jacket',
            68: 'Sweater',
            69: 'Shorts',
            70: 'Shoe',
            71: 'Shoe',
            72: 'Dress/Skirt',
            76: 'Eyebrow',
            77: 'Eyelash',
            78: 'Mood',
            79: 'Dynamic Head',
            TShirt: 'T-Shirt',
            HairAccessory: 'Hair',
            FaceAccessory: 'Face Accessory',
            NeckAccessory: 'Neck Accessory',
            ShoulderAccessory: 'Shoulder Accessory',
            FrontAccessory: 'Front Accessory',
            BackAccessory: 'Back Accessory',
            WaistAccessory: 'Waist Accessory',
            EmoteAnimation: 'Emote',
            TShirtAccessory: 'Layered T-Shirt',
            ShirtAccessory: 'Layered Shirt',
            PantsAccessory: 'Layered Pants',
            JacketAccessory: 'Jacket',
            SweaterAccessory: 'Sweater',
            ShortsAccessory: 'Shorts',
            LeftShoeAccessory: 'Shoe',
            RightShoeAccessory: 'Shoe',
            DressSkirtAccessory: 'Dress/Skirt',
            EyebrowAccessory: 'Eyebrow',
            EyelashAccessory: 'Eyelash',
            MoodAnimation: 'Mood',
            DynamicHead: 'Dynamic Head',
            MeshPart: 'Mesh',
        };

        const CLOCK_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>';

        const shortDateFmt = new Intl.DateTimeFormat(undefined, {
            month: 'numeric',
            day: 'numeric',
            year: 'numeric',
        });

        const fullDateFmt = new Intl.DateTimeFormat(undefined, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        });

        let styleInjected = false;
        let active = false;
        let observer = null;
        let checkRaf = null;
        // userId -> { ts, data }
        const resultCache = new Map();
        // userId -> Promise
        const inFlight = new Map();

        function ensureStyles() {
            if (styleInjected) return;
            styleInjected = true;
            GM_addStyle(`
                .rmisc-last-active-icon {
                    width: var(--icon-size-xsmall, 16px) !important;
                    height: var(--icon-size-xsmall, 16px) !important;
                    flex: 0 0 var(--icon-size-xsmall, 16px) !important;
                    display: inline-flex !important;
                    align-items: center !important;
                    justify-content: center !important;
                }
                .rmisc-last-active-meta {
                    opacity: 0.72 !important;
                }
                .rmisc-last-active-online {
                    color: #02b757 !important;
                    font-weight: 600 !important;
                }
            `);
        }

        function getProfileUserId() {
            if (window.self !== window.top) return null;
            const m = window.location.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?users\/(\d+)\/profile(?:\/|$)/i);
            return m ? m[1] : null;
        }

        function formatAssetTypeName(raw) {
            if (raw == null) return 'Item';
            if (ASSET_TYPE_LABELS[raw]) return ASSET_TYPE_LABELS[raw];
            return String(raw).replace(/([a-z])([A-Z])/g, '$1 $2');
        }

        function formatRelativeAge(ts) {
            const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
            if (diffSec < 60) return 'just now';
            const diffMin = Math.floor(diffSec / 60);
            if (diffMin < 60) return `${diffMin}m ago`;
            const diffHr = Math.floor(diffMin / 60);
            if (diffHr < 24) return `${diffHr}h ago`;
            const diffDay = Math.floor(diffHr / 24);
            if (diffDay < 30) return `${diffDay}d ago`;
            const diffMo = Math.floor(diffDay / 30.44);
            if (diffMo < 12) return `${diffMo}mo ago`;
            const yrs = (diffDay / 365.25).toFixed(1).replace(/\.0$/, '');
            return `${yrs}y ago`;
        }

        async function fetchLivePresence(userId) {
            try {
                const res = await rbxFetch('https://presence.roblox.com/v1/presence/users', {
                    method: 'POST',
                    body: JSON.stringify({ userIds: [Number(userId)] }),
                });
                if (!res.ok) return null;
                const json = await res.json();
                const p = json?.userPresences?.[0];
                if (!p) return null;
                if (p.userPresenceType === 1) return { statusText: 'Online', location: p.lastLocation || '' };
                if (p.userPresenceType === 2) return { statusText: 'In Game', location: p.lastLocation || '' };
                if (p.userPresenceType === 3) return { statusText: 'In Studio', location: p.lastLocation || '' };
            } catch {}
            return null;
        }

        async function fetchLatestBadge(userId) {
            try {
                const listRes = await rbxFetch(`https://badges.roblox.com/v1/users/${userId}/badges?limit=10&sortOrder=Desc`);
                if (!listRes.ok) return null;
                const listJson = await listRes.json();
                const badges = Array.isArray(listJson?.data) ? listJson.data : [];
                if (badges.length === 0) return null;

                const nameById = new Map(badges.map((b) => [Number(b.id), b.name || `Badge #${b.id}`]));
                const ids = badges.map((b) => Number(b.id)).filter(Number.isFinite);
                if (ids.length === 0) return null;

                const dateRes = await rbxFetch(`https://badges.roblox.com/v1/users/${userId}/badges/awarded-dates?badgeIds=${ids.join(',')}`);
                if (!dateRes.ok) return null;
                const dateJson = await dateRes.json();

                let newest = null;
                for (const entry of dateJson?.data || []) {
                    const ts = Date.parse(entry?.awardedDate);
                    if (!Number.isFinite(ts)) continue;
                    if (!newest || ts > newest.ts) {
                        newest = {
                            ts,
                            iso: entry.awardedDate,
                            name: nameById.get(Number(entry.badgeId)) || `Badge #${entry.badgeId}`,
                            typeLabel: 'Badge',
                        };
                    }
                }
                return newest;
            } catch {}
            return null;
        }

        async function fetchLatestInventoryItem(userId) {
            const tryQuery = async (typesParam) => {
                const url = `https://inventory.roblox.com/v2/users/${userId}/inventory?assetTypes=${typesParam}&limit=10&sortOrder=Desc`;
                return rbxFetch(url);
            };

            try {
                let res = await tryQuery(FULL_ASSET_TYPES);
                if (res.status === 400) {
                    res = await tryQuery(CORE_ASSET_TYPES);
                }
                if (res.status === 403) {
                    return { isPrivate: true, item: null };
                }
                if (!res.ok) {
                    return { isPrivate: false, item: null };
                }

                const json = await res.json();
                let newest = null;
                for (const it of json?.data || []) {
                    const ts = Date.parse(it?.created);
                    if (!Number.isFinite(ts)) continue;
                    if (!newest || ts > newest.ts) {
                        newest = {
                            ts,
                            iso: it.created,
                            name: it.name || it.assetName || `Asset #${it.assetId}`,
                            typeLabel: formatAssetTypeName(it.assetType),
                        };
                    }
                }
                return { isPrivate: false, item: newest };
            } catch {}
            return { isPrivate: false, item: null };
        }

        async function getLastActiveData(userId) {
            const cached = resultCache.get(userId);
            if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
                return cached.data;
            }
            if (inFlight.has(userId)) {
                return inFlight.get(userId);
            }

            const promise = (async () => {
                const [presence, latestBadge, invResult] = await Promise.all([
                    fetchLivePresence(userId),
                    fetchLatestBadge(userId),
                    fetchLatestInventoryItem(userId),
                ]);

                const latestItem = invResult?.item || null;
                const candidates = [latestBadge, latestItem].filter(Boolean);
                candidates.sort((a, b) => b.ts - a.ts);
                const best = candidates[0] || null;

                const data = {
                    presence,
                    best,
                    latestBadge,
                    latestItem,
                    inventoryPrivate: Boolean(invResult?.isPrivate),
                };
                resultCache.set(userId, { ts: Date.now(), data });
                return data;
            })();

            inFlight.set(userId, promise);
            try {
                return await promise;
            } finally {
                inFlight.delete(userId);
            }
        }

        function findAboutStatsContainer(dialog) {
            if (!dialog.querySelector('.description-content, .group-description-dialog-body-header')) {
                return null;
            }
            const joinIcon = dialog.querySelector('.icon-filled-circle-i');
            if (joinIcon) {
                const container = joinIcon.closest('.gap-small.flex.flex-col') || joinIcon.parentElement?.parentElement;
                if (container) return container;
            }
            const headers = dialog.querySelectorAll('.group-description-dialog-body-header');
            for (const h of headers) {
                if (/^statistics$/i.test(h.textContent.trim()) && h.parentElement) {
                    return h.parentElement;
                }
            }
            return null;
        }

        function buildTooltip(data) {
            const lines = [];
            if (data.presence) {
                lines.push(`Current status: ${data.presence.statusText}${data.presence.location ? ` (${data.presence.location})` : ''}`);
            }
            if (data.latestItem) {
                lines.push(`Latest ${data.latestItem.typeLabel}: "${data.latestItem.name}" — ${fullDateFmt.format(new Date(data.latestItem.ts))} (${formatRelativeAge(data.latestItem.ts)})`);
            } else if (data.inventoryPrivate) {
                lines.push('Inventory & Badges: Private');
            }
            if (data.latestBadge) {
                lines.push(`Latest Badge: "${data.latestBadge.name}" — ${fullDateFmt.format(new Date(data.latestBadge.ts))} (${formatRelativeAge(data.latestBadge.ts)})`);
            } else if (!data.inventoryPrivate) {
                lines.push('Badges: None found');
            }
            return lines.join('\n');
        }

        function populateRow(row, data) {
            const textSpan = row.querySelector('.rmisc-last-active-text');
            if (!textSpan) return;

            row.title = buildTooltip(data);
            textSpan.textContent = '';

            if (data.presence) {
                textSpan.append('Last Active ');
                const liveSpan = document.createElement('span');
                liveSpan.className = 'rmisc-last-active-online';
                liveSpan.textContent = `${data.presence.statusText} now`;
                textSpan.append(liveSpan);
                return;
            }

            if (data.best) {
                const dateStr = shortDateFmt.format(new Date(data.best.ts));
                const ageStr = formatRelativeAge(data.best.ts);
                textSpan.append(`Est. Last Active ${dateStr} `);
                const metaSpan = document.createElement('span');
                metaSpan.className = 'rmisc-last-active-meta';
                metaSpan.textContent = `(${ageStr} · ${data.best.typeLabel})`;
                textSpan.append(metaSpan);
                return;
            }

            textSpan.append('Est. Last Active ');
            const metaSpan = document.createElement('span');
            metaSpan.className = 'rmisc-last-active-meta';
            metaSpan.textContent = data.inventoryPrivate ? 'Unavailable (private inventory)' : 'Unavailable';
            textSpan.append(metaSpan);
        }

        function injectIntoDialog(dialog, userId) {
            const statsContainer = findAboutStatsContainer(dialog);
            if (!statsContainer) return;

            let row = statsContainer.querySelector(':scope > .rmisc-last-active-row');
            if (row && row.dataset.rmiscUserId === userId) return;
            if (row) row.remove();

            row = document.createElement('div');
            row.className = 'items-center gap-xsmall flex rmisc-last-active-row';
            row.dataset.rmiscUserId = userId;
            row.innerHTML = `<span class="rmisc-last-active-icon">${CLOCK_SVG}</span><span class="text-body-medium rmisc-last-active-text">Est. Last Active <span class="rmisc-last-active-meta">Checking...</span></span>`;
            statsContainer.appendChild(row);

            getLastActiveData(userId).then((data) => {
                if (!active || !row.isConnected || row.dataset.rmiscUserId !== userId) return;
                populateRow(row, data);
            });
        }

        function scanOpenDialogs() {
            if (!active) return;
            const userId = getProfileUserId();
            if (!userId) return;
            document.querySelectorAll(DIALOG_SEL).forEach((dialog) => {
                injectIntoDialog(dialog, userId);
            });
        }

        function scheduleCheck() {
            if (!active || checkRaf) return;
            checkRaf = requestAnimationFrame(() => {
                checkRaf = null;
                scanOpenDialogs();
            });
        }

        function enable() {
            if (active || window.self !== window.top) return;
            active = true;
            ensureStyles();

            observer = new MutationObserver((mutations) => {
                if (!getProfileUserId()) return;
                for (const m of mutations) {
                    if (m.target?.closest?.('.rmisc-last-active-row')) continue;
                    for (const node of m.addedNodes) {
                        if (node.nodeType !== 1 || node.closest?.('.rmisc-last-active-row')) continue;
                        if (node.matches?.(DIALOG_SEL) || node.querySelector?.(DIALOG_SEL)) {
                            scheduleCheck();
                            return;
                        }
                    }
                }
            });
            observer.observe(document.body, { childList: true, subtree: true });

            scanOpenDialogs();
        }

        function disable() {
            if (!active) return;
            active = false;
            if (checkRaf) {
                cancelAnimationFrame(checkRaf);
                checkRaf = null;
            }
            if (observer) {
                observer.disconnect();
                observer = null;
            }
            document.querySelectorAll('.rmisc-last-active-row').forEach((el) => el.remove());
        }

        return {
            key: 'profileEstimatedLastActive',
            label: 'Profile Estimated Last Active (About)',
            enable,
            disable,
            onNavigate: scheduleCheck,
        };
    })();

    // =========================================================================
    // 3. FEATURE REGISTRY, SPA HOOKS & MENU SYNC
    // =========================================================================
    const FEATURES = [
        InventoryAcquiredDatesFeature,
        ProfileLastActiveFeature,
        // Future public misc features go here
    ];

    function syncAllFeatures() {
        for (const feature of FEATURES) {
            if (settings[feature.key]) {
                feature.enable();
            } else {
                feature.disable();
            }
        }
    }

    let menuIds = [];
    function rebuildMenu() {
        if (typeof GM_registerMenuCommand !== 'function') return;
        if (typeof GM_unregisterMenuCommand === 'function') {
            menuIds.forEach((id) => {
                try { GM_unregisterMenuCommand(id); } catch {}
            });
            menuIds = [];
        }
        for (const feature of FEATURES) {
            const on = Boolean(settings[feature.key]);
            const id = GM_registerMenuCommand(`${on ? '✅' : '⬜'} ${feature.label}`, () => {
                saveSettings({ [feature.key]: !settings[feature.key] });
            });
            menuIds.push(id);
        }
    }

    const notifyRouteChange = () => {
        for (const feature of FEATURES) {
            if (settings[feature.key]) feature.onNavigate?.();
        }
    };

    const origPush = history.pushState;
    history.pushState = function (...args) {
        const res = origPush.apply(this, args);
        notifyRouteChange();
        return res;
    };
    const origReplace = history.replaceState;
    history.replaceState = function (...args) {
        const res = origReplace.apply(this, args);
        notifyRouteChange();
        return res;
    };

    if (typeof GM_addValueChangeListener === 'function') {
        GM_addValueChangeListener(SETTINGS_KEY, () => {
            settings = loadSettings();
            syncAllFeatures();
            rebuildMenu();
        });
    }

    syncAllFeatures();
    rebuildMenu();
})();
