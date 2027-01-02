// ==UserScript==
// @name         Roblox Owned Indicators
// @namespace    roblox-wiki-catalog-indicators
// @version      1.13.0
// @description  Checkmarks on Roblox items you own across the Catalog, Fandom Wiki, and Discord. When you press Start, saves your owned items and favorites from your own Inventory, Favorites, and Avatar pages, with separate export and import. Can unfavorite several items at once from those pages, and keeps your saved favorites up to date when you use the star on an item's page. Also adds in-cart badges and a Hide Owned toggle to the Catalog.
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
            heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7.5-4.6-9.3-9.2C1.5 7.5 3.6 4.5 6.8 4.5c2.2 0 3.900 1.200 5.200 3.100 1.300-1.900 3-3.100 5.200-3.100 3.200 0 5.300 3 4.100 6.300C19.500 15.400 12 20 12 20z"/></svg>',
            starOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.34 8.34 2 9.27l5 4.87L5.82 21 12 17.77 18.18 21l-.59-3.43"/><path d="M18.42 12.76 22 9.27l-6.91-1L12 2l-1.44 2.91"/><line x1="2" y1="2" x2="22" y2="22"/></svg>',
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

        // 'owned' on your own inventory and the avatar page, 'favorites' on your own favorites, null anywhere else (including other people's)
        function getOwnPageKind() {
            if (isAvatarPage()) return 'owned';
            const match = window.location.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?users\/(?:(\d+)\/)?(inventory|favorites)(?:\/|$)/i);
            if (!match) return null;
            if (match[1] && match[1] !== getCurrentUserId()) return null;
            return match[2].toLowerCase() === 'inventory' ? 'owned' : 'favorites';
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

            /* Inventory & Favorites: this button takes the place of Roblox's "Get More" */
            body.rwci-own-list .header-content .btn-more,
            body.rwci-own-list .header-content .get-more {
                display: none !important;
            }
            .rwci-owned-btn {
                display: inline-flex !important;
                align-items: center !important;
                justify-content: center !important;
                gap: 7px !important;
                height: 38px !important;
                margin: 0 !important;
                padding: 0 14px !important;
                border-radius: 8px !important;
                border: 1px solid rgba(255, 255, 255, 0.14) !important;
                background: #028a42 !important;
                color: #ffffff !important;
                font-family: inherit !important;
                font-size: 13.5px !important;
                font-weight: 700 !important;
                line-height: 1 !important;
                white-space: nowrap !important;
                cursor: pointer !important;
                box-sizing: border-box !important;
            }
            .rwci-owned-btn[data-page="avatar"] {
                display: flex !important;
                width: 100% !important;
                height: 36px !important;
                margin: 8px 0 4px !important;
            }
            .header-content > .rwci-owned-btn {
                float: right !important;
            }
            .rwci-owned-btn:hover {
                background: #029e4b !important;
            }
            .rwci-owned-btn svg,
            .rwci-scan-bar svg,
            .rwci-window svg {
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
            .rwci-owned-total:empty,
            .rwci-note:empty {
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
            /* Picking items to unfavorite */
            .rwci-unfav-bar {
                border-color: #e5484d !important;
            }
            .rwci-unfav-bar .rwci-scan-info svg {
                color: #e5484d !important;
            }
            .rwci-unfav-bar.rwci-slow {
                border-color: #f59e0b !important;
            }
            .rwci-unfav-bar.rwci-slow .rwci-scan-info svg {
                color: #f59e0b !important;
            }
            body.rwci-unfav-mode :is(#assetsItems, .tab-pane.active) .item-card-container {
                cursor: pointer !important;
            }
            .item-card-container[data-rwci-picked] .item-card-thumb-container {
                position: relative !important;
            }
            .item-card-container[data-rwci-picked] .item-card-thumb-container::before {
                content: '' !important;
                display: block !important;
                position: absolute !important;
                inset: 0 !important;
                width: auto !important;
                height: auto !important;
                z-index: 24 !important;
                opacity: 1 !important;
                border: 2.5px solid #e5484d !important;
                border-radius: 8px !important;
                background: rgba(229, 72, 77, 0.22) !important;
                pointer-events: none !important;
                box-sizing: border-box !important;
            }
            /* Above Avatar Item Lists' own bar, when that one is open */
            body:has(.rail-unlisted-bar) .rwci-scan-bar {
                bottom: 70px !important;
            }
            .rwci-scan-info,
            .rwci-actions {
                display: inline-flex !important;
                flex-wrap: wrap !important;
                align-items: center !important;
                gap: 6px !important;
            }
            .rwci-scan-info {
                flex-wrap: nowrap !important;
                font-size: 13px !important;
                font-weight: 700 !important;
                font-variant-numeric: tabular-nums !important;
            }
            .rwci-scan-info svg,
            .rwci-section-head svg,
            .rwci-window-head > svg {
                color: var(--rwci-active) !important;
            }
            .rwci-btn {
                display: inline-flex !important;
                align-items: center !important;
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
                text-decoration: none !important;
                cursor: pointer !important;
                box-sizing: border-box !important;
            }
            .rwci-btn:hover:not(:disabled) {
                background: var(--rwci-surface-hover) !important;
            }
            .rwci-btn:disabled {
                opacity: 0.45 !important;
                cursor: not-allowed !important;
            }
            .rwci-btn.rwci-go {
                background: #028a42 !important;
                color: #ffffff !important;
            }
            .rwci-btn.rwci-go:hover:not(:disabled) {
                background: #029e4b !important;
            }
            .rwci-btn.rwci-danger {
                background: #d5393e !important;
                color: #ffffff !important;
            }
            .rwci-btn.rwci-danger:hover:not(:disabled) {
                background: #b92d32 !important;
            }
            .rwci-backdrop {
                position: fixed !important;
                inset: 0 !important;
                z-index: 100027 !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                padding: 12px !important;
                background: rgba(0, 0, 0, 0.6) !important;
                box-sizing: border-box !important;
            }
            .rwci-window {
                width: 100% !important;
                max-width: 480px !important;
                max-height: 100% !important;
                overflow-y: auto !important;
                border-radius: 12px !important;
                border: 1px solid var(--rwci-border) !important;
                background: var(--rwci-bar-bg) !important;
                color: var(--rwci-text) !important;
                box-shadow: 0 18px 50px rgba(0, 0, 0, 0.6) !important;
                font-size: 13px !important;
                line-height: 1.45 !important;
                box-sizing: border-box !important;
            }
            .rwci-window-head,
            .rwci-section-head {
                display: flex !important;
                align-items: center !important;
                gap: 8px !important;
                font-weight: 700 !important;
            }
            .rwci-window-head {
                padding: 12px 14px !important;
                border-bottom: 1px solid var(--rwci-border) !important;
                font-size: 16px !important;
            }
            .rwci-window-head .rwci-btn,
            .rwci-section-head .rwci-count {
                margin-left: auto !important;
            }
            .rwci-section {
                display: flex !important;
                flex-direction: column !important;
                align-items: flex-start !important;
                gap: 9px !important;
                padding: 14px !important;
            }
            .rwci-section + .rwci-section {
                border-top: 1px solid var(--rwci-border) !important;
            }
            .rwci-section-head {
                width: 100% !important;
                font-size: 14px !important;
            }
            .rwci-count {
                font-variant-numeric: tabular-nums !important;
            }
            .rwci-note {
                opacity: 0.78 !important;
            }

            /* Owned Tile Badges */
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

            /* "Added!" on tiles that were just saved, gone after 3 seconds */
            .rwci-added {
                position: absolute !important;
                top: 6px !important;
                right: 6px !important;
                z-index: 25 !important;
                padding: 4px 8px !important;
                border-radius: 12px !important;
                background: #02b757 !important;
                color: #ffffff !important;
                font-size: 11px !important;
                font-weight: 800 !important;
                line-height: 1.1 !important;
                pointer-events: none !important;
                box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4) !important;
                animation: rwci-added-fade 3s forwards !important;
            }
            .rwci-added.rwci-failed {
                background: #d5393e !important;
            }
            /* Next to the "You own this item" checkmark on Favorites */
            .item-card-container:has(> .custom-owned-badge) .rwci-added {
                right: 31px !important;
            }
            @keyframes rwci-added-fade {
                0%, 80% { opacity: 1; }
                100% { opacity: 0; }
            }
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
        `);

        let permanentOwnedCache = JSON.parse(GM_getValue(CACHE_KEY, '{}'));
        let hideOwnedEnabled = false; // Defaults to OFF
        let lastUrl = window.location.href;
        let headerSyncRaf = null;
        let countUpdateRaf = null;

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

            let badge = host.querySelector(':scope > .custom-owned-badge');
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
            // Roblox reuses tiles when you change page, so "Added!" must not carry over to the next item
            const flash = card.querySelector('.rwci-added');
            if (flash && flash.dataset.key !== (info ? `${info.itemType}_${info.itemId}` : '')) flash.remove();
            const hideTarget = getHideTarget(card);

            if (!info) {
                delete card.dataset.evaluatedKey;
                setBadgeState(card, 'none');
                setCartBadge(card, false);
                hideTarget.classList.remove('rwci-hidden-owned-tile');
                return;
            }

            const cacheKey = `${info.itemType}_${info.itemId}`;
            const isOwned = permanentOwnedCache[cacheKey] === true;
            const onCatalog = isCatalogBrowsePage();
            const isExcludedStrip = card.closest('.recommendations-container, #sponsored-catalog-items, #item-list-container-recommendations') !== null;
            // Everything here is yours already, so checkmarks would be on every tile
            const isOwnItemTile = isAvatarPage() || (!isExcludedStrip && getOwnPageKind() === 'owned');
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
                if (isOwnItemTile || (isOwned === hasOwnedBadge)) return;
            }

            card.dataset.evaluatedKey = cacheKey;
            setBadgeState(card, 'none');

            if (isOwnItemTile) return;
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
            // Scan immediately on the avatar page, or when Hide Owned is active on /catalog
            if (isAvatarPage() || (hideOwnedEnabled && isCatalogBrowsePage())) {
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
            syncOwnListPage();
            if (getOwnPageKind()) scheduleListSave();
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
        window.addEventListener('hashchange', handleUrlChange);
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
            if (isAvatarPage()) scheduleAvatarRead(); // switching tabs can show tiles that were already in the page
            if (!isCatalogBrowsePage()) return;
            if (e.target.closest?.('button, .add-to-cart, .shopping-cart-btn')) {
                scheduleCartCheck();
            }
        }, true);

        if (typeof GM_addValueChangeListener === 'function') {
            GM_addValueChangeListener(CACHE_KEY, (_name, _oldVal, newVal) => {
                permanentOwnedCache = JSON.parse(newVal || '{}');
                rescanAllCards();
                updateTotals();
            });
        }

        const domObserver = new MutationObserver((mutations) => {
            const onCatalog = isCatalogBrowsePage();
            let headerNeedsCheck = false;

            for (const mutation of mutations) {
                if (mutation.target?.closest?.('.rwci-hide-owned-btn, .rwci-cart-badge, .custom-owned-badge, .rwci-added')) continue;

                if (mutation.type === 'attributes') {
                    const card = mutation.target.closest?.('.item-card-container, .item-card');
                    if (card) scanCard(card);
                    continue;
                }

                for (const node of mutation.addedNodes) {
                    if (node.nodeType !== 1 || node.closest?.('.rwci-hide-owned-btn, .rwci-cart-badge, .custom-owned-badge, .rwci-added')) continue;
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
            if (getOwnPageKind()) scheduleListSave();
        });

        domObserver.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['href', 'data-thumbnail-target-id', 'data-thumbnail-type', 'data-item-id']
        });

        // ==========================================
        // OWN INVENTORY, FAVORITES & AVATAR PAGE: SAVE, GO THROUGH, EXPORT, IMPORT
        // ==========================================
        // Items are read from the tiles Roblox already shows you. Going through the pages only presses
        // Roblox's own Next button, and the avatar page is only scrolled, so saving sends no requests. The only requests are
        // the ones that unfavorite the items you picked, sent when you press Unfavorite (plus one that asks
        // which account is signed in, if the page doesn't say).
        const KINDS = {
            owned: { label: 'Inventory', page: 'inventory', fileName: 'roblox-inventory', detailsKey: 'roblox_owned_details_v1', format: 'roblox-owned-items', icon: 'owned' },
            favorites: { label: 'Favorites', page: 'favorites', fileName: 'roblox-favorites', detailsKey: 'roblox_favorites_details_v1', format: 'roblox-favorites', icon: 'heart' },
        };
        const CHANGED_CATEGORY = 'Auto is off because you changed category';
        const TICK_MS = 150;
        const PAGE_WAIT_MS = 15000;
        const PAUSE_BETWEEN_PAGES_MS = 900;
        const AVATAR_SAVE_MS = 400;
        const ADDED_MS = 3000;
        const THUMBNAIL_WAIT_MS = 6000;
        const PAUSE_BETWEEN_SCROLLS_MS = 600;
        // How long to wait for new tiles on each try. After the last one, the tab is treated as finished.
        const NEW_TILES_WAIT_MS = [1200, 3000, 5000, 8000];
        // active: you pressed Start, so the pages you open are saved and the bar is showing. Nothing is saved otherwise.
        // auto: the switch on the bar is on, so Next is pressed (or the avatar page is scrolled) for you.
        const run = { active: false, auto: false, autoId: 0, kind: null, seen: new Set(), added: 0, reading: false, label: '', message: '', messageFor: '' };
        let listSaveTimer = null;
        let scanBarEl = null;
        let stoppedBarTimer = null;
        let windowEl = null;
        let lastSavedList = '';
        let clearCount = 0;
        const FAVORITE_CHANGE_KEY = 'roblox_favorites_last_change_v1';
        const removedFavorites = new Map(); // what was saved about them, in case one is favorited again
        const unfavorited = new Set(); // their tiles stay on the page until Roblox reloads it, so they aren't saved again
        let lastCategory = { path: null, ids: '' };

        function readSaved(key) {
            try {
                const parsed = JSON.parse(GM_getValue(key, '{}'));
                return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
            } catch {
                return {};
            }
        }

        // Only what's needed to recognise an item is kept. The Archive Viewer's Fetch looks up the rest.
        const keepBasics = ({ key, id, itemType, name, rawType }) => ({ key, id, itemType, name, rawType: rawType || 'Unknown' });

        // Saves items on top of what is stored right now, so another open tab's additions are kept.
        // Returns the keys that weren't saved before.
        function saveItems(kind, items, rentedKeys = []) {
            const { detailsKey } = KINDS[kind];
            const details = readSaved(detailsKey);
            const owned = kind === 'owned' ? readSaved(CACHE_KEY) : null;
            const known = owned || details;
            const newKeys = items.map(it => it.key).filter(key => !known[key]);
            let changed = newKeys.length > 0;

            for (const item of items) {
                // A missing name or category must not blank out a saved one
                const old = details[item.key];
                const next = keepBasics({
                    ...item,
                    name: item.name || old?.name || '',
                    rawType: item.rawType && item.rawType !== 'Unknown' ? item.rawType : old?.rawType,
                });
                if (!old || old.name !== next.name || old.rawType !== next.rawType) {
                    details[item.key] = next;
                    changed = true;
                }
                if (owned) owned[item.key] = true;
            }
            // Rented items stop being yours when the time runs out
            for (const key of owned ? rentedKeys : []) {
                if (!owned[key] && !details[key]) continue;
                delete owned[key];
                delete details[key];
                changed = true;
            }

            if (changed) {
                // Older versions also saved creators and prices
                for (const key of Object.keys(details)) details[key] = keepBasics(details[key]);
                GM_setValue(detailsKey, JSON.stringify(details));
                if (owned) {
                    permanentOwnedCache = owned;
                    GM_setValue(CACHE_KEY, JSON.stringify(owned));
                }
                updateTotals();

                // Two tabs saving at the same instant can overwrite each other, so look again a moment later
                const clearsBefore = clearCount;
                setTimeout(() => {
                    const saved = readSaved(detailsKey);
                    const savedOwned = owned ? readSaved(CACHE_KEY) : null;
                    const missing = items.filter(item => (!saved[item.key] || (savedOwned && !savedOwned[item.key])) && !(kind === 'favorites' && unfavorited.has(item.key)));
                    if (missing.length && clearCount === clearsBefore) saveItems(kind, missing);
                }, 700 + Math.random() * 800);
            }
            return newKeys;
        }

        function noteFavoriteChange(key, on) {
            if (on) unfavorited.delete(key);
            else unfavorited.add(key);
            GM_setValue(FAVORITE_CHANGE_KEY, JSON.stringify({ key, on, at: Date.now() }));
        }

        function forgetFavorite(key) {
            noteFavoriteChange(key, false);
            const details = readSaved(KINDS.favorites.detailsKey);
            if (!details[key]) return;
            removedFavorites.set(key, details[key]);
            delete details[key];
            GM_setValue(KINDS.favorites.detailsKey, JSON.stringify(details));
            updateTotals();
        }

        function savedTotal(kind) {
            return Object.keys(kind === 'owned' ? permanentOwnedCache : readSaved(KINDS[kind].detailsKey)).length;
        }

        // --- Reading the page ---
        // Roblox's list for the open category. The Recommended row below it is a separate list.
        function getListCards() {
            return Array.from(document.querySelectorAll('#assetsItems .item-card-container'));
        }

        // Roblox's item type for each category, so exports use the same type names as other archives.
        // Any other category is saved under the name Roblox shows, and Fetch looks up the exact type.
        const CATEGORY_TYPES = {
            'accessories/head': 'Hat Accessory', 'accessories/face': 'Face Accessory', 'accessories/neck': 'Neck Accessory',
            'accessories/shoulder': 'Shoulder Accessory', 'accessories/front': 'Front Accessory', 'accessories/back': 'Back Accessory',
            'accessories/waist': 'Waist Accessory', 'hair-accessories': 'Hair Accessory', 'dynamic-heads': 'Dynamic Head',
            'tops/t-shirts': 'T-Shirt Accessory', 'tops/shirts': 'Shirt Accessory', 'tops/sweaters': 'Sweater Accessory', 'tops/jackets': 'Jacket Accessory',
            'bottoms/pants': 'Pants Accessory', 'bottoms/shorts': 'Shorts Accessory', 'bottoms/skirts': 'Dress / Skirt Accessory',
            'body/hair': 'Hair Accessory', 'makeup/eyelash-accessory': 'Eyelash Accessory', 'makeup/eyebrow-accessory': 'Eyebrow Accessory',
        };

        // The category highlighted in Roblox's own menu
        function getCategory() {
            const option = document.querySelector('#vertical-menu .menu-option.active');
            const sub = option?.querySelector('.menu-secondary-option.active a');
            const main = option?.querySelector('.menu-option-content');
            const path = ((sub || main)?.getAttribute('href') || '').replace(/^.*#!?\/?/, '');
            const mainName = main?.textContent.trim() || '';
            const subName = sub?.textContent.trim() || '';
            return { path, name: [mainName, subName].filter(Boolean).join(' > '), type: CATEGORY_TYPES[path] || subName || mainName || 'Unknown' };
        }

        function getPageLabel() {
            return document.querySelector('.pager-holder .pager')?.textContent.match(/page\s*[\d,]+/i)?.[0] || '';
        }

        function parseListCard(card, rawType) {
            const link = card.querySelector('a[href*="/catalog/"], a[href*="/bundles/"]');
            const match = (link?.getAttribute('href') || '').match(/\/(catalog|bundles)\/(\d+)/i);
            if (!match) return null; // games, badges, passes...

            const itemType = match[1].toLowerCase() === 'bundles' ? 'Bundle' : 'Asset';
            const nameEl = card.querySelector('.item-card-name');

            return {
                key: `${itemType}_${match[2]}`,
                id: match[2],
                itemType,
                name: (nameEl?.getAttribute('title') || nameEl?.textContent || '').trim(),
                rawType,
            };
        }

        function readList() {
            const kind = getOwnPageKind();
            const cards = kind ? getListCards() : [];
            const { path, type } = getCategory();
            const items = [];
            const rented = [];
            let loading = false;
            for (const card of cards) {
                const item = parseListCard(card, type);
                if (!item || (kind === 'favorites' && unfavorited.has(item.key))) continue;
                // Names come first. The price and the rented badge can take a moment longer.
                if (!item.name || !card.querySelector('.item-card-price')) loading = true;
                if (kind === 'owned' && card.querySelector('.expiration-time-badge')) rented.push(item.key);
                else items.push(item);
            }
            // Right after switching category, the old category's tiles are still on screen for a moment
            const ids = [...items.map(item => item.key), ...rented].join();
            if (path !== lastCategory.path && ids && ids === lastCategory.ids) loading = true;
            else lastCategory = { path, ids };
            return { kind, items, rented, loading, cards: cards.length, text: JSON.stringify([kind, items, rented]) };
        }

        // Roblox's own message when a category is empty or wouldn't load
        function getRobloxMessage() {
            return document.querySelector('.current-items .section-content-off')?.textContent.replace(/\s+/g, ' ').trim().slice(0, 120) || '';
        }

        // --- Avatar page: while saving is on, tiles are saved as Roblox adds them ---
        // Recent is never saved, because it mixes every category together. Roblox keeps its tiles in the
        // page, hidden, while you have another tab open, so only the tab you can see is read.
        const readTiles = new WeakMap(); // tile -> what it held when it was last saved
        let avatarReadTimer = null;

        // Outfits, body settings, and moods don't have item pages, so there is nothing to save in these
        const NO_ITEM_PAGES = new Set([
            'avatars > purchased', 'avatars > creations', 'body > head > heads', 'body > head > mood animations',
            'body > body > scale', 'body > body > skin tone',
        ]);
        const ITEM_LINK_SELECTOR = 'a[href*="/catalog/"], a[href*="/bundles/"]';

        function getAvatarTab() {
            const pane = document.querySelector('.tab-content .tab-pane.active');
            // "Accessories > Head" or "Body > Head > Heads" above the tiles. Other extensions add buttons to the same line.
            const levels = Array.from(document.querySelectorAll('.tab-content .breadcrumb-container > li'))
                .filter(li => !li.querySelector('button'))
                .map(li => li.textContent.trim())
                .filter(Boolean);
            const main = levels[0] || '';
            const sub = levels.length > 1 ? levels[levels.length - 1] : '';
            const name = levels.join(' > ');
            // Covers everything in the Recent menu: Recently Added, Recently Worn, Accessories, Clothing, Expired...
            const isRecent = pane?.id === 'recent' || /^recent\b/i.test(main)
                || Boolean(document.querySelector('#horizontal-tabs > .active [id*="recent" i]'));
            const hasItemPages = !NO_ITEM_PAGES.has(name.toLowerCase()) && pane?.id !== 'bodyColors' && pane?.id !== 'scale';
            const path = (group) => `${group}/${sub}`.toLowerCase().replace(/\s+/g, '-');
            const type = CATEGORY_TYPES[path(main)]
                || (/^clothing$/i.test(main) && (CATEGORY_TYPES[path('tops')] || CATEGORY_TYPES[path('bottoms')]))
                || (/^all\b/i.test(sub) ? '' : sub || main)
                || 'Unknown';
            return { pane: isRecent || !hasItemPages ? null : pane, isRecent, name, type };
        }

        const avatarCards = () => getAvatarTab().pane?.querySelectorAll('.item-card-container') || [];

        function scheduleAvatarRead() {
            refreshStoppedBar();
            if (!run.active || avatarReadTimer) return;
            const { name } = getAvatarTab();
            avatarReadTimer = setTimeout(() => {
                avatarReadTimer = null;
                if (!isAvatarPage()) return;
                // You switched category in between, so give the new tiles a moment to replace the old ones
                if (getAvatarTab().name !== name) scheduleAvatarRead();
                else readAvatarTab();
                refreshScanBar();
            }, AVATAR_SAVE_MS);
        }

        function readAvatarTab(readAgain = false) {
            if (!run.active) return;
            const { type } = getAvatarTab();
            const items = [];
            const rented = [];
            const cards = [];
            for (const card of avatarCards()) {
                const info = extractItemInfo(card);
                if (!info || !card.querySelector(ITEM_LINK_SELECTOR) || card.closest('.recommendations-container')) continue;
                const key = `${info.itemType}_${info.itemId}`;
                const isRented = Boolean(card.querySelector('.expiration-time-badge'));
                const state = `${key}|${isRented}`;
                if (!readAgain && readTiles.get(card) === state) continue;
                // A price means it's for sale, so it isn't one of yours
                if (card.querySelector('.item-card-price .text-robux, .item-card-price .text-robux-tile, .item-card-price .icon-robux-16x16')) continue;
                const nameEl = card.querySelector('.item-card-name');
                const name = (nameEl?.getAttribute('title') || nameEl?.textContent || '').trim();
                if (!name) continue;
                readTiles.set(card, state);
                cards.push(card);
                if (isRented) rented.push(key);
                else items.push({ key, id: info.itemId, itemType: info.itemType, name, rawType: type });
            }
            if (items.length === 0 && rented.length === 0) return;
            saveAndCount('owned', items, rented, cards);
        }

        // "Added!" on the tiles of items that weren't saved before
        function flashAdded(cards, newKeys) {
            const added = new Set(newKeys);
            if (added.size === 0) return;
            for (const card of cards) {
                const info = extractItemInfo(card);
                const key = info ? `${info.itemType}_${info.itemId}` : '';
                if (!added.has(key)) continue;
                card.querySelector('.rwci-added')?.remove();
                const host = card.querySelector('.item-card-thumb-container') || card;
                if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
                const flash = document.createElement('span');
                flash.className = 'rwci-added';
                flash.dataset.key = key;
                flash.textContent = 'Added!';
                host.appendChild(flash);
                setTimeout(() => flash.remove(), ADDED_MS);
            }
        }

        function saveAndCount(kind, items, rented, cards = getListCards()) {
            const newKeys = saveItems(kind, items, rented);
            run.added += newKeys.length;
            flashAdded(cards, newKeys);
            items.forEach(item => run.seen.add(item.key));
            if (!run.auto && items.length) run.message = '';
            refreshScanBar();
        }

        // Saves the page you are on, once two reads in a row match (Roblox reuses tiles when it changes page)
        function scheduleListSave() {
            if (!document.querySelector('.rwci-owned-btn')) syncOwnListPage();
            scheduleUnfavoriteMarks();
            if (isAvatarPage()) {
                scheduleAvatarRead();
                return;
            }
            refreshStoppedBar();
            if (!run.active || run.auto || listSaveTimer) return;
            let before = '';
            let reads = 0;
            const check = () => {
                listSaveTimer = null;
                if (!run.active || run.auto) return;
                const list = readList();
                run.reading = Boolean(list.kind) && list.text !== lastSavedList;
                if (run.reading && list.text === before && (!list.loading || reads > 40)) {
                    lastSavedList = list.text;
                    run.reading = false;
                    saveAndCount(list.kind, list.items, list.rented);
                }
                refreshScanBar();
                if (!run.reading) return;
                before = list.text;
                reads++;
                listSaveTimer = setTimeout(check, TICK_MS);
            };
            listSaveTimer = setTimeout(check, TICK_MS);
        }

        const getOpenCategory = () => (isAvatarPage() ? getAvatarTab().name : getCategory().path);

        // Why the open category can't be saved, or null when it can
        function getCategoryBlock() {
            const nothingHere = (name) => ({
                short: `${name ? `"${name}"` : 'This category'} has nothing to save`,
                reason: `${name ? `"${name}"` : 'This category'} has no Marketplace items to save. Open another category first.`,
            });
            if (isAvatarPage()) {
                const tab = getAvatarTab();
                if (tab.isRecent) return { short: "Recent isn't saved", reason: "Recent isn't saved, because it mixes every category together. Open another category first." };
                // The same goes for any other category where no tile opens an item page
                const cards = avatarCards();
                if (tab.pane && (cards.length === 0 || tab.pane.querySelector(`.item-card-container :is(${ITEM_LINK_SELECTOR})`))) return null;
                const label = tab.name ? `"${tab.name}"` : 'This category';
                return { short: `${label} can't be saved`, reason: `${label} can't be saved, because nothing in it has its own item page. Open another category first.` };
            }
            const { path, name } = getCategory();
            return /^(badges|game-passes|places|private-servers)(\/|$)/.test(path) ? nothingHere(name) : null;
        }

        // --- Start, Auto & Stop ---
        function startSaving() {
            if (run.active || unfav.on || getCategoryBlock()) return;
            run.added = 0;
            run.seen.clear();
            continueSaving();
        }

        // Start on the bar after Stop: picks up where you left off, so the counts carry on
        function continueSaving() {
            const kind = getOwnPageKind();
            if (!kind || run.active || unfav.on || getCategoryBlock()) return;
            Object.assign(run, { active: true, auto: false, kind, reading: true, label: '', message: '' });
            lastSavedList = '';
            closeWindow();
            showScanBar();
            if (isAvatarPage()) readAvatarTab(true);
            else scheduleListSave();
        }

        function stopSaving() {
            if (!run.active) return;
            if (isAvatarPage()) readAvatarTab(); // tiles that arrived a moment ago
            Object.assign(run, { active: false, auto: false, message: 'Stopped' });
            showScanBar();
        }

        function setAuto(on) {
            if (!run.active || run.auto === on) return;
            Object.assign(run, { auto: on, autoId: run.autoId + 1, label: '', message: '' });
            if (on) runAuto(run.autoId);
            else scheduleListSave();
            refreshScanBar();
        }

        async function runAuto(id) {
            // False as soon as you turn Auto off, press Stop, or leave the page
            const isLive = () => run.active && run.auto && run.autoId === id;
            const message = await (isAvatarPage() ? scrollAvatarTab(isLive) : goThroughPages(isLive));
            if (!isLive()) return;
            Object.assign(run, { auto: false, message, messageFor: getOpenCategory() });
            if (message === CHANGED_CATEGORY) {
                setTimeout(() => {
                    if (run.message === message) run.message = '';
                    refreshScanBar();
                }, 5000);
            }
            refreshScanBar();
            scheduleListSave();
        }

        // --- Going through the pages ---
        function getNextButton() {
            const btn = document.querySelector('.pager-holder .pager-next button, .pager-holder .pager-next a');
            if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true' || btn.closest('.pager-next').classList.contains('disabled')) return null;
            return btn;
        }

        // Resolves true once check() passes, false when time runs out or Auto is turned off.
        // Time is counted in checks, because browsers slow timers down in tabs you aren't looking at.
        async function waitFor(isLive, ms, check) {
            for (let waited = 0; isLive(); waited += TICK_MS) {
                if (check()) return true;
                if (waited >= ms) return false;
                await new Promise(done => setTimeout(done, TICK_MS));
            }
            return false;
        }

        // Waits for the open page to finish loading and returns it, or null if it never does.
        // oldText is the previous page, which stays on screen for a moment after pressing Next.
        async function waitForLoadedList(isLive, oldText = null) {
            let before = '';
            let steady = 0;
            let list = null;
            const ready = await waitFor(isLive, PAGE_WAIT_MS, () => {
                list = readList();
                steady = list.text === before ? steady + 1 : 0;
                before = list.text;
                if (list.cards === 0 && getRobloxMessage() && steady >= 3000 / TICK_MS) return true;
                // Some tiles never get a price, so a page that stays the same for 5 seconds counts as loaded too
                return list.cards > 0 && list.text !== oldText && steady >= (list.loading ? 5000 / TICK_MS : 3);
            });
            return ready && list.cards > 0 ? list : null;
        }

        // Resolves with what to show on the bar once there is nothing left to do
        async function goThroughPages(isLive) {
            const { kind } = run;
            const category = getCategory().path;
            const changedCategory = () => getOwnPageKind() !== kind || getCategory().path !== category;
            const failed = (otherwise) => (getRobloxMessage() ? `Roblox says: ${getRobloxMessage()}` : otherwise);

            let list = await waitForLoadedList(isLive);
            if (!list) return changedCategory() ? CHANGED_CATEGORY : failed('No items found on this page');
            while (isLive()) {
                if (changedCategory()) return CHANGED_CATEGORY;
                if (!list.items.length && !list.rented.length) return 'No Marketplace items on this page';
                lastSavedList = list.text;
                saveAndCount(kind, list.items, list.rented);

                // Roblox can grey out Next for a moment while a page loads, so make sure it stays that way
                const hasNext = await waitFor(isLive, 1500, () => Boolean(getNextButton()));
                if (hasNext) await waitFor(isLive, PAUSE_BETWEEN_PAGES_MS, () => false);
                if (!isLive()) break;
                if (changedCategory()) return CHANGED_CATEGORY;
                // You may have changed page yourself just now, so read that one instead of skipping past it
                const movedOn = readList().text !== list.text;
                if (!hasNext && !movedOn) return 'Done, that was the last page';
                if (!movedOn) getNextButton()?.click();
                list = await waitForLoadedList(isLive, movedOn ? null : list.text);
                if (!list) return changedCategory() ? CHANGED_CATEGORY : failed('Roblox stopped loading pages, turn Auto on to continue from here');
            }
            return '';
        }

        // --- Scrolling the avatar page ---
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

        // Like waitFor, but time in a background tab doesn't count, since Roblox may not load tiles there.
        // Resolves false only when Auto was turned off.
        async function waitWhileVisible(isLive, ms, check = () => false) {
            const { label } = run;
            for (let waited = 0; waited < ms && isLive();) {
                if (!document.hidden && check()) return true;
                await new Promise(done => setTimeout(done, TICK_MS));
                if (!isLive()) return false;
                if (!document.hidden) waited += TICK_MS;
                run.label = document.hidden ? 'Paused until you come back to this tab' : label;
                refreshScanBar();
            }
            run.label = label;
            return isLive();
        }

        async function scrollAvatarTab(isLive) {
            const tab = getAvatarTab();
            const changedTab = () => getAvatarTab().name !== tab.name;
            readAvatarTab();

            let tries = 0;
            while (isLive() && !changedTab() && tries < NEW_TILES_WAIT_MS.length) {
                const before = tileSignature();
                const hasNewTiles = () => tileSignature() !== before;
                run.label = tries > 1 ? 'Looking for more' : 'Scrolling';

                // Roblox can ignore the bottom being reached while it is still loading, so leave it and come back
                if (tries > 0) {
                    scrollTiles(1.5);
                    if (!await waitWhileVisible(isLive, 450)) break;
                }
                scrollTiles();
                if (!await waitWhileVisible(isLive, THUMBNAIL_WAIT_MS, () => hasNewTiles() || visibleThumbnailsLoaded())) break;
                if (!await waitWhileVisible(isLive, NEW_TILES_WAIT_MS[tries], hasNewTiles)) break;

                if (hasNewTiles()) {
                    tries = 0;
                    if (!await waitWhileVisible(isLive, PAUSE_BETWEEN_SCROLLS_MS)) break;
                } else {
                    tries++;
                }
            }

            if (changedTab()) return CHANGED_CATEGORY;
            if (isLive()) readAvatarTab();
            return 'Done, no more items to load';
        }

        // --- Button, floating bar & window ---
        function makeButton(label, cls, title, onClick) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `rwci-btn ${cls}`;
            btn.textContent = label;
            btn.title = title;
            btn.addEventListener('click', onClick);
            return btn;
        }

        // Keeps the button and the hidden "Get More" in step with the page you are on
        function syncOwnListPage() {
            const kind = window.self === window.top ? getOwnPageKind() : null;
            const page = isAvatarPage() ? 'avatar' : KINDS[kind]?.page;
            document.body.classList.toggle('rwci-own-list', Boolean(kind));
            let btn = document.querySelector('.rwci-owned-btn');
            if (!kind || (btn && btn.dataset.page !== page)) {
                // Left the page, so whatever was open or running there ends
                Object.assign(run, { active: false, auto: false });
                exitUnfavorite();
                closeWindow();
                closeScanBar();
                btn?.remove();
                btn = null;
            }
            if (!kind || btn) return;

            const header = document.querySelector('.header-content');
            const list = document.querySelector('#assetsItems');
            const avatarPanel = page === 'avatar'
                ? document.querySelector('.left-wrapper') || document.querySelector('.redraw-avatar')?.parentElement
                : null;
            if (page === 'avatar' ? !avatarPanel : (!header && !list)) return;

            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'rwci-owned-btn';
            btn.dataset.kind = kind;
            btn.dataset.page = page;
            btn.title = 'Save the items in your categories, or export and import what is saved';
            btn.innerHTML = `${ICONS[KINDS[kind].icon]}<span>Cached ${KINDS[kind].label}</span><span class="rwci-owned-total"></span>`;
            btn.addEventListener('click', openWindow);
            if (avatarPanel) {
                // Under the other buttons below your avatar, when there are any
                const above = ['.rail-avatar-lists-btn', '.rovalra-advanced-avatar-btn', '.redraw-avatar']
                    .map(selector => avatarPanel.querySelector(`:scope > ${selector}`)).find(Boolean);
                if (above) above.insertAdjacentElement('afterend', btn);
                else avatarPanel.appendChild(btn);
            } else if (header) header.appendChild(btn);
            else list.insertAdjacentElement('beforebegin', btn);
            updateTotals();
        }

        function updateTotals() {
            const btn = document.querySelector('.rwci-owned-btn');
            const totalEl = btn?.querySelector('.rwci-owned-total');
            if (totalEl) {
                const total = savedTotal(btn.dataset.kind);
                totalEl.textContent = total ? total.toLocaleString() : '';
            }
            windowEl?.querySelectorAll('.rwci-section[data-kind]').forEach(section => {
                section.querySelector('.rwci-count').textContent = `${savedTotal(section.dataset.kind).toLocaleString()} saved`;
            });
        }

        function closeScanBar() {
            scanBarEl?.remove();
            scanBarEl = null;
        }

        // What the bar says before the counts
        function getScanStatus() {
            if (!run.active) return getCategoryBlock() ? `${run.message}. ${getCategoryBlock().short}` : run.message;
            if (run.auto) return run.label || getPageLabel() || 'Going through the pages';
            const block = getCategoryBlock();
            if (block) return block.short;
            if (run.message && run.messageFor === getOpenCategory()) return run.message;
            if (isAvatarPage()) return 'Saving as you scroll';
            if (run.reading) return 'Reading this page';
            if (getListCards().length === 0) return getRobloxMessage() ? `Roblox says: ${getRobloxMessage()}` : 'Nothing to save on this page';
            return `${getPageLabel() || 'This page'} saved`;
        }

        function refreshScanBar() {
            const textEl = scanBarEl?.querySelector('.rwci-scan-text');
            if (!textEl) return;
            const text = `${getScanStatus()} · ${run.seen.size.toLocaleString()} checked · ${run.added.toLocaleString()} new`;
            if (textEl.textContent !== text) textEl.textContent = text;

            const block = getCategoryBlock();
            const startBtn = scanBarEl.querySelector('.rwci-bar-start');
            if (startBtn) {
                startBtn.disabled = Boolean(block);
                startBtn.title = block?.reason || 'Keep saving the items on the pages you open';
            }
            const autoBtn = scanBarEl.querySelector('.rwci-auto');
            if (!autoBtn) return;
            const label = `Auto: ${run.auto ? 'On' : 'Off'}`;
            if (autoBtn.textContent !== label) autoBtn.textContent = label;
            autoBtn.setAttribute('aria-checked', String(run.auto));
            autoBtn.classList.toggle('rwci-go', run.auto);
            autoBtn.disabled = Boolean(block) && !run.auto;
            autoBtn.title = block?.reason || (isAvatarPage() ? 'Scroll to the end of this category for you' : 'Press Next for you until the last page');
        }

        // After Stop nothing is read, but Start still has to follow the category you have open
        function refreshStoppedBar() {
            if (run.active || !scanBarEl || stoppedBarTimer) return;
            stoppedBarTimer = setTimeout(() => {
                stoppedBarTimer = null;
                refreshScanBar();
            }, AVATAR_SAVE_MS);
        }

        function showScanBar() {
            if (!getOwnPageKind()) return;
            closeScanBar();
            scanBarEl = document.createElement('div');
            scanBarEl.className = 'rwci-scan-bar';
            scanBarEl.innerHTML = `<span class="rwci-scan-info">${ICONS[KINDS[run.kind].icon]}<span class="rwci-scan-text"></span></span><span class="rwci-actions"></span>`;
            const actions = scanBarEl.querySelector('.rwci-actions');
            if (run.active) {
                const autoBtn = makeButton('', 'rwci-auto', '', () => setAuto(!run.auto));
                autoBtn.setAttribute('role', 'switch');
                actions.append(autoBtn, makeButton('Stop', 'rwci-danger', 'Stop saving. Everything found so far stays saved', stopSaving));
            } else {
                actions.append(
                    makeButton('Start', 'rwci-go rwci-bar-start', '', continueSaving),
                    makeButton('Close', '', 'Close this bar', closeScanBar),
                );
            }
            document.body.appendChild(scanBarEl);
            refreshScanBar();
        }

        function closeWindow() {
            windowEl?.remove();
            windowEl = null;
        }

        function openWindow() {
            const pageKind = getOwnPageKind();
            if (!pageKind) return;
            closeWindow();
            if (!run.active) closeScanBar();
            windowEl = document.createElement('div');
            windowEl.className = 'rwci-backdrop';
            windowEl.innerHTML = `<div class="rwci-window" role="dialog" aria-modal="true" aria-label="Inventory and Favorites"><div class="rwci-window-head">${ICONS.owned}<span>Inventory &amp; Favorites</span></div></div>`;
            const box = windowEl.firstElementChild;
            box.querySelector('.rwci-window-head').append(makeButton('Close', '', 'Close this window', closeWindow));
            // The page you are on goes first
            for (const kind of [pageKind, pageKind === 'owned' ? 'favorites' : 'owned']) box.append(buildSection(kind, kind === pageKind));
            windowEl.addEventListener('mousedown', (e) => {
                if (e.target === windowEl) closeWindow();
            });
            document.body.appendChild(windowEl);
            updateTotals();
        }

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && windowEl) closeWindow();
        });

        function buildSection(kind, isThisPage) {
            const { label, page, icon, detailsKey } = KINDS[kind];
            const section = document.createElement('div');
            section.className = 'rwci-section';
            section.dataset.kind = kind;
            section.innerHTML = `<div class="rwci-section-head">${ICONS[icon]}<span>${label}</span><span class="rwci-count"></span></div><div class="rwci-note"></div><div class="rwci-actions"></div><div class="rwci-note rwci-result" role="status"></div>`;
            const note = section.querySelector('.rwci-note');
            const actions = section.querySelector('.rwci-actions');
            const result = section.querySelector('.rwci-result');

            const showActions = () => {
                actions.textContent = '';
                const addPageLink = (to, text) => {
                    const userId = getCurrentUserId();
                    const link = document.createElement('a');
                    link.className = 'rwci-btn';
                    link.href = to === 'avatar' ? '/my/avatar' : `/users/${userId ? `${userId}/` : ''}${to}`;
                    link.textContent = text;
                    actions.append(link);
                };
                // A grayed out Start always says why
                const onAvatar = isThisPage && isAvatarPage();
                const category = onAvatar ? getAvatarTab().name : getCategory().name;
                let blocked = '';
                if (!isThisPage) blocked = `Start only works on your ${kind === 'owned' ? 'Inventory or Avatar page' : 'Favorites page'}, so open that first.`;
                else if (unfav.on) blocked = 'You are picking items to unfavorite. Press Exit on the bar at the bottom of the page first.';
                else if (run.active) blocked = 'Already saving. Use the bar at the bottom of the page to turn Auto on or to stop.';
                else blocked = getCategoryBlock()?.reason || '';

                const startBtn = makeButton('Start', 'rwci-go', blocked || 'Save the items on the pages you open', startSaving);
                startBtn.disabled = Boolean(blocked);
                actions.append(startBtn);
                note.textContent = blocked || `Start saves ${category ? `"${category}"` : 'the category you have open'} and any other category you open, as you go. To have it ${onAvatar ? 'scroll' : 'press Next'} for you, turn on Auto in the bar that appears.`;
                if (!isThisPage) {
                    addPageLink(page, `Go to ${label}`);
                } else if (onAvatar) {
                    addPageLink('inventory', 'Go to Inventory');
                } else if (kind === 'owned' && getRobloxMessage() && !blocked) {
                    note.textContent = `Roblox says "${getRobloxMessage()}" If this category won't load, you can save it from your avatar page instead.`;
                    addPageLink('avatar', 'Go to Avatar Page');
                }
                if (kind === 'favorites') {
                    const why = run.active ? 'Press Stop on the bar at the bottom of the page first' : unfav.on ? 'Already picking items. Use the bar at the bottom of the page.' : '';
                    const unfavBtn = makeButton('Unfavorite Items', '', why || 'Pick items on this page, then unfavorite them all at once', enterUnfavorite);
                    unfavBtn.disabled = Boolean(why);
                    actions.append(unfavBtn);
                }
                // Owned items saved by older versions have no name until they are seen again
                const withDetails = Object.keys(readSaved(detailsKey)).length;
                const withoutDetails = savedTotal(kind) - withDetails;
                if (withoutDetails > 0) note.textContent += ` ${withoutDetails.toLocaleString()} from before have no name yet, so they are left out of exports until you go through their category.`;
                if (savedTotal(kind) === 0) note.textContent += ' Nothing is saved yet, so there is nothing to export or clear.';

                const exportBtn = makeButton('Export', '', `Save your ${label.toLowerCase()} to a file, which the Archive Viewer can open`, () => {
                    result.textContent = `Exported ${exportItems(kind).toLocaleString()} items.`;
                });
                exportBtn.disabled = withDetails === 0;
                if (exportBtn.disabled) exportBtn.title = 'Nothing to export yet';
                const clearBtn = makeButton('Clear', '', `Forget everything saved under ${label}`, () => {
                    actions.textContent = '';
                    note.textContent = `Forget all ${savedTotal(kind).toLocaleString()} items saved under ${label}?`;
                    actions.append(
                        makeButton('Clear', 'rwci-danger', 'This cannot be undone', () => { clearItems(kind); showActions(); result.textContent = 'Cleared.'; }),
                        makeButton('Cancel', '', 'Keep them', showActions),
                    );
                });
                clearBtn.disabled = savedTotal(kind) === 0;
                if (clearBtn.disabled) clearBtn.title = 'Nothing to clear yet';
                actions.append(exportBtn, makeButton('Import', '', `Add items from an exported ${label} file`, () => pickImportFile(kind, (message) => {
                    showActions();
                    result.textContent = message;
                })), clearBtn);
            };
            showActions();
            return section;
        }

        function clearItems(kind) {
            clearCount++;
            GM_setValue(KINDS[kind].detailsKey, '{}');
            if (kind === 'owned') {
                permanentOwnedCache = {};
                GM_setValue(CACHE_KEY, '{}');
                rescanAllCards();
            }
            updateTotals();
        }

        // --- Unfavorite several items at once ---
        const UNFAVORITE_GAP_MS = 600;
        const UNFAVORITE_SLOW_GAP_MS = 1200; // after Roblox has asked to slow down
        const RATE_LIMIT_WAITS_MS = [5000, 10000, 20000, 35000, 60000];
        const unfav = { on: false, running: false, cancel: false, slow: false, gap: UNFAVORITE_GAP_MS, picked: new Map(), message: '', marksTimer: null };
        let unfavBarEl = null;
        let csrfToken = '';

        // The tile's item, or null when Roblox has no item page for it (outfits, badges, experiences...)
        function getTileItem(card) {
            const info = card.querySelector(ITEM_LINK_SELECTOR) ? extractItemInfo(card) : null;
            return info ? { key: `${info.itemType}_${info.itemId}`, id: info.itemId, itemType: info.itemType } : null;
        }

        const getPageTiles = () => Array.from(isAvatarPage()
            ? document.querySelectorAll('.tab-content .tab-pane.active .item-card-container')
            : getListCards());

        function enterUnfavorite() {
            if (unfav.on || run.active || !getOwnPageKind()) return;
            Object.assign(unfav, { on: true, message: '' });
            closeWindow();
            closeScanBar();
            document.body.classList.add('rwci-unfav-mode');
            refreshUnfavorite();
        }

        function exitUnfavorite() {
            if (!unfav.on) return;
            Object.assign(unfav, { on: false, cancel: unfav.running, message: '' });
            unfav.picked.clear();
            document.body.classList.remove('rwci-unfav-mode');
            refreshUnfavorite();
        }

        // Roblox reuses tiles for other items, so the red outlines are matched to the picked items again
        function scheduleUnfavoriteMarks() {
            if (!unfav.on || unfav.marksTimer) return;
            unfav.marksTimer = setTimeout(() => {
                unfav.marksTimer = null;
                markPickedTiles();
            }, 50);
        }

        function markPickedTiles() {
            document.querySelectorAll('[data-rwci-picked]').forEach(card => {
                if (!unfav.on || !unfav.picked.has(getTileItem(card)?.key)) card.removeAttribute('data-rwci-picked');
            });
            if (!unfav.on || unfav.picked.size === 0) return;
            for (const card of getPageTiles()) {
                if (unfav.picked.has(getTileItem(card)?.key)) card.setAttribute('data-rwci-picked', '');
            }
        }

        function refreshUnfavorite() {
            markPickedTiles();
            unfavBarEl?.remove();
            unfavBarEl = null;
            if (!unfav.on) return;

            const count = unfav.picked.size;
            unfavBarEl = document.createElement('div');
            unfavBarEl.className = `rwci-scan-bar rwci-unfav-bar${unfav.slow ? ' rwci-slow' : ''}`;
            unfavBarEl.innerHTML = `<span class="rwci-scan-info">${ICONS.starOff}<span class="rwci-scan-text" role="status"></span></span><span class="rwci-actions"></span>`;
            unfavBarEl.querySelector('.rwci-scan-text').textContent = unfav.message
                || (count ? `${count.toLocaleString()} selected` : 'Click the items you want to unfavorite');
            // The buttons move as the text changes, so a double-click's second click could land on another button
            unfavBarEl.addEventListener('click', e => {
                if (e.detail > 1) e.stopPropagation();
            }, true);
            const actions = unfavBarEl.querySelector('.rwci-actions');
            if (unfav.running) {
                actions.append(makeButton('Stop', 'rwci-danger', 'Items already unfavorited stay that way', () => { unfav.cancel = true; }));
            } else {
                const goBtn = makeButton(count ? `Unfavorite (${count.toLocaleString()})` : 'Unfavorite', 'rwci-danger', 'Unfavorite the selected items on Roblox', unfavoritePicked);
                const clearBtn = makeButton('Clear', '', 'Deselect everything', () => {
                    unfav.picked.clear();
                    unfav.message = '';
                    refreshUnfavorite();
                });
                goBtn.disabled = count === 0;
                clearBtn.disabled = count === 0;
                const loadedBtn = makeButton('Select Loaded', '', 'Select every item loaded on this page so far. Scroll down or change page for more.', selectLoaded);
                actions.append(goBtn, loadedBtn, clearBtn, makeButton('Exit', '', 'Stop picking items', exitUnfavorite));
            }
            document.body.appendChild(unfavBarEl);
        }

        // Tiles hidden by a filter or another script are left out, so you never unfavorite something you can't see
        function selectLoaded() {
            const before = unfav.picked.size;
            for (const card of getPageTiles()) {
                const item = card.getClientRects().length ? getTileItem(card) : null;
                if (item && !unfavorited.has(item.key)) unfav.picked.set(item.key, item);
            }
            unfav.message = unfav.picked.size > before ? '' : 'Nothing else to select here';
            refreshUnfavorite();
        }

        function setUnfavoriteText(text, slow = false) {
            unfav.message = text;
            unfav.slow = slow;
            const textEl = unfavBarEl?.querySelector('.rwci-scan-text');
            if (!textEl) return;
            if (textEl.textContent !== text) textEl.textContent = text;
            unfavBarEl.classList.toggle('rwci-slow', slow);
        }

        // "Unfavorited" on the item's tile for a few seconds
        function flashOnTile(key, text, isError = false) {
            for (const card of getPageTiles()) {
                if (getTileItem(card)?.key !== key) continue;
                card.querySelector('.rwci-added')?.remove();
                const host = card.querySelector('.item-card-thumb-container') || card;
                if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
                const flash = document.createElement('span');
                flash.className = `rwci-added${isError ? ' rwci-failed' : ''}`;
                flash.textContent = text;
                host.appendChild(flash);
                setTimeout(() => flash.remove(), ADDED_MS);
            }
        }

        // Resolves false when you press Stop or leave the page
        async function waitUnlessStopped(ms, onSecond) {
            const end = Date.now() + ms;
            while (!unfav.cancel) {
                const left = end - Date.now();
                if (left <= 0) return true;
                onSecond?.(Math.ceil(left / 1000));
                await new Promise(done => setTimeout(done, Math.min(250, left)));
            }
            return false;
        }

        async function sendUnfavorite(userId, item) {
            const url = `https://catalog.roblox.com/v1/favorites/users/${userId}/${item.itemType === 'Bundle' ? 'bundles' : 'assets'}/${item.id}/favorite`;
            const send = () => fetch(url, { method: 'DELETE', credentials: 'include', headers: csrfToken ? { 'x-csrf-token': csrfToken } : {} });
            let res = await send();
            // Roblox hands out a security token with the first refusal
            if (res.status === 403 && res.headers.has('x-csrf-token')) {
                csrfToken = res.headers.get('x-csrf-token');
                res = await send();
            }
            return res;
        }

        // Some pages don't say whose account this is, so Roblox is asked instead
        async function findUserId() {
            const pageId = getCurrentUserId();
            if (pageId) return pageId;
            try {
                const res = await fetch('https://users.roblox.com/v1/users/authenticated', { credentials: 'include' });
                const id = res.ok ? String((await res.json())?.id ?? '') : '';
                return /^[1-9]\d*$/.test(id) ? id : null;
            } catch {
                return null;
            }
        }

        // 'done', 'notFavorite', 'busy' (still rate limited), 'failed', or 'stopped'
        async function unfavoriteItem(userId, item, progress) {
            let networkErrors = 0;
            for (let limited = 0; !unfav.cancel;) {
                let res;
                try {
                    res = await sendUnfavorite(userId, item);
                } catch {
                    if (++networkErrors > 2) return 'failed';
                    await waitUnlessStopped(1500);
                    continue;
                }
                if (res.ok) return 'done';
                if (res.status === 429) {
                    if (limited >= RATE_LIMIT_WAITS_MS.length) return 'busy';
                    const asked = Number(res.headers.get('retry-after')) * 1000;
                    const wait = asked > 0 ? Math.min(120000, Math.max(1000, asked)) : RATE_LIMIT_WAITS_MS[limited];
                    limited++;
                    unfav.gap = UNFAVORITE_SLOW_GAP_MS;
                    await waitUnlessStopped(wait, sec => setUnfavoriteText(`Roblox is limiting requests, trying again in ${sec}s · ${progress}`, true));
                    setUnfavoriteText(`Unfavoriting ${progress}`);
                    continue;
                }
                const error = (await res.json().catch(() => null))?.errors?.[0];
                const notFavorite = res.status === 409
                    || (res.status === 400 && (Number(error?.code) === 6 || /not\s*favorit|does not exist|doesn't exist/i.test(error?.message || '')));
                return notFavorite ? 'notFavorite' : 'failed';
            }
            return 'stopped';
        }

        async function unfavoritePicked() {
            if (unfav.running || unfav.picked.size === 0) return;
            const queue = [...unfav.picked.values()];
            const count = { done: 0, notFavorite: 0, busy: 0, failed: 0, stopped: 0 };
            Object.assign(unfav, { running: true, cancel: false, gap: UNFAVORITE_GAP_MS, message: 'Starting...' });
            refreshUnfavorite();
            const userId = await findUserId();
            if (!userId || unfav.cancel) {
                const message = !unfav.on ? '' : unfav.cancel ? 'Stopped' : "Couldn't tell which account you're on. Check that you're signed in and try again";
                Object.assign(unfav, { running: false, cancel: false, message });
                refreshUnfavorite();
                return;
            }
            for (const [i, item] of queue.entries()) {
                const progress = `${(i + 1).toLocaleString()} of ${queue.length.toLocaleString()}`;
                unfav.message = `Unfavoriting ${progress}`;
                refreshUnfavorite();
                const result = await unfavoriteItem(userId, item, progress);
                count[result]++;
                if (result === 'done' || result === 'notFavorite') {
                    forgetFavorite(item.key);
                    unfav.picked.delete(item.key);
                    flashOnTile(item.key, result === 'done' ? 'Unfavorited' : "Wasn't a favorite");
                } else if (result !== 'stopped') {
                    flashOnTile(item.key, 'Failed', true);
                }
                if (unfav.cancel || (i < queue.length - 1 && !await waitUnlessStopped(unfav.gap))) break;
            }

            const stopped = unfav.cancel && count.done + count.notFavorite + count.busy + count.failed < queue.length;
            const left = count.busy + count.failed;
            Object.assign(unfav, {
                running: false,
                cancel: false,
                slow: false,
                message: unfav.on ? [
                    stopped && 'Stopped',
                    `${count.done.toLocaleString()} unfavorited`,
                    count.notFavorite && `${count.notFavorite.toLocaleString()} ${count.notFavorite === 1 ? "wasn't a favorite" : "weren't favorites"}`,
                    left && `${left.toLocaleString()} failed, still selected`,
                ].filter(Boolean).join(' · ') : '',
            });
            refreshUnfavorite();
        }

        // While picking, clicking a tile selects it instead of opening its page or putting it on
        document.addEventListener('click', (e) => {
            if (!unfav.on || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
            const card = e.target.closest?.('.item-card-container');
            if (!card || !getPageTiles().includes(card)) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            if (unfav.running) return;
            const item = getTileItem(card);
            unfav.message = item ? '' : "This one can't be unfavorited here";
            if (item && !unfav.picked.delete(item.key)) unfav.picked.set(item.key, item);
            refreshUnfavorite();
        }, true);

        // --- The star on an item's page ---
        // Once you have saved favorites, clicking the star adds or removes that item. It only looks at how the
        // star changes after your click, so if Roblox turns it back because something failed, this follows.
        const STAR_WATCH_MS = 15000;
        let starObserver = null;
        let starTimer = null;

        function watchStar(box) {
            const isOn = () => box.querySelector('#favorite-icon')?.classList.contains('favorited');
            clearTimeout(starTimer);
            starTimer = setTimeout(() => {
                starObserver?.disconnect();
                starObserver = null;
            }, STAR_WATCH_MS);
            if (starObserver) return;
            let wasOn = isOn();
            starObserver = new MutationObserver(() => {
                const on = isOn();
                if (on === undefined || on === wasOn) return;
                wasOn = on;
                starChanged(box, on);
            });
            starObserver.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
        }

        function starChanged(box, on) {
            const id = box.dataset.assetId || '';
            if (!/^\d+$/.test(id)) return;
            const itemType = /^bundle$/i.test(box.dataset.itemType || '') ? 'Bundle' : 'Asset';
            const key = `${itemType}_${id}`;
            const before = savedTotal('favorites');
            if (!on) {
                forgetFavorite(key);
            } else {
                noteFavoriteChange(key, true);
                if (before === 0 && !removedFavorites.has(key)) return; // you haven't saved your favorites
                // Only the title's own text, since other extensions add icons to it
                const title = document.querySelector('.item-details-name-row h1');
                const name = Array.from(title?.childNodes || []).filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join('').trim();
                saveItems('favorites', [removedFavorites.get(key) || { key, id, itemType, name, rawType: 'Unknown' }]);
            }
            if (savedTotal('favorites') !== before) flashByThumbnail(on ? 'Added!' : 'Removed');
        }

        function flashByThumbnail(text) {
            const host = document.querySelector('#item-thumbnail-container-frontend .item-details-thumbnail-container');
            if (!host) return;
            host.querySelector('.rwci-added')?.remove();
            if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
            const flash = document.createElement('span');
            flash.className = 'rwci-added';
            flash.textContent = text;
            host.appendChild(flash);
            setTimeout(() => flash.remove(), ADDED_MS);
        }

        document.addEventListener('click', (e) => {
            const box = e.target.closest?.('#toggle-favorite')?.closest('#favorites-button');
            if (box) watchStar(box);
        }, true);

        if (typeof GM_addValueChangeListener === 'function') {
            GM_addValueChangeListener(KINDS.favorites.detailsKey, updateTotals);
            // Another tab's change, so this tab doesn't save a tile that is no longer a favorite
            GM_addValueChangeListener(FAVORITE_CHANGE_KEY, (_name, _oldVal, newVal) => {
                const { key, on } = JSON.parse(newVal || '{}');
                if (on) unfavorited.delete(key);
                else if (key) unfavorited.add(key);
            });
        }

        // --- Export & import ---
        function exportItems(kind) {
            const items = Object.values(readSaved(KINDS[kind].detailsKey)).map(item => ({
                ...keepBasics(item),
                source: kind,
                url: `https://www.roblox.com/${item.itemType === 'Bundle' ? 'bundles' : 'catalog'}/${item.id}`,
            }));
            const exportedAt = new Date().toISOString();
            const blob = new Blob([JSON.stringify({ format: KINDS[kind].format, exportedAt, count: items.length, items })], { type: 'application/json' });
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = `${KINDS[kind].fileName}_${exportedAt.slice(0, 10)}_${items.length}.json`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(link.href), 10000);
            return items.length;
        }

        // Files can come from anyone, so only known fields are kept, and only in the shape they should have
        function cleanImportedItem(raw) {
            const id = String(raw?.id ?? '');
            if (!/^\d{1,20}$/.test(id)) return null;
            const itemType = raw.itemType === 'Bundle' ? 'Bundle' : 'Asset';
            return {
                key: `${itemType}_${id}`,
                id,
                itemType,
                name: typeof raw.name === 'string' ? raw.name.slice(0, 200) : '',
                rawType: typeof raw.rawType === 'string' ? raw.rawType.slice(0, 40) : 'Unknown',
            };
        }

        function pickImportFile(kind, onDone) {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.json,application/json';
            input.addEventListener('change', async () => {
                const file = input.files?.[0];
                if (!file) return;
                try {
                    const parsed = JSON.parse(await file.text());
                    const otherKind = Object.keys(KINDS).find(k => k !== kind);
                    if (parsed?.format === KINDS[otherKind].format) {
                        onDone(`That is the ${KINDS[otherKind].label} file, so nothing was added. Use Import under ${KINDS[otherKind].label} instead.`);
                        return;
                    }
                    if (parsed?.format !== KINDS[kind].format || !Array.isArray(parsed.items)) {
                        onDone(`That is not an exported ${KINDS[kind].label} file, so nothing was added.`);
                        return;
                    }
                    const items = parsed.items.map(cleanImportedItem).filter(Boolean);
                    // What you saved from the page yourself wins over what the file says
                    const existing = readSaved(KINDS[kind].detailsKey);
                    const added = saveItems(kind, items.map(item => (existing[item.key]?.name ? existing[item.key] : item))).length;
                    onDone(`Imported ${items.length.toLocaleString()} items, ${added.toLocaleString()} of them new.`);
                } catch {
                    onDone('That file could not be read, so nothing was added.');
                }
            });
            input.click();
        }

        refreshCartCache(false);
        ensureHideOwnedButtons();
        document.querySelectorAll('.item-card-container, .item-card').forEach(observeCard);

        syncOwnListPage();
        if (getOwnPageKind()) scheduleListSave();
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
