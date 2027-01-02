// ==UserScript==
// @name         Roblox Discord Notifier Helper
// @namespace    roblox-discord-notifier-helper
// @version      2.0.4
// @description  Adds a header Copy button on Roblox item & bundle pages to copy the Asset/Bundle ID or formatted Discord notifier templates (Ripoffs, Notable, Addons).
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
    const BTN_ID = 'rdnh-header-copy-btn';

    const ICONS = {
        copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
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

        #${BTN_ID} {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            padding: 0 !important;
            margin: 12px 6px 0 6px !important;
            width: 30px !important;
            height: 30px !important;
            border-radius: 8px !important;
            flex-shrink: 0 !important;
            vertical-align: middle !important;
            cursor: pointer !important;
            transition: color 0.15s ease, opacity 0.15s ease !important;
        }
        #${BTN_ID} svg {
            width: 20px !important;
            height: 20px !important;
            display: block !important;
            pointer-events: none !important;
        }
        #${BTN_ID}.rdnh-copied {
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
        .item-details-info-header.rdnh-mobile-row #${BTN_ID} {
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
        .rdnh-divider {
            height: 1px !important;
            background: var(--rdnh-border) !important;
            margin: 7px 2px !important;
        }
        .rdnh-section-label {
            font-size: 10.5px !important;
            font-weight: 700 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.04em !important;
            color: var(--rdnh-muted) !important;
            margin: 0 2px 5px 2px !important;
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

    let copiedResetTimer = null;

    function resetButtonVisual(btn) {
        if (copiedResetTimer) {
            clearTimeout(copiedResetTimer);
            copiedResetTimer = null;
        }
        if (!btn || !btn.isConnected) return;
        btn.classList.remove('rdnh-copied');
        btn.innerHTML = ICONS.copy;
        btn.title = 'Notify Tools';
        btn.setAttribute('aria-label', 'Notify Tools');
    }

    function flashButtonCopied(btn, statusText) {
        if (!btn || !btn.isConnected) return;
        btn.classList.add('rdnh-copied');
        btn.innerHTML = ICONS.check;
        btn.title = statusText;

        if (copiedResetTimer) clearTimeout(copiedResetTimer);
        copiedResetTimer = setTimeout(() => resetButtonVisual(btn), 1500);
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
    // 5. POPOVER & HEADER COPY BUTTON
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

    function openCopyPopover(anchorEl) {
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
                <h4 class="rdnh-popover-title">Copy Item</h4>
                <button type="button" class="rdnh-close-btn" title="Close">${ICONS.close}</button>
            </div>
            <p class="rdnh-meta-preview" title="${safeName}">${safeName} • ${price === 'Free' ? 'Free' : (price ? `R$ ${escapeHtml(price)}` : 'No price')}</p>
            <div class="rdnh-option-list">
                <button type="button" class="rdnh-option-btn" data-rdnh-copy-id="1">
                    <span class="rdnh-option-label">Copy ${identity.type} ID</span>
                    <span class="rdnh-option-sub">${identity.id}</span>
                </button>
            </div>
            <div class="rdnh-divider"></div>
            <div class="rdnh-section-label">Discord Notify</div>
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

        pop.querySelector('[data-rdnh-copy-id]').addEventListener('click', async () => {
            pop.querySelectorAll('button').forEach((b) => { b.disabled = true; });
            try {
                await runIdCopy(anchorEl);
            } finally {
                closePopover();
            }
        });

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

    function createHeaderButton() {
        const btn = document.createElement('button');
        btn.id = BTN_ID;
        btn.type = 'button';
        btn.className = 'rbx-menu-item btn-generic-more-sm';
        btn.innerHTML = ICONS.copy;

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            openCopyPopover(btn);
        });

        return btn;
    }

    let needsLayoutCheck = true;

    function syncHeaderLayoutMode(header, btn) {
        if (!header || !btn || !btn.isConnected) return;
        header.classList.remove('rdnh-mobile-row');

        const leftEl = header.querySelector(':scope > .left');
        if (!leftEl) return;

        const leftRect = leftEl.getBoundingClientRect();
        const btnRect = btn.getBoundingClientRect();
        if (leftRect.height === 0 || btnRect.height === 0) return;

        const isStackedBelowLeft = btnRect.top >= leftRect.bottom - 2;
        header.classList.toggle('rdnh-mobile-row', isStackedBelowLeft);
    }

    function syncHeaderButton() {
        const identity = getPageItemIdentity();
        let btn = document.getElementById(BTN_ID);

        if (!identity) {
            if (btn) btn.remove();
            document.querySelectorAll('.item-details-info-header.rdnh-mobile-row')
                .forEach((el) => el.classList.remove('rdnh-mobile-row'));
            return;
        }

        const header = document.querySelector('.item-details-info-header');
        if (!header) return;

        let mountedNow = false;
        if (!btn) {
            btn = createHeaderButton();
            mountedNow = true;
        }

        if (!btn.classList.contains('rdnh-copied')) {
            btn.title = 'Notify Tools';
            btn.setAttribute('aria-label', 'Notify Tools');
        }

        // Place directly before Roblox's native .right actions container
        const rightContainer = header.querySelector(':scope > .right');
        if (rightContainer) {
            if (btn.nextElementSibling !== rightContainer) {
                rightContainer.insertAdjacentElement('beforebegin', btn);
                mountedNow = true;
            }
        } else if (btn.parentElement !== header) {
            header.appendChild(btn);
            mountedNow = true;
        }

        if (mountedNow || needsLayoutCheck) {
            needsLayoutCheck = false;
            syncHeaderLayoutMode(header, btn);
        }
    }

    // =========================================================================
    // 6. OBSERVER & SPA NAVIGATION
    // =========================================================================
    let lastHref = window.location.href;
    let rafId = null;

    function scheduleSync(recheckLayout = false) {
        if (recheckLayout) needsLayoutCheck = true;
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
            rafId = null;
            if (window.location.href !== lastHref) {
                lastHref = window.location.href;
                needsLayoutCheck = true;
                closePopover();
                resetButtonVisual(document.getElementById(BTN_ID));
            }
            syncHeaderButton();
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
            if (
                m.target?.id === BTN_ID ||
                m.target?.closest?.(`#${BTN_ID}, .rdnh-popover, .rdnh-toast`)
            ) {
                continue;
            }
            if (m.addedNodes.length > 0 || m.removedNodes.length > 0) {
                scheduleSync();
                return;
            }
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    scheduleSync();
})();
