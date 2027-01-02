// ==UserScript==
// @name         Roblox Misc Features
// @namespace    roblox-misc-features
// @version      1.3.0
// @description  Collection of small quality-of-life features for Roblox: Inventory Acquired Dates (loaded with a button), Estimated Last Active in profile About dialogs, group names on the Catalog that open the group's store, and a Marketplace button that opens the newest Head Accessories.
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-misc-features.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-misc-features.user.js
// @match        *://*.roblox.com/*
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // =========================================================================
    // 1. SHARED HELPERS
    // =========================================================================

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
        const MAX_REQUESTS_PER_CLICK = 15;
        const REQUEST_GAP_MS = 500;

        // Inventory category -> Roblox's AssetType number. Categories that mix several types
        // (Heads, Animations, Faces...) are left out and looked up by item instead.
        const CATEGORY_ASSET_TYPES = new Map([
            ['accessories/head', 8], ['accessories/face', 42], ['accessories/neck', 43], ['accessories/shoulder', 44],
            ['accessories/front', 45], ['accessories/back', 46], ['accessories/waist', 47], ['accessories/gear', 19],
            ['hair-accessories', 41],
            ['classic-clothing/classic-t-shirts', 2], ['classic-clothing/classic-shirts', 11], ['classic-clothing/classic-pants', 12],
            ['tops/t-shirts', 64], ['tops/shirts', 65], ['tops/sweaters', 68], ['tops/jackets', 67],
            ['bottoms/pants', 66], ['bottoms/shorts', 69], ['bottoms/skirts', 72],
            ['shoes/left-shoe', 70], ['shoes/right-shoe', 71],
            ['makeup/eyebrow-accessory', 76], ['makeup/eyelash-accessory', 77],
            ['avatar-animations/climb', 48], ['avatar-animations/fall', 50], ['avatar-animations/idle', 51], ['avatar-animations/jump', 52],
            ['avatar-animations/run', 53], ['avatar-animations/swim', 54], ['avatar-animations/walk', 55], ['emote-animations', 61],
            ['audio', 3], ['models', 10], ['decals', 13], ['plugins', 38], ['meshparts', 40], ['video', 62],
        ]);

        const BUTTON_STATES = {
            idle: ['Load Acquired Dates', 'Ask Roblox when the items on this page were acquired. Nothing is requested until you click.'],
            loading: ['Stop Loading Dates', 'Dates found so far stay on the tiles'],
            done: ['Dates Loaded', 'Hover over a tile to see its date'],
            more: ['Keep Looking for Dates', 'Roblox lists the newest items first, so older ones take more requests. Click to keep going.'],
            busy: ['Too Many Requests', 'Roblox is limiting requests right now. Wait a minute, then click to try again.'],
            failed: ["Couldn't Load Dates", 'Click to try again'],
            hidden: ['Dates Not Available', "Roblox doesn't share the dates for these items"],
        };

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
        // `${userId}_${assetTypeId}` -> { cursor: string, done: boolean }
        const typePageState = new Map();
        // `${userId}_${Asset or Badge}_${id}` Roblox has no date for
        const undatedItems = new Set();

        // The one click being worked on, or null. Nothing is requested outside of it.
        let currentLoad = null;
        let buttonState = 'idle';
        let shownTiles = '';

        function ensureStyles() {
            if (styleInjected) return;
            styleInjected = true;
            GM_addStyle(`
                /* The button takes the place of Roblox's "Get More" wherever it shows */
                .header-content:has(> .rmisc-dates-btn) .btn-more,
                .header-content:has(> .rmisc-dates-btn) .get-more {
                    display: none !important;
                }
                .rmisc-dates-btn {
                    float: right !important;
                    display: inline-flex !important;
                    align-items: center !important;
                    height: 38px !important;
                    margin: 0 !important;
                    padding: 0 14px !important;
                    border-radius: 8px !important;
                    border: 1px solid rgba(128, 128, 128, 0.45) !important;
                    background: rgba(128, 128, 128, 0.18) !important;
                    color: inherit !important;
                    font-family: inherit !important;
                    font-size: 13.5px !important;
                    font-weight: 700 !important;
                    line-height: 1 !important;
                    white-space: nowrap !important;
                    cursor: pointer !important;
                    box-sizing: border-box !important;
                }
                .rwci-owned-btn + .rmisc-dates-btn {
                    margin-right: 8px !important;
                }
                @media (max-width: 600px) {
                    .rwci-owned-btn + .rmisc-dates-btn {
                        clear: right !important;
                        margin: 8px 0 !important;
                    }
                }
                .rmisc-dates-btn:hover:not(:disabled) {
                    background: rgba(128, 128, 128, 0.32) !important;
                }
                .rmisc-dates-btn:disabled {
                    opacity: 0.6 !important;
                    cursor: default !important;
                }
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

        // Whose inventory this is, from the address or the page itself
        function getKnownUserId() {
            const pathMatch = window.location.pathname.match(/\/users\/(\d+)\/inventory(?:\/|$)/i);
            if (pathMatch) return pathMatch[1];

            if (cachedLoggedInUserId) return cachedLoggedInUserId;

            const metaId = document.querySelector('meta[name="user-data"]')?.getAttribute('data-userid');
            if (metaId && /^\d+$/.test(metaId)) {
                cachedLoggedInUserId = metaId;
                return cachedLoggedInUserId;
            }

            const navProfile = document.querySelector('#navigation a[href*="/users/"][href*="/profile"], .navbar a[href*="/users/"][href*="/profile"]');
            cachedLoggedInUserId = navProfile?.getAttribute('href')?.match(/\/users\/(\d+)\/profile/i)?.[1] || null;
            return cachedLoggedInUserId;
        }

        async function resolveTargetUserId() {
            const known = getKnownUserId();
            if (known) return known;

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

        function getCardDateKey(info) {
            return info ? `${info.kind}_${info.id}` : '';
        }

        // Roblox reuses the same tiles for different items when flipping pages or categories
        function clearStaleCardDate(card) {
            const el = card.querySelector('.rmisc-acquired-date');
            if (el && el.dataset.rmiscItem !== getCardDateKey(extractInventoryCardInfo(card))) el.remove();
        }

        function renderCardDate(card, info, isoStr, latestIsoStr = null) {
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

            el.dataset.rmiscItem = getCardDateKey(info);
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

        // The category highlighted in Roblox's own menu, or the one in the address
        function getCategoryPath() {
            const option = document.querySelector('#vertical-menu .menu-option.active');
            const link = option?.querySelector('.menu-secondary-option.active a') || option?.querySelector('.menu-option-content');
            return (link?.getAttribute('href') || window.location.hash).replace(/^.*#!?\/?/, '').toLowerCase();
        }

        // Every request goes through here, so Stop, page changes and limits apply to all of them
        async function requestJson(load, url, options) {
            if (load.requests > 0) await new Promise((r) => setTimeout(r, REQUEST_GAP_MS));
            if (load.stopped) return null;
            if (load.requests >= MAX_REQUESTS_PER_CLICK) {
                load.result = 'more';
                return null;
            }
            load.requests++;
            try {
                const res = await rbxFetch(url, options);
                if (res.ok) return await res.json();
                if (res.status === 429) load.result = 'busy';
                else load.result = [400, 403, 404].includes(res.status) ? 'hidden' : 'failed';
            } catch {
                load.result = 'failed';
            }
            return null;
        }

        // For mixed categories: asks the Catalog what type each item is. Returns type -> item ids.
        async function groupByAssetType(load, assetIds) {
            const json = await requestJson(load, 'https://catalog.roblox.com/v1/catalog/items/details', {
                method: 'POST',
                body: JSON.stringify({ items: assetIds.slice(0, 50).map((id) => ({ itemType: 'Asset', id })) }),
            });
            const groups = new Map();
            for (const d of json?.data || []) {
                const type = Number(d?.assetType);
                if (type > 0) groups.set(type, [...(groups.get(type) || []), Number(d.id)]);
            }
            return groups;
        }

        // Roblox only lists dates newest first, so this reads down the list until every needed item has turned up
        async function fetchAssetDates(load, userId, assetTypeId, neededIds) {
            const stateKey = `${userId}_${assetTypeId}`;
            if (!typePageState.has(stateKey)) typePageState.set(stateKey, { cursor: '', done: false });
            const st = typePageState.get(stateKey);
            if (!assetDateCache.has(userId)) assetDateCache.set(userId, new Map());
            const userMap = assetDateCache.get(userId);

            let missing = neededIds.filter((id) => !userMap.has(id));
            let foundSome = false;
            while (!st.done && missing.length > 0) {
                const cursorParam = st.cursor ? `&cursor=${encodeURIComponent(st.cursor)}` : '';
                const json = await requestJson(load, `https://inventory.roblox.com/v2/users/${userId}/inventory/${assetTypeId}?limit=100&sortOrder=Desc${cursorParam}`);
                if (!json) return;

                for (const item of json.data || []) {
                    const aid = Number(item.assetId);
                    if (!Number.isFinite(aid) || !item.created) continue;
                    const prev = userMap.get(aid);
                    if (!prev) {
                        userMap.set(aid, { earliest: item.created, latest: item.created });
                    } else if (Date.parse(item.created) < Date.parse(prev.earliest)) {
                        // Owned more than once: later hits are older (first acquired)
                        prev.earliest = item.created;
                    }
                }
                st.cursor = json.nextPageCursor || '';
                st.done = !st.cursor;
                syncInventoryPage();

                // The page is in the same order, so once its items stop turning up, the rest have no date
                const stillMissing = missing.filter((id) => !userMap.has(id));
                if (foundSome && stillMissing.length === missing.length) return;
                foundSome = foundSome || stillMissing.length < missing.length;
                missing = stillMissing;
            }
        }

        async function fetchBadgeDates(load, userId, badgeIds) {
            if (!badgeDateCache.has(userId)) badgeDateCache.set(userId, new Map());
            const bMap = badgeDateCache.get(userId);
            const json = await requestJson(load, `https://badges.roblox.com/v1/users/${userId}/badges/awarded-dates?badgeIds=${badgeIds.slice(0, 100).join(',')}`);
            for (const entry of json?.data || []) {
                if (entry?.badgeId && entry?.awardedDate) bMap.set(Number(entry.badgeId), entry.awardedDate);
            }
        }

        function paintVisibleCards(userId, cardsWithInfo) {
            const aMap = assetDateCache.get(userId);
            const bMap = badgeDateCache.get(userId);

            for (const { card, info } of cardsWithInfo) {
                if (!card.isConnected) continue;
                // The tile may have switched to another item while dates were loading
                if (getCardDateKey(extractInventoryCardInfo(card)) !== getCardDateKey(info)) continue;
                if (info.kind === 'Asset' && aMap?.has(info.id)) {
                    const rec = aMap.get(info.id);
                    renderCardDate(card, info, rec.earliest, rec.latest);
                } else if (info.kind === 'Badge' && bMap?.has(info.id)) {
                    renderCardDate(card, info, bMap.get(info.id));
                }
            }
        }

        function readCards() {
            const seenCards = new Set();
            const cardsWithInfo = [];
            for (const raw of document.querySelectorAll(CARD_SELECTOR)) {
                const card = normalizeCard(raw);
                if (seenCards.has(card)) continue;
                seenCards.add(card);
                clearStaleCardDate(card);
                const info = extractInventoryCardInfo(card);
                if (info && (info.kind === 'Asset' || info.kind === 'Badge')) cardsWithInfo.push({ card, info });
            }
            return cardsWithInfo;
        }

        function getMissingIds(userId, cardsWithInfo, kind) {
            const known = (kind === 'Asset' ? assetDateCache : badgeDateCache).get(userId);
            const ids = cardsWithInfo.filter((x) => x.info.kind === kind).map((x) => x.info.id);
            return [...new Set(ids)].filter((id) => !known?.has(id) && !undatedItems.has(`${userId}_${kind}_${id}`));
        }

        // Runs only from a click on the button
        async function loadDates() {
            if (currentLoad) {
                currentLoad.stopped = true;
                return;
            }
            const load = { stopped: false, requests: 0, result: null };
            currentLoad = load;
            syncInventoryPage();

            const userId = await resolveTargetUserId();
            if (!userId) load.result = 'failed';
            const cards = readCards();

            const badgeIds = userId ? getMissingIds(userId, cards, 'Badge') : [];
            if (badgeIds.length > 0) {
                await fetchBadgeDates(load, userId, badgeIds);
                if (!load.result && !load.stopped) getMissingIds(userId, cards, 'Badge').forEach((id) => undatedItems.add(`${userId}_Badge_${id}`));
            }

            const assetIds = userId ? getMissingIds(userId, cards, 'Asset') : [];
            if (assetIds.length > 0 && !load.result && !load.stopped) {
                const knownType = CATEGORY_ASSET_TYPES.get(getCategoryPath());
                const groups = knownType ? new Map([[knownType, assetIds]]) : await groupByAssetType(load, assetIds);
                for (const [type, ids] of groups) {
                    if (load.result || load.stopped) break;
                    await fetchAssetDates(load, userId, type, ids);
                }
                // Nothing cut it short, so whatever is left has no date
                if (!load.result && !load.stopped) getMissingIds(userId, cards, 'Asset').forEach((id) => undatedItems.add(`${userId}_Asset_${id}`));
            }

            currentLoad = null;
            buttonState = load.stopped || !load.result ? 'idle' : load.result;
            syncInventoryPage();
        }

        // Shows dates that are already loaded and keeps the button up to date. Sends no requests.
        function syncInventoryPage() {
            if (!active) return;
            if (!isInventoryPage()) {
                if (currentLoad) currentLoad.stopped = true;
                document.querySelector('.rmisc-dates-btn')?.remove();
                return;
            }
            const cards = readCards();
            const tiles = cards.map((x) => getCardDateKey(x.info)).join();
            if (tiles !== shownTiles) {
                // Another page or category: a load only ever covers the page it was clicked on
                shownTiles = tiles;
                buttonState = 'idle';
                if (currentLoad) currentLoad.stopped = true;
            }

            const userId = getKnownUserId();
            let state = buttonState;
            if (userId && cards.length > 0) {
                paintVisibleCards(userId, cards);
                if (!getMissingIds(userId, cards, 'Asset').length && !getMissingIds(userId, cards, 'Badge').length) {
                    state = cards.some((x) => x.card.querySelector('.rmisc-acquired-date')) ? 'done' : 'hidden';
                }
            }
            // Bundles, passes and the like have no dates to load
            if (cards.length === 0 && document.querySelector('#assetsItems .item-card-container')) {
                document.querySelector('.rmisc-dates-btn')?.remove();
                return;
            }
            syncButton(cards.length > 0, currentLoad ? 'loading' : state);
        }

        function syncButton(hasDatedTiles, state) {
            let btn = document.querySelector('.rmisc-dates-btn');
            if (!btn) {
                const header = document.querySelector('.header-content');
                const list = document.querySelector('#assetsItems');
                if (!hasDatedTiles || (!header && !list)) return;
                btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'rmisc-dates-btn';
                btn.addEventListener('click', loadDates);
                if (header) header.appendChild(btn);
                else list.insertAdjacentElement('beforebegin', btn);
            }
            // Sit to the left of Owned Indicators' "Cached Inventory" button, whichever script loads first
            const cachedBtn = btn.parentElement.querySelector(':scope > .rwci-owned-btn');
            if (cachedBtn && cachedBtn.previousElementSibling === btn) cachedBtn.after(btn);

            const [label, title] = BUTTON_STATES[state];
            if (btn.textContent !== label) btn.textContent = label;
            if (btn.title !== title) btn.title = title;
            btn.disabled = state === 'done' || state === 'hidden' || !hasDatedTiles;
        }

        function scheduleScan(delayMs = 150) {
            if (!active) return;
            if (scanTimer) clearTimeout(scanTimer);
            scanTimer = setTimeout(() => {
                scanTimer = null;
                syncInventoryPage();
            }, delayMs);
        }

        function onNavigation() {
            if (window.location.href === lastUrl) return;
            lastUrl = window.location.href;
            scheduleScan(200);
        }

        const onHashChange = () => scheduleScan(200);
        const onPopState = () => onNavigation();

        function enable() {
            if (active) return;
            active = true;
            ensureStyles();

            observer = new MutationObserver((mutations) => {
                if (!isInventoryPage()) return;
                let needsScan = false;
                for (const m of mutations) {
                    if (m.target?.closest?.('.rmisc-acquired-date')) continue;
                    if (m.type === 'attributes') {
                        const raw = m.target.closest?.(CARD_SELECTOR);
                        if (raw) {
                            clearStaleCardDate(normalizeCard(raw));
                            needsScan = true;
                        }
                        continue;
                    }
                    if (needsScan) continue;
                    for (const node of m.addedNodes) {
                        if (node.nodeType !== 1 || node.closest?.('.rmisc-acquired-date')) continue;
                        // .header-content is where the button goes, .rwci-owned-btn is the button it sits next to
                        if (node.matches?.(`${CARD_SELECTOR}, .header-content, .rwci-owned-btn`) || node.querySelector?.(`${CARD_SELECTOR}, .header-content`)) {
                            needsScan = true;
                            break;
                        }
                    }
                }
                if (needsScan) scheduleScan(180);
            });
            observer.observe(document.body, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['href', 'data-thumbnail-target-id'],
            });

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
            if (currentLoad) currentLoad.stopped = true;
            document.querySelector('.rmisc-dates-btn')?.remove();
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
    // 2C. FEATURE MODULE: GROUP NAMES ON THE CATALOG OPEN THE GROUP'S STORE
    // =========================================================================
    const CatalogGroupStoreLinksFeature = (() => {
        // The Archive Viewer's own tiles (.ruc-) are left alone
        const LINK_SELECTOR = ['.item-card-container', '.item-card']
            .flatMap((card) => [`${card} a[href*="/groups/"]:not([class*="ruc-"])`, `${card} a[href*="/communities/"]:not([class*="ruc-"])`])
            .join(', ');

        let active = false;
        let observer = null;
        // link -> { from, to }, to put Roblox's link back once a creator filter is set
        const changedLinks = new Map();

        // The main Catalog page, with no creator or group picked in Roblox's own filter
        function isUnfilteredCatalog() {
            if (!/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(?:catalog|marketplace)\/?$/i.test(window.location.pathname)) return false;
            for (const [key, value] of new URLSearchParams(window.location.search)) {
                if (/^creator(?:name|targetid)$/i.test(key) && value.trim() !== '') return false;
            }
            return true;
        }

        // /groups/123/Name -> /communities/123/Name#!/store, or null when it isn't a group's main page
        function getStoreUrl(href) {
            let url;
            try {
                url = new URL(href, window.location.origin);
            } catch {
                return null;
            }
            if (!/(?:^|\.)roblox\.com$/i.test(url.hostname)) return null;
            const match = url.pathname.match(/^(\/[a-z]{2}(?:-[a-z]{2,4})?)?\/(?:groups|communities)\/(\d+)(\/[^/]*)?\/?$/i);
            return match ? `${url.origin}${match[1] || ''}/communities/${match[2]}${match[3] || ''}#!/store` : null;
        }

        function changeLink(link) {
            const from = link.getAttribute('href');
            const to = getStoreUrl(from);
            if (!to || to === from) return;
            changedLinks.set(link, { from, to });
            link.setAttribute('href', to);
        }

        function changeLinksIn(node) {
            if (node.nodeType !== 1) return;
            if (node.matches(LINK_SELECTOR)) changeLink(node);
            node.querySelectorAll(LINK_SELECTOR).forEach(changeLink);
        }

        function restoreLinks() {
            for (const [link, { from, to }] of changedLinks) {
                if (link.getAttribute('href') === to) link.setAttribute('href', from);
            }
            changedLinks.clear();
        }

        function update() {
            if (!active) return;
            if (isUnfilteredCatalog()) changeLinksIn(document.body);
            else restoreLinks();
        }

        function enable() {
            if (active) return;
            active = true;
            observer = new MutationObserver((mutations) => {
                if (!isUnfilteredCatalog()) return;
                let removed = false;
                for (const m of mutations) {
                    if (m.type === 'attributes') {
                        if (m.target.matches(LINK_SELECTOR)) changeLink(m.target);
                        continue;
                    }
                    removed = removed || m.removedNodes.length > 0;
                    m.addedNodes.forEach(changeLinksIn);
                }
                if (removed && changedLinks.size > 500) {
                    for (const link of changedLinks.keys()) if (!link.isConnected) changedLinks.delete(link);
                }
            });
            observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
            window.addEventListener('popstate', update);
            update();
        }

        function disable() {
            if (!active) return;
            active = false;
            observer?.disconnect();
            observer = null;
            window.removeEventListener('popstate', update);
            restoreLinks();
        }

        return {
            key: 'catalogGroupStoreLinks',
            label: 'Group Names on the Catalog Open the Store',
            enable,
            disable,
            onNavigate: update,
        };
    })();

    // =========================================================================
    // 2D. FEATURE MODULE: THE MARKETPLACE BUTTON OPENS THE NEWEST HEAD ACCESSORIES
    // =========================================================================
    const MarketplaceButtonFeature = (() => {
        // Head Accessories, all sales types, Recently Created
        const DESTINATION = '?taxonomy=thukPQUFe5EHxRrtsgq43u&salesTypeFilter=1&SortType=3';
        // Roblox has one button for wide windows and one for narrow ones
        const BUTTON_IDS = ['nav-marketplace-md-link', 'nav-marketplace-sm-link'];

        let observer = null;
        const changedButtons = new Map(); // button -> Roblox's own link

        function update() {
            if (!observer) return;
            for (const id of BUTTON_IDS) {
                const button = document.getElementById(id);
                const href = button?.getAttribute('href') || '';
                // Only the plain Catalog link, which can start with a language like /es/
                if (!/^(?:https:\/\/www\.roblox\.com)?\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?catalog\/?$/i.test(href)) continue;
                changedButtons.set(button, href);
                button.setAttribute('href', href.replace(/\/$/, '') + DESTINATION);
            }
        }

        function enable() {
            if (observer) return;
            // Roblox adds the top bar after the page loads, and can rebuild it
            observer = new MutationObserver(update);
            observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
            update();
        }

        function disable() {
            observer?.disconnect();
            observer = null;
            for (const [button, href] of changedButtons) button.setAttribute('href', href);
            changedButtons.clear();
        }

        return {
            key: 'marketplaceButton',
            label: 'Marketplace Button Opens the Newest Head Accessories',
            enable,
            disable,
        };
    })();

    // =========================================================================
    // 3. FEATURE REGISTRY & SPA HOOKS
    // =========================================================================
    const FEATURES = [
        InventoryAcquiredDatesFeature,
        ProfileLastActiveFeature,
        CatalogGroupStoreLinksFeature,
        MarketplaceButtonFeature,
        // Future public misc features go here
    ];

    const notifyRouteChange = () => {
        for (const feature of FEATURES) {
            feature.onNavigate?.();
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

    for (const feature of FEATURES) {
        feature.enable();
    }
})();
