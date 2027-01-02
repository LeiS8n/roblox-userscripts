// ==UserScript==
// @name         Roblox Notification Popups
// @namespace    roblox-notification-popups
// @version      1.4.13
// @description  Discord-style sliding notification popups (and optional OS desktop notifications + sound) for Roblox notifications, tracked catalog/limited item price changes, and tracked user online/in-game status, configurable from the Roblox Notifications bell header.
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
    // Each time is saved on its own, so tabs saving at the same moment can't undo each other's
    const TIMING_FIELDS = ['lastPollAt', 'lastPriceCheckAt', 'priceBackoffUntil', 'lastUserCheckAt', 'userBackoffUntil'];
    const timingKey = (field) => `roblox_notif_popups_${field}_v1`;
    const TRACKED_ITEMS_KEY = 'roblox_notif_popups_tracked_items_v1';
    const TRACKED_USERS_KEY = 'roblox_notif_popups_tracked_users_v1';
    const ACTIVE_TAB_KEY = 'roblox_notif_popups_active_tab_v1';
    const TOAST_RELAY_KEY = 'roblox_notif_popups_toast_relay_v1';
    const TOAST_ACK_KEY = 'roblox_notif_popups_toast_ack_v1';

    const TAB_ID = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const MAX_SEEN_IDS = 150;
    const MAX_VISIBLE_TOASTS = 4;
    const MIN_NAV_CHECK_GAP_MS = 8000;
    const MANUAL_PRICE_CHECK_GAP_MS = 10000;
    const MANUAL_USER_CHECK_GAP_MS = 10000;
    const RATE_LIMIT_BACKOFF_MS = 120000;
    const ROBLOX_ERROR_MESSAGE = 'Roblox had a problem — try again in a moment.';

    const MIN_BG_POLL_SEC = 30;
    const MAX_BG_POLL_SEC = 3600;
    const DEFAULT_BG_POLL_SEC = 60;

    const MIN_PRICE_CHECK_MIN = 1;
    const MAX_PRICE_CHECK_MIN = 1440;
    const DEFAULT_PRICE_CHECK_MIN = 2;

    const MIN_USER_CHECK_MIN = 1;
    const MAX_USER_CHECK_MIN = 1440;
    const DEFAULT_USER_CHECK_MIN = 2;

    // How often to look at the clock. This sends nothing; requests still wait for the "Check every" time.
    const DUE_CHECK_MS = 15000;

    const DEFAULT_SETTINGS = {
        inPageToasts: true,
        osNotifications: false,
        soundEnabled: true,
        backgroundPolling: false,
        priceDropsOnly: true,
        userInGameOnly: true,
        backgroundPollSec: DEFAULT_BG_POLL_SEC,
        priceCheckMin: DEFAULT_PRICE_CHECK_MIN,
        userCheckMin: DEFAULT_USER_CHECK_MIN,
        activeTrackerTab: 'items',
    };

    const SETTING_ITEMS = [
        { key: 'inPageToasts', label: 'In-Page Popups', sub: 'Bottom-right sliding cards' },
        { key: 'osNotifications', label: 'OS / Desktop Notifications', sub: 'System notification alerts' },
        { key: 'soundEnabled', label: 'Notification Sound', sub: 'Play chime on new alerts' },
        { key: 'backgroundPolling', label: 'Background Check', sub: 'Auto-check notifications, prices & users while open' },
    ];

    const PRICE_DROPS_SETTING = {
        key: 'priceDropsOnly',
        label: 'Price Drops Only',
        sub: 'Turn off to alert on all price changes',
    };

    const USER_INGAME_SETTING = {
        key: 'userInGameOnly',
        label: 'In-Game Only',
        sub: 'Turn off to alert on Online, Studio & Offline changes',
    };

    const ICONS = {
        bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
        tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>',
        user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
        sliders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
        close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
        extLink: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
        refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
        upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
        download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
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
        merged.userCheckMin = clampInt(merged.userCheckMin, MIN_USER_CHECK_MIN, MAX_USER_CHECK_MIN, DEFAULT_USER_CHECK_MIN);
        merged.activeTrackerTab = merged.activeTrackerTab === 'users' ? 'users' : 'items';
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
        let parsed = {};
        try {
            const raw = GM_getValue(STATE_KEY, null);
            parsed = (raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : {}) || {};
        } catch {}

        const state = {
            initialized: Boolean(parsed.initialized),
            baselineTs: Number.isFinite(Number(parsed.baselineTs)) ? Number(parsed.baselineTs) : 0,
            seenIds: Array.isArray(parsed.seenIds) ? parsed.seenIds.filter((x) => typeof x === 'string') : [],
        };
        TIMING_FIELDS.forEach((field) => {
            // Versions before 1.4.13 kept these times inside the state itself
            const value = Number(GM_getValue(timingKey(field), parsed[field]));
            state[field] = Number.isFinite(value) ? value : 0;
        });
        return state;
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

    function loadTrackedUsers() {
        try {
            const raw = GM_getValue(TRACKED_USERS_KEY, null);
            const parsed = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : [];
            if (!Array.isArray(parsed)) return [];
            return parsed.filter((x) => x && Number.isFinite(Number(x.id)) && Number(x.id) > 0);
        } catch {
            return [];
        }
    }

    let settings = loadSettings();
    let sharedState = loadState();
    let trackedItems = loadTrackedItems();
    let trackedUsers = loadTrackedUsers();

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

        const timings = Object.keys(partial).filter((field) => TIMING_FIELDS.includes(field));
        timings.forEach((field) => GM_setValue(timingKey(field), next[field]));
        if (timings.length < Object.keys(partial).length) {
            const { initialized, baselineTs, seenIds } = next;
            GM_setValue(STATE_KEY, JSON.stringify({ initialized, baselineTs, seenIds }));
        }
    }

    function saveTrackedItems(nextItems) {
        trackedItems = nextItems;
        GM_setValue(TRACKED_ITEMS_KEY, JSON.stringify(trackedItems));
        renderAllTrackedLists();
    }

    function saveTrackedUsers(nextUsers) {
        trackedUsers = nextUsers;
        GM_setValue(TRACKED_USERS_KEY, JSON.stringify(trackedUsers));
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
        GM_addValueChangeListener(TRACKED_USERS_KEY, () => {
            trackedUsers = loadTrackedUsers();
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
    // 2. STYLES (TOAST STACK + BELL HEADER SETTINGS & TRACKER PANEL)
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

        /* Tracked Items & Users Section */
        .rnp-section-divider {
            margin: 10px 0 9px !important;
            border-top: 1px solid var(--rnp-border) !important;
        }
        .rnp-tracked-header {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 8px !important;
            margin-bottom: 8px !important;
        }
        .rnp-tab-bar {
            display: inline-flex !important;
            align-items: center !important;
            gap: 2px !important;
            padding: 2px !important;
            border-radius: 7px !important;
            background: var(--rnp-well) !important;
            border: 1px solid var(--rnp-border) !important;
        }
        .rnp-tab-btn {
            display: inline-flex !important;
            align-items: center !important;
            gap: 4px !important;
            height: 22px !important;
            padding: 0 9px !important;
            border: none !important;
            border-radius: 5px !important;
            background: transparent !important;
            color: var(--rnp-muted) !important;
            font-size: 11.5px !important;
            font-weight: 700 !important;
            cursor: pointer !important;
            white-space: nowrap !important;
            transition: background 0.14s ease, color 0.14s ease !important;
        }
        .rnp-tab-btn:hover {
            color: var(--rnp-text) !important;
        }
        .rnp-tab-btn.rnp-tab-active {
            background: var(--rnp-accent) !important;
            color: #ffffff !important;
        }
        .rnp-tab-count {
            font-size: 10.5px !important;
            opacity: 0.85 !important;
            font-variant-numeric: tabular-nums !important;
        }
        .rnp-tab-count:empty {
            display: none !important;
        }
        .rnp-tab-pane {
            flex: 1 1 0 !important;
            min-height: 180px !important;
            display: flex !important;
            flex-direction: column !important;
        }
        .rnp-tab-pane > :not(.rnp-tracked-list) {
            flex-shrink: 0 !important;
        }
        .rnp-tab-pane.rnp-hidden {
            display: none !important;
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
            line-height: 1.35 !important;
            word-break: break-word !important;
            flex-shrink: 0 !important;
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
            flex: 1 1 0 !important;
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
        .rnp-tracked-thumb.rnp-thumb-circle {
            border-radius: 50% !important;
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
        .rnp-status-dot {
            width: 7px !important;
            height: 7px !important;
            border-radius: 50% !important;
            display: inline-block !important;
            flex-shrink: 0 !important;
            background: var(--rnp-muted) !important;
        }
        .rnp-status-dot.rnp-dot-online { background: #3b82f6 !important; }
        .rnp-status-dot.rnp-dot-ingame { background: #02b757 !important; }
        .rnp-status-dot.rnp-dot-studio { background: #f59e0b !important; }
        .rnp-status-text {
            font-weight: 600 !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            white-space: nowrap !important;
        }
        .rnp-status-text.rnp-st-online { color: #60a5fa !important; }
        .rnp-status-text.rnp-st-ingame { color: #34d399 !important; }
        .rnp-status-text.rnp-st-studio { color: #fbbf24 !important; }
        .rnp-status-text.rnp-st-offline { color: var(--rnp-muted) !important; font-weight: 500 !important; }
        body.light-theme .rnp-status-text.rnp-st-online { color: #2563eb !important; }
        body.light-theme .rnp-status-text.rnp-st-ingame { color: #15803d !important; }
        body.light-theme .rnp-status-text.rnp-st-studio { color: #b45309 !important; }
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

        .rnp-footer-status {
            margin-top: 8px !important;
            font-size: 11px !important;
            font-weight: 600 !important;
            line-height: 1.35 !important;
            word-break: break-word !important;
            color: var(--rnp-muted) !important;
        }
        .rnp-footer-status.rnp-st-ok { color: #34d399 !important; }
        .rnp-footer-status.rnp-st-warn { color: #f59e0b !important; }
        .rnp-footer-status.rnp-st-err { color: #f87171 !important; }
        body.light-theme .rnp-footer-status.rnp-st-ok { color: #047857 !important; }
        body.light-theme .rnp-footer-status.rnp-st-err { color: #dc2626 !important; }
        .rnp-import-confirm {
            margin-top: 8px !important;
            padding: 8px 9px !important;
            border-radius: 7px !important;
            background: rgba(51, 95, 255, 0.14) !important;
            border: 1px solid rgba(51, 95, 255, 0.45) !important;
            display: none !important;
            flex-direction: column !important;
            gap: 7px !important;
            font-size: 11.5px !important;
            line-height: 1.35 !important;
            color: var(--rnp-text) !important;
        }
        .rnp-import-confirm.rnp-open {
            display: flex !important;
        }
        .rnp-import-confirm-actions {
            display: flex !important;
            align-items: center !important;
            gap: 6px !important;
        }
        .rnp-import-confirm-actions .rnp-btn {
            flex: 1 !important;
            height: 25px !important;
            font-size: 11.5px !important;
            padding: 0 8px !important;
        }
        .rnp-btn.rnp-btn-danger {
            background: var(--rnp-danger) !important;
            border-color: var(--rnp-danger) !important;
            color: #ffffff !important;
        }
        .rnp-btn.rnp-btn-danger:hover:not(:disabled) {
            filter: brightness(1.08) !important;
        }
        .rnp-settings-footer {
            display: flex !important;
            flex-wrap: wrap !important;
            align-items: center !important;
            justify-content: flex-end !important;
            gap: 6px !important;
            margin-top: 10px !important;
            padding-top: 10px !important;
            border-top: 1px solid var(--rnp-border) !important;
        }
        .rnp-footer-io {
            display: inline-flex !important;
            align-items: center !important;
            gap: 6px !important;
            margin-right: auto !important;
        }
        .rnp-footer-io .rnp-btn {
            padding: 0 9px !important;
            font-size: 11.5px !important;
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

        /* Too tall for the window: scroll the popups and keep Dismiss All in view */
        .rnp-stack.rnp-stack-tall {
            max-height: calc(100vh - 36px) !important;
            max-height: calc(100dvh - 36px) !important;
            overflow: hidden auto !important;
            overscroll-behavior: contain !important;
            scrollbar-width: none !important;
        }
        .rnp-stack.rnp-stack-tall::-webkit-scrollbar {
            display: none !important;
        }
        .rnp-stack-tall > * {
            flex-shrink: 0 !important;
        }
        .rnp-stack-tall > .rnp-dismiss-all-wrap {
            position: sticky !important;
            top: 0 !important;
            z-index: 1 !important;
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
            flex-wrap: wrap !important;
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
        .rnp-btn.rnp-btn-dismiss {
            margin-right: auto !important;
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
        let failed = false;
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
                if (!res.ok) {
                    failed = true;
                    continue;
                }
                const json = await res.json();
                for (const d of json?.data || []) {
                    if (!d || !Number.isFinite(Number(d.id))) continue;
                    const type = String(d.itemType || '').toLowerCase() === 'bundle' ? 'Bundle' : 'Asset';
                    map.set(`${type}_${Number(d.id)}`, d);
                }
            } catch {
                failed = true;
            }
        }
        return { map, rateLimited, failed, retryAfterMs };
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
        const saleLoc = String(detail.saleLocationType ?? '').trim();
        const isInExperienceOnly =
            saleLoc === '2' || saleLoc === '4' || saleLoc === '6'
            || (/experience|devapi/i.test(saleLoc) && !/shop/i.test(saleLoc));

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

        if (!detail && !detailRes.failed && !parsed.explicitType) {
            itemType = 'Bundle';
            detailRes = await fetchCatalogDetailsBatch([{ itemType, id: parsed.id }]);
            if (detailRes.rateLimited) {
                return { ok: false, message: 'Rate limited by Roblox — try again shortly.' };
            }
            detail = detailRes.map.get(`Bundle_${parsed.id}`);
        }

        if (!detail) {
            return { ok: false, message: detailRes.failed ? ROBLOX_ERROR_MESSAGE : 'Item not found on Roblox catalog.' };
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

            // Longest-unchecked first, so a rate limit partway through never skips the same items every time
            const triedKeys = new Set();
            const checkOrder = [...trackedItems].sort(
                (a, b) => (Number(a.lastTriedAt) || 0) - (Number(b.lastTriedAt) || 0),
            );

            for (let i = 0; i < checkOrder.length; i++) {
                const item = checkOrder[i];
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
                    triedKeys.add(`${item.itemType}_${item.id}`);
                    if (i < checkOrder.length - 1) {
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
                const key = `${item.itemType}_${item.id}`;
                const snap = snapshots.get(key);
                if (!snap) {
                    if (!triedKeys.has(key)) return item;
                    changed = true;
                    return { ...item, lastTriedAt: Date.now() };
                }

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
                    lastTriedAt: Date.now(),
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
                failed: detailRes.failed,
                rateLimited: hitRateLimit,
                waitSec: backoffWaitSec,
            };
        } catch {
            return { checked: 0, alerts: 0, failed: true };
        } finally {
            priceCheckInProgress = false;
        }
    }

    // =========================================================================
    // 5B. USER PRESENCE TRACKER (ONLINE, IN GAME, IN STUDIO, OFFLINE)
    // =========================================================================
    function getUserProfileUrl(userId) {
        return `https://www.roblox.com/users/${userId}/profile`;
    }

    function parseTrackedUserInput(raw) {
        const trimmed = String(raw || '').trim();
        if (!trimmed) return null;

        const profileUrl = trimmed.match(/\/users\/(\d+)/i);
        if (profileUrl) return { id: Number(profileUrl[1]), username: null };

        const pureNum = trimmed.match(/^(\d+)$/);
        if (pureNum) return { id: Number(pureNum[1]), username: null };

        const uname = trimmed.match(/^@?([A-Za-z0-9_]{3,20})$/);
        if (uname) return { id: null, username: uname[1] };

        return null;
    }

    function normalizePresenceType(raw) {
        const n = Number(raw);
        if (n === 1 || n === 2 || n === 3) return n;
        return 0; // 0 = Offline, 4 = Invisible (shown as Offline)
    }

    function isMeaningfulLocation(loc) {
        const s = String(loc || '').trim();
        if (!s) return false;
        return !/^(website|offline|game|in game|studio|roblox studio)$/i.test(s);
    }

    function formatUserDisplayLabel(user) {
        const disp = String(user.displayName || '').trim();
        const uname = String(user.username || '').trim();
        if (disp && uname && disp.toLowerCase() !== uname.toLowerCase()) {
            return `${disp} (@${uname})`;
        }
        return uname || disp || `User #${user.id}`;
    }

    function formatUserStatusDisplay(user) {
        if (user.lastPresenceType === null) {
            return { text: 'Unknown', textCls: 'rnp-st-offline', dotCls: '' };
        }
        const type = normalizePresenceType(user.lastPresenceType);
        const loc = isMeaningfulLocation(user.lastLocation) ? String(user.lastLocation).trim() : '';
        if (type === 2) {
            return {
                text: loc ? `In Game · ${loc}` : 'In Game',
                textCls: 'rnp-st-ingame',
                dotCls: 'rnp-dot-ingame',
            };
        }
        if (type === 3) {
            return {
                text: loc ? `In Studio · ${loc}` : 'In Studio',
                textCls: 'rnp-st-studio',
                dotCls: 'rnp-dot-studio',
            };
        }
        if (type === 1) {
            return { text: 'Online', textCls: 'rnp-st-online', dotCls: 'rnp-dot-online' };
        }
        return { text: 'Offline', textCls: 'rnp-st-offline', dotCls: '' };
    }

    async function fetchUserIdentity(parsed) {
        if (parsed.id) {
            const res = await rbxFetch(`https://users.roblox.com/v1/users/${parsed.id}`);
            if (res.status === 429) return { rateLimited: true };
            if (!res.ok && res.status !== 400 && res.status !== 404) return { failed: true };
            if (!res.ok) return null;
            const d = await res.json();
            if (!d?.id) return null;
            return {
                id: Number(d.id),
                username: String(d.name || ''),
                displayName: String(d.displayName || d.name || ''),
            };
        }

        const res = await rbxFetch('https://users.roblox.com/v1/usernames/users', {
            method: 'POST',
            body: JSON.stringify({ usernames: [parsed.username], excludeBannedUsers: false }),
        });
        if (res.status === 429) return { rateLimited: true };
        if (!res.ok) return { failed: true };
        const json = await res.json();
        const hit = Array.isArray(json?.data) ? json.data[0] : null;
        if (!hit?.id) return null;
        return {
            id: Number(hit.id),
            username: String(hit.name || ''),
            displayName: String(hit.displayName || hit.name || ''),
        };
    }

    async function fetchUserPresencesBatch(userIds) {
        const map = new Map();
        let rateLimited = false;
        let failed = false;
        let retryAfterMs = 0;

        for (let i = 0; i < userIds.length; i += 100) {
            const chunk = userIds.slice(i, i + 100).map((id) => Number(id));
            try {
                const res = await rbxFetch('https://presence.roblox.com/v1/presence/users', {
                    method: 'POST',
                    body: JSON.stringify({ userIds: chunk }),
                });
                if (res.status === 429) {
                    rateLimited = true;
                    retryAfterMs = parseRetryAfterMs(res);
                    break;
                }
                if (!res.ok) {
                    failed = true;
                    continue;
                }
                const json = await res.json();
                for (const p of json?.userPresences || []) {
                    const uid = Number(p?.userId);
                    if (!Number.isFinite(uid) || uid <= 0) continue;
                    const placeId = Number(p.placeId || p.rootPlaceId);
                    const universeId = Number(p.universeId);
                    map.set(uid, {
                        presenceType: normalizePresenceType(p.userPresenceType),
                        lastLocation: String(p.lastLocation || '').trim(),
                        placeId: Number.isFinite(placeId) && placeId > 0 ? placeId : null,
                        universeId: Number.isFinite(universeId) && universeId > 0 ? universeId : null,
                    });
                }
            } catch {
                failed = true;
            }
        }
        return { map, rateLimited, failed, retryAfterMs };
    }

    function buildUserStatusAlert(user, prev, next) {
        if (prev.presenceType === null) return null;
        const prevType = normalizePresenceType(prev.presenceType);
        const nextType = normalizePresenceType(next.presenceType);
        const loc = isMeaningfulLocation(next.lastLocation) ? next.lastLocation : '';

        // A game can move players between its own places, so the universe (the game itself) decides when known
        let switchedGame = false;
        if (prevType === 2 && nextType === 2) {
            if (next.universeId && prev.universeId) {
                switchedGame = next.universeId !== prev.universeId;
            } else if (next.placeId && prev.placeId) {
                switchedGame = next.placeId !== prev.placeId;
            } else {
                switchedGame = Boolean(loc && isMeaningfulLocation(prev.lastLocation) && loc !== prev.lastLocation);
            }
        }

        if (prevType === nextType && !switchedGame) return null;

        const inGameOnly = Boolean(settings.userInGameOnly);
        if (inGameOnly && nextType !== 2) return null;

        let headerLabel = 'User Status';
        let accentColor = '#335fff';
        let body = '';
        let webUrl = getUserProfileUrl(user.id);
        let actionLabel = 'View Profile';
        let secondaryUrl = null;
        let secondaryLabel = '';

        if (nextType === 2) {
            headerLabel = switchedGame ? 'Switched Game' : 'In Game';
            accentColor = '#02b757';
            if (loc) {
                body = switchedGame ? `Now playing ${loc}` : `Playing ${loc}`;
            } else {
                body = switchedGame ? 'Switched to another experience' : 'Started playing an experience';
            }
            if (next.placeId) {
                webUrl = `https://www.roblox.com/games/${next.placeId}`;
                actionLabel = 'View Game';
                secondaryUrl = getUserProfileUrl(user.id);
                secondaryLabel = 'Profile';
            }
        } else if (nextType === 1) {
            headerLabel = 'User Online';
            accentColor = '#335fff';
            if (prevType === 2) body = 'Left game (now on website)';
            else if (prevType === 3) body = 'Left Studio (now on website)';
            else body = 'Came online on Roblox';
        } else if (nextType === 3) {
            headerLabel = 'In Studio';
            accentColor = '#f59e0b';
            body = loc ? `Developing: ${loc}` : 'Opened Roblox Studio';
        } else {
            headerLabel = 'User Offline';
            accentColor = '#6b7280';
            body = 'Went offline';
        }

        return {
            id: `user_${user.id}_${nextType}_${next.placeId || 0}_${Date.now()}`,
            eventTs: Date.now(),
            timeLabel: 'Just now',
            isInteracted: false,
            headerLabel,
            headerIcon: ICONS.user,
            accentColor,
            title: formatUserDisplayLabel(user),
            body,
            webUrl,
            actionLabel,
            secondaryUrl,
            secondaryLabel,
            thumbId: String(user.id),
            thumbType: 'user',
            isCircleThumb: true,
            thumbUrl: user.thumbUrl || '',
        };
    }

    async function addTrackedUserFromInput(rawInput) {
        const parsed = parseTrackedUserInput(rawInput);
        if (!parsed) {
            return { ok: false, message: 'Enter a valid User ID, @username, or profile URL.' };
        }

        const identity = await fetchUserIdentity(parsed).catch(() => ({ failed: true }));
        if (identity?.rateLimited) {
            return { ok: false, message: 'Rate limited by Roblox — try again shortly.' };
        }
        if (identity?.failed) {
            return { ok: false, message: ROBLOX_ERROR_MESSAGE };
        }
        if (!identity) {
            return { ok: false, message: 'Roblox user not found.' };
        }

        trackedUsers = loadTrackedUsers();
        if (trackedUsers.some((u) => Number(u.id) === identity.id)) {
            return { ok: false, message: `Already tracking ${formatUserDisplayLabel(identity)}.` };
        }

        const presRes = await fetchUserPresencesBatch([identity.id]);
        if (presRes.rateLimited) {
            return { ok: false, message: 'Rate limited by Roblox — try again shortly.' };
        }
        // A null presence type means "not known yet": the next successful check fills it in without an alert
        const snap = presRes.map.get(identity.id) || {
            presenceType: null,
            lastLocation: '',
            placeId: null,
            universeId: null,
        };

        const thumbHolder = { thumbId: String(identity.id), thumbType: 'user', thumbUrl: '' };
        const thumbUrl = await resolveThumbnailUrl(thumbHolder);

        const newUser = {
            id: identity.id,
            username: identity.username,
            displayName: identity.displayName,
            thumbUrl,
            lastPresenceType: snap.presenceType,
            lastLocation: snap.lastLocation,
            lastPlaceId: snap.placeId,
            lastUniverseId: snap.universeId,
            lastCheckedAt: Date.now(),
        };

        trackedUsers = loadTrackedUsers();
        if (trackedUsers.some((u) => Number(u.id) === newUser.id)) {
            return { ok: false, message: `Already tracking ${formatUserDisplayLabel(newUser)}.` };
        }
        saveTrackedUsers([newUser, ...trackedUsers]);

        return {
            ok: true,
            message: `Tracking ${formatUserDisplayLabel(newUser)} (${formatUserStatusDisplay(newUser).text})`,
        };
    }

    let userCheckInProgress = false;

    async function checkTrackedUsersPresence({ force = false } = {}) {
        if (userCheckInProgress) return { checked: 0, alerts: 0 };
        if (!isLoggedIn()) return { checked: 0, alerts: 0 };

        trackedUsers = loadTrackedUsers();
        if (trackedUsers.length === 0) return { checked: 0, alerts: 0 };

        if (!force && !settings.inPageToasts && !settings.osNotifications) {
            return { checked: 0, alerts: 0 };
        }

        const now = Date.now();
        sharedState = loadState();

        if (now < sharedState.userBackoffUntil) {
            return {
                checked: 0,
                alerts: 0,
                rateLimited: true,
                waitSec: Math.max(1, Math.ceil((sharedState.userBackoffUntil - now) / 1000)),
            };
        }

        const requiredGapMs = force
            ? MANUAL_USER_CHECK_GAP_MS
            : settings.userCheckMin * 60 * 1000;
        const elapsedMs = now - sharedState.lastUserCheckAt;

        if (elapsedMs < requiredGapMs) {
            return {
                checked: 0,
                alerts: 0,
                throttled: force,
                waitSec: Math.max(1, Math.ceil((requiredGapMs - elapsedMs) / 1000)),
            };
        }

        userCheckInProgress = true;
        saveState({ lastUserCheckAt: now });

        try {
            const presRes = await fetchUserPresencesBatch(trackedUsers.map((u) => u.id));
            if (presRes.rateLimited) {
                const retryMs = presRes.retryAfterMs || RATE_LIMIT_BACKOFF_MS;
                saveState({ userBackoffUntil: Date.now() + retryMs });
                return { checked: 0, alerts: 0, rateLimited: true, waitSec: Math.ceil(retryMs / 1000) };
            }

            const freshList = loadTrackedUsers();
            const alerts = [];
            let changed = false;

            const updatedList = freshList.map((user) => {
                const snap = presRes.map.get(Number(user.id));
                if (!snap) return user;

                const alert = buildUserStatusAlert(
                    user,
                    {
                        presenceType: user.lastPresenceType,
                        lastLocation: user.lastLocation || '',
                        placeId: user.lastPlaceId || null,
                        universeId: user.lastUniverseId || null,
                    },
                    snap,
                );
                if (alert) alerts.push(alert);

                changed = true;
                return {
                    ...user,
                    lastPresenceType: snap.presenceType,
                    lastLocation: snap.lastLocation,
                    lastPlaceId: snap.placeId,
                    lastUniverseId: snap.universeId,
                    lastCheckedAt: Date.now(),
                };
            });

            if (changed) {
                saveTrackedUsers(updatedList);
            }

            if (alerts.length > 0 && (settings.inPageToasts || settings.osNotifications)) {
                await dispatchNotifications(alerts);
            }

            return { checked: presRes.map.size, alerts: alerts.length, failed: presRes.failed };
        } catch {
            return { checked: 0, alerts: 0, failed: true };
        } finally {
            userCheckInProgress = false;
        }
    }

    // =========================================================================
    // 5C. BACKUP EXPORT & IMPORT (ITEMS + USERS)
    // =========================================================================
    function formatTrackedCounts(itemsCount, usersCount) {
        const parts = [];
        if (itemsCount > 0) parts.push(`${itemsCount} item${itemsCount === 1 ? '' : 's'}`);
        if (usersCount > 0) parts.push(`${usersCount} user${usersCount === 1 ? '' : 's'}`);
        return parts.join(' & ') || '0 entries';
    }

    // Backup files can come from anyone, so only keep pictures hosted on Roblox's image servers
    function sanitizeImportedThumbUrl(url) {
        return typeof url === 'string' && /^https:\/\/(?:[a-z0-9-]+\.)*rbxcdn\.com\//i.test(url) ? url : '';
    }

    function sanitizeImportedItem(raw) {
        if (!raw || typeof raw !== 'object') return null;
        const id = Number(raw.id);
        if (!Number.isFinite(id) || id <= 0) return null;
        const itemType = String(raw.itemType || '').toLowerCase() === 'bundle' ? 'Bundle' : 'Asset';
        const priceNum = raw.lastPrice === null || raw.lastPrice === undefined || raw.lastPrice === ''
            ? null
            : Number(raw.lastPrice);
        return {
            id,
            itemType,
            name: String(raw.name || `${itemType} #${id}`),
            kindTag: String(raw.kindTag || ''),
            source: String(raw.source || ''),
            lastPrice: Number.isFinite(priceNum) ? priceNum : null,
            lastStatus: String(raw.lastStatus || ''),
            thumbUrl: sanitizeImportedThumbUrl(raw.thumbUrl),
            lastCheckedAt: Number.isFinite(Number(raw.lastCheckedAt)) ? Number(raw.lastCheckedAt) : 0,
        };
    }

    function sanitizeImportedUser(raw) {
        if (!raw || typeof raw !== 'object') return null;
        const id = Number(raw.id);
        if (!Number.isFinite(id) || id <= 0) return null;
        const placeId = Number(raw.lastPlaceId);
        const universeId = Number(raw.lastUniverseId);
        return {
            id,
            username: String(raw.username || ''),
            displayName: String(raw.displayName || raw.username || ''),
            thumbUrl: sanitizeImportedThumbUrl(raw.thumbUrl),
            lastPresenceType: raw.lastPresenceType === null ? null : normalizePresenceType(raw.lastPresenceType),
            lastLocation: String(raw.lastLocation || ''),
            lastPlaceId: Number.isFinite(placeId) && placeId > 0 ? placeId : null,
            lastUniverseId: Number.isFinite(universeId) && universeId > 0 ? universeId : null,
            lastCheckedAt: Number.isFinite(Number(raw.lastCheckedAt)) ? Number(raw.lastCheckedAt) : 0,
        };
    }

    function parseTrackedBackupPayload(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        const hasItems = Array.isArray(raw.trackedItems);
        const hasUsers = Array.isArray(raw.trackedUsers);
        if (!hasItems && !hasUsers) return null;

        const items = [];
        const seenItems = new Set();
        if (hasItems) {
            for (const entry of raw.trackedItems) {
                const clean = sanitizeImportedItem(entry);
                if (!clean) continue;
                const key = `${clean.itemType}_${clean.id}`;
                if (seenItems.has(key)) continue;
                seenItems.add(key);
                items.push(clean);
            }
        }

        const users = [];
        const seenUsers = new Set();
        if (hasUsers) {
            for (const entry of raw.trackedUsers) {
                const clean = sanitizeImportedUser(entry);
                if (!clean || seenUsers.has(clean.id)) continue;
                seenUsers.add(clean.id);
                users.push(clean);
            }
        }

        return { items, users, hasItems, hasUsers };
    }

    function exportTrackedBackup() {
        const items = loadTrackedItems();
        const users = loadTrackedUsers();
        if (items.length === 0 && users.length === 0) {
            return { ok: false, message: 'Nothing to export yet — add an item or user first.' };
        }

        const payload = {
            format: 'roblox-notification-popups-backup',
            version: typeof GM_info !== 'undefined' ? GM_info.script.version : 'unknown',
            exportedAt: new Date().toISOString(),
            trackedItems: items,
            trackedUsers: users,
        };

        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `roblox-notif-popups-backup-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);

        return {
            ok: true,
            message: `Exported ${formatTrackedCounts(items.length, users.length)}.`,
        };
    }

    function applyTrackedBackup(parsed, mode = 'merge') {
        const curItems = loadTrackedItems();
        const curUsers = loadTrackedUsers();

        if (mode === 'replace') {
            const nextItems = parsed.hasItems ? parsed.items : [];
            const nextUsers = parsed.hasUsers ? parsed.users : [];
            saveTrackedItems(nextItems);
            saveTrackedUsers(nextUsers);
            return `Replaced with ${formatTrackedCounts(nextItems.length, nextUsers.length)}.`;
        }

        const existingItemKeys = new Set(curItems.map((x) => `${x.itemType}_${Number(x.id)}`));
        const newItems = parsed.items.filter((x) => !existingItemKeys.has(`${x.itemType}_${x.id}`));
        const existingUserIds = new Set(curUsers.map((u) => Number(u.id)));
        const newUsers = parsed.users.filter((u) => !existingUserIds.has(u.id));

        if (newItems.length > 0) saveTrackedItems([...curItems, ...newItems]);
        if (newUsers.length > 0) saveTrackedUsers([...curUsers, ...newUsers]);

        const skipped = (parsed.items.length - newItems.length) + (parsed.users.length - newUsers.length);
        if (newItems.length === 0 && newUsers.length === 0) {
            return 'Everything in that backup is already tracked.';
        }
        return skipped > 0
            ? `Merged ${formatTrackedCounts(newItems.length, newUsers.length)} (${skipped} already tracked).`
            : `Merged ${formatTrackedCounts(newItems.length, newUsers.length)}.`;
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

    function syncStackHeight(showNewest = false) {
        if (!stackEl) return;
        const isTall = stackEl.scrollHeight > window.innerHeight - 36;
        stackEl.classList.toggle('rnp-stack-tall', isTall);
        if (isTall && showNewest) stackEl.scrollTop = stackEl.scrollHeight;
    }
    window.addEventListener('resize', () => syncStackHeight());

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
            syncStackHeight();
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
        dismissBtn.className = 'rnp-btn rnp-btn-dismiss';
        dismissBtn.textContent = 'Dismiss';
        dismissBtn.addEventListener('click', () => dismissToastElement(toast));
        actions.appendChild(dismissBtn);

        if (notif.secondaryUrl) {
            const secBtn = document.createElement('button');
            secBtn.type = 'button';
            secBtn.className = 'rnp-btn';
            secBtn.innerHTML = `<span></span>${ICONS.extLink}`;
            secBtn.querySelector('span').textContent = notif.secondaryLabel || 'Profile';
            secBtn.addEventListener('click', () => {
                window.open(notif.secondaryUrl, '_blank', 'noopener');
            });
            actions.appendChild(secBtn);
        }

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
        syncStackHeight(true);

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
    // 7. NOTIFICATION CHECKER (LOAD, NAVIGATION & OPTIONAL BACKGROUND POLL)
    // =========================================================================
    let checkInProgress = false;
    let lastLocalCheckAt = 0;
    let pollTimer = null;
    let pricePollTimer = null;
    let userPollTimer = null;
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

    // With several Roblox tabs open, only one may run a check at a time; the others skip their turn
    function runInOneTab(name, check) {
        if (!navigator.locks) return check();
        return navigator.locks.request(`rnp-${name}`, { ifAvailable: true }, async (lock) => {
            if (!lock) return;
            await check();
            // Give the other tabs a moment to see the new "last checked" time
            await new Promise((r) => setTimeout(r, 500));
        });
    }

    function checkPricesIfDue() {
        runInOneTab('price-check', () => checkTrackedItemPrices({ force: false }));
    }

    function checkUsersIfDue() {
        runInOneTab('user-check', () => checkTrackedUsersPresence({ force: false }));
    }

    function runAllChecks(opts = {}) {
        checkForNewNotifications(opts);
        checkPricesIfDue();
        checkUsersIfDue();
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
        if (userPollTimer) {
            clearInterval(userPollTimer);
            userPollTimer = null;
        }
        if (settings.backgroundPolling) {
            pollTimer = setInterval(() => {
                runInOneTab('notification-check', () => checkForNewNotifications({ fromPoll: true }));
            }, settings.backgroundPollSec * 1000);

            pricePollTimer = setInterval(checkPricesIfDue, DUE_CHECK_MS);
            userPollTimer = setInterval(checkUsersIfDue, DUE_CHECK_MS);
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
        document.querySelectorAll('.rnp-settings-panel').forEach((panel) => {
            const tab = settings.activeTrackerTab === 'users' ? 'users' : 'items';
            panel.querySelectorAll('.rnp-tab-btn[data-rnp-tab]').forEach((btn) => {
                const isAct = btn.dataset.rnpTab === tab;
                btn.classList.toggle('rnp-tab-active', isAct);
                btn.setAttribute('aria-selected', String(isAct));
            });
            panel.querySelector('.rnp-pane-items')?.classList.toggle('rnp-hidden', tab !== 'items');
            panel.querySelector('.rnp-pane-users')?.classList.toggle('rnp-hidden', tab !== 'users');
            const checkBtn = panel.querySelector('.rnp-check-now-btn');
            const checkSpan = checkBtn?.querySelector('span');
            if (checkSpan && !checkBtn.disabled) {
                checkSpan.textContent = tab === 'users' ? 'Check Users' : 'Check Prices';
            }
        });
    }

    function renderTrackedListInto(listEl, countEl) {
        if (!listEl) return;
        if (countEl) {
            countEl.textContent = trackedItems.length > 0 ? `(${trackedItems.length})` : '';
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

    function renderTrackedUsersInto(listEl, countEl) {
        if (!listEl) return;
        if (countEl) {
            countEl.textContent = trackedUsers.length > 0 ? `(${trackedUsers.length})` : '';
        }

        listEl.textContent = '';
        if (trackedUsers.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'rnp-tracked-empty';
            empty.textContent = 'No users tracked yet. Paste a User ID, @username, or profile URL above.';
            listEl.appendChild(empty);
            return;
        }

        for (const user of trackedUsers) {
            const row = document.createElement('div');
            row.className = 'rnp-tracked-row';

            const thumb = document.createElement('div');
            thumb.className = 'rnp-tracked-thumb rnp-thumb-circle';
            if (user.thumbUrl) {
                const img = document.createElement('img');
                img.src = user.thumbUrl;
                img.alt = '';
                img.addEventListener('error', () => { thumb.innerHTML = ICONS.user; });
                thumb.appendChild(img);
            } else {
                thumb.innerHTML = ICONS.user;
            }

            const meta = document.createElement('div');
            meta.className = 'rnp-tracked-meta';

            const nameLink = document.createElement('a');
            nameLink.className = 'rnp-tracked-name';
            nameLink.href = getUserProfileUrl(user.id);
            nameLink.target = '_blank';
            nameLink.rel = 'noopener noreferrer';
            nameLink.textContent = formatUserDisplayLabel(user);
            nameLink.title = nameLink.textContent;

            const sub = document.createElement('div');
            sub.className = 'rnp-tracked-sub';
            sub.style.flexWrap = 'nowrap';

            const st = formatUserStatusDisplay(user);
            const dot = document.createElement('span');
            dot.className = `rnp-status-dot ${st.dotCls}`.trim();
            sub.appendChild(dot);

            const stEl = document.createElement('span');
            stEl.className = `rnp-status-text ${st.textCls}`;
            stEl.textContent = st.text;
            stEl.title = st.text;
            sub.appendChild(stEl);

            meta.appendChild(nameLink);
            meta.appendChild(sub);

            const removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.className = 'rnp-remove-btn';
            removeBtn.title = 'Stop tracking';
            removeBtn.setAttribute('aria-label', `Stop tracking ${formatUserDisplayLabel(user)}`);
            removeBtn.innerHTML = ICONS.close;
            removeBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const fresh = loadTrackedUsers().filter((u) => Number(u.id) !== Number(user.id));
                saveTrackedUsers(fresh);
            });

            row.appendChild(thumb);
            row.appendChild(meta);
            row.appendChild(removeBtn);
            listEl.appendChild(row);
        }
    }

    function renderAllTrackedLists() {
        const hasAnyTracked = trackedItems.length > 0 || trackedUsers.length > 0;
        document.querySelectorAll('.rnp-settings-panel').forEach((panel) => {
            renderTrackedListInto(
                panel.querySelector('.rnp-tracked-items-list'),
                panel.querySelector('.rnp-items-count'),
            );
            renderTrackedUsersInto(
                panel.querySelector('.rnp-tracked-users-list'),
                panel.querySelector('.rnp-users-count'),
            );
            const expBtn = panel.querySelector('.rnp-export-btn');
            if (expBtn) expBtn.disabled = !hasAnyTracked;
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

        // Tracked Items & Users Switcher Section
        const divider = document.createElement('div');
        divider.className = 'rnp-section-divider';
        panel.appendChild(divider);

        const activeTab = settings.activeTrackerTab === 'users' ? 'users' : 'items';

        const trackedHeader = document.createElement('div');
        trackedHeader.className = 'rnp-tracked-header';

        const tabBar = document.createElement('div');
        tabBar.className = 'rnp-tab-bar';
        tabBar.setAttribute('role', 'tablist');

        const itemsTabBtn = document.createElement('button');
        itemsTabBtn.type = 'button';
        itemsTabBtn.className = `rnp-tab-btn ${activeTab === 'items' ? 'rnp-tab-active' : ''}`;
        itemsTabBtn.dataset.rnpTab = 'items';
        itemsTabBtn.setAttribute('role', 'tab');
        itemsTabBtn.setAttribute('aria-selected', String(activeTab === 'items'));
        itemsTabBtn.innerHTML = '<span>Items</span><span class="rnp-tab-count rnp-items-count"></span>';

        const usersTabBtn = document.createElement('button');
        usersTabBtn.type = 'button';
        usersTabBtn.className = `rnp-tab-btn ${activeTab === 'users' ? 'rnp-tab-active' : ''}`;
        usersTabBtn.dataset.rnpTab = 'users';
        usersTabBtn.setAttribute('role', 'tab');
        usersTabBtn.setAttribute('aria-selected', String(activeTab === 'users'));
        usersTabBtn.innerHTML = '<span>Users</span><span class="rnp-tab-count rnp-users-count"></span>';

        tabBar.appendChild(itemsTabBtn);
        tabBar.appendChild(usersTabBtn);
        trackedHeader.appendChild(tabBar);

        const checkNowBtn = document.createElement('button');
        checkNowBtn.type = 'button';
        checkNowBtn.className = 'rnp-btn rnp-check-now-btn';
        checkNowBtn.style.height = '24px';
        checkNowBtn.style.padding = '0 8px';
        checkNowBtn.style.fontSize = '11px';
        checkNowBtn.innerHTML = `${ICONS.refresh}<span>${activeTab === 'users' ? 'Check Users' : 'Check Prices'}</span>`;
        trackedHeader.appendChild(checkNowBtn);
        panel.appendChild(trackedHeader);

        const switchTab = (nextTab) => {
            if (settings.activeTrackerTab === nextTab) return;
            saveSettings({ activeTrackerTab: nextTab });
        };
        itemsTabBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            switchTab('items');
        });
        usersTabBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            switchTab('users');
        });

        function createStatusBanner(parent) {
            const el = document.createElement('div');
            el.className = 'rnp-form-status';
            el.style.display = 'none';
            parent.appendChild(el);
            let timer = null;
            return (msg, isError = false) => {
                el.textContent = msg;
                el.className = `rnp-form-status ${isError ? 'rnp-status-err' : 'rnp-status-ok'}`;
                el.style.display = 'block';
                if (timer) clearTimeout(timer);
                timer = setTimeout(() => { el.style.display = 'none'; }, 3500);
            };
        }

        // --- Pane 1: Tracked Items ---
        const itemsPane = document.createElement('div');
        itemsPane.className = `rnp-tab-pane rnp-pane-items ${activeTab === 'items' ? '' : 'rnp-hidden'}`.trim();

        const itemForm = document.createElement('div');
        itemForm.className = 'rnp-tracked-form';

        const itemInput = document.createElement('input');
        itemInput.type = 'text';
        itemInput.className = 'rnp-input';
        itemInput.placeholder = 'Item ID or catalog/bundle URL...';
        itemInput.autocomplete = 'off';
        itemInput.spellcheck = false;

        const itemAddBtn = document.createElement('button');
        itemAddBtn.type = 'button';
        itemAddBtn.className = 'rnp-btn rnp-btn-primary';
        itemAddBtn.textContent = 'Add';

        itemForm.appendChild(itemInput);
        itemForm.appendChild(itemAddBtn);
        itemsPane.appendChild(itemForm);

        const showItemStatus = createStatusBanner(itemsPane);

        async function handleAddItem() {
            const val = itemInput.value.trim();
            if (!val) return;
            itemAddBtn.disabled = true;
            itemInput.disabled = true;
            itemAddBtn.textContent = '...';
            try {
                const res = await addTrackedItemFromInput(val);
                if (res.ok) {
                    itemInput.value = '';
                    showItemStatus(res.message, false);
                } else {
                    showItemStatus(res.message, true);
                }
            } finally {
                itemAddBtn.disabled = false;
                itemInput.disabled = false;
                itemAddBtn.textContent = 'Add';
                itemInput.focus();
            }
        }

        itemAddBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            handleAddItem();
        });
        itemInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                setPanelOpen(toggleBtn, panel, false);
                return;
            }
            e.stopPropagation();
            if (e.key === 'Enter') {
                e.preventDefault();
                handleAddItem();
            }
        });

        const trackedItemsList = document.createElement('div');
        trackedItemsList.className = 'rnp-tracked-list rnp-tracked-items-list';
        itemsPane.appendChild(trackedItemsList);
        renderTrackedListInto(trackedItemsList, itemsTabBtn.querySelector('.rnp-items-count'));

        itemsPane.appendChild(createIntervalRow({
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
        itemsPane.appendChild(createToggleRow(PRICE_DROPS_SETTING));
        panel.appendChild(itemsPane);

        // --- Pane 2: Tracked Users ---
        const usersPane = document.createElement('div');
        usersPane.className = `rnp-tab-pane rnp-pane-users ${activeTab === 'users' ? '' : 'rnp-hidden'}`.trim();

        const userForm = document.createElement('div');
        userForm.className = 'rnp-tracked-form';

        const userInput = document.createElement('input');
        userInput.type = 'text';
        userInput.className = 'rnp-input';
        userInput.placeholder = 'User ID, @username, or profile URL...';
        userInput.autocomplete = 'off';
        userInput.spellcheck = false;

        const userAddBtn = document.createElement('button');
        userAddBtn.type = 'button';
        userAddBtn.className = 'rnp-btn rnp-btn-primary';
        userAddBtn.textContent = 'Add';

        userForm.appendChild(userInput);
        userForm.appendChild(userAddBtn);
        usersPane.appendChild(userForm);

        const showUserStatus = createStatusBanner(usersPane);

        async function handleAddUser() {
            const val = userInput.value.trim();
            if (!val) return;
            userAddBtn.disabled = true;
            userInput.disabled = true;
            userAddBtn.textContent = '...';
            try {
                const res = await addTrackedUserFromInput(val);
                if (res.ok) {
                    userInput.value = '';
                    showUserStatus(res.message, false);
                } else {
                    showUserStatus(res.message, true);
                }
            } finally {
                userAddBtn.disabled = false;
                userInput.disabled = false;
                userAddBtn.textContent = 'Add';
                userInput.focus();
            }
        }

        userAddBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            handleAddUser();
        });
        userInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                setPanelOpen(toggleBtn, panel, false);
                return;
            }
            e.stopPropagation();
            if (e.key === 'Enter') {
                e.preventDefault();
                handleAddUser();
            }
        });

        const trackedUsersList = document.createElement('div');
        trackedUsersList.className = 'rnp-tracked-list rnp-tracked-users-list';
        usersPane.appendChild(trackedUsersList);
        renderTrackedUsersInto(trackedUsersList, usersTabBtn.querySelector('.rnp-users-count'));

        usersPane.appendChild(createIntervalRow({
            key: 'userCheckMin',
            ariaLabel: 'Tracked user status check interval in minutes',
            unit: 'min',
            shortUnit: 'm',
            min: MIN_USER_CHECK_MIN,
            max: MAX_USER_CHECK_MIN,
            fallback: DEFAULT_USER_CHECK_MIN,
            requires: null,
            extraClass: 'rnp-interval-tracked',
        }));
        usersPane.appendChild(createToggleRow(USER_INGAME_SETTING));
        panel.appendChild(usersPane);

        checkNowBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            const checkingUsers = settings.activeTrackerTab === 'users';
            const showStatus = checkingUsers ? showUserStatus : showItemStatus;

            if (checkingUsers && loadTrackedUsers().length === 0) {
                showStatus('Add a user ID or username first.', true);
                return;
            }
            if (!checkingUsers && loadTrackedItems().length === 0) {
                showStatus('Add an item ID first.', true);
                return;
            }

            checkNowBtn.disabled = true;
            const span = checkNowBtn.querySelector('span');
            span.textContent = 'Checking...';
            try {
                const res = checkingUsers
                    ? await checkTrackedUsersPresence({ force: true })
                    : await checkTrackedItemPrices({ force: true });

                if (res.rateLimited) {
                    showStatus(`Rate limited by Roblox — try again in ${res.waitSec || 60}s.`, true);
                } else if (res.throttled) {
                    showStatus(`Please wait ${res.waitSec}s before checking again.`, true);
                } else if (res.failed && res.checked === 0) {
                    showStatus(ROBLOX_ERROR_MESSAGE, true);
                } else if (res.failed) {
                    showStatus(`Only ${res.checked} could be checked — Roblox had a problem with the rest.`, true);
                } else if (checkingUsers) {
                    showStatus(
                        res.alerts > 0
                            ? `Checked ${res.checked} user(s) — ${res.alerts} status change(s) found.`
                            : `Checked ${res.checked} user(s) — no status changes.`,
                        false,
                    );
                } else {
                    showStatus(
                        res.alerts > 0
                            ? `Checked ${res.checked} item(s) — ${res.alerts} change(s) found.`
                            : `Checked ${res.checked} item(s) — no price changes.`,
                        false,
                    );
                }
            } finally {
                checkNowBtn.disabled = false;
                span.textContent = settings.activeTrackerTab === 'users' ? 'Check Users' : 'Check Prices';
            }
        });

        // Backup Import Confirmation & Footer Status
        const importConfirmBox = document.createElement('div');
        importConfirmBox.className = 'rnp-import-confirm';
        panel.appendChild(importConfirmBox);

        const footerStatus = document.createElement('div');
        footerStatus.className = 'rnp-footer-status';
        footerStatus.style.display = 'none';
        panel.appendChild(footerStatus);

        let footerStatusTimer = null;
        function showFooterStatus(msg, tone = 'ok') {
            footerStatus.textContent = msg;
            footerStatus.className = `rnp-footer-status rnp-st-${tone}`;
            footerStatus.style.display = 'block';
            if (footerStatusTimer) clearTimeout(footerStatusTimer);
            footerStatusTimer = setTimeout(() => {
                footerStatus.style.display = 'none';
            }, 3800);
        }

        function hideImportConfirm() {
            importConfirmBox.classList.remove('rnp-open');
            importConfirmBox.textContent = '';
        }

        function showImportConfirm(parsed) {
            importConfirmBox.textContent = '';

            const msg = document.createElement('div');
            msg.textContent = `Ready to import ${formatTrackedCounts(parsed.items.length, parsed.users.length)}. Merge with your current lists or replace them?`;

            const acts = document.createElement('div');
            acts.className = 'rnp-import-confirm-actions';

            const mergeBtn = document.createElement('button');
            mergeBtn.type = 'button';
            mergeBtn.className = 'rnp-btn rnp-btn-primary';
            mergeBtn.textContent = 'Merge';
            mergeBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                hideImportConfirm();
                showFooterStatus(applyTrackedBackup(parsed, 'merge'), 'ok');
            });

            const replaceBtn = document.createElement('button');
            replaceBtn.type = 'button';
            replaceBtn.className = 'rnp-btn rnp-btn-danger';
            replaceBtn.textContent = 'Replace';
            replaceBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                hideImportConfirm();
                showFooterStatus(applyTrackedBackup(parsed, 'replace'), 'ok');
            });

            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.className = 'rnp-btn';
            cancelBtn.textContent = 'Cancel';
            cancelBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                hideImportConfirm();
            });

            acts.appendChild(mergeBtn);
            acts.appendChild(replaceBtn);
            acts.appendChild(cancelBtn);
            importConfirmBox.appendChild(msg);
            importConfirmBox.appendChild(acts);
            importConfirmBox.classList.add('rnp-open');
        }

        const importFileInput = document.createElement('input');
        importFileInput.type = 'file';
        importFileInput.accept = '.json,application/json,text/plain';
        importFileInput.style.display = 'none';
        importFileInput.addEventListener('change', async () => {
            const file = importFileInput.files?.[0];
            importFileInput.value = '';
            if (!file) return;
            try {
                const raw = JSON.parse(await file.text());
                const parsed = parseTrackedBackupPayload(raw);
                if (!parsed) {
                    showFooterStatus('Not a valid Notification Popups backup JSON.', 'err');
                    return;
                }
                if (parsed.items.length === 0 && parsed.users.length === 0) {
                    showFooterStatus('That backup file has no tracked items or users.', 'warn');
                    return;
                }
                const hasExisting = loadTrackedItems().length > 0 || loadTrackedUsers().length > 0;
                if (!hasExisting) {
                    hideImportConfirm();
                    showFooterStatus(applyTrackedBackup(parsed, 'replace'), 'ok');
                } else {
                    showImportConfirm(parsed);
                }
            } catch {
                showFooterStatus('Invalid JSON file.', 'err');
            }
        });
        panel.appendChild(importFileInput);

        // Footer
        const footer = document.createElement('div');
        footer.className = 'rnp-settings-footer';

        const ioWrap = document.createElement('div');
        ioWrap.className = 'rnp-footer-io';

        const exportBtn = document.createElement('button');
        exportBtn.type = 'button';
        exportBtn.className = 'rnp-btn rnp-export-btn';
        exportBtn.title = 'Export tracked items & users to JSON';
        exportBtn.disabled = trackedItems.length === 0 && trackedUsers.length === 0;
        exportBtn.innerHTML = `${ICONS.download}<span>Export</span>`;
        exportBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            hideImportConfirm();
            const res = exportTrackedBackup();
            showFooterStatus(res.message, res.ok ? 'ok' : 'warn');
        });

        const importBtn = document.createElement('button');
        importBtn.type = 'button';
        importBtn.className = 'rnp-btn rnp-import-btn';
        importBtn.title = 'Import tracked items & users from a JSON backup';
        importBtn.innerHTML = `${ICONS.upload}<span>Import</span>`;
        importBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            hideImportConfirm();
            importFileInput.value = '';
            importFileInput.click();
        });

        ioWrap.appendChild(exportBtn);
        ioWrap.appendChild(importBtn);
        footer.appendChild(ioWrap);

        const testBtn = document.createElement('button');
        testBtn.type = 'button';
        testBtn.className = 'rnp-btn rnp-btn-primary';
        testBtn.innerHTML = `${ICONS.bell}<span>Test Notification</span>`;
        testBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();

            if (!settings.inPageToasts && !settings.osNotifications) {
                showFooterStatus('Enable In-Page or OS popups first', 'warn');
                return;
            }

            footerStatus.style.display = 'none';
            dispatchNotifications([{
                id: `test_${Date.now()}`,
                eventTs: Date.now(),
                timeLabel: 'Just now',
                isInteracted: false,
                title: 'Test Roblox Notification',
                body: 'New invites, events, price drops, and user status alerts will slide in here.',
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
        runAllChecks({ force: true });
    });
})();
