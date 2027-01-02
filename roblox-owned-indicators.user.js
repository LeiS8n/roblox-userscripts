// ==UserScript==
// @name         Roblox Owned Indicators
// @namespace    roblox-wiki-catalog-indicators
// @version      1.7.5
// @description  Shows Roblox owned item indicators across Roblox Catalog, Fandom Wiki, and Discord messages, plus bottom-left Catalog in-cart badges, native inventory caching, Catalog Hide Owned toggle (desktop + mobile), and cross-tab syncing.
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-owned-indicators.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-owned-indicators.user.js
// @match        https://roblox.fandom.com/wiki/Category:*
// @match        https://discord.com/*
// @match        https://ptb.discord.com/*
// @match        https://canary.discord.com/*
// @match        *://*.roblox.com/*
// @grant        GM_addStyle
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addValueChangeListener
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const hostname = window.location.hostname;
    const CACHE_KEY = 'roblox_owned_cache';

    // ==========================================
    // MODULE A: FANDOM WIKI LOGIC
    // ==========================================
    if (hostname.includes('fandom.com')) {
        const links = Array.from(document.querySelectorAll('.category-page__member-link'))
            .filter(a => a.title && a.title.startsWith('Catalog:'));

        if (links.length === 0) return;

        let robloxCache = JSON.parse(GM_getValue(CACHE_KEY, '{}'));

        const STORAGE_STATUS = 'roblox_wiki_indicators_enabled';
        const STORAGE_OWNED = 'roblox_wiki_owned_enabled';

        let indicatorsEnabled = localStorage.getItem(STORAGE_STATUS) !== 'false';
        let ownedEnabled = localStorage.getItem(STORAGE_OWNED) !== 'false';

        const getEmojiString = (status, assetId) => {
            let str = '';
            if (!indicatorsEnabled) str += '🔵';
            else if (status === 'limited') str += '🟡';
            else if (status === 'onsale') str += '🟢';
            else str += '🔴';

            if (ownedEnabled) {
                const isOwned = robloxCache['Asset_' + assetId] || robloxCache['Bundle_' + assetId];
                str += isOwned ? '\u00A0✅' : '\u00A0❌';
            }
            return str;
        };

        const header = document.querySelector('.category-page__members');
        if (!header) return;

        const bar = document.createElement('div');
        bar.style.cssText = 'margin: 12px 0; padding: 10px; background: #1e1e24; color: #fff; border-radius: 6px; display: flex; gap: 12px; align-items: center; width: 100%; box-sizing: border-box;';

        const toggleContainer = document.createElement('div');
        toggleContainer.style.cssText = 'display: flex; gap: 12px; flex: 1;';

        const statusBtn = document.createElement('button');
        statusBtn.style.cssText = 'flex: 1; padding: 8px 12px; color: #fff; border: none; border-radius: 4px; cursor: pointer; font-weight: bold; transition: background 0.2s; position: relative;';
        const statusText = document.createElement('span');
        statusBtn.appendChild(statusText);

        const ownedBtn = document.createElement('button');
        ownedBtn.style.cssText = 'flex: 1; padding: 8px 12px; color: #fff; border: none; border-radius: 4px; cursor: pointer; font-weight: bold; transition: background 0.2s; position: relative;';
        const ownedText = document.createElement('span');
        ownedBtn.appendChild(ownedText);

        const scanStatus = document.createElement('span');
        scanStatus.textContent = `Scanning ${links.length} items...`;
        scanStatus.style.cssText = 'font-size: 14px; font-weight: bold; white-space: nowrap; transition: opacity 0.5s ease-in-out;';

        function attachTooltip(btn, textHTML) {
            const tooltip = document.createElement('div');
            tooltip.innerHTML = textHTML;
            tooltip.style.cssText = 'position: absolute; bottom: 130%; left: 50%; transform: translateX(-50%); background: #555; color: #fff; padding: 8px 12px; border-radius: 6px; font-size: 13px; font-weight: bold; white-space: nowrap; opacity: 0; transition: opacity 0.3s ease-in-out; box-shadow: 0 4px 12px rgba(0,0,0,0.5); pointer-events: none; z-index: 100; text-align: left; line-height: 1.5; border: 1px solid #444;';

            const arrow = document.createElement('div');
            arrow.style.cssText = 'position: absolute; top: 100%; left: 50%; transform: translateX(-50%); border-width: 6px; border-style: solid; border-color: #555 transparent transparent transparent;';

            tooltip.appendChild(arrow);
            btn.appendChild(tooltip);

            btn.addEventListener('mouseenter', () => { tooltip.style.opacity = '1'; });
            btn.addEventListener('mouseleave', () => { tooltip.style.opacity = '0'; });
        }

        attachTooltip(statusBtn, '🟢 On-Sale<br>🔴 Off-Sale<br>🟡 Limited');
        attachTooltip(ownedBtn, '✅ Owned<br>❌ Not Owned');

        toggleContainer.appendChild(statusBtn);
        toggleContainer.appendChild(ownedBtn);
        bar.appendChild(toggleContainer);
        bar.appendChild(scanStatus);
        header.parentNode.insertBefore(bar, header);

        const updateUI = () => {
            statusText.textContent = 'Status Indicators: ' + (indicatorsEnabled ? 'ON' : 'OFF');
            statusBtn.style.background = indicatorsEnabled ? '#00b06f' : '#555';

            ownedText.textContent = 'Owned Items: ' + (ownedEnabled ? 'ON' : 'OFF');
            ownedBtn.style.background = ownedEnabled ? '#007bff' : '#555';

            document.querySelectorAll('.rblx-direct-link').forEach(linkEl => {
                linkEl.textContent = getEmojiString(linkEl.dataset.rblxStatus, linkEl.dataset.rblxId);
            });
        };
        updateUI();

        if (typeof GM_addValueChangeListener === 'function') {
            GM_addValueChangeListener(CACHE_KEY, (_name, _oldVal, newVal) => {
                robloxCache = JSON.parse(newVal || '{}');
                updateUI();
            });
        }

        statusBtn.addEventListener('click', () => {
            indicatorsEnabled = !indicatorsEnabled;
            localStorage.setItem(STORAGE_STATUS, indicatorsEnabled);
            updateUI();
        });

        ownedBtn.addEventListener('click', () => {
            ownedEnabled = !ownedEnabled;
            localStorage.setItem(STORAGE_OWNED, ownedEnabled);
            updateUI();
        });

        const titleMap = new Map();
        links.forEach(a => titleMap.set(a.title, a));
        const allTitles = Array.from(titleMap.keys());
        const chunkSize = 50;

        // "available until" only means off sale once that date has passed
        function hasSaleEnded(wikitext) {
            const match = wikitext.match(/\|\s*available until\s*=[ \t]*((?:\{\{[^}\n]*\}\}|[^\n|}])*)/i);
            const value = (match?.[1] || '')
                .replace(/<!--.*?-->|<ref[^>]*\/>|<ref.*?<\/ref>/gi, '')
                .replace(/\{\{[^|}]*\|?([^}]*)\}\}/g, (_m, args) => args.replace(/\|/g, ' '))
                .replace(/<[^>]+>|[[\]']/g, ' ')
                .replace(/(\d)(?:st|nd|rd|th)\b/gi, '$1')
                .trim();
            if (!value || /^(?:n\/?a|none|never|tba|tbd|unknown|present|ongoing|-+|\?+)$/i.test(value)) return false;

            const endsAt = Date.parse(value);
            if (Number.isNaN(endsAt)) return true;
            const hasTime = /\d:\d/.test(value);
            return endsAt + (hasTime ? 0 : 24 * 60 * 60 * 1000) <= Date.now();
        }

        async function processChunks() {
            for (let i = 0; i < allTitles.length; i += chunkSize) {
                const chunk = allTitles.slice(i, i + chunkSize);
                const url = `/api.php?action=query&prop=revisions|categories&rvprop=content&cllimit=max&format=json&titles=${encodeURIComponent(chunk.join('|'))}`;
                try {
                    const res = await fetch(url);
                    const data = await res.json();
                    const pages = data?.query?.pages || {};

                    for (const pageId in pages) {
                        const page = pages[pageId];
                        const a = titleMap.get(page.title);
                        if (!a) continue;

                        const wikitext = page.revisions?.[0]?.['*'] || '';
                        const categories = (page.categories || []).map(c => c.title.toLowerCase());
                        const idMatch = wikitext.match(/\|\s*id\s*=\s*(\d+)/i);
                        const assetId = idMatch ? idMatch[1] : null;

                        const isLimited = categories.some(c => c.includes('limited')) || /\|\s*limited[^=]*=\s*(yes|true|1)/i.test(wikitext);
                        const isOffsale = /\|\s*offsale\s*=\s*(yes|true|1)/i.test(wikitext) || !/\|\s*(price|minimum price|free)\s*=/i.test(wikitext) || hasSaleEnded(wikitext);

                        let status = 'offsale';
                        if (isLimited) status = 'limited';
                        else if (!isOffsale) status = 'onsale';

                        if (assetId) {
                            const directLink = document.createElement('a');
                            directLink.href = `https://www.roblox.com/catalog/${assetId}`;
                            directLink.target = '_blank';
                            directLink.rel = 'noopener noreferrer';
                            directLink.className = 'rblx-direct-link';
                            directLink.dataset.rblxStatus = status;
                            directLink.dataset.rblxId = assetId;
                            directLink.textContent = getEmojiString(status, assetId);
                            directLink.style.cssText = 'margin-right: 6px; text-decoration: none; font-size: 14px; white-space: nowrap; display: inline-block;';
                            directLink.title = 'View on Roblox Catalog';
                            a.parentNode.insertBefore(directLink, a);
                        }
                    }
                } catch (err) {
                    console.error('Wiki API batch error:', err);
                }
            }
            scanStatus.textContent = 'Scan complete!';
            setTimeout(() => { scanStatus.style.opacity = '0'; }, 5000);
        }
        processChunks();
    }

    // ==========================================
    // MODULE B: ROBLOX CATALOG & INVENTORY LOGIC
    // ==========================================
    if (hostname.includes('roblox.com')) {
        const ICONS = {
            owned: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="16.5 9 10.8 15 7.5 11.8"/></svg>',
            eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>',
            eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a21.77 21.77 0 0 1 5.06-5.94"/><path d="M9.9 4.24A10.94 10.94 0 0 1 12 5c7 0 11 7 11 7a21.8 21.8 0 0 1-3.17 4.49"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
            cart: '<svg viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.5" fill="#ffffff" stroke="none"/><circle cx="18" cy="20" r="1.5" fill="#ffffff" stroke="none"/><path d="M2 3h3l2.2 11.2a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 2-1.6L21.5 7H6"/></svg>',
        };

        function getCurrentUserId() {
            const metaId = document.querySelector('meta[name="user-data"]')?.getAttribute('data-userid');
            if (metaId && /^\d+$/.test(metaId)) return metaId;

            const navProfile = document.querySelector('#navigation a[href*="/users/"][href*="/profile"], .navbar a[href*="/users/"][href*="/profile"]');
            const navMatch = navProfile?.getAttribute('href')?.match(/\/users\/(\d+)\/profile/i);
            if (navMatch) return navMatch[1];

            return null;
        }

        function isCatalogBrowsePage() {
            return /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(?:catalog|marketplace)\/?$/i.test(window.location.pathname);
        }

        function isAvatarPage() {
            return /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?my\/avatar(?:\/|$)/i.test(window.location.pathname);
        }

        function isAutoCacheRoute() {
            const path = window.location.pathname;
            if (isAvatarPage()) return true;
            if (/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?users\/inventory(?:\/|$)/i.test(path)) return true;

            const uid = getCurrentUserId();
            if (uid && new RegExp(`^\\/(?:[a-z]{2}(?:-[a-z]{2,4})?\\/)?users\\/${uid}\\/inventory(?:\\/|$)`, 'i').test(path)) {
                return true;
            }

            return false;
        }

        GM_addStyle(`
            :root {
                --rwci-surface: #272a30;
                --rwci-surface-hover: #32363e;
                --rwci-border: rgba(255, 255, 255, 0.14);
                --rwci-text: #f2f4f7;
                --rwci-bar-bg: #1b1d21;
                --rwci-active: #02b757;
                --rwci-active-hover: #029e4b;
            }
            body.light-theme {
                --rwci-surface: #f2f4f5;
                --rwci-surface-hover: #e5e8eb;
                --rwci-border: rgba(0, 0, 0, 0.14);
                --rwci-text: #1b1d21;
                --rwci-bar-bg: #ffffff;
            }

            /* Hidden owned tile on /catalog (separate class so it never conflicts with other blockers) */
            .rwci-hidden-owned-tile {
                display: none !important;
            }

            /* Shared Catalog Header Slot (Desktop + Mobile) */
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

            /* Hide Owned Toggle Button (Desktop + Mobile) */
            .rwci-hide-owned-btn {
                order: 10 !important;
                display: inline-flex !important;
                align-items: center !important;
                justify-content: center !important;
                gap: 6px !important;
                margin: 0 !important;
                padding: 0 12px !important;
                border-radius: 8px !important;
                border: 1px solid var(--rwci-border) !important;
                background: var(--rwci-surface) !important;
                color: var(--rwci-text) !important;
                font-size: 13.5px !important;
                font-weight: 600 !important;
                line-height: 1 !important;
                white-space: nowrap !important;
                cursor: pointer !important;
                box-sizing: border-box !important;
                flex-shrink: 0 !important;
                transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease !important;
            }
            .rwci-hide-owned-btn:hover {
                background: var(--rwci-surface-hover) !important;
            }
            .rwci-hide-owned-btn.rwci-active {
                background: var(--rwci-active) !important;
                border-color: var(--rwci-active) !important;
                color: #ffffff !important;
            }
            .rwci-hide-owned-btn.rwci-active:hover {
                background: var(--rwci-active-hover) !important;
            }
            .rwci-hide-owned-btn.rwci-desktop-btn {
                height: 38px !important;
            }
            .rwci-hide-owned-btn.rwci-mobile-btn {
                height: 32px !important;
                padding: 0 10px !important;
                font-size: 12.5px !important;
                gap: 5px !important;
            }
            .rwci-hide-owned-btn svg {
                width: 15px !important;
                height: 15px !important;
                flex-shrink: 0 !important;
            }
            .rwci-owned-count {
                font-size: 12px !important;
                font-weight: 700 !important;
                opacity: 0.92 !important;
            }
            .rwci-owned-count:empty {
                display: none !important;
            }
            @media (max-width: 540px) {
                .rwci-hide-owned-btn .rwci-label-prefix {
                    display: none !important;
                }
            }

            /* Avatar page: "Owned Items" button (under the avatar preview) and its floating bar */
            .rwci-owned-btn {
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                gap: 7px !important;
                width: 100% !important;
                height: 36px !important;
                margin: 8px 0 4px !important;
                padding: 0 12px !important;
                border-radius: 8px !important;
                border: 1px solid rgba(255, 255, 255, 0.14) !important;
                background: #028a42 !important;
                color: #ffffff !important;
                font-family: inherit !important;
                font-size: 13.5px !important;
                font-weight: 700 !important;
                line-height: 1 !important;
                cursor: pointer !important;
                box-sizing: border-box !important;
                transition: background 0.15s ease !important;
            }
            .rwci-owned-btn:hover {
                background: #029e4b !important;
            }
            .rwci-owned-btn svg,
            .rwci-scan-info svg {
                width: 16px !important;
                height: 16px !important;
                flex-shrink: 0 !important;
            }
            .rwci-owned-total {
                padding: 4px 7px !important;
                border-radius: 999px !important;
                background: rgba(0, 0, 0, 0.24) !important;
                font-size: 11px !important;
                font-weight: 800 !important;
                line-height: 1 !important;
            }
            .rwci-owned-total:empty {
                display: none !important;
            }
            .rwci-scan-bar {
                position: fixed !important;
                bottom: 14px !important;
                left: 50% !important;
                transform: translateX(-50%) !important;
                z-index: 100028 !important;
                width: max-content !important;
                max-width: calc(100vw - 20px) !important;
                padding: 9px 12px !important;
                border-radius: 12px !important;
                border: 1.5px solid var(--rwci-active) !important;
                background: var(--rwci-bar-bg) !important;
                color: var(--rwci-text) !important;
                box-shadow: 0 10px 30px rgba(0, 0, 0, 0.65) !important;
                display: flex !important;
                flex-wrap: wrap !important;
                align-items: center !important;
                justify-content: center !important;
                gap: 8px 12px !important;
                box-sizing: border-box !important;
            }
            /* Sit above the Avatar Item Lists bars when one of them is open */
            body:has(> .rail-unfav-bar, > .rail-unlisted-bar) .rwci-scan-bar {
                bottom: 76px !important;
            }
            .rwci-scan-info,
            .rwci-scan-actions {
                display: inline-flex !important;
                align-items: center !important;
                gap: 6px !important;
            }
            .rwci-scan-info {
                font-size: 13px !important;
                font-weight: 700 !important;
                font-variant-numeric: tabular-nums !important;
            }
            .rwci-scan-info svg {
                color: var(--rwci-active) !important;
            }
            .rwci-scan-btn {
                height: 30px !important;
                padding: 0 11px !important;
                border-radius: 7px !important;
                border: 1px solid var(--rwci-border) !important;
                background: var(--rwci-surface) !important;
                color: var(--rwci-text) !important;
                font-family: inherit !important;
                font-size: 12.5px !important;
                font-weight: 700 !important;
                line-height: 1 !important;
                white-space: nowrap !important;
                cursor: pointer !important;
            }
            .rwci-scan-btn:hover {
                background: var(--rwci-surface-hover) !important;
            }
            .rwci-scan-btn.rwci-go {
                background: #028a42 !important;
                color: #ffffff !important;
            }
            .rwci-scan-btn.rwci-go:hover {
                background: #029e4b !important;
            }
            .rwci-scan-btn.rwci-danger {
                background: #d5393e !important;
                color: #ffffff !important;
            }
            .rwci-scan-btn.rwci-danger:hover {
                background: #b92d32 !important;
            }

            /* Owned & Added Tile Badges */
            .custom-owned-badge {
                position: absolute !important;
                top: 6px !important;
                right: 6px !important;
                z-index: 25 !important;
                width: 20px !important;
                height: 20px !important;
                border-radius: 50% !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                pointer-events: none !important;
                box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5) !important;
            }
            .custom-item-owned { background: #02b757 !important; }
            .rwci-cart-badge {
                position: absolute !important;
                bottom: 6px !important;
                left: 6px !important;
                z-index: 25 !important;
                width: 22px !important;
                height: 22px !important;
                border-radius: 50% !important;
                background: #335fff !important;
                border: 1.5px solid rgba(0, 0, 0, 0.35) !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                pointer-events: none !important;
                box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45) !important;
                box-sizing: border-box !important;
            }
            .rwci-cart-badge svg {
                width: 13px !important;
                height: 13px !important;
                display: block !important;
            }
            .custom-item-added {
                position: absolute !important;
                top: 6px !important;
                right: 6px !important;
                z-index: 25 !important;
                background: #02b757 !important;
                color: #ffffff !important;
                font-size: 11px !important;
                font-weight: 800 !important;
                padding: 4px 8px !important;
                border-radius: 12px !important;
                pointer-events: none !important;
                box-shadow: 0 2px 6px rgba(0,0,0,0.4) !important;
                animation: custom-added-fade 3s forwards !important;
            }
            @keyframes custom-added-fade {
                0% { opacity: 0; transform: translateY(4px); }
                10% { opacity: 1; transform: translateY(0); }
                80% { opacity: 1; transform: translateY(0); }
                100% { opacity: 0; transform: translateY(-4px); }
            }
        `);

        let permanentOwnedCache = JSON.parse(GM_getValue(CACHE_KEY, '{}'));
        let hideOwnedEnabled = false; // Defaults to OFF
        const pendingOwnedChanges = new Map(); // "Asset_123" -> owned (true) or not (false)
        let saveTimeout = null;
        let lastUrl = window.location.href;
        let headerSyncRaf = null;
        let countUpdateRaf = null;
        const autoScroll = { running: false, stop: false, label: '', seen: new Set(), added: 0 };

        function applyPendingOwnedChanges() {
            for (const [key, owned] of pendingOwnedChanges) {
                if (owned) permanentOwnedCache[key] = true;
                else delete permanentOwnedCache[key];
            }
        }

        function setOwnedDebounced(key, owned) {
            if (owned && autoScroll.running && permanentOwnedCache[key] !== true) autoScroll.added++;
            pendingOwnedChanges.set(key, owned);
            applyPendingOwnedChanges();
            if (saveTimeout) clearTimeout(saveTimeout);
            saveTimeout = setTimeout(() => {
                // Start from what is saved right now so another open tab's additions are kept
                permanentOwnedCache = JSON.parse(GM_getValue(CACHE_KEY, '{}'));
                applyPendingOwnedChanges();
                pendingOwnedChanges.clear();
                GM_setValue(CACHE_KEY, JSON.stringify(permanentOwnedCache));
                updateOwnedTotal();
            }, 300);
        }

        function getHideTarget(card) {
            const tile = card.closest('.catalog-item-container') || card;
            const parent = tile.parentElement;
            if (parent && parent.tagName === 'LI') return parent;
            return tile;
        }

        function updateHideOwnedButtons() {
            const hiddenCount = hideOwnedEnabled && isCatalogBrowsePage()
                ? document.querySelectorAll('.rwci-hidden-owned-tile').length
                : 0;

            document.querySelectorAll('.rwci-hide-owned-btn').forEach(btn => {
                btn.classList.toggle('rwci-active', hideOwnedEnabled);
                btn.setAttribute('aria-pressed', String(hideOwnedEnabled));
                btn.title = hideOwnedEnabled
                    ? 'Hiding owned items on Catalog (click to show)'
                    : 'Hide owned items on Catalog';

                const iconWrap = btn.querySelector('.rwci-icon-slot');
                if (iconWrap) iconWrap.innerHTML = hideOwnedEnabled ? ICONS.eyeOff : ICONS.eye;

                const countEl = btn.querySelector('.rwci-owned-count');
                if (countEl) {
                    countEl.textContent = hideOwnedEnabled && hiddenCount > 0 ? `(${hiddenCount})` : '';
                }
            });
        }

        function scheduleCountUpdate() {
            if (countUpdateRaf) return;
            countUpdateRaf = requestAnimationFrame(() => {
                countUpdateRaf = null;
                updateHideOwnedButtons();
            });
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
                const buyRobuxBtn = container.querySelector('a.buy-robux');
                if (buyRobuxBtn) {
                    buyRobuxBtn.insertAdjacentElement('afterend', slot);
                } else if (mode === 'desktop') {
                    container.prepend(slot);
                } else {
                    container.appendChild(slot);
                }
            }
            return slot;
        }

        function makeHideOwnedButton(extraClass) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `rwci-hide-owned-btn ${extraClass}`;
            btn.innerHTML =
                `<span class="rwci-icon-slot" style="display:inline-flex;">${ICONS.eye}</span>` +
                `<span><span class="rwci-label-prefix">Hide </span>Owned</span>` +
                `<span class="rwci-owned-count"></span>`;

            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                hideOwnedEnabled = !hideOwnedEnabled;
                rescanAllCards();
                updateHideOwnedButtons();
            });
            return btn;
        }

        function ensureHideOwnedButtons() {
            const onCatalog = isCatalogBrowsePage();
            document.body.classList.toggle('rcx-on-catalog', onCatalog);

            if (!onCatalog) {
                document.body.classList.remove('rcx-mobile-header');
                document.querySelectorAll('.rwci-hide-owned-btn').forEach(el => el.remove());
                document.querySelectorAll('.rcx-catalog-slot').forEach(s => {
                    if (s.children.length === 0) s.remove();
                });
                document.querySelectorAll('.rwci-hidden-owned-tile').forEach(el => el.classList.remove('rwci-hidden-owned-tile'));
                return;
            }

            const desktopContainer = document.querySelector('.buy-btns-container');
            if (desktopContainer) {
                const slot = getOrCreateCatalogSlot(desktopContainer, 'desktop');
                if (!slot.querySelector('.rwci-desktop-btn')) {
                    slot.appendChild(makeHideOwnedButton('rwci-desktop-btn'));
                }
            }

            const mobileContainer = document.querySelector('.catalog-header .heading-container');
            if (mobileContainer) {
                const slot = getOrCreateCatalogSlot(mobileContainer, 'mobile');
                if (!slot.querySelector('.rwci-mobile-btn')) {
                    slot.appendChild(makeHideOwnedButton('rwci-mobile-btn'));
                }
            }

            syncHeaderLayoutMode();
            updateHideOwnedButtons();
        }

        function scheduleHeaderSync() {
            if (headerSyncRaf) return;
            headerSyncRaf = requestAnimationFrame(() => {
                headerSyncRaf = null;
                ensureHideOwnedButtons();
            });
        }

        const CART_STORAGE_PREFIX = 'Roblox.AvatarMarketplace.Cart:';
        let cachedCartStorageKey = null;
        let lastCartRaw;
        let cartItemKeys = new Set();

        function findCartStorageKey() {
            const uid = getCurrentUserId();
            if (uid) {
                const exactKey = `${CART_STORAGE_PREFIX}${uid}`;
                if (localStorage.getItem(exactKey) !== null) {
                    cachedCartStorageKey = exactKey;
                    return exactKey;
                }
            }
            if (cachedCartStorageKey && localStorage.getItem(cachedCartStorageKey) !== null) {
                return cachedCartStorageKey;
            }
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key && key.startsWith(CART_STORAGE_PREFIX)) {
                    cachedCartStorageKey = key;
                    return key;
                }
            }
            return null;
        }

        function refreshCartCache(updateDom = true) {
            const key = findCartStorageKey();
            const raw = key ? localStorage.getItem(key) : null;
            if (raw === lastCartRaw) return false;
            lastCartRaw = raw;

            const next = new Set();
            if (raw) {
                try {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed?.items)) {
                        for (const item of parsed.items) {
                            if (!item || item.itemId == null) continue;
                            const type = String(item.itemType || 'Asset').toLowerCase() === 'bundle'
                                ? 'Bundle'
                                : 'Asset';
                            next.add(`${type}_${item.itemId}`);
                        }
                    }
                } catch {}
            }

            cartItemKeys = next;
            if (updateDom) updateAllCartBadges();
            return true;
        }

        function getCartBadgeHost(card) {
            return card.querySelector('.item-card-thumb-container')
                || card.querySelector('.thumbnail-2d-container')
                || getBadgeHost(card);
        }

        function setCartBadge(card, inCart) {
            const host = getCartBadgeHost(card);
            if (!host) return;

            const existing = host.querySelector(':scope > .rwci-cart-badge');
            if (!inCart) {
                if (existing) existing.remove();
                return;
            }
            if (existing) return;

            if (getComputedStyle(host).position === 'static') {
                host.style.position = 'relative';
            }
            const badge = document.createElement('span');
            badge.className = 'rwci-cart-badge';
            badge.title = 'In your cart';
            badge.setAttribute('aria-label', 'In your cart');
            badge.innerHTML = ICONS.cart;
            host.appendChild(badge);
        }

        function updateAllCartBadges() {
            const onCatalog = isCatalogBrowsePage();
            document.querySelectorAll('.item-card-container, .item-card').forEach(raw => {
                const card = normalizeCardTarget(raw);
                if (!onCatalog) {
                    setCartBadge(card, false);
                    return;
                }
                const isExcludedStrip = card.closest('.recommendations-container, #sponsored-catalog-items, #item-list-container-recommendations') !== null;
                if (isExcludedStrip) {
                    setCartBadge(card, false);
                    return;
                }
                const info = extractItemInfo(card);
                const key = info ? `${info.itemType}_${info.itemId}` : null;
                setCartBadge(card, Boolean(key && cartItemKeys.has(key)));
            });
        }

        function getBadgeHost(card) {
            return (card.matches('.item-card-container') ? card : card.querySelector('.item-card-container'))
                || card.querySelector('.item-card-thumb-container, .thumbnail-2d-container')
                || card;
        }

        function setBadgeState(card, state) {
            const host = getBadgeHost(card);
            if (!host) return;

            let badge = host.querySelector(':scope > .custom-owned-badge, :scope > .custom-item-added');
            if (state === 'none') {
                if (badge) badge.remove();
                return;
            }
            if (!badge) {
                badge = document.createElement('span');
                if (getComputedStyle(host).position === 'static') {
                    host.style.position = 'relative';
                }
                host.appendChild(badge);
            }
            if (state === 'owned') {
                badge.className = 'custom-owned-badge custom-item-owned';
                badge.title = 'You own this item';
                badge.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
            } else if (state === 'added') {
                badge.className = 'custom-item-added';
                badge.textContent = 'Added!';
            }
        }

        function extractItemInfo(card) {
            let itemId = null;
            let itemType = 'Asset';

            let link = card.querySelector('a.item-card-link, a[href*="/catalog/"], a[href*="/bundles/"], a.item-card-thumb-container');
            if (!link && card.tagName === 'A' && card.getAttribute('href')) link = card;

            if (link) {
                const href = link.getAttribute('href') || '';
                const match = href.match(/\/(catalog|bundles)\/(\d+)/i);
                if (match) {
                    if (match[1].toLowerCase() === 'bundles') itemType = 'Bundle';
                    itemId = match[2];
                }
            }

            if (!itemId) {
                const thumb = card.querySelector('.item-card-thumb');
                if (thumb) {
                    const tType = thumb.getAttribute('data-thumbnail-type');
                    if (tType === 'Outfit') return null;
                    itemId = thumb.getAttribute('data-thumbnail-target-id');
                    if (tType === 'Bundle') itemType = 'Bundle';
                }
            }

            if (!itemId) {
                const dataIdEl = card.hasAttribute('data-item-id') ? card : card.querySelector('[data-item-id]');
                if (dataIdEl) {
                    itemId = dataIdEl.getAttribute('data-item-id');
                    const dType = (dataIdEl.getAttribute('data-item-type') || '').toLowerCase();
                    if (dType === 'outfit') return null;
                    if (dType === 'bundle') itemType = 'Bundle';
                }
            }

            return itemId ? { itemId, itemType } : null;
        }

        function normalizeCardTarget(node) {
            if (node.matches('.item-card-container')) return node;
            const inner = node.querySelector('.item-card-container');
            return inner || node;
        }

        function scanCard(rawCard) {
            const card = normalizeCardTarget(rawCard);
            const info = extractItemInfo(card);
            const hideTarget = getHideTarget(card);

            if (!info) {
                delete card.dataset.evaluatedKey;
                setBadgeState(card, 'none');
                setCartBadge(card, false);
                hideTarget.classList.remove('rwci-hidden-owned-tile');
                return;
            }

            const cacheKey = `${info.itemType}_${info.itemId}`;
            if (autoScroll.running) autoScroll.seen.add(cacheKey);
            const isOwned = permanentOwnedCache[cacheKey] === true;
            const autoCache = isAutoCacheRoute();
            const onCatalog = isCatalogBrowsePage();
            const isExcludedStrip = card.closest('.recommendations-container, #sponsored-catalog-items, #item-list-container-recommendations') !== null;
            const isInCart = Boolean(onCatalog && !isExcludedStrip && cartItemKeys.has(cacheKey));
            const shouldHide = Boolean(hideOwnedEnabled && onCatalog && !isExcludedStrip && isOwned);

            const wasHidden = hideTarget.classList.contains('rwci-hidden-owned-tile');
            if (wasHidden !== shouldHide) {
                hideTarget.classList.toggle('rwci-hidden-owned-tile', shouldHide);
                scheduleCountUpdate();
            }

            setCartBadge(card, isInCart);

            const host = getBadgeHost(card);
            const hasOwnedBadge = Boolean(host?.querySelector(':scope > .custom-owned-badge'));

            if (card.dataset.evaluatedKey === cacheKey) {
                if (autoCache || (isOwned === hasOwnedBadge)) return;
            }

            card.dataset.evaluatedKey = cacheKey;
            setBadgeState(card, 'none');

            if (autoCache && !isExcludedStrip) {
                if (card.querySelector('.item-card-price .text-robux, .item-card-price .text-robux-tile, .item-card-price .icon-robux-16x16')) return;
                // Rented items show a countdown and stop being owned when it runs out
                if (card.querySelector('.expiration-time-badge')) {
                    if (isOwned) setOwnedDebounced(cacheKey, false);
                    return;
                }
                if (isOwned) return;

                setOwnedDebounced(cacheKey, true);
                setBadgeState(card, 'added');
                setTimeout(() => {
                    if (card.dataset.evaluatedKey === cacheKey) setBadgeState(card, 'none');
                }, 3000);
                return;
            }

            if (isOwned) {
                setBadgeState(card, 'owned');
            }
        }

        const viewportObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    observer.unobserve(entry.target);
                    scanCard(entry.target);
                }
            });
        }, { rootMargin: '200px' });

        function observeCard(rawCard) {
            const card = normalizeCardTarget(rawCard);
            // Scan immediately on auto-cache pages OR when Hide Owned is active on /catalog
            if (isAutoCacheRoute() || (hideOwnedEnabled && isCatalogBrowsePage())) {
                scanCard(card);
                return;
            }
            viewportObserver.observe(card);
        }

        function rescanAllCards() {
            if (!hideOwnedEnabled) {
                document.querySelectorAll('.rwci-hidden-owned-tile').forEach(el => {
                    el.classList.remove('rwci-hidden-owned-tile');
                });
            }
            refreshCartCache(false);
            document.querySelectorAll('.item-card-container, .item-card').forEach(raw => {
                const card = normalizeCardTarget(raw);
                delete card.dataset.evaluatedKey;
                setBadgeState(card, 'none');
                setCartBadge(card, false);
                observeCard(card);
            });
            scheduleCountUpdate();
        }

        function handleUrlChange() {
            if (window.location.href === lastUrl) return;
            lastUrl = window.location.href;
            ensureHideOwnedButtons();
            ensureOwnedItemsButton();
            rescanAllCards();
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

        let cartCheckTimers = [];
        function scheduleCartCheck() {
            if (!isCatalogBrowsePage()) return;
            cartCheckTimers.forEach(t => clearTimeout(t));
            cartCheckTimers = [
                setTimeout(() => refreshCartCache(true), 120),
                setTimeout(() => refreshCartCache(true), 500),
            ];
        }

        window.addEventListener('popstate', handleUrlChange);
        window.addEventListener('resize', scheduleHeaderSync, { passive: true });
        window.addEventListener('storage', (e) => {
            if (!e.key || e.key.startsWith(CART_STORAGE_PREFIX)) {
                refreshCartCache(true);
            }
        });
        window.addEventListener('focus', () => {
            if (isCatalogBrowsePage()) refreshCartCache(true);
        });
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && isCatalogBrowsePage()) refreshCartCache(true);
        });
        document.addEventListener('click', (e) => {
            if (!isCatalogBrowsePage()) return;
            if (e.target.closest?.('button, .add-to-cart, .shopping-cart-btn')) {
                scheduleCartCheck();
            }
        }, true);

        if (typeof GM_addValueChangeListener === 'function') {
            GM_addValueChangeListener(CACHE_KEY, (_name, _oldVal, newVal) => {
                permanentOwnedCache = JSON.parse(newVal || '{}');
                applyPendingOwnedChanges();
                updateOwnedTotal();
                if (!isAutoCacheRoute()) {
                    rescanAllCards();
                }
            });
        }

        const domObserver = new MutationObserver((mutations) => {
            const onCatalog = isCatalogBrowsePage();
            let headerNeedsCheck = false;

            for (const mutation of mutations) {
                if (mutation.target?.closest?.('.rwci-hide-owned-btn, .rwci-cart-badge, .custom-owned-badge, .custom-item-added')) continue;

                if (mutation.type === 'attributes') {
                    const card = mutation.target.closest?.('.item-card-container, .item-card');
                    if (card) scanCard(card);
                    continue;
                }

                for (const node of mutation.addedNodes) {
                    if (node.nodeType !== 1 || node.closest?.('.rwci-hide-owned-btn, .rwci-cart-badge, .custom-owned-badge, .custom-item-added')) continue;
                    if (onCatalog && !headerNeedsCheck && (
                        node.matches?.('.catalog-header, .buy-btns-container, .heading-container, a.buy-robux') ||
                        node.querySelector?.('.buy-btns-container, .heading-container, a.buy-robux')
                    )) {
                        headerNeedsCheck = true;
                    }
                    if (node.matches?.('.item-card-container, .item-card')) observeCard(node);
                    node.querySelectorAll?.('.item-card-container, .item-card').forEach(observeCard);
                }
            }

            if (headerNeedsCheck || (onCatalog && !document.querySelector('.rwci-hide-owned-btn'))) {
                scheduleHeaderSync();
            }
            if (isAvatarPage() && !document.querySelector('.rwci-owned-btn')) ensureOwnedItemsButton();
        });

        domObserver.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['href', 'data-thumbnail-target-id', 'data-thumbnail-type', 'data-item-id']
        });

        // ==========================================
        // AVATAR PAGE: OWNED ITEMS BUTTON, AUTO-SCROLL & CACHE CLEAR
        // ==========================================
        // Owned items are saved as their tiles get added to the page. Auto-scroll only scrolls, so Roblox
        // loads the same tiles it would if you scrolled down yourself. It sends no requests of its own.
        const SCROLL_TICK_MS = 150;
        const THUMBNAIL_WAIT_MS = 6000;
        const PAUSE_BETWEEN_BATCHES_MS = 600;
        // How long to wait for new tiles on each try. After the last one, the list is treated as finished.
        const NEW_TILES_WAIT_MS = [1200, 3000, 5000, 8000];
        let scanBarEl = null;

        const ownedTotal = () => Object.keys(permanentOwnedCache).length;
        const countLabel = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

        function updateOwnedTotal() {
            const totalEl = document.querySelector('.rwci-owned-total');
            if (totalEl) totalEl.textContent = ownedTotal() > 0 ? ownedTotal().toLocaleString() : '';
            if (scanBarEl?.dataset.view === 'idle') setScanText(`${countLabel(ownedTotal(), 'owned item')} saved`);
        }

        function ensureOwnedItemsButton() {
            if (!isAvatarPage()) {
                autoScroll.stop = true;
                closeScanBar();
                document.querySelectorAll('.rwci-owned-btn').forEach(el => el.remove());
                return;
            }
            if (document.querySelector('.rwci-owned-btn')) return;
            const redraw = document.querySelector('.redraw-avatar');
            const wrapper = document.querySelector('.left-wrapper') || redraw?.parentElement;
            if (!wrapper) return;

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'rwci-owned-btn';
            btn.title = 'Auto-scroll to save your owned items, or clear the saved ones';
            btn.innerHTML = `${ICONS.owned}<span>Owned Items</span><span class="rwci-owned-total"></span>`;
            btn.addEventListener('click', () => {
                if (!scanBarEl) showScanBar('idle');
                else if (!autoScroll.running) closeScanBar();
            });

            const above = wrapper.querySelector(':scope > .rail-avatar-lists-btn')
                || wrapper.querySelector(':scope > .rovalra-advanced-avatar-btn')
                || wrapper.querySelector(':scope > .redraw-avatar');
            if (above) above.insertAdjacentElement('afterend', btn);
            else wrapper.appendChild(btn);
            updateOwnedTotal();
        }

        function closeScanBar() {
            scanBarEl?.remove();
            scanBarEl = null;
        }

        function setScanText(text) {
            const el = scanBarEl?.querySelector('.rwci-scan-text');
            if (el && el.textContent !== text) el.textContent = text;
        }

        // view: 'idle' | 'running' | 'confirm' | 'done'
        function showScanBar(view, text = '') {
            if (!scanBarEl) {
                scanBarEl = document.createElement('div');
                scanBarEl.className = 'rwci-scan-bar';
                document.body.appendChild(scanBarEl);
            }
            scanBarEl.dataset.view = view;
            scanBarEl.innerHTML = `<span class="rwci-scan-info">${ICONS.owned}<span class="rwci-scan-text"></span></span><span class="rwci-scan-actions"></span>`;

            const actions = scanBarEl.querySelector('.rwci-scan-actions');
            const addAction = (label, cls, title, onClick) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `rwci-scan-btn ${cls}`;
                btn.textContent = label;
                btn.title = title;
                btn.addEventListener('click', onClick);
                actions.appendChild(btn);
            };

            if (view === 'running') {
                addAction('Stop', 'rwci-danger', 'Stop scrolling. Everything found so far stays saved.', () => { autoScroll.stop = true; });
            } else if (view === 'confirm') {
                addAction('Clear', 'rwci-danger', 'Forget every saved owned item', clearOwnedCache);
                addAction('Cancel', '', 'Keep them', () => showScanBar('idle'));
            } else {
                addAction('Start Auto-Scroll', 'rwci-go', 'Scroll to the end of the tab you have open, saving every item on the way', runAutoScroll);
                addAction('Clear Cache', '', 'Forget every saved owned item', () => showScanBar('confirm', `Clear ${countLabel(ownedTotal(), 'saved item')}?`));
                addAction('Close', '', 'Close this bar', closeScanBar);
            }
            setScanText(text);
            if (view === 'idle') updateOwnedTotal();
        }

        function clearOwnedCache() {
            if (saveTimeout) clearTimeout(saveTimeout);
            pendingOwnedChanges.clear();
            permanentOwnedCache = {};
            GM_setValue(CACHE_KEY, '{}');
            rescanAllCards();
            updateOwnedTotal();
            showScanBar('done', 'Cleared. Only the tiles on this page are saved now.');
        }

        const avatarCards = () => document.querySelectorAll('.item-card-container');

        // Changes whenever Roblox adds tiles or swaps them for other ones
        function tileSignature() {
            const cards = avatarCards();
            const info = cards.length ? extractItemInfo(cards[cards.length - 1]) : null;
            return `${cards.length}|${info ? `${info.itemType}_${info.itemId}` : ''}`;
        }

        function getTileScroller() {
            const cards = avatarCards();
            for (let el = cards[cards.length - 1]?.parentElement; el && el !== document.body; el = el.parentElement) {
                if (el.scrollHeight > el.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
            }
            return document.scrollingElement || document.documentElement;
        }

        function scrollTiles(screensFromBottom = 0) {
            const el = getTileScroller();
            el.scrollTo({ top: el.scrollHeight - el.clientHeight * (1 + screensFromBottom), behavior: 'instant' });
        }

        function visibleThumbnailsLoaded() {
            const cards = avatarCards();
            for (let i = cards.length - 1; i >= 0; i--) {
                const rect = cards[i].getBoundingClientRect();
                if (rect.bottom < 0) break;
                if (rect.top > window.innerHeight || rect.height === 0) continue;
                const img = cards[i].querySelector('img');
                if (!img?.getAttribute('src') || !img.complete) return false;
            }
            return true;
        }

        // Waits until check() passes or the time is up. Time in a background tab doesn't count, since Roblox
        // may not load tiles there. Returns false once stopped.
        async function waitFor(ms, check = () => false) {
            for (let waited = 0; waited < ms && !autoScroll.stop;) {
                if (!document.hidden && check()) return true;
                await new Promise(done => setTimeout(done, SCROLL_TICK_MS));
                if (!document.hidden) waited += SCROLL_TICK_MS;
                updateScrollStatus();
            }
            return !autoScroll.stop;
        }

        function scrollCounts() {
            return `${autoScroll.seen.size.toLocaleString()} checked · ${autoScroll.added.toLocaleString()} new`;
        }

        function updateScrollStatus() {
            setScanText(document.hidden ? 'Paused until you come back to this tab' : `${autoScroll.label} · ${scrollCounts()}`);
        }

        async function runAutoScroll() {
            if (autoScroll.running) return;
            Object.assign(autoScroll, { running: true, stop: false, added: 0 });
            autoScroll.seen.clear();
            avatarCards().forEach(card => {
                const info = extractItemInfo(card);
                if (info) autoScroll.seen.add(`${info.itemType}_${info.itemId}`);
            });
            showScanBar('running');

            let tries = 0;
            while (!autoScroll.stop && tries < NEW_TILES_WAIT_MS.length) {
                const before = tileSignature();
                const hasNewTiles = () => tileSignature() !== before;
                autoScroll.label = tries > 1 ? 'Looking for more' : 'Scrolling';
                updateScrollStatus();

                // Roblox can ignore the bottom being reached while it is still loading, so leave it and come back
                if (tries > 0) {
                    scrollTiles(1.5);
                    if (!await waitFor(450)) break;
                }
                scrollTiles();
                if (!await waitFor(THUMBNAIL_WAIT_MS, () => hasNewTiles() || visibleThumbnailsLoaded())) break;
                if (!await waitFor(NEW_TILES_WAIT_MS[tries], hasNewTiles)) break;

                if (hasNewTiles()) {
                    tries = 0;
                    if (!await waitFor(PAUSE_BETWEEN_BATCHES_MS)) break;
                } else {
                    tries++;
                }
            }

            const reachedEnd = !autoScroll.stop;
            autoScroll.running = false;
            if (scanBarEl) showScanBar('done', `${reachedEnd ? 'No more items to load' : 'Stopped'} · ${scrollCounts()}`);
        }

        refreshCartCache(false);
        ensureHideOwnedButtons();
        document.querySelectorAll('.item-card-container, .item-card').forEach(observeCard);

        ensureOwnedItemsButton();
    }

    // ==========================================
    // MODULE C: DISCORD WEB LOGIC
    // ==========================================
    if (hostname.includes('discord.com')) {
        const ITEM_LINK_SELECTOR = 'a[href*="roblox.com/"][href*="/catalog/"], a[href*="roblox.com/"][href*="/bundles/"]';
        const ITEM_URL_REGEX = /^https?:\/\/(?:www\.|web\.)?roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(catalog|bundles)\/(\d+)(?:\/|$|\?|#)/i;

        GM_addStyle(`
            a.rwci-discord-owned::after {
                content: '' !important;
                display: inline-block !important;
                width: 0.92em !important;
                height: 0.92em !important;
                min-width: 14px !important;
                min-height: 14px !important;
                margin-left: 0.3em !important;
                vertical-align: -0.14em !important;
                border-radius: 50% !important;
                background-color: #02b757 !important;
                background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23ffffff' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='20 6 9 17 4 12'/%3E%3C/svg%3E") !important;
                background-repeat: no-repeat !important;
                background-position: center !important;
                background-size: 65% 65% !important;
                box-shadow: 0 1px 3px rgba(0, 0, 0, 0.45) !important;
                pointer-events: none !important;
            }
        `);

        let discordOwnedCache = JSON.parse(GM_getValue(CACHE_KEY, '{}'));

        function evaluateDiscordLink(link) {
            if (!link || !link.isConnected) return;
            if (link.closest('[role="textbox"], [contenteditable="true"]')) return;

            const href = link.getAttribute('href') || '';
            const match = href.match(ITEM_URL_REGEX);
            if (!match) {
                link.classList.remove('rwci-discord-owned');
                return;
            }

            const itemType = match[1].toLowerCase() === 'bundles' ? 'Bundle' : 'Asset';
            const cacheKey = `${itemType}_${match[2]}`;
            const isOwned = discordOwnedCache[cacheKey] === true;

            link.classList.toggle('rwci-discord-owned', isOwned);
        }

        function scanDiscordContainer(root = document) {
            if (root.matches?.(ITEM_LINK_SELECTOR)) {
                evaluateDiscordLink(root);
            }
            root.querySelectorAll?.(ITEM_LINK_SELECTOR).forEach(evaluateDiscordLink);
        }

        const pendingNodes = new Set();
        let flushRaf = null;

        function scheduleDiscordFlush() {
            if (flushRaf) return;
            flushRaf = requestAnimationFrame(() => {
                flushRaf = null;
                pendingNodes.forEach(node => {
                    if (node.isConnected) scanDiscordContainer(node);
                });
                pendingNodes.clear();
            });
        }

        if (typeof GM_addValueChangeListener === 'function') {
            GM_addValueChangeListener(CACHE_KEY, (_name, _oldVal, newVal) => {
                discordOwnedCache = JSON.parse(newVal || '{}');
                scanDiscordContainer(document);
            });
        }

        const discordObserver = new MutationObserver((mutations) => {
            let queued = false;
            for (const m of mutations) {
                if (m.type === 'attributes') {
                    if (m.target.matches?.(ITEM_LINK_SELECTOR)) {
                        pendingNodes.add(m.target);
                        queued = true;
                    }
                    continue;
                }
                for (const node of m.addedNodes) {
                    if (node.nodeType === 1) {
                        pendingNodes.add(node);
                        queued = true;
                    }
                }
            }
            if (queued) scheduleDiscordFlush();
        });

        discordObserver.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['href']
        });

        scanDiscordContainer(document);
    }
})();
