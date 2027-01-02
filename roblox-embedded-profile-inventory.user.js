// ==UserScript==
// @name         Roblox Embedded Profile Inventory
// @namespace    roblox-profile-inventory-embed
// @version      1.2.3
// @description  Embeds a user's inventory natively onto their profile page, removes redundant inner page headers, blocks frame-busting redirects, and handles SPA navigation.
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-embedded-profile-inventory.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-embedded-profile-inventory.user.js
// @match        *://*.roblox.com/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function() {
    'use strict';

    const isIframe = window.self !== window.top;

    // ==========================================
    // 1. INVENTORY PAGE (EMBEDDED IFRAME UI)
    // ==========================================
    if (isIframe) {
        if (!/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?users\/\d+\/inventory/i.test(window.location.pathname)) return;

        // Strip inline frame-busting scripts as a secondary guard
        const scriptObserver = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                for (const node of mutation.addedNodes) {
                    if (node.tagName === 'SCRIPT' && (node.textContent || '').includes('top.location')) {
                        node.textContent = '';
                        node.remove();
                    }
                }
            }
        });
        scriptObserver.observe(document.documentElement, { childList: true, subtree: true });

        const style = document.createElement('style');
        style.textContent = `
            #navigation, .navigation, #header, .header-container, .footer, #chat-container,
            .cookie-banner, .sg-cookie-banner, #roblox-badges-container, .recommendations-container,
            .content > .container-header:first-of-type, #inventory-container > .container-header, .content h1:first-of-type {
                display: none !important;
            }
            html, body {
                background: transparent !important;
                overflow: hidden !important;
                height: auto !important;
                min-height: 0 !important;
            }
            #container-main {
                padding: 0 !important;
                margin: 0 !important;
                background: transparent !important;
                min-height: 0 !important;
            }
            .content {
                padding: 0 !important;
                max-width: 100% !important;
                background: transparent !important;
                min-height: 0 !important;
            }
        `;
        document.documentElement.appendChild(style);

        // Route every link that leaves the inventory to the parent window via postMessage (middle-click/ctrl-click opens new tab natively)
        document.addEventListener('click', (e) => {
            if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;

            const link = e.target.closest('a[href]');
            if (!link) return;

            const href = link.getAttribute('href') || '';
            if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;

            if (link.target === '_blank') return;

            let url;
            try {
                url = new URL(link.href);
            } catch {
                return;
            }
            const isRobloxPage = /^https?:$/.test(url.protocol)
                && (url.hostname === 'roblox.com' || url.hostname.endsWith('.roblox.com'));
            const staysInInventory = url.pathname === window.location.pathname
                || /\/users\/(?:\d+\/)?inventory(?:\/|$)/i.test(url.pathname);

            if (isRobloxPage && !staysInInventory) {
                e.preventDefault();
                e.stopPropagation();
                window.parent.postMessage({ type: 'embedded-inventory-navigate', url: link.href }, window.location.origin);
            }
        }, true);

        let lastSentHeight = 0;
        const sendHeight = () => {
            const contentEl = document.querySelector('#container-main .content')
                || document.querySelector('#container-main')
                || document.body;
            if (!contentEl) return;

            const height = Math.ceil(contentEl.getBoundingClientRect().height);
            if (height > 0 && height !== lastSentHeight) {
                lastSentHeight = height;
                window.parent.postMessage({ type: 'embedded-inventory-resize', height }, window.location.origin);
            }
        };

        document.addEventListener('DOMContentLoaded', () => {
            new MutationObserver(sendHeight).observe(document.body, {
                childList: true,
                subtree: true,
                attributes: true
            });
            if (typeof ResizeObserver !== 'undefined') {
                new ResizeObserver(sendHeight).observe(document.body);
            }
            sendHeight();
        });

        window.addEventListener('load', sendHeight);
        setInterval(sendHeight, 1000);
        return;
    }

    // ==========================================
    // 2. PROFILE PAGE (MAIN WINDOW & SPA ROUTER)
    // ==========================================
    let activeUserId = null;
    let injectInterval = null;
    let scrollUnlockTimer = null;
    let isUserScrolling = true;
    let lockedScrollY = 0;

    const unlockScroll = () => { isUserScrolling = true; };
    window.addEventListener('wheel', unlockScroll, { passive: true });
    window.addEventListener('touchstart', unlockScroll, { passive: true });
    window.addEventListener('mousedown', unlockScroll, { passive: true });
    window.addEventListener('keydown', (e) => {
        if (['ArrowDown', 'ArrowUp', 'Space', 'PageDown', 'PageUp', 'Home', 'End'].includes(e.code)) {
            unlockScroll();
        }
    }, { passive: true });

    window.addEventListener('scroll', () => {
        if (!isUserScrolling && window.scrollY !== lockedScrollY) {
            window.scrollTo(0, lockedScrollY);
        }
    });

    const parentStyle = document.createElement('style');
    parentStyle.textContent = `html.repi-profile-page, html.repi-profile-page body, html.repi-profile-page .profile-platform-container { overflow-anchor: none !important; }`;
    document.documentElement.appendChild(parentStyle);

    window.addEventListener('message', (e) => {
        if (!e.data) return;
        const iframe = document.getElementById('injected-inventory-iframe');
        if (!iframe || e.source !== iframe.contentWindow) return;

        if (e.data.type === 'embedded-inventory-resize') {
            iframe.style.height = (e.data.height + 16) + 'px';
        } else if (e.data.type === 'embedded-inventory-navigate' && typeof e.data.url === 'string') {
            try {
                const targetUrl = new URL(e.data.url, window.location.origin);
                if (targetUrl.hostname.endsWith('.roblox.com') || targetUrl.hostname === 'roblox.com') {
                    window.location.href = targetUrl.href;
                }
            } catch (_) {}
        }
    });

    function engageScrollLock() {
        isUserScrolling = false;
        lockedScrollY = window.scrollY || 0;
        if (scrollUnlockTimer) clearTimeout(scrollUnlockTimer);
        scrollUnlockTimer = setTimeout(() => {
            isUserScrolling = true;
        }, 3000);
    }

    function clearExistingEmbed() {
        if (injectInterval) {
            clearInterval(injectInterval);
            injectInterval = null;
        }
        document.getElementById('embedded-inventory-wrapper')?.remove();
    }

    function injectBox(targetUserId, status) {
        if (injectInterval) clearInterval(injectInterval);
        let attempts = 0;

        injectInterval = setInterval(() => {
            attempts++;
            if (activeUserId !== targetUserId || attempts > 100) {
                clearInterval(injectInterval);
                injectInterval = null;
                return;
            }

            const profileContainer = document.querySelector('.profile-platform-container');
            if (!profileContainer) return;

            clearInterval(injectInterval);
            injectInterval = null;

            document.getElementById('embedded-inventory-wrapper')?.remove();

            const wrapper = document.createElement('div');
            wrapper.id = 'embedded-inventory-wrapper';
            wrapper.style.cssText = 'width: 100%; clear: both; margin-top: 24px; overflow-anchor: none;';

            let contentHTML = '';
            if (status === 'public') {
                // Deliberately omit allow-top-navigation* so Roblox's inventory frame-buster cannot redirect the profile page
                contentHTML = `<iframe id="injected-inventory-iframe" src="/users/${targetUserId}/inventory" scrolling="no" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" style="width: 100%; border: none; height: 420px; overflow: hidden; background: transparent;"></iframe>`;
            } else if (status === 'private') {
                contentHTML = `<div style="text-align: center; padding: 40px 0; color: var(--text-muted, #b8b8b8); font-size: 16px;"><b>This user's inventory is private.</b></div>`;
            } else {
                const message = status === 'rate_limited'
                    ? 'Roblox is rate limiting requests. Wait a moment, then try again.'
                    : 'Roblox had a problem loading this inventory.';
                contentHTML = `<div style="text-align: center; padding: 40px 0; color: var(--text-muted, #b8b8b8); font-size: 16px;"><b>${message}</b><div style="margin-top: 14px;"><button type="button" class="repi-retry-btn btn-secondary-md">Try Again</button></div></div>`;
            }

            wrapper.innerHTML = `
                <div class="container-header" style="margin-bottom: 12px;">
                    <a href="/users/${targetUserId}/inventory" style="color: inherit; text-decoration: none;">
                        <h2 style="margin: 0;">Inventory</h2>
                    </a>
                </div>
                <div class="section-content" style="padding: 0; background: transparent;">
                    ${contentHTML}
                </div>
            `;

            wrapper.querySelector('.repi-retry-btn')?.addEventListener('click', (e) => {
                e.currentTarget.disabled = true;
                e.currentTarget.textContent = 'Loading...';
                initProfile(targetUserId);
            });

            profileContainer.appendChild(wrapper);
        }, 100);
    }

    async function initProfile(targetUserId) {
        engageScrollLock();

        const cacheKey = `roblox_inv_privacy_${targetUserId}`;
        const cachedPrivacy = sessionStorage.getItem(cacheKey);

        if (cachedPrivacy === 'true') return injectBox(targetUserId, 'public');
        if (cachedPrivacy === 'false') return injectBox(targetUserId, 'private');

        try {
            const res = await fetch(`https://inventory.roblox.com/v1/users/${targetUserId}/can-view-inventory`, {
                credentials: 'include'
            });
            if (activeUserId !== targetUserId) return;

            if (res.ok) {
                const data = await res.json();
                sessionStorage.setItem(cacheKey, data.canView ? 'true' : 'false');
                injectBox(targetUserId, data.canView ? 'public' : 'private');
            } else {
                injectBox(targetUserId, res.status === 429 ? 'rate_limited' : 'error');
            }
        } catch (err) {
            console.error('Error checking inventory privacy', err);
            if (activeUserId === targetUserId) injectBox(targetUserId, 'error');
        }
    }

    function evaluateRoute() {
        const match = window.location.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?users\/(\d+)\/profile/i);
        document.documentElement.classList.toggle('repi-profile-page', Boolean(match));
        if (!match) {
            activeUserId = null;
            clearExistingEmbed();
            return;
        }

        const nextUserId = match[1];
        if (nextUserId === activeUserId && document.getElementById('embedded-inventory-wrapper')) return;

        activeUserId = nextUserId;
        clearExistingEmbed();

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => {
                if (activeUserId === nextUserId) initProfile(nextUserId);
            }, { once: true });
        } else {
            initProfile(nextUserId);
        }
    }

    const origPushState = history.pushState;
    history.pushState = function(...args) {
        const result = origPushState.apply(this, args);
        evaluateRoute();
        return result;
    };

    const origReplaceState = history.replaceState;
    history.replaceState = function(...args) {
        const result = origReplaceState.apply(this, args);
        evaluateRoute();
        return result;
    };

    window.addEventListener('popstate', evaluateRoute);
    evaluateRoute();
})();
