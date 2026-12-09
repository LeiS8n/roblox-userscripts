// ==UserScript==
// @name         Roblox Discord Notifier Helper
// @namespace    roblox-discord-notifier-helper
// @version      1.1.1
// @description  Adds a Notify button on Roblox item & bundle pages to copy formatted Discord notifier templates (Ripoffs, Notable, Addons).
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
    const ICONS = {
        bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
        close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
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
            --rdnh-accent-hover: #4b72ff;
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

        .rdnh-item-page-btn {
            display: inline-flex !important;
            align-items: center !important;
            gap: 6px !important;
            padding: 6px 12px !important;
            border-radius: 8px !important;
            border: 1px solid var(--rdnh-border) !important;
            background: var(--rdnh-surface) !important;
            color: var(--rdnh-text) !important;
            font-size: 13px !important;
            font-weight: 600 !important;
            line-height: 1.2 !important;
            cursor: pointer !important;
            transition: background 0.15s ease, border-color 0.15s ease !important;
        }
        .rdnh-item-page-btn:hover {
            background: var(--rdnh-surface-hover) !important;
            border-color: var(--rdnh-accent) !important;
        }
        .rdnh-item-page-btn svg {
            width: 15px !important;
            height: 15px !important;
            flex-shrink: 0 !important;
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
    // 3. TOAST & PAGE DATA EXTRACTION
    // =========================================================================
    let toastTimer = null;
    function showToast(message, type = 'info') {
        document.querySelectorAll('.rdnh-toast').forEach((el) => el.remove());
        const toast = document.createElement('div');
        toast.className = `rdnh-toast ${type === 'success' ? 'rdnh-toast-success' : type === 'error' ? 'rdnh-toast-error' : ''}`;
        toast.textContent = message;
        document.body.appendChild(toast);
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.remove(), 2800);
    }

    function getPageItemIdentity() {
        const match = window.location.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(catalog|bundles)\/(\d+)/i);
        if (!match) return null;
        const kind = match[1].toLowerCase() === 'bundles' ? 'bundles' : 'catalog';
        const id = match[2];
        return {
            kind,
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

        return '';
    }

    // =========================================================================
    // 4. CLIPBOARD HELPER
    // =========================================================================
    async function copyTextToClipboard(text) {
        if (typeof GM_setClipboard === 'function') {
            GM_setClipboard(text, 'text');
            return true;
        }
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
        return false;
    }

    async function runNotifyCopy(template) {
        const identity = getPageItemIdentity();
        if (!identity) return;

        const name = extractItemName() || `Item #${identity.id}`;
        const price = extractNonPlusPrice();
        const formatted = template.build({ name, url: identity.url, price });

        const ok = await copyTextToClipboard(formatted);
        showToast(
            ok ? `Copied ${template.label} format!` : 'Failed to copy to clipboard',
            ok ? 'success' : 'error',
        );
    }

    // =========================================================================
    // 5. POPOVER & ITEM PAGE BUTTON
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

        let left = rect.left;
        let top = rect.bottom + 8;

        if (left + popRect.width > window.innerWidth - margin) {
            left = Math.max(margin, window.innerWidth - popRect.width - margin);
        }
        if (top + popRect.height > window.innerHeight - margin) {
            top = Math.max(margin, rect.top - popRect.height - 8);
        }

        pop.style.left = `${Math.round(left)}px`;
        pop.style.top = `${Math.round(top)}px`;
    }

    function openNotifyPopover(anchorEl) {
        if (activePopover) {
            closePopover();
            return;
        }

        const name = extractItemName() || 'Item';
        const price = extractNonPlusPrice();

        const pop = document.createElement('div');
        pop.className = 'rdnh-popover';
        pop.innerHTML = `
            <div class="rdnh-popover-header">
                <h4 class="rdnh-popover-title">Copy Notify Format</h4>
                <button type="button" class="rdnh-close-btn" title="Close">${ICONS.close}</button>
            </div>
            <p class="rdnh-meta-preview" title="${name.replace(/"/g, '&quot;')}">${name} • ${price ? `R$ ${price}` : 'No price'}</p>
            <div class="rdnh-option-list">
                ${TEMPLATES.map((t) => `
                    <button type="button" class="rdnh-option-btn" data-rdnh-tpl="${t.id}">
                        <span class="rdnh-option-label">${t.label}</span>
                        <span class="rdnh-option-sub">${t.sub}</span>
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
                    await runNotifyCopy(tpl);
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

    function ensureItemPageButton() {
        const identity = getPageItemIdentity();
        if (!identity) {
            document.querySelectorAll('.rdnh-item-info-row').forEach((el) => el.remove());
            return;
        }

        const detailsContainer = document.getElementById('item-details');
        if (!detailsContainer) return;

        if (detailsContainer.querySelector('.rdnh-item-info-row')) return;

        const row = document.createElement('div');
        row.className = 'clearfix item-info-row-container rdnh-item-info-row';
        row.innerHTML = `
            <div class="font-header-1 text-subheader text-label text-overflow row-label">Notify</div>
            <div class="row-content">
                <button type="button" class="rdnh-item-page-btn">${ICONS.bell}<span>Copy Notify</span></button>
            </div>
        `;

        const btn = row.querySelector('.rdnh-item-page-btn');
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            openNotifyPopover(btn);
        });

        detailsContainer.appendChild(row);
    }

    // =========================================================================
    // 6. OBSERVER & SPA NAVIGATION
    // =========================================================================
    let lastHref = window.location.href;
    let rafId = null;

    function scheduleEnsure() {
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
            rafId = null;
            if (window.location.href !== lastHref) {
                lastHref = window.location.href;
                closePopover();
            }
            ensureItemPageButton();
        });
    }

    const origPush = history.pushState;
    history.pushState = function (...args) {
        const res = origPush.apply(this, args);
        scheduleEnsure();
        return res;
    };
    const origReplace = history.replaceState;
    history.replaceState = function (...args) {
        const res = origReplace.apply(this, args);
        scheduleEnsure();
        return res;
    };
    window.addEventListener('popstate', scheduleEnsure);

    const observer = new MutationObserver(() => {
        if (getPageItemIdentity() && !document.querySelector('#item-details .rdnh-item-info-row')) {
            scheduleEnsure();
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    scheduleEnsure();
})();
