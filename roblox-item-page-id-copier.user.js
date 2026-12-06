// ==UserScript==
// @name         Roblox Item Page ID Copier
// @namespace    roblox-item-id-copier
// @version      2.0
// @description  Adds a 1-click Copy Asset/Bundle ID icon button to the header on Roblox item pages.
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-item-page-id-copier.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-item-page-id-copier.user.js
// @match        *://*.roblox.com/*
// @noframes
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const BTN_ID = 'vm-copy-id-header-btn';

    const ICONS = {
        copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
        check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    };

    GM_addStyle(`
        #${BTN_ID} {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            padding: 0 !important;
            margin: 0 6px 0 0 !important;
            width: 32px !important;
            height: 32px !important;
            flex-shrink: 0 !important;
            vertical-align: middle !important;
            cursor: pointer !important;
            transition: color 0.15s ease, transform 0.12s ease !important;
        }
        #${BTN_ID} svg {
            width: 18px !important;
            height: 18px !important;
            display: block !important;
            pointer-events: none !important;
        }
        #${BTN_ID}.vm-copied {
            color: #02b757 !important;
        }
    `);

    function getCurrentItemInfo() {
        const match = window.location.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(catalog|bundles)\/(\d+)/i);
        if (!match) return null;
        return {
            type: match[1].toLowerCase() === 'bundles' ? 'Bundle' : 'Asset',
            id: match[2],
        };
    }

    async function copyText(text) {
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

    let resetTimer = null;

    function createCopyButton() {
        const btn = document.createElement('button');
        btn.id = BTN_ID;
        btn.type = 'button';
        btn.className = 'rbx-menu-item btn-generic-more-sm';
        btn.innerHTML = ICONS.copy;

        btn.addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();

            const info = getCurrentItemInfo();
            if (!info) return;

            const ok = await copyText(info.id);
            if (!ok) return;

            btn.classList.add('vm-copied');
            btn.innerHTML = ICONS.check;
            btn.title = `Copied ${info.type} ID: ${info.id}`;

            if (resetTimer) clearTimeout(resetTimer);
            resetTimer = setTimeout(() => {
                if (!btn.isConnected) return;
                btn.classList.remove('vm-copied');
                btn.innerHTML = ICONS.copy;
                const latest = getCurrentItemInfo();
                btn.title = latest ? `Copy ${latest.type} ID (${latest.id})` : 'Copy Item ID';
            }, 1500);
        });

        return btn;
    }

    function syncCopyButton() {
        const info = getCurrentItemInfo();
        let btn = document.getElementById(BTN_ID);

        if (!info) {
            if (btn) btn.remove();
            return;
        }

        const header = document.querySelector('.item-details-info-header');
        if (!header) return;

        if (!btn) btn = createCopyButton();

        if (!btn.classList.contains('vm-copied')) {
            const label = `Copy ${info.type} ID (${info.id})`;
            btn.title = label;
            btn.setAttribute('aria-label', label);
        }

        // Place directly before Roblox's native .right actions container (3-dots menu)
        const rightContainer = header.querySelector(':scope > .right');
        if (rightContainer) {
            if (btn.nextElementSibling !== rightContainer) {
                rightContainer.insertAdjacentElement('beforebegin', btn);
            }
        } else if (btn.parentElement !== header) {
            header.appendChild(btn);
        }
    }

    let rafId = null;
    function scheduleSync() {
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
            rafId = null;
            syncCopyButton();
        });
    }

    let lastHref = window.location.href;
    function checkHref() {
        if (window.location.href !== lastHref) {
            lastHref = window.location.href;
            scheduleSync();
        }
    }

    const origPush = history.pushState;
    history.pushState = function (...args) {
        const res = origPush.apply(this, args);
        checkHref();
        return res;
    };
    const origReplace = history.replaceState;
    history.replaceState = function (...args) {
        const res = origReplace.apply(this, args);
        checkHref();
        return res;
    };
    window.addEventListener('popstate', checkHref);

    const observer = new MutationObserver((mutations) => {
        if (!getCurrentItemInfo()) return;
        for (const m of mutations) {
            if (m.target?.id === BTN_ID || m.target?.closest?.(`#${BTN_ID}`)) continue;
            if (m.addedNodes.length > 0 || m.removedNodes.length > 0) {
                scheduleSync();
                return;
            }
        }
    });

    observer.observe(document.body, { childList: true, subtree: true });
    scheduleSync();
})();