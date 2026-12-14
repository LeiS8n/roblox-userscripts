// ==UserScript==
// @name         Roblox Notification Popups
// @namespace    roblox-notification-popups
// @version      1.1.0
// @description  Discord-style sliding notification popups (and optional OS desktop notifications + sound) when new Roblox notifications arrive, configurable from the Roblox Notifications bell header.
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

    const MAX_SEEN_IDS = 150;
    const MAX_VISIBLE_TOASTS = 4;
    const MIN_NAV_CHECK_GAP_MS = 8000;
    const BG_POLL_INTERVAL_MS = 60000;

    const DEFAULT_SETTINGS = {
        inPageToasts: true,
        osNotifications: false,
        soundEnabled: true,
        backgroundPolling: false,
    };

    const SETTING_ITEMS = [
        { key: 'inPageToasts', label: 'In-Page Popups', sub: 'Bottom-right sliding cards' },
        { key: 'osNotifications', label: 'OS / Desktop Notifications', sub: 'System notification alerts' },
        { key: 'soundEnabled', label: 'Notification Sound', sub: 'Play chime on new alerts' },
        { key: 'backgroundPolling', label: 'Background Check (60s)', sub: 'Check automatically while open' },
    ];

    const ICONS = {
        bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
        sliders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
        close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
        extLink: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    };

    function loadSettings() {
        try {
            const raw = GM_getValue(SETTINGS_KEY, null);
            const parsed = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : {};
            return { ...DEFAULT_SETTINGS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
        } catch {
            return { ...DEFAULT_SETTINGS };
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
            };
        } catch {
            return { initialized: false, baselineTs: 0, seenIds: [], lastPollAt: 0 };
        }
    }

    let settings = loadSettings();
    let sharedState = loadState();

    function saveSettings(partial) {
        settings = { ...settings, ...partial };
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

    if (typeof GM_addValueChangeListener === 'function') {
        GM_addValueChangeListener(SETTINGS_KEY, () => {
            settings = loadSettings();
            syncPollingTimer();
            syncSettingsPanelUI();
        });
        GM_addValueChangeListener(STATE_KEY, () => {
            sharedState = loadState();
        });
    }

    // =========================================================================
    // 2. STYLES (TOAST STACK + BELL HEADER SETTINGS MENU)
    // =========================================================================
    GM_addStyle(`
        :root {
            --rnp-bg: #1e2024;
            --rnp-surface: #272a30;
            --rnp-surface-hover: #32363e;
            --rnp-border: rgba(255, 255, 255, 0.12);
            --rnp-text: #f2f4f7;
            --rnp-muted: #9ca3af;
            --rnp-accent: #335fff;
            --rnp-accent-hover: #4b72ff;
            --rnp-toggle-off: #4a4f5a;
            --rnp-toggle-on: #02b757;
            --rnp-shadow: 0 12px 32px rgba(0, 0, 0, 0.58);
        }
        body.light-theme {
            --rnp-bg: #ffffff;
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
            position: relative !important;
            overflow: visible !important;
            display: flex !important;
            align-items: center !important;
            gap: 12px !important;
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

        /* Inline Settings Dropdown inside Bell Popover */
        .rnp-settings-panel {
            position: absolute !important;
            top: 100% !important;
            left: 0 !important;
            right: 0 !important;
            z-index: 200 !important;
            background: var(--rnp-bg) !important;
            color: var(--rnp-text) !important;
            border-top: 1px solid var(--rnp-border) !important;
            border-bottom: 1px solid var(--rnp-border) !important;
            box-shadow: 0 12px 26px rgba(0, 0, 0, 0.48) !important;
            padding: 10px 14px 12px !important;
            box-sizing: border-box !important;
            display: none !important;
            text-align: left !important;
        }
        .rnp-settings-panel.rnp-open {
            display: block !important;
        }
        .rnp-settings-title-row {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            margin-bottom: 8px !important;
        }
        .rnp-settings-title {
            font-size: 12px !important;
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
            padding: 7px 6px !important;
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
            font-size: 13px !important;
            font-weight: 600 !important;
            line-height: 1.25 !important;
            color: var(--rnp-text) !important;
        }
        .rnp-setting-sub {
            font-size: 11.5px !important;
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
            font-size: 11.5px !important;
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
            font-size: 11.5px !important;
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
            border-left: 3.5px solid var(--rnp-accent) !important;
            border-radius: 10px !important;
            box-shadow: var(--rnp-shadow) !important;
            padding: 11px 12px 12px !important;
            box-sizing: border-box !important;
            overflow: hidden !important;
            transform: translateX(calc(100% + 28px)) !important;
            opacity: 0 !important;
            transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease !important;
            will-change: transform, opacity !important;
        }
        .rnp-toast.rnp-visible {
            transform: translateX(0) !important;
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
            color: var(--rnp-accent) !important;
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
            font-size: 13.5px !important;
            font-weight: 700 !important;
            line-height: 1.3 !important;
            color: var(--rnp-text) !important;
            margin: 0 0 3px 0 !important;
            word-break: break-word !important;
        }
        .rnp-body {
            font-size: 12.5px !important;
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
            transition: background 0.14s ease, border-color 0.14s ease !important;
        }
        .rnp-btn:hover {
            background: var(--rnp-surface-hover) !important;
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
    // 5. TOAST STACK & OS NOTIFICATION DISPATCHER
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

        const top = document.createElement('div');
        top.className = 'rnp-toast-top';
        top.innerHTML = `${ICONS.bell}<span>Roblox Notification</span>`;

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
            img.addEventListener('error', () => { thumb.innerHTML = ICONS.bell; });
            thumb.appendChild(img);
        } else {
            thumb.innerHTML = ICONS.bell;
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
                title: notif.title,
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

    async function dispatchNotifications(items) {
        if (!items || items.length === 0) return;

        await Promise.all(items.map((n) => resolveThumbnailUrl(n)));

        const ordered = [...items].reverse();
        const willPlayChime = Boolean(
            settings.soundEnabled && (settings.inPageToasts || settings.osNotifications),
        );
        const canAutoplayChime = Boolean(
            navigator.userActivation?.hasBeenActive || sharedAudioCtx?.state === 'running',
        );

        if (settings.inPageToasts) {
            ordered.forEach((n, idx) => {
                setTimeout(() => showInPageToast(n), idx * 110);
            });
        }
        if (settings.osNotifications) {
            ordered.forEach((n) => showOsNotification(n, willPlayChime && canAutoplayChime));
        }
        if (willPlayChime) {
            playNotificationChime();
        }
    }

    // =========================================================================
    // 6. NOTIFICATION CHECKER (LOAD, NAVIGATION & OPTIONAL 60S POLL)
    // =========================================================================
    let checkInProgress = false;
    let lastLocalCheckAt = 0;
    let pollTimer = null;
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
            if (fromPoll && now - sharedState.lastPollAt < BG_POLL_INTERVAL_MS - 3000) return;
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

    function syncPollingTimer() {
        if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
        }
        if (settings.backgroundPolling) {
            pollTimer = setInterval(() => {
                checkForNewNotifications({ fromPoll: true });
            }, BG_POLL_INTERVAL_MS);
        }
    }

    function handleRouteChange() {
        if (window.location.href === lastHref) return;
        lastHref = window.location.href;
        setTimeout(() => checkForNewNotifications(), 450);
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
    // 7. BELL HEADER SETTINGS BUTTON & DROPDOWN PANEL
    // =========================================================================
    function syncSettingsPanelUI() {
        document.querySelectorAll('.rnp-settings-panel .rnp-switch[data-rnp-key]').forEach((sw) => {
            const key = sw.dataset.rnpKey;
            sw.setAttribute('aria-checked', String(Boolean(settings[key])));
        });
    }

    function setPanelOpen(btn, panel, open) {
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

        for (const item of SETTING_ITEMS) {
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
            panel.appendChild(row);
        }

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
                body: 'New invites, events, and announcements will slide in here.',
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
            setPanelOpen(btn, panel, willOpen);
        });

        const settingsLink = header.querySelector(':scope > a.text-link, :scope > a[href*="notifications"]');
        if (settingsLink) {
            settingsLink.insertAdjacentElement('beforebegin', btn);
        } else {
            header.appendChild(btn);
        }
        header.appendChild(panel);
    }

    function scanForBellHeaders(root = document) {
        if (root.matches?.('.notification-stream-header')) {
            injectBellHeaderButton(root);
        }
        root.querySelectorAll?.('.notification-stream-header').forEach(injectBellHeaderButton);
    }

    // Close the inline panel if clicking elsewhere inside the Notifications popover
    document.addEventListener('pointerdown', (e) => {
        const openPanel = document.querySelector('.rnp-settings-panel.rnp-open');
        if (!openPanel) return;
        const header = openPanel.closest('.notification-stream-header');
        const btn = header?.querySelector(':scope > .rnp-header-btn');
        if (openPanel.contains(e.target) || btn?.contains(e.target)) return;
        if (btn) setPanelOpen(btn, openPanel, false);
        else openPanel.classList.remove('rnp-open');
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
    });
})();
