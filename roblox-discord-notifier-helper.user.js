// ==UserScript==
// @name         Roblox Discord Notifier Helper
// @namespace    roblox-discord-notifier-helper
// @version      2.1.0
// @description  Adds two header buttons on Roblox item & bundle pages: one copies the Asset/Bundle ID, the other copies formatted Discord notifier templates (Ripoffs, Notable, Addons).
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-discord-notifier-helper.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-discord-notifier-helper.user.js
// @match        *://*.roblox.com/*
// @noframes
// @grant        GM_addStyle
// @grant        GM_setClipboard
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // =========================================================================
    // 1. CONFIG & ICONS
    // =========================================================================
    const COPY_BTN_ID = 'rdnh-header-copy-btn';
    const DISCORD_BTN_ID = 'rdnh-header-discord-btn';

    const ICONS = {
        copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
        // Discord icon from Tabler Icons (MIT License, Copyright (c) 2020-2026 Paweł Kuna)
        discord: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 12a1 1 0 1 0 2 0a1 1 0 0 0 -2 0"></path><path d="M14 12a1 1 0 1 0 2 0a1 1 0 0 0 -2 0"></path><path d="M15.5 17c0 1 1.5 3 2 3c1.5 0 2.833 -1.667 3.5 -3c.667 -1.667 .5 -5.833 -1.5 -11.5c-1.457 -1.015 -3 -1.34 -4.5 -1.5l-.972 1.923a11.913 11.913 0 0 0 -4.053 0l-.975 -1.923c-1.5 .16 -3.043 .485 -4.5 1.5c-2 5.667 -2.167 9.833 -1.5 11.5c.667 1.333 2 3 3.5 3c.5 0 2 -2 2 -3"></path><path d="M7 16.5c3.5 1 6.5 1 10 0"></path></svg>',
        check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
        close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
    };

    const TEMPLATES = [
        {
            id: 'ripoffs',
            label: 'Ripoffs',
            sub: 'Includes [Original](<>)',
            build: ({ name, url, price }) =>
                `# [${name}](<${url}>)\n# :robuxmodern: ${price}\n[Original](<>)\n`,
        },
        {
            id: 'notable',
            label: 'Notable',
            sub: 'Name, link & price',
            build: ({ name, url, price }) =>
                `# [${name}](<${url}>)\n# :robuxmodern: ${price}\n`,
        },
        {
            id: 'addons',
            label: 'Addons',
            sub: 'Includes Addon for [](<>)',
            build: ({ name, url, price }) =>
                `# [${name}](<${url}>)\n# :robuxmodern: ${price}\nAddon for [](<>)\n`,
        },
    ];

    // =========================================================================
    // 2. STYLES
    // =========================================================================
    GM_addStyle(`
        :root {
            --rdnh-bg: #1e2024;
            --rdnh-surface: #272a30;
            --rdnh-surface-hover: #32363e;
            --rdnh-border: rgba(255, 255, 255, 0.14);
            --rdnh-text: #f2f4f7;
            --rdnh-muted: #9ca3af;
            --rdnh-accent: #335fff;
            --rdnh-success: #02b757;
            --rdnh-danger: #e5484d;
            --rdnh-shadow: 0 12px 36px rgba(0, 0, 0, 0.55);
        }
        body.light-theme {
            --rdnh-bg: #ffffff;
            --rdnh-surface: #f2f4f5;
            --rdnh-surface-hover: #e5e8eb;
            --rdnh-border: rgba(0, 0, 0, 0.14);
            --rdnh-text: #1b1d21;
            --rdnh-muted: #60656f;
            --rdnh-shadow: 0 12px 36px rgba(0, 0, 0, 0.18);
        }

        .rdnh-header-btn {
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
            vertical-align: middle !important;
            cursor: pointer !important;
            transition: color 0.15s ease, opacity 0.15s ease !important;
        }
        /* Drawn sizes, so the icons look as tall as Roblox's cart */
        .rdnh-header-btn svg {
            width: 24px !important;
            height: 24px !important;
            display: block !important;
            pointer-events: none !important;
        }
        #${DISCORD_BTN_ID} svg {
            width: 26px !important;
            height: 26px !important;
        }
        .rdnh-header-btn.rdnh-copied {
            color: var(--rdnh-success) !important;
        }

        /* Mobile stacked header: keep .left full-width and flow action buttons side-by-side */
        .item-details-info-header.rdnh-mobile-row {
            display: flex !important;
            flex-direction: row !important;
            flex-wrap: wrap !important;
            align-items: center !important;
            column-gap: 6px !important;
            row-gap: 6px !important;
        }
        .item-details-info-header.rdnh-mobile-row > .left {
            flex: 0 0 100% !important;
            width: 100% !important;
        }
        .item-details-info-header.rdnh-mobile-row > :not(.left):not(.right) {
            width: auto !important;
            flex: 0 0 auto !important;
            margin-left: 0 !important;
            margin-top: 0 !important;
            margin-bottom: 0 !important;
            padding-top: 0 !important;
            padding-bottom: 0 !important;
        }
        .item-details-info-header.rdnh-mobile-row > .right {
            margin-left: auto !important;
        }
        .item-details-info-header.rdnh-mobile-row .rdnh-header-btn {
            margin: 0 !important;
        }

        .rdnh-popover {
            position: fixed !important;
            z-index: 100025 !important;
            width: 260px !important;
            max-width: calc(100vw - 24px) !important;
            background: var(--rdnh-bg) !important;
            color: var(--rdnh-text) !important;
            border: 1px solid var(--rdnh-border) !important;
            border-radius: 10px !important;
            box-shadow: var(--rdnh-shadow) !important;
            padding: 10px !important;
            font-family: inherit !important;
            box-sizing: border-box !important;
        }
        .rdnh-popover-header {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            margin-bottom: 6px !important;
        }
        .rdnh-popover-title {
            font-size: 13.5px !important;
            font-weight: 800 !important;
            margin: 0 !important;
        }
        .rdnh-close-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            width: 26px !important;
            height: 26px !important;
            padding: 0 !important;
            border-radius: 6px !important;
            border: none !important;
            background: transparent !important;
            color: var(--rdnh-muted) !important;
            cursor: pointer !important;
        }
        .rdnh-close-btn:hover {
            background: var(--rdnh-surface-hover) !important;
            color: var(--rdnh-text) !important;
        }
        .rdnh-close-btn svg {
            width: 15px !important;
            height: 15px !important;
        }
        .rdnh-meta-preview {
            font-size: 11.5px !important;
            color: var(--rdnh-muted) !important;
            margin: 0 0 8px 0 !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            white-space: nowrap !important;
        }
        .rdnh-option-list {
            display: flex !important;
            flex-direction: column !important;
            gap: 5px !important;
        }
        .rdnh-option-btn {
            display: flex !important;
            flex-direction: column !important;
            align-items: flex-start !important;
            gap: 2px !important;
            width: 100% !important;
            padding: 8px 10px !important;
            border-radius: 7px !important;
            border: 1px solid var(--rdnh-border) !important;
            background: var(--rdnh-surface) !important;
            color: var(--rdnh-text) !important;
            cursor: pointer !important;
            text-align: left !important;
            box-sizing: border-box !important;
            transition: background 0.15s ease, border-color 0.15s ease !important;
        }
        .rdnh-option-btn:hover:not(:disabled) {
            background: var(--rdnh-surface-hover) !important;
            border-color: var(--rdnh-accent) !important;
        }
        .rdnh-option-btn:disabled {
            opacity: 0.55 !important;
            cursor: wait !important;
        }
        .rdnh-option-label {
            font-size: 13px !important;
            font-weight: 700 !important;
        }
        .rdnh-option-sub {
            font-size: 11px !important;
            color: var(--rdnh-muted) !important;
        }

        .rdnh-toast {
            position: fixed !important;
            top: 68px !important;
            left: 50% !important;
            transform: translateX(-50%) !important;
            z-index: 2147483647 !important;
            max-width: calc(100vw - 32px) !important;
            padding: 10px 16px !important;
            border-radius: 10px !important;
            background: #23262e !important;
            color: #ffffff !important;
            border: 2px solid var(--rdnh-accent) !important;
            font-size: 13.5px !important;
            font-weight: 700 !important;
            text-align: center !important;
            line-height: 1.35 !important;
            box-shadow: 0 8px 28px rgba(0, 0, 0, 0.65) !important;
            pointer-events: none !important;
            box-sizing: border-box !important;
        }
        .rdnh-toast.rdnh-toast-success { border-color: var(--rdnh-success) !important; }
        .rdnh-toast.rdnh-toast-error { border-color: var(--rdnh-danger) !important; }
    `);

    // =========================================================================
    // 3. HELPERS & PAGE DATA EXTRACTION
    // =========================================================================
    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    let toastTimer = null;
    function showToast(message, type = 'info') {
        document.querySelectorAll('.rdnh-toast').forEach((el) => el.remove());
        const toast = document.createElement('div');
        toast.className = `rdnh-toast ${type === 'success' ? 'rdnh-toast-success' : type === 'error' ? 'rdnh-toast-error' : ''}`;
        toast.textContent = message;
        document.body.appendChild(toast);
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.remove(), 2600);
    }

    function getPageItemIdentity() {
        const match = window.location.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(catalog|bundles)\/(\d+)/i);
        if (!match) return null;
        const isBundle = match[1].toLowerCase() === 'bundles';
        const kind = isBundle ? 'bundles' : 'catalog';
        const id = match[2];
        return {
            kind,
            type: isBundle ? 'Bundle' : 'Asset',
            id,
            url: `https://www.roblox.com/${kind}/${id}`,
        };
    }

    function extractItemName() {
        const h1 =
            document.querySelector('#item-info-container-frontend .item-details-name-row h1') ||
            document.querySelector('.item-name-container h1') ||
            document.querySelector('h1');
        if (!h1) return '';

        // Collect only direct text nodes so injected extension icons (e.g. RoValra) are excluded
        let text = '';
        for (const node of h1.childNodes) {
            if (node.nodeType === Node.TEXT_NODE) {
                text += node.textContent;
            }
        }
        return (text.trim() || h1.textContent.trim())
            .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200D\uFE0E\uFE0F\u20E3]/gu, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function extractNonPlusPrice() {
        const priceRoot =
            document.querySelector('#item-details .price-row-container .item-price-value') ||
            document.querySelector('.price-row-container .item-price-value');
        if (!priceRoot) return '';

        // 1. Prefer the non-discounted original price if a Plus / sale discount is shown
        const origEl = priceRoot.querySelector('.original-price');
        if (origEl) {
            const origText = origEl.textContent.replace(/\s+/g, '').trim();
            if (origText) return origText;
        }

        // 2. Otherwise use the standard displayed price
        const mainEl = priceRoot.querySelector('.text-robux-lg, .text-robux');
        if (mainEl) {
            const mainText = mainEl.textContent.replace(/\s+/g, '').trim();
            if (mainText) return mainText;
        }

        // 3. Free items show a translated word with no Robux amount
        if (priceRoot.querySelector(':scope > .text') && !priceRoot.querySelector('[class*="icon-robux"]')) return 'Free';

        return '';
    }

    // =========================================================================
    // 4. CLIPBOARD HELPER & BUTTON FEEDBACK
    // =========================================================================
    async function copyTextToClipboard(text) {
        if (typeof GM_setClipboard === 'function') {
            try {
                GM_setClipboard(text, 'text');
                return true;
            } catch {}
        }
        if (navigator.clipboard?.writeText) {
            try {
                await navigator.clipboard.writeText(text);
                return true;
            } catch {}
        }
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        let ok = false;
        try {
            ok = document.execCommand('copy');
        } catch {}
        ta.remove();
        return ok;
    }

    const copiedTimers = new Map(); // button -> timer that turns its checkmark back into the icon

    function getButtonLook(btn) {
        if (btn.id === DISCORD_BTN_ID) return { icon: ICONS.discord, label: 'Copy for Discord' };
        return { icon: ICONS.copy, label: `Copy ${getPageItemIdentity()?.type || 'Item'} ID` };
    }

    function setButtonLabel(btn) {
        const { label } = getButtonLook(btn);
        if (btn.title !== label) btn.title = label;
        if (btn.getAttribute('aria-label') !== label) btn.setAttribute('aria-label', label);
    }

    function resetButtonVisual(btn) {
        if (!btn) return;
        clearTimeout(copiedTimers.get(btn));
        copiedTimers.delete(btn);
        btn.classList.remove('rdnh-copied');
        btn.innerHTML = getButtonLook(btn).icon;
        setButtonLabel(btn);
    }

    function flashButtonCopied(btn, statusText) {
        if (!btn || !btn.isConnected) return;
        btn.classList.add('rdnh-copied');
        btn.innerHTML = ICONS.check;
        btn.title = statusText;

        clearTimeout(copiedTimers.get(btn));
        copiedTimers.set(btn, setTimeout(() => resetButtonVisual(btn), 1500));
    }

    async function runIdCopy(anchorEl) {
        const identity = getPageItemIdentity();
        if (!identity) return;

        const ok = await copyTextToClipboard(identity.id);
        if (ok) {
            const msg = `Copied ${identity.type} ID: ${identity.id}`;
            flashButtonCopied(anchorEl, msg);
            showToast(msg, 'success');
        } else {
            showToast('Failed to copy ID to clipboard', 'error');
        }
    }

    async function runNotifyCopy(template, anchorEl) {
        const identity = getPageItemIdentity();
        if (!identity) return;

        const name = extractItemName() || `Item #${identity.id}`;
        const price = extractNonPlusPrice();
        const formatted = template.build({ name, url: identity.url, price });

        const ok = await copyTextToClipboard(formatted);
        if (ok) {
            const msg = `Copied ${template.label} format!`;
            flashButtonCopied(anchorEl, msg);
            showToast(msg, 'success');
        } else {
            showToast('Failed to copy to clipboard', 'error');
        }
    }

    // =========================================================================
    // 5. POPOVER & HEADER BUTTONS
    // =========================================================================
    let activePopover = null;

    function closePopover() {
        if (activePopover) {
            activePopover.cleanup?.();
            activePopover.remove();
            activePopover = null;
        }
    }

    function positionPopover(pop, anchorEl) {
        const rect = anchorEl.getBoundingClientRect();
        const popRect = pop.getBoundingClientRect();
        const margin = 12;

        let left = rect.right - popRect.width;
        let top = rect.bottom + 8;

        if (left < margin) {
            left = Math.max(margin, rect.left);
        }
        if (left + popRect.width > window.innerWidth - margin) {
            left = Math.max(margin, window.innerWidth - popRect.width - margin);
        }
        if (top + popRect.height > window.innerHeight - margin) {
            top = Math.max(margin, rect.top - popRect.height - 8);
        }

        pop.style.left = `${Math.round(left)}px`;
        pop.style.top = `${Math.round(top)}px`;
    }

    function openDiscordPopover(anchorEl) {
        if (activePopover) {
            closePopover();
            return;
        }

        const identity = getPageItemIdentity();
        if (!identity) return;

        const name = extractItemName() || `${identity.type} #${identity.id}`;
        const price = extractNonPlusPrice();
        const safeName = escapeHtml(name);

        const pop = document.createElement('div');
        pop.className = 'rdnh-popover';
        pop.innerHTML = `
            <div class="rdnh-popover-header">
                <h4 class="rdnh-popover-title">Copy for Discord</h4>
                <button type="button" class="rdnh-close-btn" title="Close">${ICONS.close}</button>
            </div>
            <p class="rdnh-meta-preview" title="${safeName}">${safeName} • ${price === 'Free' ? 'Free' : (price ? `R$ ${escapeHtml(price)}` : 'No price')}</p>
            <div class="rdnh-option-list">
                ${TEMPLATES.map((t) => `
                    <button type="button" class="rdnh-option-btn" data-rdnh-tpl="${t.id}">
                        <span class="rdnh-option-label">${escapeHtml(t.label)}</span>
                        <span class="rdnh-option-sub">${escapeHtml(t.sub)}</span>
                    </button>
                `).join('')}
            </div>
        `;

        pop.querySelector('.rdnh-close-btn').addEventListener('click', closePopover);

        pop.querySelectorAll('[data-rdnh-tpl]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const tpl = TEMPLATES.find((t) => t.id === btn.dataset.rdnhTpl);
                if (!tpl) return;
                pop.querySelectorAll('button').forEach((b) => { b.disabled = true; });
                try {
                    await runNotifyCopy(tpl, anchorEl);
                } finally {
                    closePopover();
                }
            });
        });

        document.body.appendChild(pop);
        positionPopover(pop, anchorEl);

        const onOutsideClick = (e) => {
            if (!pop.contains(e.target) && !anchorEl.contains(e.target)) closePopover();
        };
        const onEsc = (e) => {
            if (e.key === 'Escape') closePopover();
        };
        setTimeout(() => {
            document.addEventListener('mousedown', onOutsideClick, true);
            document.addEventListener('keydown', onEsc, true);
        }, 0);
        pop.cleanup = () => {
            document.removeEventListener('mousedown', onOutsideClick, true);
            document.removeEventListener('keydown', onEsc, true);
        };
        activePopover = pop;
    }

    function createHeaderButton(id, onClick) {
        const btn = document.createElement('button');
        btn.id = id;
        btn.type = 'button';
        btn.className = 'rdnh-header-btn rbx-menu-item btn-generic-more-sm';
        resetButtonVisual(btn);

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            onClick(btn);
        });

        return btn;
    }

    function copyIdFromButton(btn) {
        closePopover();
        runIdCopy(btn);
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

    let needsLayoutCheck = true;

    function syncHeaderLayoutMode(header, btn) {
        if (!header || !btn || !btn.isConnected) return;

        // Stacked means the item's details sit below its picture
        const thumbRect = document.getElementById('item-thumbnail-container-frontend')?.getBoundingClientRect();
        const infoRect = document.getElementById('item-info-container-frontend')?.getBoundingClientRect();
        if (thumbRect?.height > 0 && infoRect?.height > 0) {
            header.classList.toggle('rdnh-mobile-row', infoRect.top >= thumbRect.bottom - 20);
            return;
        }

        header.classList.remove('rdnh-mobile-row');

        const leftEl = header.querySelector(':scope > .left');
        if (!leftEl) return;

        const leftRect = leftEl.getBoundingClientRect();
        const btnRect = btn.getBoundingClientRect();
        if (leftRect.height === 0 || btnRect.height === 0) return;

        const isStackedBelowLeft = btnRect.top >= leftRect.bottom - 2;
        header.classList.toggle('rdnh-mobile-row', isStackedBelowLeft);
    }

    function syncHeaderButtons() {
        const identity = getPageItemIdentity();
        let copyBtn = document.getElementById(COPY_BTN_ID);
        let discordBtn = document.getElementById(DISCORD_BTN_ID);

        if (!identity) {
            copyBtn?.remove();
            discordBtn?.remove();
            document.querySelectorAll('.item-details-info-header.rdnh-mobile-row')
                .forEach((el) => el.classList.remove('rdnh-mobile-row'));
            return;
        }

        const header = document.querySelector('.item-details-info-header');
        if (!header) return;

        copyBtn = copyBtn || createHeaderButton(COPY_BTN_ID, copyIdFromButton);
        discordBtn = discordBtn || createHeaderButton(DISCORD_BTN_ID, openDiscordPopover);
        for (const btn of [copyBtn, discordBtn]) {
            if (!btn.classList.contains('rdnh-copied')) setButtonLabel(btn);
        }

        // Place both directly before Roblox's native .right actions container
        let moved = false;
        const rightContainer = header.querySelector(':scope > .right');
        if (discordBtn.parentElement !== header || discordBtn.nextElementSibling !== rightContainer) {
            header.insertBefore(discordBtn, rightContainer);
            moved = true;
        }
        if (copyBtn.nextElementSibling !== discordBtn) {
            header.insertBefore(copyBtn, discordBtn);
            moved = true;
        }

        if (moved || needsLayoutCheck) {
            needsLayoutCheck = false;
            syncHeaderLayoutMode(header, copyBtn);
        }
        alignWithCart(header, [copyBtn, discordBtn]);
        watchHeaderSize(header);
    }

    // =========================================================================
    // 6. OBSERVER & SPA NAVIGATION
    // =========================================================================
    let lastHref = window.location.href;
    let rafId = null;

    // Fonts, badges, and other scripts can change the header after the buttons are in
    let watchedHeader = null;
    const headerSizeObserver = new ResizeObserver(() => scheduleSync());
    function watchHeaderSize(header) {
        if (watchedHeader === header) return;
        headerSizeObserver.disconnect();
        headerSizeObserver.observe(header);
        watchedHeader = header;
    }

    function scheduleSync(recheckLayout = false) {
        if (recheckLayout) needsLayoutCheck = true;
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
            rafId = null;
            if (window.location.href !== lastHref) {
                lastHref = window.location.href;
                needsLayoutCheck = true;
                closePopover();
                [COPY_BTN_ID, DISCORD_BTN_ID].forEach((id) => resetButtonVisual(document.getElementById(id)));
            }
            syncHeaderButtons();
        });
    }

    const origPush = history.pushState;
    history.pushState = function (...args) {
        const res = origPush.apply(this, args);
        scheduleSync(true);
        return res;
    };
    const origReplace = history.replaceState;
    history.replaceState = function (...args) {
        const res = origReplace.apply(this, args);
        scheduleSync(true);
        return res;
    };
    window.addEventListener('popstate', () => scheduleSync(true));
    window.addEventListener('resize', () => scheduleSync(true), { passive: true });

    const observer = new MutationObserver((mutations) => {
        if (!getPageItemIdentity()) return;
        for (const m of mutations) {
            if (m.target?.closest?.('.rdnh-header-btn, .rdnh-popover, .rdnh-toast')) continue;
            if (m.addedNodes.length > 0 || m.removedNodes.length > 0) {
                scheduleSync();
                return;
            }
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    scheduleSync();
})();
