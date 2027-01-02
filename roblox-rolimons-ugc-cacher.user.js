// ==UserScript==
// @name         Roblox Rolimon's UGC Discord Cacher
// @namespace    roblox-rolimons-ugc-cacher
// @version      1.4.13
// @description  Safely caches Rolimon's #new-ugc notifier search embeds from Discord with preset splits, keywords, visual progress bars, hover details, filter-order verification, auto-jump resume, and RAM-safe JSON export.
// @author       LeiSatan
// @license      MIT
// @match        https://discord.com/channels/*
// @match        https://ptb.discord.com/channels/*
// @match        https://canary.discord.com/channels/*
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @noframes
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-rolimons-ugc-cacher.user.js
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-rolimons-ugc-cacher.user.js
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // =========================================================================
    // 1. CONSTANTS, STORAGE KEYS & BUILT-IN PRESETS
    // =========================================================================
    const SCRIPT_VERSION = '1.4.13';
    const BAR_ID = 'rruc-toolbar';
    const TARGET_GUILD_ID = '415246288779608064';
    const TARGET_GUILD_PATH = `/channels/${TARGET_GUILD_ID}`;
    const TARGET_CHANNEL_NAME = 'new-ugc';
    const TARGET_CHANNEL_FILTER_RE = new RegExp(`(?:^|\\s)in:${TARGET_CHANNEL_NAME}(?:\\s|$)`, 'i');
    const DISCORD_MAX_RESULTS = 10000;
    const DAY_MS = 86400000;

    const WARN_ITEMS_SOFT = 15000;
    const WARN_ITEMS_HIGH = 30000;

    const STORE_KEYS = {
        settings: 'rruc_settings_v1',
        session: 'rruc_session_v1',
        presets: 'rruc_custom_presets_v1',
        progress: 'rruc_preset_progress_v1',
        cache: 'rruc_cache_map_v1',
    };

    const PACE_PROFILES = {
        cautious: {
            label: 'Cautious (~9s)',
            pageMin: 7600,
            pageMax: 10800,
            restEvery: 18,
            restMin: 22000,
            restMax: 36000,
            splitRestMin: 18000,
            splitRestMax: 30000,
        },
        safe: {
            label: 'Safe (~6s)',
            pageMin: 5000,
            pageMax: 7400,
            restEvery: 25,
            restMin: 15000,
            restMax: 25000,
            splitRestMin: 12000,
            splitRestMax: 22000,
        },
        faster: {
            label: 'Faster (~4s)',
            pageMin: 3400,
            pageMax: 4900,
            restEvery: 35,
            restMin: 10000,
            restMax: 18000,
            splitRestMin: 9000,
            splitRestMax: 16000,
        },
    };

    const CHANNEL_START_YEAR = 2024;
    const CHANNEL_START_DATE = '2024-03-04';

    function buildYearlyPresets() {
        const now = new Date();
        const curYear = now.getUTCFullYear();
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const todayIso = `${curYear}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
        const todayShort = `${months[now.getUTCMonth()]} ${now.getUTCDate()}`;

        const list = [];
        for (let y = CHANNEL_START_YEAR; y <= curYear; y++) {
            const isFirst = y === CHANNEL_START_YEAR;
            const isCurrent = y === curYear;
            const startDate = isFirst ? CHANNEL_START_DATE : `${y}-01-01`;
            const endDate = isCurrent ? todayIso : `${y}-12-31`;
            const startShort = isFirst ? 'Mar 4' : 'Jan 1';
            const endShort = isCurrent ? todayShort : 'Dec 31';
            const suffix = isCurrent ? ' — YTD' : '';

            list.push({
                id: `builtin_year_${y}`,
                name: `${y}${suffix} (${startShort} – ${endShort}, ${y})`,
                keywords: '',
                startDate,
                endDate,
                stepDays: y >= 2025 ? 2 : 3,
                builtin: true,
            });
        }
        return list;
    }

    const YEARLY_PRESETS = buildYearlyPresets();

    const EVENT_PRESETS = [
        {
            id: 'builtin_transparent_full',
            name: 'Transparent UGC — Full (Dec 1, 2024 – Apr 19, 2025)',
            keywords: '',
            startDate: '2024-12-01',
            endDate: '2025-04-19',
            stepDays: 3,
            builtin: true,
        },
        {
            id: 'builtin_transparent_peak',
            name: 'Transparent UGC — Peak (Dec 20, 2024 – Mar 21, 2025)',
            keywords: '',
            startDate: '2024-12-20',
            endDate: '2025-03-21',
            stepDays: 3,
            builtin: true,
        },
        {
            id: 'builtin_iec_accessories_full',
            name: 'In-Experience UGC Accessories — Full (Oct 24, 2025 – Feb 28, 2026)',
            keywords: '',
            startDate: '2025-10-24',
            endDate: '2026-02-28',
            stepDays: 2,
            builtin: true,
        },
        {
            id: 'builtin_iec_accessories_peak',
            name: 'In-Experience UGC Accessories — Peak (Oct 31, 2025 – Jan 15, 2026)',
            keywords: '',
            startDate: '2025-10-31',
            endDate: '2026-01-15',
            stepDays: 2,
            builtin: true,
        },
    ];

    const DEFAULT_SETTINGS = {
        pace: 'cautious',
        showBatches: false,
        autoExportEach: true,
    };

    const DEFAULT_SESSION = {
        activePresetId: '',
        keywords: '',
        startDate: '',
        endDate: '',
        stepDays: 3,
        splitCount: 5,
        batchIndex: 0,
        lastPage: null,
        rangeDone: false,
    };

    // =========================================================================
    // 2. STATE & PERSISTENCE
    // =========================================================================
    function loadJson(key, fallback) {
        try {
            const raw = GM_getValue(key, null);
            if (raw === null || raw === undefined || raw === '') return fallback;
            return typeof raw === 'string' ? JSON.parse(raw) : raw;
        } catch {
            return fallback;
        }
    }

    function saveJson(key, val) {
        try {
            GM_setValue(key, JSON.stringify(val));
            return true;
        } catch {
            return false;
        }
    }

    const savedSettingsRaw = loadJson(STORE_KEYS.settings, null);
    const settings = {
        ...DEFAULT_SETTINGS,
        ...(savedSettingsRaw && typeof savedSettingsRaw === 'object' ? savedSettingsRaw : {}),
    };
    if (!PACE_PROFILES[settings.pace]) settings.pace = DEFAULT_SETTINGS.pace;
    if (typeof settings.autoExportEach !== 'boolean') settings.autoExportEach = true;

    const session = {
        ...DEFAULT_SESSION,
        ...(loadJson(STORE_KEYS.session, {}) || {}),
    };

    let customPresets = loadJson(STORE_KEYS.presets, []);
    if (!Array.isArray(customPresets)) customPresets = [];

    let presetProgress = loadJson(STORE_KEYS.progress, {});
    if (!presetProgress || typeof presetProgress !== 'object') presetProgress = {};

    let cacheMap = loadJson(STORE_KEYS.cache, {});
    if (!cacheMap || typeof cacheMap !== 'object' || Array.isArray(cacheMap)) cacheMap = {};

    let autoPaging = false;
    let autoPaused = false;
    let cachingActive = false;
    let confirmingClear = false;
    let addingPreset = false;
    let dataMenuOpen = false;
    let autoRunToken = 0;
    let autoStatusText = '';
    let bypassedCapQuery = '';
    let autoStatusTone = 'normal';
    let storageSaveFailed = false;
    let cacheSaveTimer = null;
    let scanTimer = null;

    let lastPageStats = {
        page: null,
        totalPages: null,
        total: 0,
        added: 0,
        totalSearchResults: null,
    };

    const runProgress = {
        splitDone: 0,
        splitTotal: 0,
        batchNum: 0,
        totalBatches: 0,
        dateSpan: '',
        query: '',
        pageCur: 0,
        pageTotal: 0,
        restingBetweenSplits: false,
    };

    function saveSettings() {
        saveJson(STORE_KEYS.settings, settings);
    }

    function saveSession() {
        saveJson(STORE_KEYS.session, session);
    }

    function saveCustomPresets() {
        saveJson(STORE_KEYS.presets, customPresets);
    }

    function savePresetProgress() {
        saveJson(STORE_KEYS.progress, presetProgress);
    }

    function getAllPresets() {
        return [...YEARLY_PRESETS, ...EVENT_PRESETS, ...customPresets];
    }

    // A yearly preset's end date moves until the year is over, and batches count back from it.
    // Its progress is therefore saved with the exact dates it was run against.
    function getActiveYearlyPreset() {
        return YEARLY_PRESETS.find((p) => p.id === session.activePresetId) || null;
    }

    function isYearlyRangeEdited(preset) {
        if (cleanKeywords(session.keywords) || Number(session.stepDays) !== preset.stepDays) return true;
        if (session.startDate === preset.startDate) {
            return !(session.endDate === preset.endDate || session.endDate === presetProgress[preset.id]?.endDate);
        }
        // The "newer days only" range that follows a finished one
        const saved = presetProgress[preset.id];
        return !(saved && session.startDate === saved.startDate && session.endDate === saved.endDate);
    }

    function syncActivePresetProgress() {
        if (session.activePresetId) {
            const yearly = getActiveYearlyPreset();
            if (!yearly) {
                presetProgress[session.activePresetId] = {
                    batchIndex: session.batchIndex,
                    lastPage: session.lastPage || null,
                };
                savePresetProgress();
            } else if (!isYearlyRangeEdited(yearly)) {
                saveYearlyProgress(yearly);
            }
        }
        saveSession();
    }

    function saveYearlyProgress(preset) {
        presetProgress[preset.id] = {
            batchIndex: session.batchIndex,
            lastPage: session.lastPage || null,
            startDate: session.startDate,
            endDate: session.endDate,
            done: Boolean(session.rangeDone),
        };
        savePresetProgress();
    }

    // Returns a status message when the loaded dates differ from the preset's full range
    function loadPresetIntoSession(preset) {
        const note = loadPresetRange(preset);
        if (YEARLY_PRESETS.includes(preset)) saveYearlyProgress(preset);
        return note;
    }

    function loadPresetRange(preset) {
        session.keywords = preset.keywords || '';
        session.startDate = preset.startDate || '';
        session.endDate = preset.endDate || '';
        session.stepDays = preset.stepDays || 3;
        session.rangeDone = false;

        const saved = presetProgress[preset.id];
        session.batchIndex = saved && Number.isInteger(saved.batchIndex) ? saved.batchIndex : 0;
        session.lastPage = saved && Number.isInteger(saved.lastPage) ? saved.lastPage : null;

        if (!saved?.startDate || !saved.endDate || !YEARLY_PRESETS.includes(preset)) return '';

        const hasNewerDays = saved.endDate < preset.endDate;
        if (hasNewerDays && saved.done) {
            // Includes the last covered day again, because it was not over yet when it was cached
            session.startDate = saved.endDate;
            session.batchIndex = 0;
            session.lastPage = null;
            return `Already cached through ${saved.endDate} — loaded only the newer days.`;
        }
        if (hasNewerDays && session.batchIndex === 0 && !session.lastPage && saved.startDate === preset.startDate) {
            return '';
        }
        session.startDate = saved.startDate;
        session.endDate = saved.endDate;
        session.rangeDone = Boolean(saved.done);
        return hasNewerDays
            ? `Resumed your saved range (through ${saved.endDate}). Newer days load once it's finished.`
            : '';
    }

    function flushCacheNow() {
        if (cacheSaveTimer) {
            clearTimeout(cacheSaveTimer);
            cacheSaveTimer = null;
        }
        const ok = saveJson(STORE_KEYS.cache, cacheMap);
        storageSaveFailed = !ok;
        if (!ok) {
            setAutoStatus('Browser storage full — export JSON & clear now.', 'error');
        }
    }

    function scheduleCacheSave() {
        if (cacheSaveTimer) return;
        const itemCount = Object.keys(cacheMap).length;
        const delay = itemCount > 15000 ? 4500 : (itemCount > 5000 ? 2200 : 900);
        cacheSaveTimer = setTimeout(() => {
            cacheSaveTimer = null;
            flushCacheNow();
        }, delay);
    }

    // =========================================================================
    // 3. STYLES
    // =========================================================================
    GM_addStyle(`
        #${BAR_ID} {
            position: relative !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 6px !important;
            margin: 6px 10px 8px !important;
            padding: 8px 10px !important;
            border-radius: 8px !important;
            background: #1e1f22 !important;
            border: 1px solid rgba(255, 255, 255, 0.1) !important;
            color: #dbdee1 !important;
            font-size: 12px !important;
            line-height: 1.35 !important;
            box-sizing: border-box !important;
            flex-shrink: 0 !important;
        }
        #${BAR_ID} .rruc-row {
            display: flex !important;
            flex-wrap: wrap !important;
            align-items: center !important;
            gap: 6px !important;
        }
        #${BAR_ID} .rruc-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 5px !important;
            height: 26px !important;
            padding: 0 9px !important;
            border-radius: 5px !important;
            border: 1px solid rgba(255, 255, 255, 0.14) !important;
            background: #2b2d31 !important;
            color: #f2f3f5 !important;
            font-size: 12px !important;
            font-weight: 600 !important;
            cursor: pointer !important;
            white-space: nowrap !important;
            box-sizing: border-box !important;
        }
        #${BAR_ID} .rruc-btn:hover:not(:disabled) {
            background: #35373c !important;
        }
        #${BAR_ID} .rruc-btn:disabled {
            opacity: 0.42 !important;
            cursor: not-allowed !important;
        }
        #${BAR_ID} .rruc-btn-primary {
            background: #5865f2 !important;
            border-color: #5865f2 !important;
            color: #ffffff !important;
        }
        #${BAR_ID} .rruc-btn-primary:hover:not(:disabled) {
            background: #4752c4 !important;
        }
        #${BAR_ID} .rruc-btn-recording {
            background: #23a55a !important;
            border-color: #23a55a !important;
            color: #ffffff !important;
        }
        #${BAR_ID} .rruc-btn-recording:hover:not(:disabled) {
            background: #1e8e4d !important;
        }
        #${BAR_ID} .rruc-btn-warn {
            background: #d97706 !important;
            border-color: #d97706 !important;
            color: #ffffff !important;
        }
        #${BAR_ID} .rruc-btn-danger {
            background: transparent !important;
            border-color: rgba(242, 63, 67, 0.45) !important;
            color: #f87171 !important;
        }
        #${BAR_ID} .rruc-btn-danger-solid {
            background: #da373c !important;
            border-color: #da373c !important;
            color: #ffffff !important;
        }
        #${BAR_ID} .rruc-select,
        #${BAR_ID} .rruc-input {
            height: 26px !important;
            padding: 0 7px !important;
            border-radius: 5px !important;
            border: 1px solid rgba(255, 255, 255, 0.14) !important;
            background: #111214 !important;
            color: #f2f3f5 !important;
            font-size: 12px !important;
            box-sizing: border-box !important;
        }
        #${BAR_ID} .rruc-select:disabled,
        #${BAR_ID} .rruc-input:disabled {
            opacity: 0.5 !important;
        }
        #${BAR_ID} .rruc-batch-box {
            display: flex !important;
            flex-direction: column !important;
            gap: 6px !important;
            padding: 8px !important;
            border-radius: 6px !important;
            background: #141518 !important;
            border: 1px solid rgba(255, 255, 255, 0.08) !important;
        }
        #${BAR_ID} .rruc-field-lbl {
            display: inline-flex !important;
            align-items: center !important;
            gap: 5px !important;
            color: #b5bac1 !important;
            font-size: 11.5px !important;
        }
        #${BAR_ID} .rruc-check-lbl {
            display: inline-flex !important;
            align-items: center !important;
            gap: 6px !important;
            color: #dbdee1 !important;
            font-size: 11.5px !important;
            cursor: pointer !important;
            user-select: none !important;
        }
        #${BAR_ID} .rruc-batch-code {
            flex: 1 !important;
            min-width: 0 !important;
            padding: 4px 7px !important;
            border-radius: 4px !important;
            background: #1e1f22 !important;
            border: 1px solid rgba(255, 255, 255, 0.08) !important;
            color: #f2f3f5 !important;
            font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace !important;
            font-size: 11px !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            white-space: nowrap !important;
        }
        #${BAR_ID} .rruc-confirm {
            display: flex !important;
            align-items: center !important;
            gap: 6px !important;
            padding: 6px 8px !important;
            border-radius: 6px !important;
            background: rgba(218, 55, 60, 0.14) !important;
            border: 1px solid rgba(218, 55, 60, 0.45) !important;
            color: #fecaca !important;
        }
        #${BAR_ID} .rruc-confirm span {
            flex: 1 !important;
        }
        #${BAR_ID} .rruc-stats {
            color: #949ba4 !important;
            font-size: 11.5px !important;
            font-variant-numeric: tabular-nums !important;
        }
        #${BAR_ID} .rruc-stats b {
            color: #f2f3f5 !important;
        }
        #${BAR_ID} .rruc-mem-warn {
            padding: 6px 8px !important;
            border-radius: 5px !important;
            font-size: 11.5px !important;
            background: rgba(251, 191, 36, 0.12) !important;
            border: 1px solid rgba(251, 191, 36, 0.4) !important;
            color: #fde68a !important;
        }
        #${BAR_ID} .rruc-mem-warn.is-high {
            background: rgba(242, 63, 67, 0.16) !important;
            border-color: rgba(242, 63, 67, 0.55) !important;
            color: #fecaca !important;
        }

        /* Visual Progress Bars */
        #${BAR_ID} .rruc-prog-wrap {
            display: flex !important;
            flex-direction: column !important;
            gap: 5px !important;
            padding: 6px 8px !important;
            border-radius: 6px !important;
            background: #141518 !important;
            border: 1px solid rgba(255, 255, 255, 0.07) !important;
        }
        #${BAR_ID} .rruc-prog-item {
            display: flex !important;
            flex-direction: column !important;
            gap: 3px !important;
        }
        #${BAR_ID} .rruc-prog-head {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 8px !important;
            font-size: 11px !important;
            color: #b5bac1 !important;
            font-variant-numeric: tabular-nums !important;
        }
        #${BAR_ID} .rruc-prog-head b {
            color: #f2f3f5 !important;
            font-weight: 600 !important;
        }
        #${BAR_ID} .rruc-prog-track {
            position: relative !important;
            width: 100% !important;
            height: 6px !important;
            border-radius: 999px !important;
            background: rgba(255, 255, 255, 0.09) !important;
            overflow: hidden !important;
        }
        #${BAR_ID} .rruc-prog-fill {
            display: block !important;
            height: 100% !important;
            width: 0%;
            border-radius: 999px !important;
            transition: width 0.25s ease !important;
        }
        #${BAR_ID} .rruc-prog-fill-overall {
            background: linear-gradient(90deg, #5865f2, #7983f5) !important;
        }
        #${BAR_ID} .rruc-prog-fill-split {
            background: linear-gradient(90deg, #23a55a, #4ade80) !important;
        }
        #${BAR_ID} .rruc-prog-fill.is-paused {
            background: linear-gradient(90deg, #d97706, #fbbf24) !important;
        }
        #${BAR_ID} .rruc-prog-fill.is-indeterminate {
            width: 34% !important;
            animation: rrucSlide 1.35s infinite ease-in-out !important;
        }
        @keyframes rrucSlide {
            0% { transform: translateX(-110%); }
            100% { transform: translateX(310%); }
        }

        /* Compact Summary Row + Hover Details Tooltip */
        #${BAR_ID} .rruc-footer-row {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 8px !important;
            font-size: 11.5px !important;
            font-variant-numeric: tabular-nums !important;
        }
        #${BAR_ID} .rruc-footer-left {
            display: flex !important;
            align-items: center !important;
            gap: 6px !important;
            min-width: 0 !important;
            flex: 1 !important;
            color: #949ba4 !important;
        }
        #${BAR_ID} .rruc-footer-left b {
            color: #f2f3f5 !important;
        }
        #${BAR_ID} .rruc-status-short {
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            white-space: nowrap !important;
            color: #b5bac1 !important;
        }
        #${BAR_ID} .rruc-status-short.is-ok { color: #4ade80 !important; }
        #${BAR_ID} .rruc-status-short.is-warn { color: #fbbf24 !important; }
        #${BAR_ID} .rruc-status-short.is-error { color: #f87171 !important; }

        #${BAR_ID} .rruc-info-wrap {
            position: relative !important;
            flex-shrink: 0 !important;
        }
        #${BAR_ID} .rruc-info-chip {
            display: inline-flex !important;
            align-items: center !important;
            gap: 3px !important;
            padding: 1px 6px !important;
            border-radius: 999px !important;
            border: 1px solid rgba(255, 255, 255, 0.14) !important;
            background: rgba(255, 255, 255, 0.05) !important;
            color: #b5bac1 !important;
            font-size: 10.5px !important;
            cursor: default !important;
            user-select: none !important;
        }
        #${BAR_ID} .rruc-info-wrap:hover .rruc-info-chip {
            background: rgba(255, 255, 255, 0.11) !important;
            color: #f2f3f5 !important;
        }
        #${BAR_ID} .rruc-tooltip {
            display: none !important;
            position: absolute !important;
            right: 0 !important;
            top: calc(100% + 6px) !important;
            width: 280px !important;
            max-width: 85vw !important;
            padding: 8px 10px !important;
            border-radius: 7px !important;
            background: #111214 !important;
            border: 1px solid rgba(255, 255, 255, 0.18) !important;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.65) !important;
            color: #dbdee1 !important;
            font-size: 11px !important;
            line-height: 1.45 !important;
            z-index: 9999 !important;
            pointer-events: none !important;
            word-break: break-word !important;
        }
        #${BAR_ID} .rruc-info-wrap:hover .rruc-tooltip {
            display: flex !important;
            flex-direction: column !important;
            gap: 3px !important;
        }
        #${BAR_ID} .rruc-tip-row {
            display: flex !important;
            justify-content: space-between !important;
            gap: 10px !important;
        }
        #${BAR_ID} .rruc-tip-k {
            color: #949ba4 !important;
            flex-shrink: 0 !important;
        }
        #${BAR_ID} .rruc-tip-v {
            color: #f2f3f5 !important;
            text-align: right !important;
            font-variant-numeric: tabular-nums !important;
        }
        #${BAR_ID} .rruc-tip-code {
            margin-top: 2px !important;
            padding: 3px 5px !important;
            border-radius: 4px !important;
            background: #1e1f22 !important;
            font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace !important;
            font-size: 10px !important;
            color: #cbd5e1 !important;
        }

        #${BAR_ID} .rruc-dot {
            width: 7px !important;
            height: 7px !important;
            border-radius: 50% !important;
            background: #ffffff !important;
            display: inline-block !important;
            animation: rrucPulse 1.2s infinite ease-in-out !important;
        }
        @keyframes rrucPulse {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.35; transform: scale(0.8); }
        }
        .rruc-reset-pg {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            margin-left: 3px !important;
            padding: 0 4px !important;
            height: 15px !important;
            border-radius: 3px !important;
            border: 1px solid rgba(255, 255, 255, 0.2) !important;
            background: rgba(255, 255, 255, 0.08) !important;
            color: #dbdee1 !important;
            font-size: 11px !important;
            line-height: 1 !important;
            cursor: pointer !important;
            vertical-align: middle !important;
        }
        .rruc-reset-pg:hover {
            background: rgba(242, 63, 67, 0.35) !important;
            border-color: rgba(242, 63, 67, 0.65) !important;
            color: #ffffff !important;
        }
        .rruc-cached-badge {
            display: inline-flex !important;
            align-items: center !important;
            margin-left: 6px !important;
            padding: 1px 6px !important;
            border-radius: 999px !important;
            font-size: 10px !important;
            font-weight: 700 !important;
            background: rgba(35, 165, 90, 0.2) !important;
            border: 1px solid rgba(35, 165, 90, 0.55) !important;
            color: #4ade80 !important;
            vertical-align: middle !important;
        }
        #${BAR_ID} .rruc-top-row {
            flex-wrap: nowrap !important;
            justify-content: space-between !important;
            gap: 5px !important;
        }
        #${BAR_ID} .rruc-top-left,
        #${BAR_ID} .rruc-top-right {
            display: flex !important;
            align-items: center !important;
            gap: 5px !important;
            min-width: 0 !important;
        }
        #${BAR_ID} .rruc-top-row .rruc-btn,
        #${BAR_ID} .rruc-top-row .rruc-select {
            padding: 0 8px !important;
        }
        #${BAR_ID} .rruc-menu-wrap {
            position: relative !important;
        }
        #${BAR_ID} .rruc-data-dot {
            width: 6px !important;
            height: 6px !important;
            border-radius: 50% !important;
            background: #4ade80 !important;
            display: inline-block !important;
            flex-shrink: 0 !important;
        }
        #${BAR_ID} .rruc-popover {
            position: absolute !important;
            left: 0 !important;
            top: calc(100% + 5px) !important;
            width: 248px !important;
            max-width: 82vw !important;
            padding: 9px !important;
            border-radius: 7px !important;
            background: #111214 !important;
            border: 1px solid rgba(255, 255, 255, 0.18) !important;
            box-shadow: 0 10px 26px rgba(0, 0, 0, 0.7) !important;
            z-index: 9999 !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 8px !important;
        }
        #${BAR_ID} .rruc-switch-row {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 8px !important;
            font-size: 11.5px !important;
            color: #dbdee1 !important;
            cursor: pointer !important;
            user-select: none !important;
        }
        #${BAR_ID} .rruc-switch {
            appearance: none !important;
            -webkit-appearance: none !important;
            position: relative !important;
            width: 34px !important;
            height: 18px !important;
            margin: 0 !important;
            border-radius: 999px !important;
            background: #4e5058 !important;
            border: 1px solid rgba(255, 255, 255, 0.16) !important;
            cursor: pointer !important;
            flex-shrink: 0 !important;
            transition: background 0.16s ease, border-color 0.16s ease !important;
        }
        #${BAR_ID} .rruc-switch::after {
            content: '' !important;
            position: absolute !important;
            top: 2px !important;
            left: 2px !important;
            width: 12px !important;
            height: 12px !important;
            border-radius: 50% !important;
            background: #ffffff !important;
            transition: transform 0.16s ease !important;
        }
        #${BAR_ID} .rruc-switch:checked {
            background: #23a55a !important;
            border-color: #23a55a !important;
        }
        #${BAR_ID} .rruc-switch:checked::after {
            transform: translateX(16px) !important;
        }
        #${BAR_ID} .rruc-switch:disabled {
            opacity: 0.45 !important;
            cursor: not-allowed !important;
        }
        #${BAR_ID} .rruc-popover-actions {
            display: flex !important;
            align-items: center !important;
            gap: 6px !important;
        }
        #${BAR_ID} .rruc-popover-actions .rruc-btn {
            flex: 1 !important;
        }
        #${BAR_ID} .rruc-inline-row {
            flex-wrap: nowrap !important;
            gap: 6px !important;
        }
        #${BAR_ID} .rruc-split-join {
            display: inline-flex !important;
            align-items: center !important;
            flex-shrink: 0 !important;
        }
        #${BAR_ID} .rruc-split-join .rruc-input {
            width: 42px !important;
            border-top-right-radius: 0 !important;
            border-bottom-right-radius: 0 !important;
            padding: 0 5px !important;
        }
        #${BAR_ID} .rruc-split-join .rruc-btn {
            border-top-left-radius: 0 !important;
            border-bottom-left-radius: 0 !important;
            border-left: 0 !important;
            padding: 0 7px !important;
            font-size: 11px !important;
        }
        #${BAR_ID} .rruc-stepper-row {
            flex-wrap: nowrap !important;
            justify-content: space-between !important;
            gap: 6px !important;
        }
        #${BAR_ID} .rruc-stepper-left {
            display: inline-flex !important;
            align-items: center !important;
            gap: 5px !important;
            min-width: 0 !important;
        }
        #${BAR_ID} .rruc-icon-btn {
            width: 26px !important;
            padding: 0 !important;
        }
        #${BAR_ID} .rruc-caret {
            flex-shrink: 0 !important;
            opacity: 0.9 !important;
            transition: transform 0.14s ease !important;
        }
        #${BAR_ID} .rruc-caret.is-open {
            transform: rotate(180deg) !important;
        }
        #${BAR_ID} .rruc-hidden,
        .rruc-hidden {
            display: none !important;
        }
    `);

    // =========================================================================
    // 4. DATE, BATCH & QUERY NORMALIZATION HELPERS
    // =========================================================================
    function escapeHtml(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function parseIsoDateUtc(iso) {
        const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return null;
        const y = Number(m[1]);
        const mo = Number(m[2]);
        const d = Number(m[3]);
        const ms = Date.UTC(y, mo - 1, d);
        const dt = new Date(ms);
        if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== mo || dt.getUTCDate() !== d) return null;
        return ms;
    }

    function formatIsoDateUtc(ms) {
        const dt = new Date(ms);
        const y = dt.getUTCFullYear();
        const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
        const d = String(dt.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function isInTargetGuild() {
        const path = window.location.pathname;
        return path === TARGET_GUILD_PATH || path.startsWith(`${TARGET_GUILD_PATH}/`);
    }

    function hasTargetChannelSearch() {
        const editor = getSearchEditor();
        if (!editor) return false;
        const norm = normalizeSearchQuery(getEditorRawText(editor));
        return TARGET_CHANNEL_FILTER_RE.test(norm);
    }

    function isToolbarEligible() {
        if (!isInTargetGuild()) return false;
        if (autoPaging) return true;
        return Boolean(getSearchSection()) && hasTargetChannelSearch();
    }

    function cleanKeywords(raw) {
        return String(raw || '')
            .replace(/[\u200B-\u200D\uFEFF]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function buildQueryString(keywords, afterDate, beforeDate) {
        // Strict required order: in:new-ugc keyword_here after:date_here before:date_here
        const parts = [`in:${TARGET_CHANNEL_NAME}`];
        const kw = cleanKeywords(keywords);
        if (kw) parts.push(kw);
        if (afterDate) parts.push(`after:${afterDate}`);
        if (beforeDate) parts.push(`before:${beforeDate}`);
        return parts.join(' ');
    }

    function normalizeSearchQuery(str) {
        return String(str || '')
            .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .replace(/\b(in|after|before|from|mentions|has|pinned|during|author_type):\s+/gi, '$1:')
            .replace(/\bin:#/gi, 'in:')
            .toLowerCase();
    }

    function countQueryOperators(query) {
        const norm = normalizeSearchQuery(query);
        const matches = norm.match(/(?:^|\s)(in|after|before|from|mentions|has|pinned|during|author_type):/g);
        return matches ? matches.length : 0;
    }

    function makeBatchObject(index, keywords, startMs, endMs, isSubSplit = false) {
        const startLabel = formatIsoDateUtc(startMs);
        const endLabel = formatIsoDateUtc(endMs);
        const afterDate = formatIsoDateUtc(startMs - DAY_MS);
        const beforeDate = formatIsoDateUtc(endMs + DAY_MS);
        const query = buildQueryString(keywords, afterDate, beforeDate);
        const spanDays = Math.max(1, Math.round((endMs - startMs) / DAY_MS) + 1);
        return {
            index,
            channel: TARGET_CHANNEL_NAME,
            keywords,
            startMs,
            endMs,
            spanDays,
            isSubSplit,
            startLabel,
            endLabel,
            afterDate,
            beforeDate,
            query,
            normalizedQuery: normalizeSearchQuery(query),
            expectedFilterCount: countQueryOperators(query),
        };
    }

    function subdivideBatch(batch) {
        if (!batch || batch.spanDays <= 1) return null;
        const newerDays = Math.floor(batch.spanDays / 2);
        const newerStartMs = batch.endMs - (newerDays - 1) * DAY_MS;
        const olderEndMs = newerStartMs - DAY_MS;
        return [
            makeBatchObject(batch.index, batch.keywords, newerStartMs, batch.endMs, true),
            makeBatchObject(batch.index, batch.keywords, batch.startMs, olderEndMs, true),
        ];
    }

    function buildBatches() {
        const startMs = parseIsoDateUtc(session.startDate);
        const endMs = parseIsoDateUtc(session.endDate);
        if (startMs === null || endMs === null || startMs > endMs) return [];

        const step = Math.max(1, Math.min(30, Math.floor(Number(session.stepDays) || 3)));
        const kw = cleanKeywords(session.keywords);
        const batches = [];

        let curEnd = endMs;
        while (curEnd >= startMs) {
            const curStart = Math.max(startMs, curEnd - (step - 1) * DAY_MS);
            batches.push(makeBatchObject(batches.length, kw, curStart, curEnd, false));
            curEnd = curStart - DAY_MS;
        }
        return batches;
    }

    function getPlannedRunInfo() {
        const batches = buildBatches();
        if (!batches.length) {
            return { batches, clampedIndex: 0, remaining: 0, planned: 0, endBatch: null };
        }
        const clampedIndex = Math.max(0, Math.min(batches.length - 1, Math.floor(Number(session.batchIndex) || 0)));
        const remaining = batches.length - clampedIndex;
        const req = Math.floor(Number(session.splitCount) || 0);
        const planned = req <= 0 ? remaining : Math.min(req, remaining);
        const endBatch = batches[Math.min(batches.length - 1, clampedIndex + Math.max(1, planned) - 1)];
        return { batches, clampedIndex, remaining, planned, endBatch };
    }

    function randInt(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    async function copyText(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            try {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                const ok = document.execCommand('copy');
                ta.remove();
                return ok;
            } catch {
                return false;
            }
        }
    }

    // =========================================================================
    // 5. DISCORD DOM HELPERS & EMBED PARSER
    // =========================================================================
    function getSearchSection() {
        return (
            document.querySelector('section[aria-label*="Search Results" i]') ||
            document.querySelector('[class*="searchResultsWrap_"]') ||
            null
        );
    }

    function getSearchBarContainer() {
        return (
            document.querySelector('[class*="searchBar_"]') ||
            document.querySelector('[class*="search_"] [role="combobox"]')?.closest('[class*="search_"]') ||
            null
        );
    }

    function getSearchEditor() {
        const bar = getSearchBarContainer();
        if (bar) {
            const ed = bar.querySelector('[role="combobox"], [data-slate-editor="true"], [contenteditable="true"]');
            if (ed) return ed;
        }
        return document.querySelector('[class*="searchBar_"] [role="combobox"], [class*="searchBar_"] [contenteditable="true"]');
    }

    function getEditorRawText(editor) {
        if (!editor) return '';
        const slateStrings = editor.querySelectorAll('[data-slate-string="true"]');
        if (slateStrings.length > 0) {
            return Array.from(slateStrings)
                .map((s) => s.textContent || '')
                .join('')
                .replace(/[\u200B-\u200D\uFEFF]/g, '')
                .trim();
        }
        if (editor.querySelector('[data-slate-zero-width]')) return '';
        const clone = editor.cloneNode(true);
        clone.querySelectorAll('[data-slate-placeholder="true"]').forEach((el) => el.remove());
        return String(clone.textContent || '')
            .replace(/[\u200B-\u200D\uFEFF]/g, '')
            .trim();
    }

    function getSearchClearButton(bar) {
        if (!bar) return null;
        const clearSvg = bar.querySelector(
            'svg[aria-label="Clear"][aria-hidden="false"], svg[class*="clear_"][class*="visible_"]'
        );
        if (clearSvg) {
            return clearSvg.closest('[role="button"], button');
        }
        return bar.querySelector('button[aria-label*="Clear" i], div[role="button"][aria-label*="Clear" i]');
    }

    function getHeaderFilterCount(section) {
        if (!section) return null;
        const buttons = section.querySelectorAll('button, [role="button"]');
        for (const btn of buttons) {
            const m = (btn.textContent || '').trim().match(/^Filters\s*\((\d+)\)$/i);
            if (m) return parseInt(m[1], 10);
        }
        return null;
    }

    function getTotalSearchResultsCount(section) {
        if (!section) return null;
        const totalEl = section.querySelector('[class*="totalResults_"]');
        const header = totalEl || section.querySelector('[class*="searchHeader_"], header') || section;
        const txt = (header.textContent || '').replace(/,/g, '');
        if (/\bNo Results\b/i.test(txt)) return 0;
        const m = txt.match(/(\d+)\s+Results?/i);
        return m ? parseInt(m[1], 10) : null;
    }

    function isSearchError(section) {
        if (!section) return false;
        if (section.querySelector('[class*="errorImage_"], [class*="errorMessage_"]')) return true;
        const txt = section.textContent || '';
        return /dropped the magnifying glass|try searching again/i.test(txt);
    }

    function isSearchEmpty(section) {
        if (!section) return false;
        if (isSearchError(section)) return false;
        if (section.querySelector('[class*="emptyResultsWrap_"]')) return true;
        const total = getTotalSearchResultsCount(section);
        if (total === 0) return true;
        const txt = section.textContent || '';
        return /We searched far and wide/i.test(txt) && /no results were found/i.test(txt);
    }

    function hasCaptchaOrVerification() {
        if (document.querySelector('iframe[src*="hcaptcha" i], iframe[src*="captcha" i], iframe[title*="captcha" i]')) {
            return true;
        }
        const modal = document.querySelector('[role="dialog"]');
        if (modal && /(are you human|verify you are human|captcha|something's going on here)/i.test(modal.textContent || '')) {
            return true;
        }
        return false;
    }

    function getCurrentSearchPageNum(section) {
        if (!section) return null;
        const active =
            section.querySelector('nav [role="button"][aria-current="page"]') ||
            section.querySelector('nav [class*="activeButton_"]');
        if (!active) return null;
        const label = active.getAttribute('aria-label') || active.textContent || '';
        const m = label.replace(/,/g, '').match(/(\d+)/);
        return m ? parseInt(m[1], 10) : null;
    }

    function getMaxVisiblePageNum(section) {
        if (!section) return null;
        let maxPage = null;
        section.querySelectorAll('nav [role="button"][aria-label^="Page "]').forEach((btn) => {
            const m = (btn.getAttribute('aria-label') || '').replace(/,/g, '').match(/Page\s+(\d+)/i);
            if (m) {
                const n = parseInt(m[1], 10);
                if (Number.isFinite(n) && (maxPage === null || n > maxPage)) maxPage = n;
            }
        });
        return maxPage;
    }

    function getTotalPagesEstimate(section) {
        if (!section) return null;
        const maxVis = getMaxVisiblePageNum(section);
        if (maxVis && maxVis >= 1) return maxVis;
        const totalRes = getTotalSearchResultsCount(section);
        if (totalRes === 0) return 0;
        if (totalRes && totalRes > 0) return Math.min(400, Math.ceil(totalRes / 25));
        const curPg = getCurrentSearchPageNum(section);
        return curPg || null;
    }

    function isSearchAtCap(section) {
        if (!section) return false;
        const totalRes = getTotalSearchResultsCount(section);
        if (totalRes !== null) return totalRes >= DISCORD_MAX_RESULTS;
        const totalPgs = getTotalPagesEstimate(section);
        return Boolean(totalPgs && totalPgs >= 400);
    }

    function getSearchResultItems(section) {
        if (!section) return [];
        const items = section.querySelectorAll('li[class*="searchResult_"], [class*="searchResultGroup_"] li');
        return Array.from(items);
    }

    function getPageSignature(section) {
        if (!section) return '';
        const page = getCurrentSearchPageNum(section) || 0;
        const total = getTotalSearchResultsCount(section);
        const items = getSearchResultItems(section);
        const firstLink = items[0]?.querySelector('a[href*="roblox.com/"]')?.href || items[0]?.id || '';
        const lastLink = items[items.length - 1]?.querySelector('a[href*="roblox.com/"]')?.href || items[items.length - 1]?.id || '';
        const stateTag = isSearchError(section) ? 'ERR' : (isSearchEmpty(section) ? 'EMPTY' : '');
        return `${page}|${total}|${items.length}|${firstLink}|${lastLink}|${stateTag}`;
    }

    function parsePriceValue(raw) {
        const s = String(raw || '').trim();
        if (!s) return { price: null, priceRaw: '' };
        if (/^free$/i.test(s)) return { price: 0, priceRaw: 'Free' };
        if (/(off[\s-]?sale|not for sale|n\/a|unavailable)/i.test(s)) return { price: null, priceRaw: s };
        const m = s.replace(/,/g, '').match(/(\d+)/);
        return { price: m ? parseInt(m[1], 10) : null, priceRaw: s };
    }

    function parseSearchResultItem(li) {
        const embed = li.querySelector('article[class*="embed_"], [class*="embedFull_"], [class*="embedWrapper_"]');
        if (!embed) return null;

        const links = Array.from(embed.querySelectorAll('a[href]'));
        let itemLink = null;
        let itemType = 'Asset';
        let id = '';

        for (const a of links) {
            const href = a.href || '';
            let m = href.match(/roblox\.com\/(?:[a-z]{2}\/)?catalog\/(\d+)/i);
            if (m) {
                itemLink = a;
                itemType = 'Asset';
                id = m[1];
                break;
            }
            m = href.match(/roblox\.com\/(?:[a-z]{2}\/)?bundles\/(\d+)/i);
            if (m) {
                itemLink = a;
                itemType = 'Bundle';
                id = m[1];
                break;
            }
        }
        if (!id) return null;

        const titleEl = embed.querySelector('[class*="embedTitle_"] a, [class*="embedTitle_"]') || itemLink;
        const name = (titleEl?.textContent || '').trim() || `Item ${id}`;

        let rawType = '';
        let price = null;
        let priceRaw = '';
        let creatorName = '';
        let creatorType = 'Unknown';
        let creatorId = null;
        let creatorUrl = '';

        const fields = embed.querySelectorAll('[class*="embedField_"]');
        for (const field of fields) {
            const fName = (field.querySelector('[class*="embedFieldName_"]')?.textContent || '').trim().toLowerCase();
            const fValEl = field.querySelector('[class*="embedFieldValue_"]');
            const fVal = (fValEl?.textContent || '').trim();
            if (!fName || !fVal) continue;

            if (fName.includes('price') || fName.includes('cost')) {
                const parsed = parsePriceValue(fVal);
                price = parsed.price;
                priceRaw = parsed.priceRaw;
            } else if (fName.includes('type') || fName.includes('category') || fName.includes('slot')) {
                rawType = fVal;
            } else if (fName.includes('creator') || fName.includes('owner') || fName.includes('group')) {
                creatorName = fVal;
                const cLink = fValEl?.querySelector('a[href]');
                if (cLink) {
                    creatorUrl = cLink.href;
                    const um = creatorUrl.match(/roblox\.com\/users\/(\d+)/i)
                        || creatorUrl.match(/rolimons\.com\/ugc-creator-store\/(\d+)/i);
                    const gm = creatorUrl.match(/roblox\.com\/(?:groups|communities)\/(\d+)/i)
                        || creatorUrl.match(/rolimons\.com\/ugc-group-store\/(\d+)/i);
                    if (um) {
                        creatorType = 'User';
                        creatorId = um[1];
                    } else if (gm) {
                        creatorType = 'Group';
                        creatorId = gm[1];
                    }
                }
            }
        }

        if (!creatorName) {
            for (const a of links) {
                const href = a.href || '';
                const um = href.match(/roblox\.com\/users\/(\d+)/i)
                    || href.match(/rolimons\.com\/ugc-creator-store\/(\d+)/i);
                const gm = href.match(/roblox\.com\/(?:groups|communities)\/(\d+)/i)
                    || href.match(/rolimons\.com\/ugc-group-store\/(\d+)/i);
                if (um) {
                    creatorName = (a.textContent || '').trim();
                    creatorType = 'User';
                    creatorId = um[1];
                    creatorUrl = href;
                    break;
                }
                if (gm) {
                    creatorName = (a.textContent || '').trim();
                    creatorType = 'Group';
                    creatorId = gm[1];
                    creatorUrl = href;
                    break;
                }
            }
        }

        // Primary: store the bot's exact type line from embedDescription_ (e.g. "New UGC Front Accessory")
        if (!rawType) {
            const descEl = embed.querySelector('[class*="embedDescription_"]');
            if (descEl) {
                const clone = descEl.cloneNode(true);
                clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
                clone.querySelectorAll('p, div').forEach((el) => {
                    el.prepend('\n');
                    el.append('\n');
                });
                clone.querySelectorAll('a, img, svg, [class*="emoji"]').forEach((el) => el.remove());
                const firstLine = (clone.textContent || '')
                    .split(/\r?\n/)
                    .map((l) => l.replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim())
                    .find((l) => /[a-z]/i.test(l)) || '';
                if (firstLine && firstLine.length <= 64) rawType = firstLine;
            }
        }

        // Local DOM fallback if an embed description ever lacks the type line (reads existing thumbnail href)
        if (!rawType) {
            const thumbHref = embed.querySelector('a[href*="tr.rbxcdn.com/"]')?.href || '';
            const tm = thumbHref.match(/tr\.rbxcdn\.com\/[^/]+\/\d+\/\d+\/([A-Za-z]+)\//i);
            if (tm) {
                rawType = tm[1].replace(/([a-z])([A-Z])/g, '$1 $2').trim();
            }
        }

        const timeEl = li.querySelector('time[datetime]');
        const publishedAt = timeEl?.getAttribute('datetime') || '';

        const key = `${itemType}_${id}`;
        return {
            key,
            id,
            itemType,
            name,
            rawType,
            price,
            priceRaw,
            creatorName,
            creatorType,
            creatorId,
            creatorUrl,
            publishedAt,
            url: `https://www.roblox.com/${itemType === 'Bundle' ? 'bundles' : 'catalog'}/${id}`,
        };
    }

    function markResultCachedBadge(li, saved) {
        const titleEl = li.querySelector('[class*="embedTitle_"]');
        if (!titleEl) return;
        let badge = titleEl.querySelector('.rruc-cached-badge');
        if (saved) {
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'rruc-cached-badge';
                badge.textContent = 'Cached';
                titleEl.appendChild(badge);
            }
        } else if (badge) {
            badge.remove();
        }
    }

    function scanVisibleResults() {
        if (!isToolbarEligible()) return { matched: 0, added: 0, page: null };
        const section = getSearchSection();
        if (!section) return { matched: 0, added: 0, page: null };

        const items = getSearchResultItems(section);
        const pageNum = getCurrentSearchPageNum(section);
        const totalPages = getTotalPagesEstimate(section);
        const totalSearchResults = getTotalSearchResultsCount(section);

        const isRecording = cachingActive && !autoPaused;
        let matched = 0;
        let added = 0;

        for (const li of items) {
            const parsed = parseSearchResultItem(li);
            if (!parsed) continue;
            matched++;

            const alreadySaved = Object.prototype.hasOwnProperty.call(cacheMap, parsed.key);
            if (isRecording) {
                if (!alreadySaved) {
                    cacheMap[parsed.key] = parsed;
                    added++;
                } else {
                    const prev = cacheMap[parsed.key];
                    if (!prev.rawType && parsed.rawType) prev.rawType = parsed.rawType;
                    if (!prev.publishedAt && parsed.publishedAt) prev.publishedAt = parsed.publishedAt;
                    if (!prev.creatorId && parsed.creatorId) {
                        prev.creatorId = parsed.creatorId;
                        prev.creatorType = parsed.creatorType;
                        prev.creatorUrl = parsed.creatorUrl;
                    }
                }
                markResultCachedBadge(li, true);
            } else {
                markResultCachedBadge(li, alreadySaved);
            }
        }

        if (added > 0) {
            scheduleCacheSave();
        }

        if (isRecording && pageNum && session.lastPage !== pageNum) {
            session.lastPage = pageNum;
            syncActivePresetProgress();
        }

        lastPageStats = {
            page: pageNum,
            totalPages,
            total: matched,
            added,
            totalSearchResults,
        };

        if (autoPaging && !runProgress.restingBetweenSplits) {
            if (pageNum) runProgress.pageCur = pageNum;
            if (totalPages) runProgress.pageTotal = totalPages;
        }

        updateToolbarUI();
        return { matched, added, page: pageNum };
    }

    // =========================================================================
    // 6. FILTER VERIFICATION, SEARCH SUBMISSION, JUMP-TO-PAGE & ORCHESTRATOR
    // =========================================================================
    function sleep(ms) {
        return new Promise((r) => setTimeout(r, ms));
    }

    async function sleepToken(ms, token) {
        const end = Date.now() + ms;
        while (Date.now() < end) {
            if (token !== autoRunToken) return false;
            if (hasCaptchaOrVerification()) return false;
            await sleep(Math.min(200, end - Date.now()));
        }
        return token === autoRunToken;
    }

    async function waitWhilePausedOrHidden(token) {
        let notified = false;
        while (token === autoRunToken && (autoPaused || document.hidden)) {
            if (!notified && document.hidden && !autoPaused) {
                setAutoStatus('Paused (tab hidden) — return to resume', 'warn');
                notified = true;
            }
            await sleep(300);
        }
        return token === autoRunToken;
    }

    async function sleepWithCountdown(ms, label, tone, token) {
        const end = Date.now() + ms;
        while (Date.now() < end) {
            if (token !== autoRunToken) return false;
            if (!(await waitWhilePausedOrHidden(token))) return false;
            if (hasCaptchaOrVerification()) return false;
            const rem = Math.max(1, Math.ceil((end - Date.now()) / 1000));
            setAutoStatus(`${label} (${rem}s)`, tone);
            await sleep(Math.min(500, end - Date.now()));
        }
        return token === autoRunToken;
    }

    function setNativeInputValue(input, value) {
        const proto = Object.getPrototypeOf(input);
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
            || Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (setter) setter.call(input, value);
        else input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function dispatchKey(el, key, code, keyCode, mods = {}) {
        const init = {
            key,
            code,
            keyCode,
            which: keyCode,
            bubbles: true,
            cancelable: true,
            ctrlKey: Boolean(mods.ctrlKey),
            metaKey: Boolean(mods.metaKey),
        };
        el.dispatchEvent(new KeyboardEvent('keydown', init));
        if (key === 'Enter') el.dispatchEvent(new KeyboardEvent('keypress', init));
        el.dispatchEvent(new KeyboardEvent('keyup', init));
    }

    function dispatchEnterKey(el) {
        dispatchKey(el, 'Enter', 'Enter', 13);
    }

    function verifyActiveSearchFilter(expectedBatch) {
        const section = getSearchSection();
        const headerFilters = getHeaderFilterCount(section);
        if (headerFilters !== null && headerFilters > expectedBatch.expectedFilterCount) {
            return {
                ok: false,
                reason: `stacked_filters (Filters (${headerFilters}) > expected ${expectedBatch.expectedFilterCount})`,
            };
        }

        const editor = getSearchEditor();
        if (editor) {
            const actualNorm = normalizeSearchQuery(getEditorRawText(editor));
            if (!actualNorm) {
                return { ok: false, reason: 'empty_search_box' };
            }
            if (actualNorm !== expectedBatch.normalizedQuery) {
                return {
                    ok: false,
                    reason: `filter_mismatch ("${actualNorm}" ≠ "${expectedBatch.normalizedQuery}")`,
                };
            }
        }

        return { ok: true };
    }

    async function clearSearchBoxThoroughly(token) {
        const isEmpty = () => {
            const ed = getSearchEditor();
            if (!ed) return false;
            const hasPills = ed.querySelectorAll('[class*="searchFilter_"], [class*="searchAnswer_"]').length > 0;
            return !hasPills && getEditorRawText(ed).length === 0;
        };

        if (isEmpty()) return true;

        // 1. Click the <div role="button"> wrapping Discord's visible Clear SVG
        const clearBtn = getSearchClearButton(getSearchBarContainer());
        if (clearBtn && typeof clearBtn.click === 'function') {
            clearBtn.click();
            if (!(await sleepToken(220, token))) return false;
            if (isEmpty()) return true;
        }

        // 2. Focus Slate editor and wipe any remaining tokens/text
        const editor = getSearchEditor();
        if (!editor) return false;
        editor.click();
        editor.focus();
        if (!(await sleepToken(80, token))) return false;
        if (isEmpty()) return true;

        // Select-All + Delete
        try {
            const sel = window.getSelection();
            const range = document.createRange();
            range.selectNodeContents(editor);
            sel.removeAllRanges();
            sel.addRange(range);
            dispatchKey(editor, 'a', 'KeyA', 65, { ctrlKey: true });
            dispatchKey(editor, 'Backspace', 'Backspace', 8);
            document.execCommand('delete', false);
        } catch {}

        if (!(await sleepToken(120, token))) return false;
        if (isEmpty()) return true;

        // Step-by-step Backspace loop to strip stubborn Slate filter pills
        for (let i = 0; i < 40 && !isEmpty(); i++) {
            if (token !== autoRunToken) return false;
            const ed = getSearchEditor();
            if (!ed) return false;
            ed.focus();
            try {
                const sel = window.getSelection();
                const range = document.createRange();
                range.selectNodeContents(ed);
                range.collapse(false);
                sel.removeAllRanges();
                sel.addRange(range);
            } catch {}
            dispatchKey(ed, 'Backspace', 'Backspace', 8);
            try {
                ed.dispatchEvent(new InputEvent('beforeinput', {
                    inputType: 'deleteContentBackward',
                    bubbles: true,
                    cancelable: true,
                }));
            } catch {}
            try { document.execCommand('delete', false); } catch {}
            await sleep(30);
        }

        // Final retry on Discord's Clear button wrapper
        if (!isEmpty()) {
            const retryBtn = getSearchClearButton(getSearchBarContainer());
            if (retryBtn && typeof retryBtn.click === 'function') {
                retryBtn.click();
                if (!(await sleepToken(220, token))) return false;
            }
        }

        return isEmpty();
    }

    async function insertQueryIntoSearchBox(query, token) {
        const focusSlateEnd = (ed) => {
            if (!ed) return;
            ed.click();
            ed.focus();
            try {
                const sel = window.getSelection();
                const range = document.createRange();
                range.selectNodeContents(ed);
                range.collapse(false);
                sel.removeAllRanges();
                sel.addRange(range);
            } catch {}
        };

        const editor = getSearchEditor();
        if (!editor) return false;

        focusSlateEnd(editor);
        if (!(await sleepToken(100, token))) return false;

        const targetNorm = normalizeSearchQuery(query);

        // Method 1: execCommand insertText (cleanest with Discord Slate)
        try {
            document.execCommand('insertText', false, query);
        } catch {}

        if (!(await sleepToken(240, token))) return false;
        if (normalizeSearchQuery(getEditorRawText(getSearchEditor())) === targetNorm) return true;

        // Method 2: Synthetic ClipboardEvent paste fallback
        await clearSearchBoxThoroughly(token);
        const ed2 = getSearchEditor();
        if (!ed2) return false;
        focusSlateEnd(ed2);
        if (!(await sleepToken(80, token))) return false;
        try {
            const dt = new DataTransfer();
            dt.setData('text/plain', query);
            ed2.dispatchEvent(new ClipboardEvent('paste', {
                clipboardData: dt,
                bubbles: true,
                cancelable: true,
            }));
        } catch {}

        if (!(await sleepToken(280, token))) return false;
        return normalizeSearchQuery(getEditorRawText(getSearchEditor())) === targetNorm;
    }

    async function waitForPageReady(prevSig, timeoutMs, token, allowSameSig = false) {
        const start = Date.now();
        let sawChange = allowSameSig;
        let stableCount = 0;
        let lastSig = '';

        while (Date.now() - start < timeoutMs) {
            if (token !== autoRunToken) return { ok: false, reason: 'stopped' };
            if (!isInTargetGuild()) return { ok: false, reason: 'left_server' };
            if (hasCaptchaOrVerification()) return { ok: false, reason: 'captcha' };
            if (!(await waitWhilePausedOrHidden(token))) return { ok: false, reason: 'stopped' };

            const section = getSearchSection();
            if (section) {
                const loading = Boolean(
                    section.querySelector('[class*="spinner_"], [class*="searching_"], [role="progressbar"]')
                );
                if (loading) sawChange = true;
                const sig = getPageSignature(section);
                if (sig && sig !== prevSig) sawChange = true;

                if (!loading && sawChange) {
                    if (isSearchError(section)) {
                        return { ok: false, reason: 'discord_search_error' };
                    }
                    if (isSearchEmpty(section)) {
                        return { ok: true, empty: true };
                    }
                    if (getSearchResultItems(section).length > 0) {
                        if (sig === lastSig) stableCount++;
                        else {
                            lastSig = sig;
                            stableCount = 0;
                        }
                        if (stableCount >= 2) return { ok: true, empty: false };
                    }
                }
            }
            await sleep(220);
        }

        const section = getSearchSection();
        if (section && isSearchError(section)) return { ok: false, reason: 'discord_search_error' };
        if (section && isSearchEmpty(section)) return { ok: true, empty: true };
        return { ok: false, reason: 'timeout' };
    }

    async function clearAndSubmitSearch(batch, token) {
        const editor = getSearchEditor();
        if (!editor) return { ok: false, reason: 'no_search_bar' };

        const curSection = getSearchSection();
        const prevSig = getPageSignature(curSection);

        for (let attempt = 1; attempt <= 2; attempt++) {
            setAutoStatus(attempt > 1 ? `Setting filter (retry ${attempt})…` : 'Setting filter…', 'normal');
            const cleared = await clearSearchBoxThoroughly(token);
            if (token !== autoRunToken) return { ok: false, reason: 'stopped' };
            if (!cleared) continue;

            const inserted = await insertQueryIntoSearchBox(batch.query, token);
            if (token !== autoRunToken) return { ok: false, reason: 'stopped' };
            if (!inserted) continue;

            const preCheck = normalizeSearchQuery(getEditorRawText(getSearchEditor()));
            if (preCheck !== batch.normalizedQuery) continue;

            if (!(await sleepToken(randInt(180, 320), token))) return { ok: false, reason: 'stopped' };
            const edSubmit = getSearchEditor();
            if (!edSubmit) return { ok: false, reason: 'no_search_bar' };
            const controlsId = edSubmit.getAttribute('aria-controls');
            dispatchEnterKey(edSubmit);

            // If Discord's autocomplete listbox stayed open, click its "Search for ..." option
            if (!(await sleepToken(320, token))) return { ok: false, reason: 'stopped' };
            const liveEd = getSearchEditor();
            if (controlsId && liveEd?.getAttribute('aria-expanded') === 'true') {
                const firstOpt = document.getElementById(controlsId)?.querySelector('[role="option"]');
                if (firstOpt && /^\s*Search for\b/i.test(firstOpt.textContent || '')) {
                    firstOpt.click();
                }
            }

            setAutoStatus('Loading search results…', 'normal');
            const ready = await waitForPageReady(prevSig, 18000, token, false);
            if (!ready.ok) return ready;

            ensureToolbarMounted();

            const verified = verifyActiveSearchFilter(batch);
            if (!verified.ok) {
                if (attempt < 2) {
                    setAutoStatus('Filter drift detected — retrying…', 'warn');
                    if (!(await sleepToken(900, token))) return { ok: false, reason: 'stopped' };
                    continue;
                }
                return { ok: false, reason: verified.reason };
            }

            const sec = getSearchSection();
            if (sec && !ready.empty) {
                runProgress.pageCur = getCurrentSearchPageNum(sec) || 1;
                runProgress.pageTotal = getTotalPagesEstimate(sec) || 0;
                updateToolbarUI();
            }

            return { ok: true, empty: Boolean(ready.empty) };
        }

        return { ok: false, reason: 'input_failed' };
    }

    async function jumpToSearchPage(targetPage, token) {
        const curSection = getSearchSection();
        if (!curSection) return { ok: false, reason: 'closed' };

        const curPage = getCurrentSearchPageNum(curSection) || 1;
        const maxVisible = getMaxVisiblePageNum(curSection);
        let target = Math.max(1, Math.floor(Number(targetPage) || 1));
        if (maxVisible && target > maxVisible) target = maxVisible;
        if (curPage === target) return { ok: true, page: curPage };

        setAutoStatus(`Jumping to Page ${target}…`, 'normal');
        const prevSig = getPageSignature(curSection);

        const directBtn = curSection.querySelector(`nav [role="button"][aria-label="Page ${target}"]`);
        if (directBtn) {
            directBtn.click();
            const ready = await waitForPageReady(prevSig, 15000, token, false);
            return ready.ok ? { ok: true, page: getCurrentSearchPageNum(getSearchSection()) || target } : ready;
        }

        const findJumpInput = () =>
            getSearchSection()?.querySelector('nav [class*="jumpToPageInlineInput_"] input, nav input[role="spinbutton"]') || null;

        let input = findJumpInput();
        if (!input) {
            const gapEl = curSection.querySelector('nav [class*="gap_"]');
            const gapBtn = gapEl?.closest('[role="button"]') || gapEl;
            if (!gapBtn) return { ok: false, reason: 'no_jump_button' };

            gapBtn.click();
            for (let i = 0; i < 20 && !input; i++) {
                if (!(await sleepToken(80, token))) return { ok: false, reason: 'stopped' };
                input = findJumpInput();
            }
        }

        if (!input) return { ok: false, reason: 'no_jump_input' };

        const ariaMax = parseInt(input.getAttribute('aria-valuemax') || input.max || '', 10);
        if (Number.isFinite(ariaMax) && ariaMax >= 1 && target > ariaMax) {
            target = ariaMax;
        }

        input.focus();
        setNativeInputValue(input, String(target));
        if (input.value !== String(target)) {
            try { document.execCommand('insertText', false, String(target)); } catch {}
        }
        input.dispatchEvent(new Event('change', { bubbles: true }));

        if (!(await sleepToken(randInt(240, 400), token))) return { ok: false, reason: 'stopped' };

        dispatchEnterKey(input);
        const ready = await waitForPageReady(prevSig, 15000, token, false);
        if (!ready.ok) return ready;

        const landed = getCurrentSearchPageNum(getSearchSection()) || target;
        runProgress.pageCur = landed;
        runProgress.pageTotal = getTotalPagesEstimate(getSearchSection()) || runProgress.pageTotal;
        updateToolbarUI();
        return { ok: true, page: landed };
    }

    async function runCurrentSearchPages(batch, token) {
        let pagesDone = 0;
        let filterRecoveries = 0;
        let errorRecoveries = 0;

        const recoverFromSearchError = async (targetPg) => {
            cachingActive = false;
            flushCacheNow();
            const safeTarget = Math.max(1, Math.floor(Number(targetPg) || 1));
            session.lastPage = safeTarget;
            syncActivePresetProgress();

            while (errorRecoveries < 2) {
                errorRecoveries++;
                const waitMs = errorRecoveries === 1 ? randInt(45000, 60000) : randInt(90000, 120000);
                const ok = await sleepWithCountdown(
                    waitMs,
                    `Discord search error — cooling down (retry ${errorRecoveries}/2)`,
                    'warn',
                    token,
                );
                if (!ok) return { ok: false, reason: 'stopped' };

                const sub = await clearAndSubmitSearch(batch, token);
                if (!sub.ok) {
                    if (sub.reason === 'discord_search_error' || sub.reason === 'timeout') continue;
                    return sub;
                }
                if (sub.empty) continue;

                if (safeTarget > 1) {
                    const jmp = await jumpToSearchPage(safeTarget, token);
                    if (!jmp.ok) {
                        if (jmp.reason === 'discord_search_error' || jmp.reason === 'timeout') continue;
                        return jmp;
                    }
                }
                return { ok: true };
            }

            return { ok: false, reason: 'discord_search_error' };
        };

        while (token === autoRunToken) {
            if (!(await waitWhilePausedOrHidden(token))) return { ok: false, reason: 'stopped' };
            if (!isInTargetGuild()) return { ok: false, reason: 'left_server' };
            if (hasCaptchaOrVerification()) return { ok: false, reason: 'captcha' };

            const liveSection = getSearchSection();
            if (!liveSection) return { ok: false, reason: 'closed' };

            if (isSearchError(liveSection)) {
                const rec = await recoverFromSearchError(session.lastPage || 1);
                if (!rec.ok) return rec;
                continue;
            }

            // Verify filter integrity BEFORE caching this page
            const check = verifyActiveSearchFilter(batch);
            if (!check.ok) {
                cachingActive = false;
                if (filterRecoveries < 2) {
                    filterRecoveries++;
                    const resumePg = session.lastPage || getCurrentSearchPageNum(getSearchSection()) || 1;
                    setAutoStatus('Filter changed — recovering split…', 'warn');
                    const sub = await clearAndSubmitSearch(batch, token);
                    if (!sub.ok) return sub;
                    if (sub.empty) return { ok: true, hitCap: false };
                    if (resumePg > 1) {
                        const jmp = await jumpToSearchPage(resumePg, token);
                        if (!jmp.ok) return jmp;
                    }
                    cachingActive = true;
                    continue;
                }
                return { ok: false, reason: check.reason };
            }

            // Cache current page
            cachingActive = true;
            const scanRes = scanVisibleResults();
            pagesDone++;
            if (scanRes.matched > 0) errorRecoveries = 0;

            const section = getSearchSection();
            if (!section) return { ok: false, reason: 'closed' };

            if (isSearchError(section) || getSearchResultItems(section).length === 0) {
                const rec = await recoverFromSearchError(session.lastPage || 1);
                if (!rec.ok) return rec;
                continue;
            }

            const totalRes = getTotalSearchResultsCount(section);
            const hitCap = Boolean(totalRes && totalRes > DISCORD_MAX_RESULTS);

            const nextBtn = section.querySelector('nav button[rel="next"]');
            if (!nextBtn || nextBtn.disabled || nextBtn.getAttribute('aria-disabled') === 'true') {
                const curPg = getCurrentSearchPageNum(section) || session.lastPage || 1;
                if (!nextBtn && runProgress.pageTotal > 1 && curPg < runProgress.pageTotal) {
                    const rec = await recoverFromSearchError(curPg);
                    if (!rec.ok) return rec;
                    continue;
                }
                flushCacheNow();
                return { ok: true, hitCap };
            }

            const profile = PACE_PROFILES[settings.pace] || PACE_PROFILES.cautious;
            if (pagesDone > 0 && pagesDone % profile.restEvery === 0) {
                const restMs = randInt(profile.restMin, profile.restMax);
                const ok = await sleepWithCountdown(restMs, 'Taking rest break', 'normal', token);
                if (!ok) return { ok: false, reason: 'stopped' };
            } else {
                const delayMs = randInt(profile.pageMin, profile.pageMax);
                const ok = await sleepWithCountdown(delayMs, 'Next page', 'normal', token);
                if (!ok) return { ok: false, reason: 'stopped' };
            }

            if (!(await waitWhilePausedOrHidden(token))) return { ok: false, reason: 'stopped' };

            const preNextCheck = verifyActiveSearchFilter(batch);
            if (!preNextCheck.ok) {
                cachingActive = false;
                continue;
            }

            const secBeforeNext = getSearchSection();
            if (!secBeforeNext) return { ok: false, reason: 'closed' };
            if (isSearchError(secBeforeNext)) {
                const rec = await recoverFromSearchError(session.lastPage || 1);
                if (!rec.ok) return rec;
                continue;
            }

            const targetNextPg = (getCurrentSearchPageNum(secBeforeNext) || session.lastPage || 1) + 1;
            const prevSig = getPageSignature(secBeforeNext);
            const liveNext = secBeforeNext.querySelector('nav button[rel="next"]');
            if (!liveNext || liveNext.disabled) {
                flushCacheNow();
                return { ok: true, hitCap };
            }
            liveNext.click();

            setAutoStatus('Loading next page…', 'normal');
            let ready = await waitForPageReady(prevSig, 16000, token, false);
            if (!ready.ok && ready.reason === 'timeout') {
                const ok = await sleepWithCountdown(25000, 'Page stalled — retrying', 'warn', token);
                if (!ok) return { ok: false, reason: 'stopped' };
                const retryNext = getSearchSection()?.querySelector('nav button[rel="next"]');
                if (retryNext && !retryNext.disabled) {
                    retryNext.click();
                    ready = await waitForPageReady(prevSig, 16000, token, false);
                }
            }

            if ((ready.ok && ready.empty) || (!ready.ok && (ready.reason === 'discord_search_error' || ready.reason === 'timeout'))) {
                const rec = await recoverFromSearchError(targetNextPg);
                if (!rec.ok) return rec;
                continue;
            }
            if (!ready.ok) return ready;
        }

        return { ok: false, reason: 'stopped' };
    }

    function stopAutoPaging(msg = '', tone = 'normal') {
        autoRunToken += 1;
        autoPaging = false;
        autoPaused = false;
        cachingActive = false;
        runProgress.restingBetweenSplits = false;
        flushCacheNow();
        setAutoStatus(msg, tone);
        updateToolbarUI();
    }

    function togglePauseAuto() {
        if (!autoPaging) return;
        autoPaused = !autoPaused;
        if (autoPaused) {
            flushCacheNow();
            setAutoStatus('Paused', 'warn');
        } else {
            setAutoStatus('Resuming…', 'normal');
        }
        updateToolbarUI();
    }

    async function runMultiBatchOrchestrator() {
        if (autoPaging || !isInTargetGuild()) return;
        const runInfo = getPlannedRunInfo();
        const { batches, clampedIndex, planned } = runInfo;
        if (!batches.length || planned <= 0) return;

        session.batchIndex = clampedIndex;
        syncActivePresetProgress();

        const initialResumePage = (Number.isInteger(session.lastPage) && session.lastPage > 1)
            ? session.lastPage
            : null;

        autoRunToken += 1;
        const token = autoRunToken;
        autoPaging = true;
        autoPaused = false;
        cachingActive = false;
        confirmingClear = false;
        addingPreset = false;
        dataMenuOpen = false;

        runProgress.splitDone = 0;
        runProgress.splitTotal = planned;
        runProgress.totalBatches = batches.length;
        runProgress.restingBetweenSplits = false;
        updateToolbarUI();

        let completedSplits = 0;
        let hitCapCount = 0;
        let autoSplitCount = 0;
        let usedInitialResume = false;

        try {
            for (let k = 0; k < planned; k++) {
                if (token !== autoRunToken) return;
                if (!(await waitWhilePausedOrHidden(token))) return;

                const idx = session.batchIndex;
                const curBatch = batches[idx];
                if (!curBatch) break;

                const subQueue = [curBatch];

                while (subQueue.length > 0) {
                    if (token !== autoRunToken) return;
                    if (!(await waitWhilePausedOrHidden(token))) return;

                    const activeBatch = subQueue.shift();

                    runProgress.splitDone = completedSplits;
                    runProgress.batchNum = idx + 1;
                    runProgress.dateSpan = `${activeBatch.startLabel} → ${activeBatch.endLabel}`;
                    runProgress.query = activeBatch.query;
                    runProgress.pageCur = 0;
                    runProgress.pageTotal = 0;
                    runProgress.restingBetweenSplits = false;
                    updateToolbarUI();

                    // 1. Clear, insert exact query, submit, and verify filter
                    cachingActive = false;
                    let searchRes = await clearAndSubmitSearch(activeBatch, token);
                    if (token !== autoRunToken) return;

                    if (!searchRes.ok && (searchRes.reason === 'timeout' || searchRes.reason === 'discord_search_error')) {
                        const waitMs = searchRes.reason === 'discord_search_error' ? randInt(45000, 60000) : 30000;
                        const msg = searchRes.reason === 'discord_search_error'
                            ? 'Discord search error — cooling down'
                            : 'Search stalled — retrying';
                        const ok = await sleepWithCountdown(waitMs, msg, 'warn', token);
                        if (!ok) return;
                        searchRes = await clearAndSubmitSearch(activeBatch, token);
                        if (token !== autoRunToken) return;
                    }

                    if (!searchRes.ok) {
                        await copyText(activeBatch.query);
                        if (searchRes.reason === 'captcha') {
                            stopAutoPaging('Captcha detected — stopped for safety.', 'error');
                        } else {
                            stopAutoPaging(`Halted (${searchRes.reason}) — Batch ${idx + 1} filter copied.`, 'error');
                        }
                        return;
                    }

                    // 2. Empty-result guard (prevents silently skipping splits on Discord hiccups)
                    if (searchRes.empty && !activeBatch.keywords) {
                        const ok = await sleepWithCountdown(30000, '0 results — backing off before retry', 'warn', token);
                        if (!ok) return;
                        searchRes = await clearAndSubmitSearch(activeBatch, token);
                        if (token !== autoRunToken) return;
                        if (!searchRes.ok || searchRes.empty) {
                            await copyText(activeBatch.query);
                            stopAutoPaging(`Batch ${idx + 1} still empty after retry — paused (filter copied).`, 'warn');
                            return;
                        }
                    }

                    // 3. Page-1 10k-cap safeguard: auto-subdivide multi-day splits or pause 1-day splits before wasting pages
                    if (!searchRes.empty) {
                        const liveSec = getSearchSection();
                        if (isSearchAtCap(liveSec)) {
                            const resCount = getTotalSearchResultsCount(liveSec);
                            const capLabel = resCount !== null ? `${resCount.toLocaleString()} results` : '400 pages';
                            const halves = subdivideBatch(activeBatch);
                            if (halves) {
                                autoSplitCount++;
                                subQueue.unshift(halves[0], halves[1]);
                                const ok = await sleepWithCountdown(
                                    randInt(4000, 7000),
                                    `Hit 10k cap (${capLabel}) — auto-splitting ${activeBatch.startLabel} → ${activeBatch.endLabel}`,
                                    'warn',
                                    token,
                                );
                                if (!ok) return;
                                continue;
                            }
                            if (bypassedCapQuery !== activeBatch.query) {
                                bypassedCapQuery = activeBatch.query;
                                await copyText(activeBatch.query);
                                stopAutoPaging(
                                    `1-day split hit 10k cap (${capLabel}) — paused on Page 1. Add a keyword, or click Run again to cache top 10k.`,
                                    'warn',
                                );
                                return;
                            }
                            bypassedCapQuery = '';
                        }

                        // 4. Auto-jump to saved resume page on the first unsplit batch if resuming mid-split
                        const resumePage = (k === 0 && !usedInitialResume && !activeBatch.isSubSplit) ? initialResumePage : null;
                        usedInitialResume = true;
                        if (resumePage) {
                            const curPg = getCurrentSearchPageNum(getSearchSection()) || 1;
                            if (curPg < resumePage) {
                                const jumpRes = await jumpToSearchPage(resumePage, token);
                                if (token !== autoRunToken) return;
                                if (!jumpRes.ok) {
                                    if (jumpRes.reason === 'captcha') {
                                        stopAutoPaging('Captcha detected — stopped for safety.', 'error');
                                    } else {
                                        stopAutoPaging(`Could not jump to Page ${resumePage} (${jumpRes.reason}) — paused.`, 'error');
                                    }
                                    return;
                                }
                            }
                        }

                        // 5. Page through results with continuous filter verification
                        const pageRes = await runCurrentSearchPages(activeBatch, token);
                        cachingActive = false;
                        if (token !== autoRunToken) return;

                        if (!pageRes.ok) {
                            await copyText(activeBatch.query);
                            if (pageRes.reason === 'captcha') {
                                stopAutoPaging('Captcha detected — stopped for safety.', 'error');
                            } else {
                                stopAutoPaging(`Paused safely (${pageRes.reason}) — filter copied.`, 'error');
                            }
                            return;
                        }
                        if (pageRes.hitCap) hitCapCount++;
                    }

                    // 6. Auto-export & clear cache after each split / sub-split (default ON)
                    const cachedCount = Object.keys(cacheMap).length;
                    if (settings.autoExportEach && cachedCount > 0) {
                        exportCacheJSON(activeBatch);
                        cacheMap = {};
                        storageSaveFailed = false;
                        flushCacheNow();
                    }

                    if (subQueue.length > 0) {
                        runProgress.restingBetweenSplits = true;
                        updateToolbarUI();
                        const profile = PACE_PROFILES[settings.pace] || PACE_PROFILES.cautious;
                        const restMs = randInt(profile.splitRestMin, profile.splitRestMax);
                        const ok = await sleepWithCountdown(restMs, 'Resting before next auto-split', 'warn', token);
                        if (!ok) return;
                    }
                }

                // Advance batch index & clear lastPage only after the full batch (including any auto-splits) completes
                completedSplits++;
                runProgress.splitDone = completedSplits;
                if (runProgress.pageTotal > 0) runProgress.pageCur = runProgress.pageTotal;
                session.lastPage = null;
                if (idx + 1 < batches.length) {
                    session.batchIndex = idx + 1;
                } else {
                    session.rangeDone = true;
                }
                syncActivePresetProgress();
                updateToolbarUI();

                // Rest before next split
                if (k + 1 < planned) {
                    runProgress.restingBetweenSplits = true;
                    updateToolbarUI();
                    const profile = PACE_PROFILES[settings.pace] || PACE_PROFILES.cautious;
                    const restMs = randInt(profile.splitRestMin, profile.splitRestMax);
                    const ok = await sleepWithCountdown(restMs, 'Resting before next split', 'warn', token);
                    if (!ok) return;
                }
            }

            const notes = [];
            if (autoSplitCount > 0) notes.push(`${autoSplitCount} auto-split`);
            if (hitCapCount > 0) notes.push(`${hitCapCount} hit 10k cap`);
            const noteStr = notes.length ? ` (${notes.join(', ')})` : '';
            const doneMsg = `Done ${completedSplits}/${planned} split${planned === 1 ? '' : 's'}${noteStr}.`;
            const yearly = getActiveYearlyPreset();
            let nextNote = '';
            if (yearly && session.rangeDone && session.endDate < yearly.endDate && !isYearlyRangeEdited(yearly)) {
                loadPresetIntoSession(yearly);
                saveSession();
                nextNote = ` Newer days (${session.startDate} → ${session.endDate}) are loaded — click Run to continue.`;
            }
            stopAutoPaging(`${doneMsg}${nextNote}`, hitCapCount > 0 ? 'warn' : 'ok');
        } catch (err) {
            stopAutoPaging(`Unexpected error: ${err?.message || err}`, 'error');
        }
    }

    // =========================================================================
    // 7. MEMORY-SAFE CHUNKED JSON EXPORT
    // =========================================================================
    function sanitizeFileSlug(s) {
        return String(s || '')
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 32);
    }

    function exportCacheJSON(batchOverride = null) {
        const items = Object.values(cacheMap);
        if (!items.length) return;

        const runInfo = getPlannedRunInfo();
        const curBatch = batchOverride || runInfo.batches[runInfo.clampedIndex] || null;
        const activePreset = getAllPresets().find((p) => p.id === session.activePresetId);

        const meta = {
            version: SCRIPT_VERSION,
            exportedAt: new Date().toISOString(),
            channel: TARGET_CHANNEL_NAME,
            keywords: curBatch?.keywords ?? cleanKeywords(session.keywords),
            presetName: activePreset?.name || '',
            batchNumber: curBatch ? curBatch.index + 1 : null,
            totalBatches: runInfo.batches.length || null,
            dateSpan: curBatch ? `${curBatch.startLabel}_to_${curBatch.endLabel}` : '',
            query: curBatch?.query || '',
            count: items.length,
        };

        const header = JSON.stringify(meta, null, 2);
        const parts = [`${header.slice(0, -1)},\n  "items": [\n`];
        for (let i = 0; i < items.length; i++) {
            parts.push((i === 0 ? '    ' : ',\n    ') + JSON.stringify(items[i]));
        }
        parts.push('\n  ]\n}\n');

        const blob = new Blob(parts, { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const chSlug = sanitizeFileSlug(meta.channel) || 'discord';
        const kwSlug = meta.keywords ? `_${sanitizeFileSlug(meta.keywords)}` : '';
        const batchSlug = curBatch ? `_b${curBatch.index + 1}_${curBatch.startLabel}_to_${curBatch.endLabel}` : '';
        const filename = `rolimons-ugc_${chSlug}${kwSlug}${batchSlug}_${items.length}items.json`;

        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    // =========================================================================
    // 8. TOOLBAR UI, PROGRESS BARS & HOVER TOOLTIP
    // =========================================================================
    function setAutoStatus(text, tone = 'normal') {
        autoStatusText = text || '';
        autoStatusTone = tone || 'normal';
        updateToolbarUI();
    }

    function populatePresetSelect(sel) {
        if (!sel) return;
        const all = getAllPresets();
        sel.innerHTML = '';

        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = `— Select Preset (${all.length} available) —`;
        sel.appendChild(placeholder);

        const addGroup = (label, list) => {
            if (!list.length) return;
            const grp = document.createElement('optgroup');
            grp.label = label;
            for (const p of list) {
                const opt = document.createElement('option');
                opt.value = p.id;
                opt.textContent = p.name;
                grp.appendChild(opt);
            }
            sel.appendChild(grp);
        };

        addGroup('Yearly Archives', YEARLY_PRESETS);
        addGroup('Event Windows', EVENT_PRESETS);
        addGroup('Saved Presets', customPresets);

        sel.value = session.activePresetId || '';
    }

    function applyPresetById(id) {
        bypassedCapQuery = '';
        session.activePresetId = id || '';
        const preset = getAllPresets().find((p) => p.id === id);
        const note = preset ? loadPresetIntoSession(preset) : '';
        saveSession();
        updateToolbarUI();
        if (note) setAutoStatus(note, 'normal');
    }

    function renderBatchPanel(bar, runInfo = getPlannedRunInfo()) {
        const box = bar.querySelector('.rruc-batch-box');
        if (!box) return;
        box.classList.toggle('rruc-hidden', !settings.showBatches);

        const presetSel = box.querySelector('.rruc-b-preset');
        populatePresetSelect(presetSel);
        if (presetSel) presetSel.disabled = autoPaging;

        if (!settings.showBatches) return;

        const activePreset = getAllPresets().find((p) => p.id === session.activePresetId);
        const delBtn = box.querySelector('.rruc-b-preset-del');
        if (delBtn) delBtn.disabled = autoPaging || !activePreset || Boolean(activePreset.builtin);

        const addBtn = box.querySelector('.rruc-b-preset-add');
        if (addBtn) addBtn.disabled = autoPaging || !session.startDate || !session.endDate;

        const saveRow = box.querySelector('.rruc-preset-save-row');
        if (saveRow) saveRow.classList.toggle('rruc-hidden', !(addingPreset && !autoPaging));

        const syncInput = (sel, val) => {
            const el = box.querySelector(sel);
            if (!el) return;
            el.disabled = autoPaging;
            if (document.activeElement !== el && el.value !== String(val)) {
                el.value = String(val);
            }
        };

        syncInput('.rruc-b-keywords', session.keywords || '');
        syncInput('.rruc-b-step', session.stepDays || 3);
        syncInput('.rruc-b-count', session.splitCount ?? 5);
        syncInput('.rruc-b-start', session.startDate || '');
        syncInput('.rruc-b-end', session.endDate || '');

        const allBtn = box.querySelector('.rruc-b-all');
        if (allBtn) allBtn.disabled = autoPaging || runInfo.remaining <= 0;

        const { batches, clampedIndex } = runInfo;
        const prevBtn = box.querySelector('.rruc-batch-prev');
        const nextBtn = box.querySelector('.rruc-batch-next');
        const copyBtn = box.querySelector('.rruc-batch-copy');
        const labelEl = box.querySelector('.rruc-batch-label');

        if (!batches.length) {
            if (labelEl) labelEl.textContent = 'Pick a preset or dates';
            if (prevBtn) prevBtn.disabled = true;
            if (nextBtn) nextBtn.disabled = true;
            if (copyBtn) {
                copyBtn.disabled = true;
                copyBtn.title = 'Copy current split filter';
            }
            return;
        }

        const cur = batches[clampedIndex];
        const lastPgNote = session.lastPage && session.lastPage > 1
            ? ` · Pg <b>${session.lastPage}</b>${autoPaging ? '' : '<button type="button" class="rruc-reset-pg" title="Reset resume page back to Page 1">×</button>'}`
            : '';

        if (labelEl) {
            labelEl.innerHTML = `Batch <b>${clampedIndex + 1}/${batches.length}</b>${lastPgNote}`;
            labelEl.title = `${cur.startLabel} → ${cur.endLabel}`;
        }
        if (prevBtn) prevBtn.disabled = autoPaging || clampedIndex <= 0;
        if (nextBtn) nextBtn.disabled = autoPaging || clampedIndex >= batches.length - 1;
        if (copyBtn) {
            copyBtn.disabled = false;
            copyBtn.title = cur.query;
        }
    }

    function renderProgressBars(bar, runInfo) {
        const wrap = bar.querySelector('.rruc-prog-wrap');
        if (!wrap) return;

        const overallItem = wrap.querySelector('.rruc-prog-overall');
        const splitItem = wrap.querySelector('.rruc-prog-split');

        const { batches, clampedIndex } = runInfo;
        const showOverall = autoPaging
            ? runProgress.splitTotal > 1
            : (batches.length > 1 && clampedIndex > 0);
        const showSplit = autoPaging
            ? true
            : Boolean(session.lastPage && session.lastPage > 1);

        if (!showOverall && !showSplit) {
            wrap.classList.add('rruc-hidden');
            return;
        }
        wrap.classList.remove('rruc-hidden');

        // 1. Overall Progress Bar (auto-hidden when running only 1 split)
        if (showOverall) {
            overallItem.classList.remove('rruc-hidden');
            const lbl = overallItem.querySelector('.rruc-prog-lbl');
            const pctEl = overallItem.querySelector('.rruc-prog-pct');
            const fill = overallItem.querySelector('.rruc-prog-fill');

            let pct = 0;
            if (autoPaging) {
                const activeSplitNum = Math.min(runProgress.splitTotal, runProgress.splitDone + (runProgress.restingBetweenSplits ? 0 : 1));
                const frac = (!runProgress.restingBetweenSplits && runProgress.pageTotal > 0 && runProgress.pageCur > 0)
                    ? Math.min(1, runProgress.pageCur / runProgress.pageTotal)
                    : 0;
                pct = Math.min(100, Math.round(((runProgress.splitDone + frac) / runProgress.splitTotal) * 100));
                lbl.innerHTML = `Overall · Split <b>${activeSplitNum}/${runProgress.splitTotal}</b>`;
            } else {
                pct = Math.min(100, Math.round((clampedIndex / batches.length) * 100));
                lbl.innerHTML = `Preset Progress · Batch <b>${clampedIndex + 1}/${batches.length}</b>`;
            }
            pctEl.textContent = `${pct}%`;
            fill.style.width = `${pct}%`;
            fill.classList.toggle('is-paused', autoPaging && autoPaused);
        } else {
            overallItem.classList.add('rruc-hidden');
        }

        // 2. Current Split Progress Bar
        if (showSplit) {
            splitItem.classList.remove('rruc-hidden');
            const lbl = splitItem.querySelector('.rruc-prog-lbl');
            const pctEl = splitItem.querySelector('.rruc-prog-pct');
            const fill = splitItem.querySelector('.rruc-prog-fill');

            const isSingleRun = autoPaging && runProgress.splitTotal <= 1;
            const titlePrefix = isSingleRun ? 'Split' : 'Current Split';

            if (autoPaging) {
                if (runProgress.restingBetweenSplits) {
                    lbl.innerHTML = `${titlePrefix} · <b>Complete</b>`;
                    pctEl.textContent = '100%';
                    fill.classList.remove('is-indeterminate');
                    fill.style.width = '100%';
                } else if (runProgress.pageTotal > 0 && runProgress.pageCur > 0) {
                    const pct = Math.min(100, Math.round((runProgress.pageCur / runProgress.pageTotal) * 100));
                    lbl.innerHTML = `${titlePrefix} · Page <b>${runProgress.pageCur}/${runProgress.pageTotal}</b>`;
                    pctEl.textContent = `${pct}%`;
                    fill.classList.remove('is-indeterminate');
                    fill.style.width = `${pct}%`;
                } else {
                    lbl.innerHTML = `${titlePrefix} · <b>Loading…</b>`;
                    pctEl.textContent = '…';
                    fill.style.width = '';
                    fill.classList.add('is-indeterminate');
                }
                fill.classList.toggle('is-paused', autoPaused);
            } else {
                const estTotal = lastPageStats.totalPages || 0;
                const resPg = session.lastPage || 1;
                if (estTotal > 0 && resPg <= estTotal) {
                    const pct = Math.min(100, Math.round((resPg / estTotal) * 100));
                    lbl.innerHTML = `Saved Position · Page <b>${resPg}/${estTotal}</b>`;
                    pctEl.textContent = `${pct}%`;
                    fill.classList.remove('is-indeterminate', 'is-paused');
                    fill.style.width = `${pct}%`;
                } else {
                    lbl.innerHTML = `Saved Position · Page <b>${resPg}</b>`;
                    pctEl.textContent = 'Resume';
                    fill.classList.remove('is-indeterminate', 'is-paused');
                    fill.style.width = '20%';
                }
            }
        } else {
            splitItem.classList.add('rruc-hidden');
        }
    }

    function updateToolbarUI() {
        const bar = document.getElementById(BAR_ID);
        if (!bar) return;

        const items = Object.values(cacheMap);
        const totalItems = items.length;
        const uniqueTypes = new Set(items.map((x) => x.rawType).filter(Boolean)).size;
        const runInfo = getPlannedRunInfo();
        const curBatch = runInfo.batches[runInfo.clampedIndex] || null;

        renderBatchPanel(bar, runInfo);
        renderProgressBars(bar, runInfo);

        const runBtn = bar.querySelector('.rruc-run-btn');
        if (runBtn) {
            runBtn.classList.toggle('rruc-hidden', autoPaging);
            const needsPreset = runInfo.planned === 0 && !session.startDate && !session.endDate;
            runBtn.disabled = runInfo.planned === 0 && !needsPreset;
            runBtn.textContent = runInfo.planned > 0
                ? `Run ${runInfo.planned} Split${runInfo.planned === 1 ? '' : 's'}`
                : (needsPreset ? 'Select Preset' : 'Invalid Range');
        }

        const pauseBtn = bar.querySelector('.rruc-pause-btn');
        if (pauseBtn) {
            pauseBtn.className = `rruc-btn rruc-pause-btn ${autoPaused ? 'rruc-btn-recording' : 'rruc-btn-warn'}${autoPaging ? '' : ' rruc-hidden'}`;
            pauseBtn.innerHTML = autoPaused
                ? '<span>Resume</span>'
                : '<span class="rruc-dot"></span><span>Pause</span>';
        }

        const stopBtn = bar.querySelector('.rruc-stop-btn');
        if (stopBtn) stopBtn.classList.toggle('rruc-hidden', !autoPaging);

        const paceSel = bar.querySelector('.rruc-pace-sel');
        if (paceSel && paceSel.value !== settings.pace) paceSel.value = settings.pace;

        const batchToggleBtn = bar.querySelector('.rruc-batch-toggle-btn');
        if (batchToggleBtn) {
            const expanded = Boolean(settings.showBatches);
            batchToggleBtn.classList.toggle('rruc-btn-primary', expanded);
            batchToggleBtn.setAttribute('aria-expanded', String(expanded));
            batchToggleBtn.querySelector('.rruc-caret')?.classList.toggle('is-open', expanded);
        }

        const dataBtn = bar.querySelector('.rruc-data-btn');
        if (dataBtn) {
            dataBtn.classList.toggle('rruc-btn-primary', dataMenuOpen);
            dataBtn.setAttribute('aria-expanded', String(dataMenuOpen));
            dataBtn.querySelector('.rruc-caret')?.classList.toggle('is-open', dataMenuOpen);
            const dot = dataBtn.querySelector('.rruc-data-dot');
            if (dot) dot.classList.toggle('rruc-hidden', totalItems === 0);
        }

        const popover = bar.querySelector('.rruc-popover');
        if (popover) popover.classList.toggle('rruc-hidden', !dataMenuOpen);

        const autoExp = bar.querySelector('.rruc-b-autoexp');
        if (autoExp) {
            autoExp.checked = Boolean(settings.autoExportEach);
            autoExp.disabled = autoPaging;
        }

        const exportBtn = bar.querySelector('.rruc-export-btn');
        if (exportBtn) {
            exportBtn.disabled = totalItems === 0;
            exportBtn.textContent = totalItems > 0 ? `Export (${totalItems.toLocaleString()})` : 'Export JSON';
        }

        const clearBtn = bar.querySelector('.rruc-clear-btn');
        if (clearBtn) {
            clearBtn.disabled = totalItems === 0 || autoPaging;
            clearBtn.classList.toggle('rruc-hidden', confirmingClear);
        }

        const confirmBox = bar.querySelector('.rruc-confirm');
        if (confirmBox) {
            confirmBox.classList.toggle('rruc-hidden', !confirmingClear);
            const msg = confirmBox.querySelector('span');
            if (msg) msg.textContent = `Clear all ${totalItems.toLocaleString()} cached item(s)?`;
        }

        // Large-cache / auto-export-off crash warning
        const memWarnEl = bar.querySelector('.rruc-mem-warn');
        if (memWarnEl) {
            const estMb = ((totalItems * 390) / (1024 * 1024)).toFixed(1);
            let warnText = '';
            let isHigh = false;
            if (storageSaveFailed || totalItems >= WARN_ITEMS_HIGH) {
                warnText = `High memory warning: ${totalItems.toLocaleString()} items (~${estMb} MB) in cache. Export & clear now to avoid crashing this tab.`;
                isHigh = true;
            } else if (totalItems >= WARN_ITEMS_SOFT) {
                warnText = `Large cache (${totalItems.toLocaleString()} items, ~${estMb} MB) — consider exporting & clearing soon.`;
            } else if (!settings.autoExportEach && runInfo.planned > 1) {
                warnText = `Auto-export is off for ${runInfo.planned} splits — combining many splits into one cache can crash this tab.`;
            }
            memWarnEl.textContent = warnText;
            memWarnEl.className = `rruc-mem-warn${isHigh ? ' is-high' : ''}${warnText ? '' : ' rruc-hidden'}`;
        }

        // Compact footer summary + hover tooltip
        const cachedEl = bar.querySelector('.rruc-cached-short');
        if (cachedEl) {
            cachedEl.innerHTML = `Cached: <b>${totalItems.toLocaleString()}</b>`;
        }

        const statusEl = bar.querySelector('.rruc-status-short');
        if (statusEl) {
            let text = autoStatusText;
            let tone = autoStatusTone;
            if (!text && lastPageStats.totalSearchResults && lastPageStats.totalSearchResults > DISCORD_MAX_RESULTS) {
                text = 'Exceeds 10k cap — use splits';
                tone = 'warn';
            }
            statusEl.textContent = text ? `· ${text}` : '';
            statusEl.className = `rruc-status-short${tone !== 'normal' ? ` is-${tone}` : ''}`;
        }

        const tipEl = bar.querySelector('.rruc-tooltip');
        if (tipEl) {
            const paceLabel = PACE_PROFILES[settings.pace]?.label || settings.pace;
            const estMb = ((totalItems * 390) / (1024 * 1024)).toFixed(2);
            const spanStr = autoPaging && runProgress.dateSpan
                ? runProgress.dateSpan
                : (curBatch ? `${curBatch.startLabel} → ${curBatch.endLabel}` : '—');
            const runEndStr = runInfo.endBatch && runInfo.planned > 1 ? runInfo.endBatch.startLabel : '';
            const embedsStr = lastPageStats.page
                ? `${lastPageStats.total} embeds${cachingActive && !autoPaused ? ` (+${lastPageStats.added} new)` : ''}`
                : '—';
            const totalResStr = lastPageStats.totalSearchResults !== null
                ? lastPageStats.totalSearchResults.toLocaleString()
                : '—';
            const activeQuery = (autoPaging && runProgress.query) || curBatch?.query || '';

            tipEl.innerHTML = `
                <div class="rruc-tip-row"><span class="rruc-tip-k">Version</span><span class="rruc-tip-v">v${SCRIPT_VERSION} · ${escapeHtml(paceLabel)}</span></div>
                <div class="rruc-tip-row"><span class="rruc-tip-k">Channel</span><span class="rruc-tip-v">#${TARGET_CHANNEL_NAME} (Rolimon's)</span></div>
                <div class="rruc-tip-row"><span class="rruc-tip-k">Cache</span><span class="rruc-tip-v">${totalItems.toLocaleString()} items · ${uniqueTypes} types (~${estMb} MB)</span></div>
                <div class="rruc-tip-row"><span class="rruc-tip-k">Auto-export</span><span class="rruc-tip-v">${settings.autoExportEach ? 'On (each split)' : 'Off'}</span></div>
                <div class="rruc-tip-row"><span class="rruc-tip-k">Date Span</span><span class="rruc-tip-v">${escapeHtml(spanStr)}</span></div>
                ${runEndStr ? `<div class="rruc-tip-row"><span class="rruc-tip-k">Run Target</span><span class="rruc-tip-v">→ ${escapeHtml(runEndStr)}</span></div>` : ''}
                <div class="rruc-tip-row"><span class="rruc-tip-k">Discord Results</span><span class="rruc-tip-v">${escapeHtml(totalResStr)}</span></div>
                <div class="rruc-tip-row"><span class="rruc-tip-k">Page Embeds</span><span class="rruc-tip-v">${escapeHtml(embedsStr)}</span></div>
                ${activeQuery ? `<div class="rruc-tip-code">${escapeHtml(activeQuery)}</div>` : ''}
            `;
        }
    }

    function unmountToolbar() {
        if (autoPaging) {
            stopAutoPaging("Left Rolimon's server — stopped.", 'warn');
        }
        dataMenuOpen = false;
        confirmingClear = false;
        addingPreset = false;
        const existing = document.getElementById(BAR_ID);
        if (existing) existing.remove();
    }

    function ensureToolbarMounted() {
        if (!isToolbarEligible()) {
            unmountToolbar();
            return;
        }
        const section = getSearchSection();
        if (!section) return;

        const existing = document.getElementById(BAR_ID);
        if (existing && section.contains(existing)) {
            updateToolbarUI();
            return;
        }
        if (existing) existing.remove();

        const bar = document.createElement('div');
        bar.id = BAR_ID;
        bar.innerHTML = `
            <div class="rruc-row rruc-top-row">
                <div class="rruc-top-left">
                    <select class="rruc-select rruc-pace-sel" title="Auto-paging speed & rest intervals">
                        <option value="cautious">${PACE_PROFILES.cautious.label}</option>
                        <option value="safe">${PACE_PROFILES.safe.label}</option>
                        <option value="faster">${PACE_PROFILES.faster.label}</option>
                    </select>
                    <div class="rruc-menu-wrap">
                        <button type="button" class="rruc-btn rruc-data-btn" title="Export, Clear, and Auto-export settings">
                            <span class="rruc-data-dot rruc-hidden"></span><span>Data</span><svg class="rruc-caret" viewBox="0 0 10 6" width="9" height="5" aria-hidden="true"><path fill="currentColor" d="M0 0h10L5 6z"/></svg>
                        </button>
                        <div class="rruc-popover rruc-hidden">
                            <label class="rruc-switch-row" title="Automatically download JSON and clear browser cache after each split finishes">
                                <span>Auto-export each split</span>
                                <input type="checkbox" class="rruc-switch rruc-b-autoexp" ${settings.autoExportEach ? 'checked' : ''}>
                            </label>
                            <div class="rruc-popover-actions">
                                <button type="button" class="rruc-btn rruc-export-btn">Export JSON</button>
                                <button type="button" class="rruc-btn rruc-btn-danger rruc-clear-btn">Clear</button>
                            </div>
                            <div class="rruc-confirm rruc-hidden">
                                <span>Clear all cached items?</span>
                                <button type="button" class="rruc-btn rruc-confirm-no">No</button>
                                <button type="button" class="rruc-btn rruc-btn-danger-solid rruc-confirm-yes">Yes</button>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="rruc-top-right">
                    <button type="button" class="rruc-btn rruc-batch-toggle-btn" title="Expand or collapse preset, keyword & date split setup">
                        <span>Setup</span><svg class="rruc-caret" viewBox="0 0 10 6" width="9" height="5" aria-hidden="true"><path fill="currentColor" d="M0 0h10L5 6z"/></svg>
                    </button>
                    <button type="button" class="rruc-btn rruc-btn-recording rruc-run-btn">Select Preset</button>
                    <button type="button" class="rruc-btn rruc-btn-warn rruc-pause-btn rruc-hidden">
                        <span class="rruc-dot"></span><span>Pause</span>
                    </button>
                    <button type="button" class="rruc-btn rruc-btn-danger-solid rruc-stop-btn rruc-hidden">Stop</button>
                </div>
            </div>
            <div class="rruc-batch-box rruc-hidden">
                <div class="rruc-row">
                    <select class="rruc-select rruc-b-preset" style="flex:1; min-width:0;" title="Select a saved timeframe & keyword preset"></select>
                    <button type="button" class="rruc-btn rruc-b-preset-add" title="Save current keywords & timeframe as a new preset">+ Save</button>
                    <button type="button" class="rruc-btn rruc-btn-danger rruc-b-preset-del" title="Delete selected custom preset">Del</button>
                </div>
                <div class="rruc-row rruc-preset-save-row rruc-hidden">
                    <input type="text" class="rruc-input rruc-b-preset-name" style="flex:1; min-width:0;" placeholder="Preset name (e.g. Glass Hats 2025)">
                    <button type="button" class="rruc-btn rruc-btn-primary rruc-b-preset-confirm">Save</button>
                    <button type="button" class="rruc-btn rruc-b-preset-cancel">Cancel</button>
                </div>
                <div class="rruc-row rruc-inline-row" style="justify-content:space-between;">
                    <label class="rruc-field-lbl" style="flex-shrink:0;" title="Days per split">Days / Split <input type="number" class="rruc-input rruc-b-step" min="1" max="30" style="width:46px; padding:0 5px;"></label>
                    <label class="rruc-field-lbl" style="flex-shrink:0;">Splits <span class="rruc-split-join"><input type="number" class="rruc-input rruc-b-count" min="0" max="500" title="How many splits to cache in this run (0 = all remaining)"><button type="button" class="rruc-btn rruc-b-all" title="Set Splits to all remaining">All</button></span></label>
                </div>
                <div class="rruc-row">
                    <label class="rruc-field-lbl" style="flex:1; min-width:0;">Keyword(s) <input type="text" class="rruc-input rruc-b-keywords" style="flex:1; min-width:120px;" placeholder="Optional (placed between in:${TARGET_CHANNEL_NAME} and after:date)"></label>
                </div>
                <div class="rruc-row rruc-inline-row">
                    <label class="rruc-field-lbl" style="flex:1; min-width:0;">Start <input type="date" class="rruc-input rruc-b-start" style="flex:1; min-width:0;"></label>
                    <label class="rruc-field-lbl" style="flex:1; min-width:0;">End <input type="date" class="rruc-input rruc-b-end" style="flex:1; min-width:0;"></label>
                </div>
                <div class="rruc-row rruc-stepper-row">
                    <div class="rruc-stepper-left">
                        <button type="button" class="rruc-btn rruc-icon-btn rruc-batch-prev" title="Previous batch">◀</button>
                        <span class="rruc-stats rruc-batch-label"></span>
                        <button type="button" class="rruc-btn rruc-icon-btn rruc-batch-next" title="Next batch">▶</button>
                    </div>
                    <button type="button" class="rruc-btn rruc-batch-copy" title="Copy current split filter">Copy Filter</button>
                </div>
            </div>
            <div class="rruc-mem-warn rruc-hidden"></div>
            <div class="rruc-prog-wrap rruc-hidden">
                <div class="rruc-prog-item rruc-prog-overall rruc-hidden">
                    <div class="rruc-prog-head">
                        <span class="rruc-prog-lbl">Overall</span>
                        <span class="rruc-prog-pct">0%</span>
                    </div>
                    <div class="rruc-prog-track"><div class="rruc-prog-fill rruc-prog-fill-overall"></div></div>
                </div>
                <div class="rruc-prog-item rruc-prog-split rruc-hidden">
                    <div class="rruc-prog-head">
                        <span class="rruc-prog-lbl">Current Split</span>
                        <span class="rruc-prog-pct">0%</span>
                    </div>
                    <div class="rruc-prog-track"><div class="rruc-prog-fill rruc-prog-fill-split"></div></div>
                </div>
            </div>
            <div class="rruc-footer-row">
                <div class="rruc-footer-left">
                    <span class="rruc-cached-short">Cached: <b>0</b></span>
                    <span class="rruc-status-short"></span>
                </div>
                <div class="rruc-info-wrap">
                    <span class="rruc-info-chip">Details ⓘ</span>
                    <div class="rruc-tooltip"></div>
                </div>
            </div>
        `;

        const header = section.querySelector('[class*="searchHeader_"], header');
        if (header) header.insertAdjacentElement('afterend', bar);
        else section.prepend(bar);

        // Event bindings
        bar.querySelector('.rruc-run-btn').addEventListener('click', () => {
            const info = getPlannedRunInfo();
            if (info.planned === 0 && !session.startDate && !session.endDate) {
                settings.showBatches = true;
                saveSettings();
                updateToolbarUI();
                bar.querySelector('.rruc-b-preset')?.focus();
                return;
            }
            runMultiBatchOrchestrator();
        });
        bar.querySelector('.rruc-pause-btn').addEventListener('click', togglePauseAuto);
        bar.querySelector('.rruc-stop-btn').addEventListener('click', () => stopAutoPaging('Stopped by user.', 'warn'));

        bar.querySelector('.rruc-pace-sel').addEventListener('change', (e) => {
            if (PACE_PROFILES[e.target.value]) {
                settings.pace = e.target.value;
                saveSettings();
                updateToolbarUI();
            }
        });

        bar.querySelector('.rruc-batch-toggle-btn').addEventListener('click', () => {
            settings.showBatches = !settings.showBatches;
            saveSettings();
            updateToolbarUI();
        });

        bar.querySelector('.rruc-data-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            dataMenuOpen = !dataMenuOpen;
            if (!dataMenuOpen) confirmingClear = false;
            updateToolbarUI();
        });

        bar.querySelector('.rruc-export-btn').addEventListener('click', () => exportCacheJSON());

        bar.querySelector('.rruc-clear-btn').addEventListener('click', () => {
            confirmingClear = true;
            updateToolbarUI();
        });
        bar.querySelector('.rruc-confirm-no').addEventListener('click', () => {
            confirmingClear = false;
            updateToolbarUI();
        });
        bar.querySelector('.rruc-confirm-yes').addEventListener('click', () => {
            cacheMap = {};
            storageSaveFailed = false;
            session.lastPage = null;
            confirmingClear = false;
            dataMenuOpen = false;
            flushCacheNow();
            syncActivePresetProgress();
            scanVisibleResults();
            setAutoStatus('Cache cleared', 'ok');
        });

        bar.querySelector('.rruc-b-preset').addEventListener('change', (e) => {
            applyPresetById(e.target.value);
        });

        bar.querySelector('.rruc-b-preset-add').addEventListener('click', () => {
            addingPreset = true;
            updateToolbarUI();
            bar.querySelector('.rruc-b-preset-name')?.focus();
        });
        bar.querySelector('.rruc-b-preset-cancel').addEventListener('click', () => {
            addingPreset = false;
            updateToolbarUI();
        });
        bar.querySelector('.rruc-b-preset-confirm').addEventListener('click', () => {
            const nameInput = bar.querySelector('.rruc-b-preset-name');
            const name = (nameInput?.value || '').trim();
            if (!name || !session.startDate || !session.endDate) return;
            const newPreset = {
                id: `custom_${Date.now()}`,
                name,
                keywords: cleanKeywords(session.keywords),
                startDate: session.startDate,
                endDate: session.endDate,
                stepDays: Math.max(1, Math.min(30, Math.floor(Number(session.stepDays) || 3))),
                builtin: false,
            };
            customPresets.push(newPreset);
            saveCustomPresets();
            session.activePresetId = newPreset.id;
            addingPreset = false;
            if (nameInput) nameInput.value = '';
            syncActivePresetProgress();
            updateToolbarUI();
        });

        bar.querySelector('.rruc-b-preset-del').addEventListener('click', () => {
            const idx = customPresets.findIndex((p) => p.id === session.activePresetId);
            if (idx === -1) return;
            const removedId = customPresets[idx].id;
            customPresets.splice(idx, 1);
            delete presetProgress[removedId];
            saveCustomPresets();
            savePresetProgress();
            session.activePresetId = '';
            saveSession();
            updateToolbarUI();
        });

        const onQueryConfigChange = () => {
            bypassedCapQuery = '';
            session.lastPage = null;
            session.rangeDone = false;
            syncActivePresetProgress();
            updateToolbarUI();
        };

        bar.querySelector('.rruc-b-keywords').addEventListener('input', (e) => {
            session.keywords = e.target.value;
            onQueryConfigChange();
        });
        bar.querySelector('.rruc-b-step').addEventListener('change', (e) => {
            session.stepDays = Math.max(1, Math.min(30, Math.floor(Number(e.target.value) || 3)));
            session.batchIndex = 0;
            onQueryConfigChange();
        });
        bar.querySelector('.rruc-b-count').addEventListener('input', (e) => {
            session.splitCount = Math.max(0, Math.min(500, Math.floor(Number(e.target.value) || 0)));
            saveSession();
            updateToolbarUI();
        });
        bar.querySelector('.rruc-b-all').addEventListener('click', () => {
            const info = getPlannedRunInfo();
            session.splitCount = info.remaining;
            saveSession();
            updateToolbarUI();
        });
        bar.querySelector('.rruc-b-start').addEventListener('change', (e) => {
            session.startDate = e.target.value;
            session.batchIndex = 0;
            onQueryConfigChange();
        });
        bar.querySelector('.rruc-b-end').addEventListener('change', (e) => {
            session.endDate = e.target.value;
            session.batchIndex = 0;
            onQueryConfigChange();
        });
        bar.querySelector('.rruc-b-autoexp').addEventListener('change', (e) => {
            settings.autoExportEach = Boolean(e.target.checked);
            saveSettings();
            updateToolbarUI();
        });

        bar.querySelector('.rruc-batch-label').addEventListener('click', (e) => {
            if (!e.target.closest?.('.rruc-reset-pg') || autoPaging) return;
            session.lastPage = null;
            syncActivePresetProgress();
            updateToolbarUI();
        });

        bar.querySelector('.rruc-batch-prev').addEventListener('click', () => {
            if (autoPaging) return;
            bypassedCapQuery = '';
            session.batchIndex = Math.max(0, (session.batchIndex || 0) - 1);
            session.rangeDone = false;
            session.lastPage = null;
            syncActivePresetProgress();
            updateToolbarUI();
        });
        bar.querySelector('.rruc-batch-next').addEventListener('click', () => {
            if (autoPaging) return;
            bypassedCapQuery = '';
            const info = getPlannedRunInfo();
            session.batchIndex = Math.min(Math.max(0, info.batches.length - 1), (session.batchIndex || 0) + 1);
            session.rangeDone = false;
            session.lastPage = null;
            syncActivePresetProgress();
            updateToolbarUI();
        });
        bar.querySelector('.rruc-batch-copy').addEventListener('click', async () => {
            const info = getPlannedRunInfo();
            const cur = info.batches[info.clampedIndex];
            if (!cur) return;
            const ok = await copyText(cur.query);
            setAutoStatus(ok ? 'Filter copied' : 'Copy failed', ok ? 'ok' : 'error');
        });

        updateToolbarUI();
    }

    // =========================================================================
    // 9. OBSERVER & SPA ROUTE WATCHER BOOTSTRAP
    // =========================================================================
    function syncChannelState() {
        if (!isToolbarEligible()) {
            unmountToolbar();
            return;
        }
        if (getSearchSection()) {
            ensureToolbarMounted();
            scanVisibleResults();
        }
    }

    const observer = new MutationObserver(() => {
        if (scanTimer) return;
        scanTimer = setTimeout(() => {
            scanTimer = null;
            syncChannelState();
        }, 250);
    });

    const wrapHistory = (method) => {
        const orig = history[method];
        if (typeof orig !== 'function') return;
        history[method] = function (...args) {
            const res = orig.apply(this, args);
            setTimeout(syncChannelState, 80);
            return res;
        };
    };
    wrapHistory('pushState');
    wrapHistory('replaceState');
    window.addEventListener('popstate', () => setTimeout(syncChannelState, 80));

    document.addEventListener('click', (e) => {
        if (dataMenuOpen && !e.target.closest?.('.rruc-menu-wrap')) {
            dataMenuOpen = false;
            confirmingClear = false;
            updateToolbarUI();
        }
    });

    // Progress saved by older versions has no dates, so take them from the session it belongs to
    const startupYearly = getActiveYearlyPreset();
    if (startupYearly) {
        if (
            !presetProgress[startupYearly.id]?.endDate &&
            session.startDate === startupYearly.startDate &&
            session.endDate <= startupYearly.endDate &&
            Number(session.stepDays) === startupYearly.stepDays &&
            !cleanKeywords(session.keywords)
        ) {
            saveYearlyProgress(startupYearly);
        }
        if (session.rangeDone && session.endDate < startupYearly.endDate && !isYearlyRangeEdited(startupYearly)) {
            const note = loadPresetIntoSession(startupYearly);
            saveSession();
            if (note) setAutoStatus(note, 'normal');
        }
    }

    observer.observe(document.body, { childList: true, subtree: true });
    syncChannelState();
})();
