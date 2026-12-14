// ==UserScript==
// @name         Roblox Notification Popups
// @namespace    roblox-notification-popups
// @version      1.3.9
// @description  Discord-style sliding notification popups (and optional OS desktop notifications + sound) for Roblox notifications and tracked catalog/limited item price changes, configurable from the Roblox Notifications bell header.
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-notification-popups.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-notification-popups.user.js
// @match        *://*.roblox.com/*
// @noframes
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_notification
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // =========================================================================
    // 1. CONFIG & PERSISTENT STATE
    // =========================================================================
    const SETTINGS_KEY = 'roblox_notif_popups_settings_v1';
    const STATE_KEY = 'roblox_notif_popups_state_v1';
    const TRACKED_ITEMS_KEY = 'roblox_notif_popups_tracked_items_v1';
    const ACTIVE_TAB_KEY = 'roblox_notif_popups_active_tab_v1';
    const TOAST_RELAY_KEY = 'roblox_notif_popups_toast_relay_v1';
    const TOAST_ACK_KEY = 'roblox_notif_popups_toast_ack_v1';

    const TAB_ID = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const MAX_SEEN_IDS = 150;
    const MAX_VISIBLE_TOASTS = 4;
    const MIN_NAV_CHECK_GAP_MS = 8000;
    const MANUAL_PRICE_CHECK_GAP_MS = 10000;
    const RATE_LIMIT_BACKOFF_MS = 120000;

    const MIN_BG_POLL_SEC = 30;
    const MAX_BG_POLL_SEC = 3600;
    const DEFAULT_BG_POLL_SEC = 60;

    const MIN_PRICE_CHECK_MIN = 1;
    const MAX_PRICE_CHECK_MIN = 1440;
    const DEFAULT_PRICE_CHECK_MIN = 2;

    const DEFAULT_SETTINGS = {
        inPageToasts: true,
        osNotifications: false,
        soundEnabled: true,
        backgroundPolling: false,
        priceDropsOnly: true,
        backgroundPollSec: DEFAULT_BG_POLL_SEC,
        priceCheckMin: DEFAULT_PRICE_CHECK_MIN,
    };

    const SETTING_ITEMS = [
        { key: 'inPageToasts', label: 'In-Page Popups', sub: 'Bottom-right sliding cards' },
        { key: 'osNotifications', label: 'OS / Desktop Notifications', sub: 'System notification alerts' },
        { key: 'soundEnabled', label: 'Notification Sound', sub: 'Play chime on new alerts' },
        { key: 'backgroundPolling', label: 'Background Check', sub: 'Auto-check notifications & prices while open' },
    ];

    const PRICE_DROPS_SETTING = {
        key: 'priceDropsOnly',
        label: 'Price Drops Only',
        sub: 'Turn off to alert on all price changes',
    };

    const ICONS = {
        bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
        tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>',
        sliders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
        close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
        extLink: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
        refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
    };

    function clampInt(val, min, max, fallback) {
        const n = Math.round(Number(val));
        if (!Number.isFinite(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    }

    function sanitizeSettings(obj) {
        const merged = { ...DEFAULT_SETTINGS, ...(obj && typeof obj === 'object' ? obj : {}) };
        merged.backgroundPollSec = clampInt(merged.backgroundPollSec, MIN_BG_POLL_SEC, MAX_BG_POLL_SEC, DEFAULT_BG_POLL_SEC);
        merged.priceCheckMin = clampInt(merged.priceCheckMin, MIN_PRICE_CHECK_MIN, MAX_PRICE_CHECK_MIN, DEFAULT_PRICE_CHECK_MIN);
        return merged;
    }

    function loadSettings() {
        try {
            const raw = GM_getValue(SETTINGS_KEY, null);
            const parsed = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : {};
            return sanitizeSettings(parsed);
        } catch {
            return sanitizeSettings({});
        }
    }

    function loadState() {
        try {
            const raw = GM_getValue(STATE_KEY, null);
            const parsed = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : {};
            return {
                initialized: Boolean(parsed.initialized),
                baselineTs: Number.isFinite(Number(parsed.baselineTs)) ? Number(parsed.baselineTs) : 0,
                seenIds: Array.isArray(parsed.seenIds) ? parsed.seenIds.filter((x) => typeof x === 'string') : [],
                lastPollAt: Number.isFinite(Number(parsed.lastPollAt)) ? Number(parsed.lastPollAt) : 0,
                lastPriceCheckAt: Number.isFinite(Number(parsed.lastPriceCheckAt)) ? Number(parsed.lastPriceCheckAt) : 0,
                priceBackoffUntil: Number.isFinite(Number(parsed.priceBackoffUntil)) ? Number(parsed.priceBackoffUntil) : 0,
            };
        } catch {
            return { initialized: false, baselineTs: 0, seenIds: [], lastPollAt: 0, lastPriceCheckAt: 0, priceBackoffUntil: 0 };
        }
    }

    function loadTrackedItems() {
        try {
            const raw = GM_getValue(TRACKED_ITEMS_KEY, null);
            const parsed = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : [];
            if (!Array.isArray(parsed)) return [];
            return parsed.filter((x) => x && Number.isFinite(Number(x.id)) && (x.itemType === 'Asset' || x.itemType === 'Bundle'));
        } catch {
            return [];
        }
    }

    let settings = loadSettings();
    let sharedState = loadState();
    let trackedItems = loadTrackedItems();

    function saveSettings(partial) {
        settings = sanitizeSettings({ ...settings, ...partial });
        GM_setValue(SETTINGS_KEY, JSON.stringify(settings));
        syncPollingTimer();
        syncSettingsPanelUI();
    }

    function saveState(partial) {
        const next = { ...sharedState, ...partial };
        if (next.seenIds.length > MAX_SEEN_IDS) {
            next.seenIds = next.seenIds.slice(-MAX_SEEN_IDS);
        }
        sharedState = next;
        GM_setValue(STATE_KEY, JSON.stringify(sharedState));
    }

    function saveTrackedItems(nextItems) {
        trackedItems = nextItems;
        GM_setValue(TRACKED_ITEMS_KEY, JSON.stringify(trackedItems));
        renderAllTrackedLists();
    }

    function loadActiveTab() {
        try {
            const raw = GM_getValue(ACTIVE_TAB_KEY, null);
            const parsed = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : null;
            return parsed && typeof parsed.tabId === 'string' ? parsed : null;
        } catch {
            return null;
        }
    }

    function claimActiveTab() {
        GM_setValue(ACTIVE_TAB_KEY, JSON.stringify({
            tabId: TAB_ID,
            updatedAt: Date.now(),
        }));
    }

    if (document.visibilityState === 'visible' || !loadActiveTab()) {
        claimActiveTab();
    }
    window.addEventListener('focus', claimActiveTab);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') claimActiveTab();
    });
    window.addEventListener('pagehide', () => {
        const cur = loadActiveTab();
        if (cur?.tabId === TAB_ID) {
            GM_setValue(ACTIVE_TAB_KEY, '');
        }
    });

    const pendingRelayAcks = new Map();

    if (typeof GM_addValueChangeListener === 'function') {
        GM_addValueChangeListener(SETTINGS_KEY, () => {
            settings = loadSettings();
            syncPollingTimer();
            syncSettingsPanelUI();
        });
        GM_addValueChangeListener(STATE_KEY, () => {
            sharedState = loadState();
        });
        GM_addValueChangeListener(TRACKED_ITEMS_KEY, () => {
            trackedItems = loadTrackedItems();
            renderAllTrackedLists();
        });
        GM_addValueChangeListener(TOAST_RELAY_KEY, (_name, _oldVal, newVal, remote) => {
            if (!remote || !newVal) return;
            try {
                const payload = typeof newVal === 'string' ? JSON.parse(newVal) : newVal;
                if (!payload || payload.targetTabId !== TAB_ID || !Array.isArray(payload.items)) return;
                GM_setValue(TOAST_ACK_KEY, JSON.stringify({ relayId: payload.relayId, ackAt: Date.now() }));
                renderInPageBatch(payload.items, Boolean(payload.playChime));
            } catch {}
        });
        GM_addValueChangeListener(TOAST_ACK_KEY, (_name, _oldVal, newVal, remote) => {
            if (!remote || !newVal) return;
            try {
                const ack = typeof newVal === 'string' ? JSON.parse(newVal) : newVal;
                const cancelFallback = pendingRelayAcks.get(ack?.relayId);
                if (cancelFallback) {
                    cancelFallback();
                    pendingRelayAcks.delete(ack.relayId);
                }
            } catch {}
        });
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
    // 2. STYLES (TOAST STACK + BELL HEADER SETTINGS & TRACKED ITEMS PANEL)
    // =========================================================================
    GM_addStyle(`
        :root {
            --rnp-bg: #1e2024;
            --rnp-well: #15171b;
            --rnp-card: #272a30;
            --rnp-surface: #272a30;
            --rnp-surface-hover: #32363e;
            --rnp-border: rgba(255, 255, 255, 0.12);
            --rnp-text: #f2f4f7;
            --rnp-muted: #9ca3af;
            --rnp-accent: #335fff;
            --rnp-accent-hover: #4b72ff;
            --rnp-toggle-off: #4a4f5a;
            --rnp-toggle-on: #02b757;
            --rnp-danger: #ef4444;
            --rnp-shadow: 0 12px 32px rgba(0, 0, 0, 0.58);
        }
        body.light-theme {
            --rnp-bg: #ffffff;
            --rnp-well: #eef0f3;
            --rnp-card: #ffffff;
            --rnp-surface: #f2f4f5;
            --rnp-surface-hover: #e5e8eb;
            --rnp-border: rgba(0, 0, 0, 0.12);
            --rnp-text: #1b1d21;
            --rnp-muted: #60656f;
            --rnp-toggle-off: #c2c7d0;
            --rnp-shadow: 0 10px 28px rgba(0, 0, 0, 0.2);
        }

        /* Bell Popover Header Integration */
        .notification-stream-header:has(.rnp-header-btn) {
            display: flex !important;
            align-items: center !important;
            gap: 12px !important;
        }
        .rnp-panel-open > :not(.notification-stream-header):not(.rnp-settings-panel) {
            display: none !important;
        }
        .notification-stream-header .rnp-header-btn {
            margin-left: auto !important;
            display: inline-flex !important;
            align-items: center !important;
            gap: 5px !important;
            height: 24px !important;
            padding: 0 8px !important;
            border-radius: 6px !important;
            border: 1px solid var(--rnp-border) !important;
            background: var(--rnp-surface) !important;
            color: var(--rnp-text) !important;
            font-size: 12px !important;
            font-weight: 600 !important;
            line-height: 1 !important;
            cursor: pointer !important;
            white-space: nowrap !important;
            flex-shrink: 0 !important;
            box-sizing: border-box !important;
            transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease !important;
        }
        .notification-stream-header .rnp-header-btn:hover {
            background: var(--rnp-surface-hover) !important;
        }
        .notification-stream-header .rnp-header-btn.rnp-active {
            background: var(--rnp-accent) !important;
            border-color: var(--rnp-accent) !important;
            color: #ffffff !important;
        }
        .notification-stream-header .rnp-header-btn svg {
            width: 12px !important;
            height: 12px !important;
            flex-shrink: 0 !important;
        }

        /* Full-Body Settings View inside Bell Popover */
        .rnp-settings-panel {
            position: relative !important;
            width: 100% !important;
            height: 600px !important;
            max-height: calc(100vh - 120px) !important;
            overflow-y: auto !important;
            scrollbar-width: thin !important;
            background: var(--rnp-bg) !important;
            color: var(--rnp-text) !important;
            border-top: 1px solid var(--rnp-border) !important;
            border-radius: 0 0 8px 8px !important;
            padding: 12px 14px !important;
            box-sizing: border-box !important;
            display: none !important;
            flex-direction: column !important;
            text-align: left !important;
        }
        .rnp-settings-panel.rnp-open {
            display: flex !important;
        }
        .rnp-settings-panel > * {
            flex-shrink: 0 !important;
        }
        .rnp-settings-title-row {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            margin-bottom: 6px !important;
        }
        .rnp-settings-title {
            font-size: 11.5px !important;
            font-weight: 700 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.04em !important;
            color: var(--rnp-muted) !important;
        }
        .rnp-setting-row {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 12px !important;
            padding: 6px 6px !important;
            border-radius: 7px !important;
            cursor: pointer !important;
            user-select: none !important;
            transition: background 0.12s ease !important;
        }
        .rnp-setting-row:hover {
            background: var(--rnp-surface) !important;
        }
        .rnp-setting-info {
            display: flex !important;
            flex-direction: column !important;
            min-width: 0 !important;
        }
        .rnp-setting-label {
            font-size: 12.5px !important;
            font-weight: 600 !important;
            line-height: 1.25 !important;
            color: var(--rnp-text) !important;
        }
        .rnp-setting-sub {
            font-size: 11px !important;
            line-height: 1.25 !important;
            color: var(--rnp-muted) !important;
            margin-top: 1px !important;
        }
        .rnp-switch {
            position: relative !important;
            width: 34px !important;
            height: 20px !important;
            border-radius: 999px !important;
            border: none !important;
            padding: 0 !important;
            background: var(--rnp-toggle-off) !important;
            cursor: pointer !important;
            flex-shrink: 0 !important;
            transition: background 0.16s ease !important;
        }
        .rnp-switch::after {
            content: '' !important;
            position: absolute !important;
            top: 2px !important;
            left: 2px !important;
            width: 16px !important;
            height: 16px !important;
            border-radius: 50% !important;
            background: #ffffff !important;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35) !important;
            transition: transform 0.16s ease !important;
        }
        .rnp-switch[aria-checked="true"] {
            background: var(--rnp-toggle-on) !important;
        }
        .rnp-switch[aria-checked="true"]::after {
            transform: translateX(14px) !important;
        }

        /* Compact Check Interval Sub-Rows */
        .rnp-interval-row {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 10px !important;
            padding: 4px 6px !important;
            transition: opacity 0.14s ease !important;
        }
        .rnp-interval-row.rnp-interval-nested {
            margin: -2px 0 2px !important;
        }
        .rnp-interval-row.rnp-interval-tracked {
            margin-top: 8px !important;
        }
        .rnp-interval-row.rnp-dimmed {
            opacity: 0.5 !important;
        }
        .rnp-interval-prompt {
            font-size: 11.5px !important;
            font-weight: 500 !important;
            color: var(--rnp-muted) !important;
            display: inline-flex !important;
            align-items: center !important;
            gap: 5px !important;
        }
        .rnp-interval-min {
            font-size: 10.5px !important;
            opacity: 0.72 !important;
        }
        .rnp-interval-control {
            display: inline-flex !important;
            align-items: center !important;
            gap: 5px !important;
            flex-shrink: 0 !important;
        }
        .rnp-num-input {
            width: 58px !important;
            height: 24px !important;
            padding: 0 6px !important;
            border-radius: 6px !important;
            border: 1px solid var(--rnp-border) !important;
            background: var(--rnp-surface) !important;
            color: var(--rnp-text) !important;
            font-size: 11.5px !important;
            font-weight: 600 !important;
            text-align: right !important;
            box-sizing: border-box !important;
            outline: none !important;
        }
        .rnp-num-input:focus {
            border-color: var(--rnp-accent) !important;
        }
        .rnp-unit-label {
            font-size: 11px !important;
            font-weight: 600 !important;
            color: var(--rnp-muted) !important;
            min-width: 24px !important;
            text-align: left !important;
        }

        /* Tracked Items Price Watcher Section */
        .rnp-section-divider {
            margin: 10px 0 9px !important;
            border-top: 1px solid var(--rnp-border) !important;
        }
        .rnp-tracked-header {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            margin-bottom: 7px !important;
        }
        .rnp-tracked-form {
            display: flex !important;
            align-items: center !important;
            gap: 6px !important;
        }
        .rnp-input {
            flex: 1 !important;
            min-width: 0 !important;
            height: 28px !important;
            padding: 0 9px !important;
            border-radius: 6px !important;
            border: 1px solid var(--rnp-border) !important;
            background: var(--rnp-surface) !important;
            color: var(--rnp-text) !important;
            font-size: 12px !important;
            box-sizing: border-box !important;
            outline: none !important;
        }
        .rnp-input:focus {
            border-color: var(--rnp-accent) !important;
        }
        .rnp-input::placeholder {
            color: var(--rnp-muted) !important;
            opacity: 0.8 !important;
        }
        .rnp-form-status {
            margin-top: 5px !important;
            font-size: 11px !important;
            font-weight: 600 !important;
            min-height: 0 !important;
            color: var(--rnp-muted) !important;
        }
        .rnp-form-status.rnp-status-err {
            color: #f87171 !important;
        }
        .rnp-form-status.rnp-status-ok {
            color: #34d399 !important;
        }
        .rnp-tracked-list {
            margin-top: 8px !important;
            flex: 1 1 auto !important;
            min-height: 76px !important;
            overflow-y: auto !important;
            scrollbar-width: thin !important;
            padding: 6px !important;
            border-radius: 8px !important;
            background: var(--rnp-well) !important;
            border: 1px solid var(--rnp-border) !important;
            box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.22) !important;
            box-sizing: border-box !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 5px !important;
        }
        .rnp-tracked-empty {
            margin: auto !important;
            font-size: 11.5px !important;
            color: var(--rnp-muted) !important;
            padding: 12px 10px !important;
            text-align: center !important;
        }
        .rnp-tracked-row {
            display: flex !important;
            align-items: center !important;
            gap: 8px !important;
            padding: 6px 7px !important;
            border-radius: 7px !important;
            background: var(--rnp-card) !important;
            border: 1px solid var(--rnp-border) !important;
            flex-shrink: 0 !important;
        }
        .rnp-tracked-thumb {
            width: 34px !important;
            height: 34px !important;
            border-radius: 6px !important;
            background: var(--rnp-bg) !important;
            overflow: hidden !important;
            flex-shrink: 0 !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            color: var(--rnp-muted) !important;
        }
        .rnp-tracked-thumb img {
            width: 100% !important;
            height: 100% !important;
            object-fit: cover !important;
            display: block !important;
        }
        .rnp-tracked-thumb svg {
            width: 16px !important;
            height: 16px !important;
        }
        .rnp-tracked-meta {
            flex: 1 !important;
            min-width: 0 !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 2px !important;
        }
        .rnp-tracked-name {
            font-size: 12px !important;
            font-weight: 600 !important;
            color: var(--rnp-text) !important;
            text-decoration: none !important;
            white-space: nowrap !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            display: block !important;
        }
        .rnp-tracked-name:hover {
            text-decoration: underline !important;
        }
        .rnp-tracked-sub {
            font-size: 11px !important;
            color: var(--rnp-muted) !important;
            display: flex !important;
            align-items: center !important;
            gap: 5px !important;
            flex-wrap: wrap !important;
        }
        .rnp-price-pill {
            font-weight: 700 !important;
            color: #34d399 !important;
        }
        .rnp-price-pill.rnp-price-off {
            color: var(--rnp-muted) !important;
        }
        .rnp-kind-tag {
            font-size: 9.5px !important;
            font-weight: 700 !important;
            text-transform: uppercase !important;
            padding: 1px 4px !important;
            border-radius: 4px !important;
            background: rgba(255, 255, 255, 0.08) !important;
            color: var(--rnp-muted) !important;
        }
        body.light-theme .rnp-kind-tag {
            background: rgba(0, 0, 0, 0.08) !important;
        }
        .rnp-remove-btn {
            width: 24px !important;
            height: 24px !important;
            padding: 0 !important;
            border: none !important;
            border-radius: 6px !important;
            background: transparent !important;
            color: var(--rnp-muted) !important;
            cursor: pointer !important;
            flex-shrink: 0 !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            transition: background 0.12s ease, color 0.12s ease !important;
        }
        .rnp-remove-btn:hover {
            background: rgba(239, 68, 68, 0.16) !important;
            color: var(--rnp-danger) !important;
        }
        .rnp-remove-btn svg {
            width: 13px !important;
            height: 13px !important;
        }

        .rnp-settings-footer {
            display: flex !important;
            align-items: center !important;
            justify-content: flex-end !important;
            gap: 8px !important;
            margin-top: 10px !important;
            padding-top: 10px !important;
            border-top: 1px solid var(--rnp-border) !important;
        }
        .rnp-test-hint {
            margin-right: auto !important;
            font-size: 11px !important;
            color: #f59e0b !important;
            font-weight: 600 !important;
        }

        /* Discord-Style Bottom-Right Slide-In Toasts */
        .rnp-stack {
            position: fixed !important;
            right: 18px !important;
            bottom: 18px !important;
            z-index: 100050 !important;
            width: 372px !important;
            max-width: calc(100vw - 24px) !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 10px !important;
            pointer-events: none !important;
            font-family: inherit !important;
            box-sizing: border-box !important;
        }

        .rnp-dismiss-all-wrap {
            display: flex !important;
            justify-content: flex-end !important;
            pointer-events: none !important;
        }
        .rnp-dismiss-all-btn {
            pointer-events: auto !important;
            padding: 4px 10px !important;
            border-radius: 999px !important;
            border: 1px solid var(--rnp-border) !important;
            background: var(--rnp-bg) !important;
            color: var(--rnp-muted) !important;
            font-size: 12px !important;
            font-weight: 700 !important;
            cursor: pointer !important;
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35) !important;
            transition: background 0.15s ease, color 0.15s ease !important;
        }
        .rnp-dismiss-all-btn:hover {
            background: var(--rnp-surface-hover) !important;
            color: var(--rnp-text) !important;
        }

        .rnp-toast {
            position: relative !important;
            pointer-events: auto !important;
            background: var(--rnp-bg) !important;
            color: var(--rnp-text) !important;
            border: 1px solid var(--rnp-border) !important;
            border-left: 4px solid var(--rnp-toast-accent, var(--rnp-accent)) !important;
            border-radius: 10px !important;
            box-shadow: var(--rnp-shadow) !important;
            padding: 11px 12px 12px !important;
            box-sizing: border-box !important;
            overflow: hidden !important;
            transform: translateX(calc(100% + 28px)) !important;
            opacity: 0 !important;
            transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease !important;
        }
        .rnp-toast.rnp-visible {
            transform: none !important;
            opacity: 1 !important;
        }
        .rnp-toast.rnp-leaving {
            transform: translateX(calc(100% + 28px)) !important;
            opacity: 0 !important;
            pointer-events: none !important;
            transition: transform 0.22s cubic-bezier(0.4, 0, 1, 1), opacity 0.18s ease !important;
        }

        .rnp-toast-top {
            display: flex !important;
            align-items: center !important;
            gap: 6px !important;
            margin-bottom: 8px !important;
            font-size: 11px !important;
            font-weight: 700 !important;
            color: var(--rnp-muted) !important;
            letter-spacing: 0.02em !important;
        }
        .rnp-toast-top svg {
            width: 13px !important;
            height: 13px !important;
            color: var(--rnp-toast-accent, var(--rnp-accent)) !important;
            flex-shrink: 0 !important;
        }
        .rnp-toast-time {
            margin-left: auto !important;
            font-weight: 600 !important;
            opacity: 0.85 !important;
        }
        .rnp-close-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            width: 22px !important;
            height: 22px !important;
            padding: 0 !important;
            margin: -3px -4px -3px 2px !important;
            border: none !important;
            border-radius: 6px !important;
            background: transparent !important;
            color: var(--rnp-muted) !important;
            cursor: pointer !important;
            transition: background 0.12s ease, color 0.12s ease !important;
        }
        .rnp-close-btn:hover {
            background: var(--rnp-surface-hover) !important;
            color: var(--rnp-text) !important;
        }
        .rnp-close-btn svg {
            width: 14px !important;
            height: 14px !important;
            color: currentColor !important;
        }

        .rnp-toast-main {
            display: flex !important;
            align-items: flex-start !important;
            gap: 11px !important;
        }
        .rnp-thumb {
            width: 46px !important;
            height: 46px !important;
            border-radius: 8px !important;
            background: var(--rnp-surface) !important;
            border: 1px solid var(--rnp-border) !important;
            overflow: hidden !important;
            flex-shrink: 0 !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            color: var(--rnp-muted) !important;
        }
        .rnp-thumb.rnp-thumb-circle {
            border-radius: 50% !important;
        }
        .rnp-thumb img {
            width: 100% !important;
            height: 100% !important;
            object-fit: cover !important;
            display: block !important;
        }
        .rnp-thumb svg {
            width: 22px !important;
            height: 22px !important;
        }

        .rnp-text-col {
            flex: 1 !important;
            min-width: 0 !important;
        }
        .rnp-title {
            font-size: 14px !important;
            font-weight: 700 !important;
            line-height: 1.3 !important;
            color: var(--rnp-text) !important;
            margin: 0 0 3px 0 !important;
            word-break: break-word !important;
        }
        .rnp-body {
            font-size: 13px !important;
            font-weight: 400 !important;
            line-height: 1.38 !important;
            color: var(--rnp-muted) !important;
            margin: 0 !important;
            display: -webkit-box !important;
            -webkit-line-clamp: 3 !important;
            -webkit-box-orient: vertical !important;
            overflow: hidden !important;
            word-break: break-word !important;
        }

        .rnp-actions {
            display: flex !important;
            align-items: center !important;
            justify-content: flex-end !important;
            gap: 6px !important;
            margin-top: 10px !important;
        }
        .rnp-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 5px !important;
            height: 28px !important;
            padding: 0 11px !important;
            border-radius: 6px !important;
            border: 1px solid var(--rnp-border) !important;
            background: var(--rnp-surface) !important;
            color: var(--rnp-text) !important;
            font-size: 12px !important;
            font-weight: 600 !important;
            cursor: pointer !important;
            text-decoration: none !important;
            box-sizing: border-box !important;
            white-space: nowrap !important;
            transition: background 0.14s ease, border-color 0.14s ease !important;
        }
        .rnp-btn:hover {
            background: var(--rnp-surface-hover) !important;
        }
        .rnp-btn:disabled {
            opacity: 0.55 !important;
            cursor: default !important;
        }
        .rnp-btn.rnp-btn-primary {
            background: var(--rnp-accent) !important;
            border-color: var(--rnp-accent) !important;
            color: #ffffff !important;
        }
        .rnp-btn.rnp-btn-primary:hover {
            background: var(--rnp-accent-hover) !important;
        }
        .rnp-btn svg {
            width: 13px !important;
            height: 13px !important;
        }
    `);

    // =========================================================================
    // 3. SOUND (WEB AUDIO CHIME — ZERO EXTERNAL ASSETS)
    // =========================================================================
    let sharedAudioCtx = null;

    function playNotificationChime() {
        if (!settings.soundEnabled) return;
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();

            const triggerNotes = () => {
                if (sharedAudioCtx.state !== 'running') return;
                const now = sharedAudioCtx.currentTime;

                const playTone = (freq, startOffset, duration, peakGain) => {
                    const osc = sharedAudioCtx.createOscillator();
                    const gain = sharedAudioCtx.createGain();
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(freq, now + startOffset);

                    gain.gain.setValueAtTime(0.0001, now + startOffset);
                    gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.015);
                    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

                    osc.connect(gain);
                    gain.connect(sharedAudioCtx.destination);
                    osc.start(now + startOffset);
                    osc.stop(now + startOffset + duration + 0.02);
                };

                // Soft Discord-inspired two-note pop (G5 -> C6)
                playTone(783.99, 0.0, 0.13, 0.11);
                playTone(1046.5, 0.085, 0.22, 0.12);
            };

            if (sharedAudioCtx.state === 'suspended') {
                sharedAudioCtx.resume().then(triggerNotes).catch(() => {});
            } else {
                triggerNotes();
            }
        } catch {}
    }

    // =========================================================================
    // 4. SENDR NOTIFICATION PARSER & THUMBNAIL RESOLVER
    // =========================================================================
    function isLoggedIn() {
        if (document.querySelector('meta[name="user-data"]')?.getAttribute('data-userid')) return true;
        if (document.getElementById('navbar-stream')) return true;
        return false;
    }

    function resolveDeeplinkToWebUrl(path) {
        if (!path || typeof path !== 'string') return null;
        const trimmed = path.trim();
        if (/^https?:\/\/(?:www\.|web\.)?roblox\.com\//i.test(trimmed)) return trimmed;
        if (trimmed.startsWith('/')) return `https://www.roblox.com${trimmed}`;

        if (/^roblox:\/\//i.test(trimmed)) {
            const placeMatch = trimmed.match(/(?:^|[?&/])placeId=(\d+)/i);
            if (placeMatch) return `https://www.roblox.com/games/${placeMatch[1]}`;

            const userMatch = trimmed.match(/(?:^|[?&/])userId=(\d+)/i);
            if (userMatch) return `https://www.roblox.com/users/${userMatch[1]}/profile`;

            const groupMatch = trimmed.match(/(?:^|[?&/])(?:groupId|communityId)=(\d+)/i);
            if (groupMatch) return `https://www.roblox.com/communities/${groupMatch[1]}`;

            const assetMatch = trimmed.match(/(?:^|[?&/])assetId=(\d+)/i);
            if (assetMatch) return `https://www.roblox.com/catalog/${assetMatch[1]}`;

            const bundleMatch = trimmed.match(/(?:^|[?&/])bundleId=(\d+)/i);
            if (bundleMatch) return `https://www.roblox.com/bundles/${bundleMatch[1]}`;
        }
        return null;
    }

    function parseSendrNotification(raw) {
        if (!raw || typeof raw !== 'object' || !raw.id) return null;

        const id = String(raw.id);
        const eventTs = Date.parse(raw.eventDate || '') || Date.now();
        const timeLabel = raw.timestamp || 'Just now';
        const isInteracted = Boolean(raw.isInteracted);

        const content = raw.content || {};
        const stateKey = content.currentState || 'default';
        const stateObj = content.states?.[stateKey] || content.states?.default || {};
        const visual = stateObj.visualItems || {};

        const textBody = Array.isArray(visual.textBody) ? visual.textBody[0] : null;
        const buttons = Array.isArray(visual.button) ? visual.button : [];
        const thumbObj = Array.isArray(visual.thumbnail) ? visual.thumbnail[0] : null;

        const title = textBody?.title?.text?.trim()
            || content.notificationType
            || 'Roblox Notification';
        const body = textBody?.label?.text?.trim() || '';

        let webUrl = null;
        let actionLabel = 'View';

        for (const act of textBody?.actions || []) {
            const resolved = resolveDeeplinkToWebUrl(act?.path);
            if (resolved) {
                webUrl = resolved;
                break;
            }
        }

        const primaryBtn = buttons.find((b) => {
            const style = String(b?.buttonStyle || '').toLowerCase();
            const label = String(b?.label?.text || '').toLowerCase();
            return style !== 'secondary' && label !== 'dismiss' && label !== 'ignore';
        });

        if (primaryBtn) {
            for (const act of primaryBtn.actions || []) {
                const resolved = resolveDeeplinkToWebUrl(act?.path);
                if (resolved) {
                    webUrl = resolved;
                    break;
                }
            }
            const btnText = primaryBtn.label?.text?.trim();
            if (btnText && btnText.toLowerCase() !== 'join') {
                actionLabel = btnText;
            } else if (btnText?.toLowerCase() === 'join') {
                actionLabel = 'View Game';
            }
        }

        if (!webUrl) {
            const payload = textBody?.clientEventsPayload || primaryBtn?.clientEventsPayload || {};
            const placeId = payload.place_id || payload.root_place_id;
            const groupId = payload.group_id || payload.community_id;
            const senderId = payload.sender_userid || payload.user_id;
            if (placeId && /^\d+$/.test(String(placeId))) {
                webUrl = `https://www.roblox.com/games/${placeId}`;
            } else if (groupId && /^\d+$/.test(String(groupId))) {
                webUrl = `https://www.roblox.com/communities/${groupId}`;
            } else if (senderId && /^\d+$/.test(String(senderId))) {
                webUrl = `https://www.roblox.com/users/${senderId}/profile`;
            }
        }

        const thumbId = thumbObj?.id ? String(thumbObj.id) : '';
        const thumbType = thumbObj?.idType ? String(thumbObj.idType) : '';

        return {
            id,
            eventTs,
            timeLabel,
            isInteracted,
            title,
            body,
            webUrl,
            actionLabel,
            thumbId,
            thumbType,
            isCircleThumb: /user/i.test(thumbType),
            thumbUrl: /^https?:\/\//i.test(thumbId) ? thumbId : '',
        };
    }

    async function resolveThumbnailUrl(notif) {
        if (notif.thumbUrl || !notif.thumbId) return notif.thumbUrl;
        const id = notif.thumbId;
        if (!/^\d+$/.test(id)) return '';

        const type = notif.thumbType.toLowerCase();
        let endpoint = '';

        // Use PNG so native Windows/OS notifications render thumbnails reliably
        if (type.includes('user')) {
            endpoint = `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${id}&size=150x150&format=Png&isCircular=false`;
        } else if (type.includes('game') || type.includes('universe') || type.includes('experience')) {
            endpoint = `https://thumbnails.roblox.com/v1/games/icons?universeIds=${id}&size=150x150&format=Png&isCircular=false`;
        } else if (type.includes('group') || type.includes('community')) {
            endpoint = `https://thumbnails.roblox.com/v1/groups/icons?groupIds=${id}&size=150x150&format=Png&isCircular=false`;
        } else if (type.includes('bundle')) {
            endpoint = `https://thumbnails.roblox.com/v1/bundles/thumbnails?bundleIds=${id}&size=150x150&format=Png&isCircular=false`;
        } else {
            endpoint = `https://thumbnails.roblox.com/v1/assets?assetIds=${id}&size=150x150&format=Png&isCircular=false`;
        }

        try {
            const res = await fetch(endpoint);
            if (!res.ok) return '';
            const json = await res.json();
            const url = json?.data?.[0]?.imageUrl || '';
            notif.thumbUrl = url;
            return url;
        } catch {
            return '';
        }
    }

    // =========================================================================
    // 5. ITEM PRICE TRACKER (NORMAL ITEMS, BUNDLES, CLASSIC & UGC LIMITEDS)
    // =========================================================================
    function getItemWebUrl(item) {
        return item.itemType === 'Bundle'
            ? `https://www.roblox.com/bundles/${item.id}`
            : `https://www.roblox.com/catalog/${item.id}`;
    }

    function parseTrackedItemInput(raw) {
        const trimmed = String(raw || '').trim();
        if (!trimmed) return null;

        const bundleUrl = trimmed.match(/\/bundles\/(\d+)/i);
        if (bundleUrl) return { id: Number(bundleUrl[1]), itemType: 'Bundle', explicitType: true };

        const assetUrl = trimmed.match(/\/catalog\/(\d+)/i);
        if (assetUrl) return { id: Number(assetUrl[1]), itemType: 'Asset', explicitType: true };

        const bundlePrefix = trimmed.match(/^(?:bundle|b)[:\s#/-]+(\d+)$/i);
        if (bundlePrefix) return { id: Number(bundlePrefix[1]), itemType: 'Bundle', explicitType: true };

        const pureNum = trimmed.match(/^(\d+)$/);
        if (pureNum) return { id: Number(pureNum[1]), itemType: 'Asset', explicitType: false };

        return null;
    }

    function formatRobux(price) {
        if (price === 0) return 'Free';
        if (typeof price === 'number' && Number.isFinite(price)) {
            return `${price.toLocaleString()} R$`;
        }
        return 'Unavailable';
    }

    function formatTrackedPriceDisplay(item) {
        if (typeof item.lastPrice === 'number' && Number.isFinite(item.lastPrice)) {
            return item.lastPrice === 0 ? 'Free' : `${item.lastPrice.toLocaleString()} R$`;
        }
        if (item.lastStatus === 'no_resellers') return 'No Resellers';
        if (item.lastStatus === 'off_sale') return 'Off Sale';
        return 'Checking...';
    }

    function parseRetryAfterMs(res) {
        const raw = res?.headers?.get?.('retry-after') || res?.headers?.get?.('x-ratelimit-reset');
        const sec = Number(raw);
        if (Number.isFinite(sec) && sec > 0) {
            return Math.min(10 * 60 * 1000, Math.max(15000, Math.ceil(sec) * 1000));
        }
        return RATE_LIMIT_BACKOFF_MS;
    }

    async function fetchCatalogDetailsBatch(entries) {
        const map = new Map();
        let rateLimited = false;
        let retryAfterMs = 0;

        for (let i = 0; i < entries.length; i += 120) {
            const chunk = entries.slice(i, i + 120);
            try {
                const res = await rbxFetch('https://catalog.roblox.com/v1/catalog/items/details', {
                    method: 'POST',
                    body: JSON.stringify({
                        items: chunk.map((e) => ({ itemType: e.itemType, id: Number(e.id) })),
                    }),
                });
                if (res.status === 429) {
                    rateLimited = true;
                    retryAfterMs = parseRetryAfterMs(res);
                    break;
                }
                if (!res.ok) continue;
                const json = await res.json();
                for (const d of json?.data || []) {
                    if (!d || !Number.isFinite(Number(d.id))) continue;
                    const type = String(d.itemType || '').toLowerCase() === 'bundle' ? 'Bundle' : 'Asset';
                    map.set(`${type}_${Number(d.id)}`, d);
                }
            } catch {}
        }
        return { map, rateLimited, retryAfterMs };
    }

    async function fetchLiveResellerMinPrice(detail, item) {
        // 1. Collectibles / UGC Limiteds (and migrated collectibles) live resellers endpoint
        if (detail.collectibleItemId) {
            try {
                const url = `https://apis.roblox.com/marketplace-sales/v1/item/${encodeURIComponent(detail.collectibleItemId)}/resellers?limit=10`;
                const res = await rbxFetch(url);
                if (res.status === 429) {
                    return { ok: false, minPrice: null, rateLimited: true, retryAfterMs: parseRetryAfterMs(res) };
                }
                if (res.ok) {
                    const json = await res.json();
                    const prices = (json?.data || [])
                        .map((r) => Number(r?.price))
                        .filter((p) => Number.isFinite(p) && p > 0);
                    return { ok: true, minPrice: prices.length > 0 ? Math.min(...prices) : null };
                }
            } catch {}
        }

        // 2. Classic Roblox Limiteds live resellers endpoint
        if (item.itemType === 'Asset') {
            try {
                const url = `https://economy.roblox.com/v1/assets/${item.id}/resellers?limit=10`;
                const res = await rbxFetch(url);
                if (res.status === 429) {
                    return { ok: false, minPrice: null, rateLimited: true, retryAfterMs: parseRetryAfterMs(res) };
                }
                if (res.ok) {
                    const json = await res.json();
                    const prices = (json?.data || [])
                        .map((r) => Number(r?.price))
                        .filter((p) => Number.isFinite(p) && p > 0);
                    return { ok: true, minPrice: prices.length > 0 ? Math.min(...prices) : null };
                }
            } catch {}
        }

        return { ok: false, minPrice: null };
    }

    function isLimitedDetail(detail) {
        const restrictions = Array.isArray(detail.itemRestrictions) ? detail.itemRestrictions : [];
        return Boolean(
            restrictions.includes('Limited')
            || restrictions.includes('LimitedUnique')
            || restrictions.includes('Collectible')
            || detail.hasResellers === true
            || Number(detail.totalQuantity) > 0,
        );
    }

    function resolvePriceSnapshot(detail, liveResale = null) {
        const restrictions = Array.isArray(detail.itemRestrictions) ? detail.itemRestrictions : [];
        const isLimited = isLimitedDetail(detail);
        const isUgcLimited = isLimited && (
            restrictions.includes('Collectible')
            || (Number(detail.totalQuantity) > 0 && !restrictions.includes('Limited'))
        );

        const priceStatus = String(detail.priceStatus || '');
        const isOffSale = /off\s*sale/i.test(priceStatus);
        const rawPrice = typeof detail.price === 'number' && Number.isFinite(detail.price) ? detail.price : null;
        const unitsLeft = Number(detail.unitsAvailableForConsumption || 0);
        const saleLoc = String(detail.saleLocationType ?? '');
        const isInExperienceOnly = saleLoc === '3' || saleLoc === '0' || /experience|devapi|notapplicable/i.test(saleLoc);

        const kindTag = isUgcLimited
            ? 'UGC Ltd'
            : (isLimited ? 'Limited' : (String(detail.itemType || '').toLowerCase() === 'bundle' ? 'Bundle' : ''));

        if (isLimited) {
            let resalePrice = null;
            if (liveResale?.ok) {
                resalePrice = liveResale.minPrice;
            } else {
                // Fallback if live reseller endpoint was temporarily unavailable
                if (typeof detail.lowestResalePrice === 'number' && detail.lowestResalePrice > 0) {
                    resalePrice = detail.lowestResalePrice;
                } else if (!isInExperienceOnly && unitsLeft === 0 && typeof detail.lowestPrice === 'number' && detail.lowestPrice > 0) {
                    resalePrice = detail.lowestPrice;
                } else if (liveResale && !liveResale.ok) {
                    // Don't overwrite valid data with an ambiguous fallback when live check failed
                    return null;
                }
            }

            // Only count original primary stock if it is actually buyable on the website
            const webPrimaryPrice = (!isInExperienceOnly && unitsLeft > 0 && !isOffSale && rawPrice !== null)
                ? rawPrice
                : null;

            if (webPrimaryPrice !== null && resalePrice !== null) {
                if (webPrimaryPrice <= resalePrice) {
                    return { name: detail.name, price: webPrimaryPrice, status: 'on_sale', source: 'Original', kindTag };
                }
                return { name: detail.name, price: resalePrice, status: 'on_sale', source: 'Reseller', kindTag };
            }
            if (resalePrice !== null) {
                return { name: detail.name, price: resalePrice, status: 'on_sale', source: 'Reseller', kindTag };
            }
            if (webPrimaryPrice !== null) {
                return { name: detail.name, price: webPrimaryPrice, status: 'on_sale', source: 'Original', kindTag };
            }
            return { name: detail.name, price: null, status: 'no_resellers', source: 'Reseller', kindTag };
        }

        // Standard non-limited asset or bundle
        if (isOffSale) {
            return { name: detail.name, price: null, status: 'off_sale', source: '', kindTag };
        }
        if (rawPrice !== null) {
            return { name: detail.name, price: rawPrice, status: 'on_sale', source: '', kindTag };
        }
        if (/free/i.test(priceStatus)) {
            return { name: detail.name, price: 0, status: 'on_sale', source: '', kindTag };
        }
        if (typeof detail.lowestPrice === 'number' && Number.isFinite(detail.lowestPrice)) {
            return { name: detail.name, price: detail.lowestPrice, status: 'on_sale', source: '', kindTag };
        }
        return { name: detail.name, price: null, status: 'off_sale', source: '', kindTag };
    }

    function buildPriceChangeAlert(item, prevPrice, prevStatus, snap) {
        const nextPrice = snap.price;
        const nextStatus = snap.status;
        if (prevPrice === nextPrice && prevStatus === nextStatus) return null;

        const dropsOnly = Boolean(settings.priceDropsOnly);
        let body = '';
        let accentColor = '#02b757';
        let headerLabel = 'Price Alert';

        if (prevPrice !== null && nextPrice !== null) {
            if (nextPrice < prevPrice) {
                const diff = prevPrice - nextPrice;
                headerLabel = 'Price Drop';
                accentColor = '#02b757';
                body = nextPrice === 0
                    ? `Now Free! (was ${formatRobux(prevPrice)})`
                    : `${formatRobux(prevPrice)} → ${formatRobux(nextPrice)} (-${diff.toLocaleString()} R$)`;
            } else {
                if (dropsOnly) return null;
                const diff = nextPrice - prevPrice;
                headerLabel = 'Price Increase';
                accentColor = '#f59e0b';
                body = `${formatRobux(prevPrice)} → ${formatRobux(nextPrice)} (+${diff.toLocaleString()} R$)`;
            }
        } else if (prevPrice === null && nextPrice !== null) {
            headerLabel = prevStatus === 'no_resellers' ? 'Reseller Listed' : 'Back On Sale';
            accentColor = '#02b757';
            body = `${prevStatus === 'no_resellers' ? 'Now available' : 'Now on sale'}: ${formatRobux(nextPrice)}`;
        } else if (prevPrice !== null && nextPrice === null) {
            if (dropsOnly) return null;
            headerLabel = nextStatus === 'no_resellers' ? 'No Resellers' : 'Off Sale';
            accentColor = '#f59e0b';
            body = `${nextStatus === 'no_resellers' ? 'No resellers remaining' : 'Went off sale'} (was ${formatRobux(prevPrice)})`;
        } else {
            return null;
        }

        return {
            id: `price_${item.itemType}_${item.id}_${Date.now()}`,
            eventTs: Date.now(),
            timeLabel: 'Just now',
            isInteracted: false,
            headerLabel,
            headerIcon: ICONS.tag,
            accentColor,
            title: snap.name || item.name || `${item.itemType} #${item.id}`,
            body,
            webUrl: getItemWebUrl(item),
            actionLabel: 'View Item',
            thumbId: String(item.id),
            thumbType: item.itemType === 'Bundle' ? 'bundle' : 'asset',
            isCircleThumb: false,
            thumbUrl: item.thumbUrl || '',
        };
    }

    async function addTrackedItemFromInput(rawInput) {
        const parsed = parseTrackedItemInput(rawInput);
        if (!parsed) {
            return { ok: false, message: 'Enter a valid item ID or Roblox catalog/bundle URL.' };
        }

        trackedItems = loadTrackedItems();
        if (trackedItems.some((x) => Number(x.id) === parsed.id && (!parsed.explicitType || x.itemType === parsed.itemType))) {
            return { ok: false, message: 'Already tracking this item.' };
        }

        let itemType = parsed.itemType;
        let detailRes = await fetchCatalogDetailsBatch([{ itemType, id: parsed.id }]);
        if (detailRes.rateLimited) {
            return { ok: false, message: 'Rate limited by Roblox — try again shortly.' };
        }
        let detail = detailRes.map.get(`${itemType}_${parsed.id}`);

        if (!detail && !parsed.explicitType) {
            itemType = 'Bundle';
            detailRes = await fetchCatalogDetailsBatch([{ itemType, id: parsed.id }]);
            if (detailRes.rateLimited) {
                return { ok: false, message: 'Rate limited by Roblox — try again shortly.' };
            }
            detail = detailRes.map.get(`Bundle_${parsed.id}`);
        }

        if (!detail) {
            return { ok: false, message: 'Item not found on Roblox catalog.' };
        }

        let liveResale = null;
        if (isLimitedDetail(detail)) {
            liveResale = await fetchLiveResellerMinPrice(detail, { id: parsed.id, itemType });
            if (liveResale?.rateLimited) {
                return { ok: false, message: 'Rate limited by Roblox — try again shortly.' };
            }
        }

        const snap = resolvePriceSnapshot(detail, liveResale);
        if (!snap) {
            return { ok: false, message: 'Could not read live price. Try again in a moment.' };
        }

        const thumbHolder = {
            thumbId: String(parsed.id),
            thumbType: itemType === 'Bundle' ? 'bundle' : 'asset',
            thumbUrl: '',
        };
        const thumbUrl = await resolveThumbnailUrl(thumbHolder);

        const newItem = {
            id: parsed.id,
            itemType,
            name: snap.name || `${itemType} #${parsed.id}`,
            kindTag: snap.kindTag || '',
            source: snap.source || '',
            lastPrice: snap.price,
            lastStatus: snap.status,
            thumbUrl,
            lastCheckedAt: Date.now(),
        };

        trackedItems = loadTrackedItems();
        if (trackedItems.some((x) => Number(x.id) === newItem.id && x.itemType === newItem.itemType)) {
            return { ok: false, message: 'Already tracking this item.' };
        }
        saveTrackedItems([newItem, ...trackedItems]);

        return {
            ok: true,
            message: `Tracking ${newItem.name} (${formatTrackedPriceDisplay(newItem)})`,
        };
    }

    let priceCheckInProgress = false;

    async function checkTrackedItemPrices({ force = false } = {}) {
        if (priceCheckInProgress) return { checked: 0, alerts: 0 };
        if (!isLoggedIn()) return { checked: 0, alerts: 0 };

        trackedItems = loadTrackedItems();
        if (trackedItems.length === 0) return { checked: 0, alerts: 0 };

        if (!force && !settings.inPageToasts && !settings.osNotifications) {
            return { checked: 0, alerts: 0 };
        }

        const now = Date.now();
        sharedState = loadState();

        if (now < sharedState.priceBackoffUntil) {
            return {
                checked: 0,
                alerts: 0,
                rateLimited: true,
                waitSec: Math.max(1, Math.ceil((sharedState.priceBackoffUntil - now) / 1000)),
            };
        }

        const requiredGapMs = force
            ? MANUAL_PRICE_CHECK_GAP_MS
            : settings.priceCheckMin * 60 * 1000;
        const elapsedMs = now - sharedState.lastPriceCheckAt;

        if (elapsedMs < requiredGapMs) {
            return {
                checked: 0,
                alerts: 0,
                throttled: force,
                waitSec: Math.max(1, Math.ceil((requiredGapMs - elapsedMs) / 1000)),
            };
        }

        priceCheckInProgress = true;
        saveState({ lastPriceCheckAt: now });

        try {
            const detailRes = await fetchCatalogDetailsBatch(trackedItems);
            if (detailRes.rateLimited) {
                const retryMs = detailRes.retryAfterMs || RATE_LIMIT_BACKOFF_MS;
                saveState({ priceBackoffUntil: Date.now() + retryMs });
                return { checked: 0, alerts: 0, rateLimited: true, waitSec: Math.ceil(retryMs / 1000) };
            }

            const snapshots = new Map();
            let hitRateLimit = false;
            let backoffWaitSec = 0;

            for (let i = 0; i < trackedItems.length; i++) {
                const item = trackedItems[i];
                const detail = detailRes.map.get(`${item.itemType}_${item.id}`);
                if (!detail) continue;

                let liveResale = null;
                if (isLimitedDetail(detail)) {
                    liveResale = await fetchLiveResellerMinPrice(detail, item);
                    if (liveResale?.rateLimited) {
                        const retryMs = liveResale.retryAfterMs || RATE_LIMIT_BACKOFF_MS;
                        saveState({ priceBackoffUntil: Date.now() + retryMs });
                        hitRateLimit = true;
                        backoffWaitSec = Math.ceil(retryMs / 1000);
                        break;
                    }
                    if (i < trackedItems.length - 1) {
                        await new Promise((r) => setTimeout(r, 150));
                    }
                }

                const snap = resolvePriceSnapshot(detail, liveResale);
                if (snap) snapshots.set(`${item.itemType}_${item.id}`, snap);
            }

            // Re-read fresh tracked list right before diffing so removals/other tabs stay in sync
            const freshList = loadTrackedItems();
            const alerts = [];
            let changed = false;

            const updatedList = freshList.map((item) => {
                const snap = snapshots.get(`${item.itemType}_${item.id}`);
                if (!snap) return item;

                const alert = buildPriceChangeAlert(item, item.lastPrice ?? null, item.lastStatus || '', snap);
                if (alert) alerts.push(alert);

                changed = true;
                return {
                    ...item,
                    name: snap.name || item.name,
                    kindTag: snap.kindTag ?? '',
                    source: snap.source || '',
                    lastPrice: snap.price,
                    lastStatus: snap.status,
                    lastCheckedAt: Date.now(),
                };
            });

            if (changed) {
                saveTrackedItems(updatedList);
            }

            if (alerts.length > 0 && (settings.inPageToasts || settings.osNotifications)) {
                await dispatchNotifications(alerts);
            }

            return {
                checked: snapshots.size,
                alerts: alerts.length,
                rateLimited: hitRateLimit,
                waitSec: backoffWaitSec,
            };
        } catch {
            return { checked: 0, alerts: 0 };
        } finally {
            priceCheckInProgress = false;
        }
    }

    // =========================================================================
    // 6. TOAST STACK & OS NOTIFICATION DISPATCHER
    // =========================================================================
    let stackEl = null;
    let dismissAllWrap = null;
    const activeToasts = new Set();

    function ensureStack() {
        if (stackEl && stackEl.isConnected) return stackEl;
        stackEl = document.createElement('div');
        stackEl.className = 'rnp-stack';

        dismissAllWrap = document.createElement('div');
        dismissAllWrap.className = 'rnp-dismiss-all-wrap';
        dismissAllWrap.style.display = 'none';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rnp-dismiss-all-btn';
        btn.textContent = 'Dismiss All';
        btn.addEventListener('click', () => {
            Array.from(activeToasts).forEach((el) => dismissToastElement(el));
        });

        dismissAllWrap.appendChild(btn);
        stackEl.appendChild(dismissAllWrap);
        document.body.appendChild(stackEl);
        return stackEl;
    }

    function updateDismissAllVisibility() {
        if (!dismissAllWrap) return;
        dismissAllWrap.style.display = activeToasts.size >= 2 ? 'flex' : 'none';
    }

    function dismissToastElement(toastEl) {
        if (!toastEl || toastEl.dataset.rnpClosing === '1') return;
        toastEl.dataset.rnpClosing = '1';
        activeToasts.delete(toastEl);
        updateDismissAllVisibility();

        toastEl.classList.remove('rnp-visible');
        toastEl.classList.add('rnp-leaving');
        setTimeout(() => {
            toastEl.remove();
            if (activeToasts.size === 0 && stackEl?.isConnected) {
                stackEl.remove();
                stackEl = null;
                dismissAllWrap = null;
            }
        }, 240);
    }

    function openRobloxBell() {
        const bellBtn = document.querySelector('#navbar-stream button, button[aria-label="Notifications"]');
        if (bellBtn) {
            if (bellBtn.getAttribute('aria-expanded') !== 'true') {
                bellBtn.click();
            }
            return true;
        }
        return false;
    }

    function showInPageToast(notif) {
        const container = ensureStack();

        while (activeToasts.size >= MAX_VISIBLE_TOASTS) {
            const oldest = activeToasts.values().next().value;
            if (!oldest) break;
            dismissToastElement(oldest);
        }

        const toast = document.createElement('div');
        toast.className = 'rnp-toast';
        toast.setAttribute('role', 'status');
        if (notif.accentColor) {
            toast.style.setProperty('--rnp-toast-accent', notif.accentColor);
        }

        const top = document.createElement('div');
        top.className = 'rnp-toast-top';
        top.innerHTML = `${notif.headerIcon || ICONS.bell}<span></span>`;
        top.querySelector('span').textContent = notif.headerLabel || 'Roblox Notification';

        const timeEl = document.createElement('span');
        timeEl.className = 'rnp-toast-time';
        timeEl.textContent = notif.timeLabel;
        top.appendChild(timeEl);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'rnp-close-btn';
        closeBtn.title = 'Dismiss';
        closeBtn.setAttribute('aria-label', 'Dismiss notification');
        closeBtn.innerHTML = ICONS.close;
        closeBtn.addEventListener('click', () => dismissToastElement(toast));
        top.appendChild(closeBtn);

        const main = document.createElement('div');
        main.className = 'rnp-toast-main';

        const thumb = document.createElement('div');
        thumb.className = `rnp-thumb ${notif.isCircleThumb ? 'rnp-thumb-circle' : ''}`;
        if (notif.thumbUrl) {
            const img = document.createElement('img');
            img.src = notif.thumbUrl;
            img.alt = '';
            img.addEventListener('error', () => { thumb.innerHTML = notif.headerIcon || ICONS.bell; });
            thumb.appendChild(img);
        } else {
            thumb.innerHTML = notif.headerIcon || ICONS.bell;
        }

        const textCol = document.createElement('div');
        textCol.className = 'rnp-text-col';

        const titleEl = document.createElement('p');
        titleEl.className = 'rnp-title';
        titleEl.textContent = notif.title;
        textCol.appendChild(titleEl);

        if (notif.body) {
            const bodyEl = document.createElement('p');
            bodyEl.className = 'rnp-body';
            bodyEl.textContent = notif.body;
            textCol.appendChild(bodyEl);
        }

        main.appendChild(thumb);
        main.appendChild(textCol);

        const actions = document.createElement('div');
        actions.className = 'rnp-actions';

        const dismissBtn = document.createElement('button');
        dismissBtn.type = 'button';
        dismissBtn.className = 'rnp-btn';
        dismissBtn.textContent = 'Dismiss';
        dismissBtn.addEventListener('click', () => dismissToastElement(toast));
        actions.appendChild(dismissBtn);

        const primaryBtn = document.createElement('button');
        primaryBtn.type = 'button';
        primaryBtn.className = 'rnp-btn rnp-btn-primary';
        if (notif.webUrl) {
            primaryBtn.innerHTML = `<span></span>${ICONS.extLink}`;
            primaryBtn.querySelector('span').textContent = notif.actionLabel || 'View';
            primaryBtn.addEventListener('click', () => {
                window.open(notif.webUrl, '_blank', 'noopener');
                dismissToastElement(toast);
            });
        } else {
            primaryBtn.textContent = 'Open Bell';
            primaryBtn.addEventListener('click', () => {
                openRobloxBell();
                dismissToastElement(toast);
            });
        }
        actions.appendChild(primaryBtn);

        toast.appendChild(top);
        toast.appendChild(main);
        toast.appendChild(actions);

        container.appendChild(toast);
        activeToasts.add(toast);
        updateDismissAllVisibility();

        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                if (toast.isConnected && toast.dataset.rnpClosing !== '1') {
                    toast.classList.add('rnp-visible');
                }
            });
        });
    }

    function showOsNotification(notif, suppressOsSound = false) {
        if (!settings.osNotifications || typeof GM_notification !== 'function') return;
        try {
            GM_notification({
                title: notif.headerLabel && notif.headerLabel !== 'Roblox Notification'
                    ? `${notif.headerLabel}: ${notif.title}`
                    : notif.title,
                text: notif.body || 'New Roblox notification',
                image: notif.thumbUrl || undefined,
                silent: !settings.soundEnabled || suppressOsSound,
                onclick: () => {
                    window.focus();
                    if (notif.webUrl) {
                        window.open(notif.webUrl, '_blank', 'noopener');
                    } else {
                        openRobloxBell();
                    }
                },
            });
        } catch {}
    }

    function renderInPageBatch(orderedItems, shouldPlayChime) {
        orderedItems.forEach((n, idx) => {
            setTimeout(() => showInPageToast(n), idx * 110);
        });
        if (shouldPlayChime) {
            playNotificationChime();
        }
    }

    async function dispatchNotifications(items) {
        if (!items || items.length === 0) return;

        await Promise.all(items.map((n) => resolveThumbnailUrl(n)));

        const ordered = [...items].reverse();
        const willPlayChime = Boolean(
            settings.soundEnabled && (settings.inPageToasts || settings.osNotifications),
        );

        const activeTab = loadActiveTab();
        const shouldRelay = Boolean(
            settings.inPageToasts
            && typeof GM_addValueChangeListener === 'function'
            && document.visibilityState !== 'visible'
            && activeTab?.tabId
            && activeTab.tabId !== TAB_ID,
        );

        if (settings.osNotifications) {
            const canAutoplayChime = Boolean(
                shouldRelay
                || navigator.userActivation?.hasBeenActive
                || sharedAudioCtx?.state === 'running',
            );
            ordered.forEach((n) => showOsNotification(n, willPlayChime && canAutoplayChime));
        }

        if (settings.inPageToasts) {
            if (shouldRelay) {
                const relayId = `${TAB_ID}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                const timer = setTimeout(() => {
                    pendingRelayAcks.delete(relayId);
                    renderInPageBatch(ordered, willPlayChime);
                }, 500);
                pendingRelayAcks.set(relayId, () => clearTimeout(timer));

                GM_setValue(TOAST_RELAY_KEY, JSON.stringify({
                    relayId,
                    targetTabId: activeTab.tabId,
                    items: ordered,
                    playChime: willPlayChime,
                }));
            } else {
                renderInPageBatch(ordered, willPlayChime);
            }
        } else if (willPlayChime) {
            playNotificationChime();
        }
    }

    // =========================================================================
    // 7. NOTIFICATION CHECKER (LOAD, NAVIGATION & OPTIONAL 60S POLL)
    // =========================================================================
    let checkInProgress = false;
    let lastLocalCheckAt = 0;
    let pollTimer = null;
    let pricePollTimer = null;
    let lastHref = window.location.href;

    function waitForFullPageLoad() {
        return new Promise((resolve) => {
            const finish = () => setTimeout(resolve, 350);
            if (document.readyState === 'complete') {
                finish();
            } else {
                window.addEventListener('load', finish, { once: true });
            }
        });
    }

    async function fetchRecentNotifications(maxRows = 10) {
        const res = await fetch(
            `https://notifications.roblox.com/v2/stream-notifications/get-recent?startIndex=0&maxRows=${maxRows}`,
            { credentials: 'include' },
        );
        if (!res.ok) return null;
        const data = await res.json();
        const list = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
        return list.map(parseSendrNotification).filter(Boolean);
    }

    async function checkForNewNotifications({ force = false, fromPoll = false } = {}) {
        if (checkInProgress) return;
        if (!isLoggedIn()) return;
        if (!settings.inPageToasts && !settings.osNotifications) return;

        const now = Date.now();
        sharedState = loadState();

        if (!force) {
            const bgPollMs = settings.backgroundPollSec * 1000;
            if (fromPoll && now - sharedState.lastPollAt < Math.max(1000, bgPollMs - 3000)) return;
            if (!fromPoll && now - lastLocalCheckAt < MIN_NAV_CHECK_GAP_MS) return;
        }

        checkInProgress = true;
        lastLocalCheckAt = now;
        if (fromPoll) saveState({ lastPollAt: now });

        try {
            if (fromPoll && sharedState.initialized) {
                const countRes = await fetch(
                    'https://notifications.roblox.com/v2/stream-notifications/unread-count',
                    { credentials: 'include' },
                );
                if (countRes.ok) {
                    const countJson = await countRes.json();
                    if (Number(countJson?.unreadNotifications || 0) === 0) return;
                }
            }

            const recent = await fetchRecentNotifications(sharedState.initialized ? 10 : 15);
            if (!recent) return;

            sharedState = loadState();
            const seenSet = new Set(sharedState.seenIds);

            if (!sharedState.initialized) {
                const newestTs = recent.reduce((max, n) => Math.max(max, n.eventTs), 0);
                saveState({
                    initialized: true,
                    baselineTs: newestTs || (Date.now() - 60000),
                    seenIds: recent.map((n) => n.id),
                });
                return;
            }

            const freshItems = recent.filter(
                (n) => !seenSet.has(n.id) && !n.isInteracted && n.eventTs > sharedState.baselineTs,
            );
            if (freshItems.length === 0) return;

            const nextSeen = [...sharedState.seenIds, ...freshItems.map((n) => n.id)];
            const maxEventTs = freshItems.reduce((max, n) => Math.max(max, n.eventTs), sharedState.baselineTs);
            saveState({
                seenIds: nextSeen,
                baselineTs: maxEventTs,
            });

            await dispatchNotifications(freshItems);
        } catch {} finally {
            checkInProgress = false;
        }
    }

    function runAllChecks(opts = {}) {
        checkForNewNotifications(opts);
        checkTrackedItemPrices({ force: false });
    }

    function syncPollingTimer() {
        if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
        }
        if (pricePollTimer) {
            clearInterval(pricePollTimer);
            pricePollTimer = null;
        }
        if (settings.backgroundPolling) {
            pollTimer = setInterval(() => {
                checkForNewNotifications({ fromPoll: true });
            }, settings.backgroundPollSec * 1000);

            pricePollTimer = setInterval(() => {
                checkTrackedItemPrices({ force: false });
            }, settings.priceCheckMin * 60 * 1000);
        }
    }

    function handleRouteChange() {
        if (window.location.href === lastHref) return;
        lastHref = window.location.href;
        setTimeout(() => runAllChecks(), 450);
    }

    const origPush = history.pushState;
    history.pushState = function (...args) {
        const res = origPush.apply(this, args);
        handleRouteChange();
        return res;
    };
    const origReplace = history.replaceState;
    history.replaceState = function (...args) {
        const res = origReplace.apply(this, args);
        handleRouteChange();
        return res;
    };
    window.addEventListener('popstate', handleRouteChange);

    // =========================================================================
    // 8. BELL HEADER SETTINGS BUTTON & DROPDOWN PANEL
    // =========================================================================
    function syncSettingsPanelUI() {
        document.querySelectorAll('.rnp-settings-panel .rnp-switch[data-rnp-key]').forEach((sw) => {
            const key = sw.dataset.rnpKey;
            sw.setAttribute('aria-checked', String(Boolean(settings[key])));
        });
        document.querySelectorAll('.rnp-settings-panel .rnp-num-input[data-rnp-key]').forEach((inp) => {
            const key = inp.dataset.rnpKey;
            if (document.activeElement !== inp) {
                inp.value = String(settings[key]);
            }
        });
        document.querySelectorAll('.rnp-settings-panel .rnp-interval-row[data-rnp-requires]').forEach((row) => {
            const reqKey = row.dataset.rnpRequires;
            row.classList.toggle('rnp-dimmed', !settings[reqKey]);
        });
    }

    function renderTrackedListInto(listEl, countEl) {
        if (!listEl) return;
        if (countEl) {
            countEl.textContent = trackedItems.length > 0
                ? `Tracked Items (${trackedItems.length})`
                : 'Tracked Items';
        }

        listEl.textContent = '';
        if (trackedItems.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'rnp-tracked-empty';
            empty.textContent = 'No items tracked yet. Paste an Asset/Bundle ID or URL above.';
            listEl.appendChild(empty);
            return;
        }

        for (const item of trackedItems) {
            const row = document.createElement('div');
            row.className = 'rnp-tracked-row';

            const thumb = document.createElement('div');
            thumb.className = 'rnp-tracked-thumb';
            if (item.thumbUrl) {
                const img = document.createElement('img');
                img.src = item.thumbUrl;
                img.alt = '';
                img.addEventListener('error', () => { thumb.innerHTML = ICONS.tag; });
                thumb.appendChild(img);
            } else {
                thumb.innerHTML = ICONS.tag;
            }

            const meta = document.createElement('div');
            meta.className = 'rnp-tracked-meta';

            const nameLink = document.createElement('a');
            nameLink.className = 'rnp-tracked-name';
            nameLink.href = getItemWebUrl(item);
            nameLink.target = '_blank';
            nameLink.rel = 'noopener noreferrer';
            nameLink.textContent = item.name || `${item.itemType} #${item.id}`;
            nameLink.title = nameLink.textContent;

            const sub = document.createElement('div');
            sub.className = 'rnp-tracked-sub';

            const priceEl = document.createElement('span');
            const isOff = item.lastPrice == null;
            priceEl.className = `rnp-price-pill ${isOff ? 'rnp-price-off' : ''}`;
            priceEl.textContent = formatTrackedPriceDisplay(item);
            sub.appendChild(priceEl);

            if (item.kindTag) {
                const tagEl = document.createElement('span');
                tagEl.className = 'rnp-kind-tag';
                tagEl.textContent = item.kindTag;
                sub.appendChild(tagEl);
            }

            meta.appendChild(nameLink);
            meta.appendChild(sub);

            const removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.className = 'rnp-remove-btn';
            removeBtn.title = 'Stop tracking';
            removeBtn.setAttribute('aria-label', `Stop tracking ${item.name || item.id}`);
            removeBtn.innerHTML = ICONS.close;
            removeBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const fresh = loadTrackedItems().filter(
                    (x) => !(Number(x.id) === Number(item.id) && x.itemType === item.itemType),
                );
                saveTrackedItems(fresh);
            });

            row.appendChild(thumb);
            row.appendChild(meta);
            row.appendChild(removeBtn);
            listEl.appendChild(row);
        }
    }

    function renderAllTrackedLists() {
        document.querySelectorAll('.rnp-settings-panel').forEach((panel) => {
            renderTrackedListInto(
                panel.querySelector('.rnp-tracked-list'),
                panel.querySelector('.rnp-tracked-title'),
            );
        });
    }

    function setPanelOpen(btn, panel, open) {
        const base = panel.closest('.notification-stream-base') || panel.parentElement;
        base?.classList.toggle('rnp-panel-open', open);
        panel.classList.toggle('rnp-open', open);
        btn.classList.toggle('rnp-active', open);
        btn.setAttribute('aria-expanded', String(open));
    }

    function buildSettingsPanel(toggleBtn) {
        const panel = document.createElement('div');
        panel.className = 'rnp-settings-panel';
        panel.setAttribute('role', 'region');
        panel.setAttribute('aria-label', 'Popup Notification Settings');

        const titleRow = document.createElement('div');
        titleRow.className = 'rnp-settings-title-row';

        const title = document.createElement('span');
        title.className = 'rnp-settings-title';
        title.textContent = 'Popup Settings';
        titleRow.appendChild(title);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'rnp-close-btn';
        closeBtn.title = 'Close settings';
        closeBtn.setAttribute('aria-label', 'Close popup settings');
        closeBtn.innerHTML = ICONS.close;
        closeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            setPanelOpen(toggleBtn, panel, false);
        });
        titleRow.appendChild(closeBtn);
        panel.appendChild(titleRow);

        function createToggleRow(item) {
            const row = document.createElement('div');
            row.className = 'rnp-setting-row';

            const info = document.createElement('div');
            info.className = 'rnp-setting-info';

            const labelEl = document.createElement('span');
            labelEl.className = 'rnp-setting-label';
            labelEl.textContent = item.label;

            const subEl = document.createElement('span');
            subEl.className = 'rnp-setting-sub';
            subEl.textContent = item.sub;

            info.appendChild(labelEl);
            info.appendChild(subEl);

            const sw = document.createElement('button');
            sw.type = 'button';
            sw.className = 'rnp-switch';
            sw.setAttribute('role', 'switch');
            sw.setAttribute('aria-label', item.label);
            sw.setAttribute('aria-checked', String(Boolean(settings[item.key])));
            sw.dataset.rnpKey = item.key;

            row.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                saveSettings({ [item.key]: !settings[item.key] });
            });

            row.appendChild(info);
            row.appendChild(sw);
            return row;
        }

        function createIntervalRow(cfg) {
            const row = document.createElement('div');
            row.className = `rnp-interval-row ${cfg.extraClass || ''}`.trim();
            if (cfg.requires) {
                row.dataset.rnpRequires = cfg.requires;
                row.classList.toggle('rnp-dimmed', !settings[cfg.requires]);
            }

            const prompt = document.createElement('span');
            prompt.className = 'rnp-interval-prompt';
            prompt.append('Check every');

            const minHint = document.createElement('span');
            minHint.className = 'rnp-interval-min';
            minHint.textContent = `(min ${cfg.min}${cfg.shortUnit})`;
            prompt.appendChild(minHint);

            const ctrl = document.createElement('div');
            ctrl.className = 'rnp-interval-control';

            const numInput = document.createElement('input');
            numInput.type = 'number';
            numInput.className = 'rnp-num-input';
            numInput.min = String(cfg.min);
            numInput.max = String(cfg.max);
            numInput.step = '1';
            numInput.value = String(settings[cfg.key]);
            numInput.dataset.rnpKey = cfg.key;
            numInput.setAttribute('aria-label', cfg.ariaLabel);

            const commitValue = () => {
                const clamped = clampInt(numInput.value, cfg.min, cfg.max, cfg.fallback);
                numInput.value = String(clamped);
                if (settings[cfg.key] !== clamped) {
                    saveSettings({ [cfg.key]: clamped });
                }
            };

            numInput.addEventListener('change', commitValue);
            numInput.addEventListener('blur', commitValue);
            numInput.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    e.stopPropagation();
                    numInput.blur();
                    setPanelOpen(toggleBtn, panel, false);
                    return;
                }
                e.stopPropagation();
                if (e.key === 'Enter') {
                    e.preventDefault();
                    commitValue();
                    numInput.blur();
                }
            });

            const unitEl = document.createElement('span');
            unitEl.className = 'rnp-unit-label';
            unitEl.textContent = cfg.unit;

            ctrl.appendChild(numInput);
            ctrl.appendChild(unitEl);
            row.appendChild(prompt);
            row.appendChild(ctrl);
            return row;
        }

        for (const item of SETTING_ITEMS) {
            panel.appendChild(createToggleRow(item));
            if (item.key === 'backgroundPolling') {
                panel.appendChild(createIntervalRow({
                    key: 'backgroundPollSec',
                    ariaLabel: 'Notification background check interval in seconds',
                    unit: 'sec',
                    shortUnit: 's',
                    min: MIN_BG_POLL_SEC,
                    max: MAX_BG_POLL_SEC,
                    fallback: DEFAULT_BG_POLL_SEC,
                    requires: 'backgroundPolling',
                    extraClass: 'rnp-interval-nested',
                }));
            }
        }

        // Tracked Items Price Watcher section
        const divider = document.createElement('div');
        divider.className = 'rnp-section-divider';
        panel.appendChild(divider);

        const trackedHeader = document.createElement('div');
        trackedHeader.className = 'rnp-tracked-header';

        const trackedTitle = document.createElement('span');
        trackedTitle.className = 'rnp-settings-title rnp-tracked-title';
        trackedTitle.textContent = 'Tracked Items';
        trackedHeader.appendChild(trackedTitle);

        const checkNowBtn = document.createElement('button');
        checkNowBtn.type = 'button';
        checkNowBtn.className = 'rnp-btn';
        checkNowBtn.style.height = '24px';
        checkNowBtn.style.padding = '0 8px';
        checkNowBtn.style.fontSize = '11px';
        checkNowBtn.innerHTML = `${ICONS.refresh}<span>Check Prices</span>`;
        trackedHeader.appendChild(checkNowBtn);
        panel.appendChild(trackedHeader);

        const form = document.createElement('div');
        form.className = 'rnp-tracked-form';

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'rnp-input';
        input.placeholder = 'Item ID or catalog/bundle URL...';
        input.autocomplete = 'off';
        input.spellcheck = false;

        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'rnp-btn rnp-btn-primary';
        addBtn.textContent = 'Add';

        form.appendChild(input);
        form.appendChild(addBtn);
        panel.appendChild(form);

        const formStatus = document.createElement('div');
        formStatus.className = 'rnp-form-status';
        formStatus.style.display = 'none';
        panel.appendChild(formStatus);

        let statusTimer = null;
        function showFormStatus(msg, isError = false) {
            formStatus.textContent = msg;
            formStatus.className = `rnp-form-status ${isError ? 'rnp-status-err' : 'rnp-status-ok'}`;
            formStatus.style.display = 'block';
            if (statusTimer) clearTimeout(statusTimer);
            statusTimer = setTimeout(() => {
                formStatus.style.display = 'none';
            }, 3500);
        }

        async function handleAdd() {
            const val = input.value.trim();
            if (!val) return;
            addBtn.disabled = true;
            input.disabled = true;
            addBtn.textContent = '...';
            try {
                const res = await addTrackedItemFromInput(val);
                if (res.ok) {
                    input.value = '';
                    showFormStatus(res.message, false);
                } else {
                    showFormStatus(res.message, true);
                }
            } finally {
                addBtn.disabled = false;
                input.disabled = false;
                addBtn.textContent = 'Add';
                input.focus();
            }
        }

        addBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            handleAdd();
        });
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                setPanelOpen(toggleBtn, panel, false);
                return;
            }
            e.stopPropagation();
            if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
            }
        });

        checkNowBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (loadTrackedItems().length === 0) {
                showFormStatus('Add an item ID first.', true);
                return;
            }
            checkNowBtn.disabled = true;
            const span = checkNowBtn.querySelector('span');
            span.textContent = 'Checking...';
            try {
                const res = await checkTrackedItemPrices({ force: true });
                if (res.rateLimited) {
                    showFormStatus(`Rate limited by Roblox — try again in ${res.waitSec || 60}s.`, true);
                } else if (res.throttled) {
                    showFormStatus(`Please wait ${res.waitSec}s before checking prices again.`, true);
                } else {
                    showFormStatus(
                        res.alerts > 0
                            ? `Checked ${res.checked} item(s) — ${res.alerts} change(s) found.`
                            : `Checked ${res.checked} item(s) — no price changes.`,
                        false,
                    );
                }
            } finally {
                checkNowBtn.disabled = false;
                span.textContent = 'Check Prices';
            }
        });

        const trackedList = document.createElement('div');
        trackedList.className = 'rnp-tracked-list';
        panel.appendChild(trackedList);
        renderTrackedListInto(trackedList, trackedTitle);

        panel.appendChild(createIntervalRow({
            key: 'priceCheckMin',
            ariaLabel: 'Tracked item price check interval in minutes',
            unit: 'min',
            shortUnit: 'm',
            min: MIN_PRICE_CHECK_MIN,
            max: MAX_PRICE_CHECK_MIN,
            fallback: DEFAULT_PRICE_CHECK_MIN,
            requires: null,
            extraClass: 'rnp-interval-tracked',
        }));
        panel.appendChild(createToggleRow(PRICE_DROPS_SETTING));

        // Footer
        const footer = document.createElement('div');
        footer.className = 'rnp-settings-footer';

        const hint = document.createElement('span');
        hint.className = 'rnp-test-hint';
        hint.style.display = 'none';
        footer.appendChild(hint);

        let hintTimer = null;
        const testBtn = document.createElement('button');
        testBtn.type = 'button';
        testBtn.className = 'rnp-btn rnp-btn-primary';
        testBtn.innerHTML = `${ICONS.bell}<span>Test Notification</span>`;
        testBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();

            if (!settings.inPageToasts && !settings.osNotifications) {
                hint.textContent = 'Enable In-Page or OS popups first';
                hint.style.display = 'inline';
                if (hintTimer) clearTimeout(hintTimer);
                hintTimer = setTimeout(() => {
                    hint.style.display = 'none';
                }, 2500);
                return;
            }

            hint.style.display = 'none';
            dispatchNotifications([{
                id: `test_${Date.now()}`,
                eventTs: Date.now(),
                timeLabel: 'Just now',
                isInteracted: false,
                title: 'Test Roblox Notification',
                body: 'New invites, events, announcements, and price alerts will slide in here.',
                webUrl: null,
                actionLabel: 'Open Bell',
                thumbId: '',
                thumbType: '',
                isCircleThumb: false,
                thumbUrl: '',
            }]);
        });
        footer.appendChild(testBtn);
        panel.appendChild(footer);

        return panel;
    }

    function injectBellHeaderButton(header) {
        if (!header || !header.isConnected) return;
        if (header.querySelector(':scope > .rnp-header-btn')) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rnp-header-btn';
        btn.setAttribute('aria-expanded', 'false');
        btn.title = 'Notification Popup Settings';
        btn.innerHTML = `${ICONS.sliders}<span>Popups</span>`;

        const panel = buildSettingsPanel(btn);

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const willOpen = !panel.classList.contains('rnp-open');
            syncSettingsPanelUI();
            renderAllTrackedLists();
            setPanelOpen(btn, panel, willOpen);
        });

        const settingsLink = header.querySelector(':scope > a.text-link, :scope > a[href*="notifications"]');
        if (settingsLink) {
            settingsLink.insertAdjacentElement('beforebegin', btn);
        } else {
            header.appendChild(btn);
        }

        const base = header.closest('.notification-stream-base') || header.parentElement;
        if (base) {
            base.querySelectorAll(':scope > .rnp-settings-panel').forEach((old) => old.remove());
            header.insertAdjacentElement('afterend', panel);
        } else {
            header.appendChild(panel);
        }
    }

    function scanForBellHeaders(root = document) {
        if (root.matches?.('.notification-stream-header')) {
            injectBellHeaderButton(root);
        }
        root.querySelectorAll?.('.notification-stream-header').forEach(injectBellHeaderButton);
    }

    document.addEventListener('pointerdown', (e) => {
        const openPanel = document.querySelector('.rnp-settings-panel.rnp-open');
        if (!openPanel) return;
        const base = openPanel.closest('.notification-stream-base') || openPanel.parentElement;
        const btn = base?.querySelector('.notification-stream-header > .rnp-header-btn');
        if (openPanel.contains(e.target) || btn?.contains(e.target)) return;
        if (btn) setPanelOpen(btn, openPanel, false);
        else {
            base?.classList.remove('rnp-panel-open');
            openPanel.classList.remove('rnp-open');
        }
    }, true);

    const bellObserver = new MutationObserver((mutations) => {
        for (const m of mutations) {
            for (const node of m.addedNodes) {
                if (node.nodeType !== 1) continue;
                if (node.closest?.('.rnp-stack, .rnp-settings-panel')) continue;
                if (node.matches?.('.notification-stream-header') || node.querySelector?.('.notification-stream-header')) {
                    scanForBellHeaders(node);
                }
            }
        }
    });
    bellObserver.observe(document.body, { childList: true, subtree: true });

    // Boot
    scanForBellHeaders(document);
    syncPollingTimer();
    waitForFullPageLoad().then(() => {
        checkForNewNotifications({ force: true });
        checkTrackedItemPrices({ force: false });
    });
})();
