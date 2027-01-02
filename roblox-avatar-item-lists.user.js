// ==UserScript==
// @name         Roblox Avatar Item Lists
// @namespace    roblox-avatar-item-lists
// @version      2.8.20
// @description  Standalone replacement for RoSeal's Avatar Item Lists with virtual scrolling, viewport caching, smooth scroll-wheel drag-and-drop, collapsible groups, unlisted tile highlighting, batch Unfavorite Mode on /my/avatar and My Lists, Data menu with Clear All, My Lists button under the avatar preview on /my/avatar, and 1-click RoSeal backup import.
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-avatar-item-lists.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-avatar-item-lists.user.js
// @match        *://*.roblox.com/*
// @noframes
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // =========================================================================
    // 1. CONFIG & SELECTORS (Update this block if Roblox changes page layouts)
    // =========================================================================
    const STORAGE_KEY = 'roblox_avatar_item_lists_v1';
    const META_CACHE_KEY = 'roblox_avatar_item_meta_cache_v1';
    const SETTINGS_KEY = 'roblox_avatar_item_lists_settings_v1';
    const DEFAULT_CACHE_DAYS = 7; // 0 = Manual only (never auto-recache)
    const MAX_NAME_LENGTH = 40;

    const SELECTORS = {
        // Where the "Lists" row attaches on /catalog/<id> pages
        itemPageDetailsContainer: [
            '#item-details',
            '.item-details-section',
        ],
        // Item tiles on /my/avatar (supports legacy and Next.js grids)
        avatarPageCards: [
            '#avatar-web-app .hlist .item-card-container',
            '#avatar-web-app .item-card-container',
            '.item-card-container',
        ],
    };

    // Asset types where Roblox only allows wearing 1 at a time (auto-replaces old slot)
    const SINGLE_SLOT_ASSET_TYPES = new Set([
        2,  // T-Shirt
        11, // Shirt
        12, // Pants
        17, // Head
        18, // Face
        27, // Torso
        28, // RightArm
        29, // LeftArm
        30, // LeftLeg
        31, // RightLeg
        48, 49, 50, 51, 52, 53, 54, 55, 56, // Animations
        78, // MoodAnimation
        79, // DynamicHead
    ]);

    // =========================================================================
    // 2. INLINE SVG ICONS (No external font/asset dependencies)
    // =========================================================================
    const ICONS = {
        wholeWords: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="10.5" r="3"/><path d="M10 7.5v6"/><path d="M14 4.5v9"/><circle cx="17" cy="10.5" r="3"/><path d="M3 17v2.5h18V17"/></svg>',
        listAdd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h10"/><path d="M4 12h10"/><path d="M4 18h6"/><path d="M18 14v6"/><path d="M15 17h6"/></svg>',
        listCheck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h11"/><path d="M4 12h11"/><path d="M4 18h7"/><path d="M15 17l2 2 4-4"/></svg>',
        lists: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10"/><path d="M7 13h10"/><path d="M7 17h6"/></svg>',
        check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
        box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/></svg>',
        boxChecked: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-9 14-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>',
        extLink: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
        close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
        edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>',
        trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>',
        grip: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
        folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>',
        sortAZ: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4v16"/><path d="M3 17l3 3 3-3"/><path d="M14 10l2.5-6 2.5 6"/><path d="M14.8 8.2h3.4"/><path d="M14 14h5l-5 6h5"/></svg>',
        highlight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 4.6L19 9.5l-4.6 1.9L12 16l-2.4-4.6L5 9.5l5.1-1.9L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/></svg>',
        database: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/></svg>',
        chevronDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>',
        clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>',
        upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
        download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
        refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
        starOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.34 8.34 2 9.27l5 4.87L5.82 21 12 17.77 18.18 21l-.59-3.43"/><path d="M18.42 12.76 22 9.27l-6.91-1L12 2l-1.44 2.91"/><line x1="2" y1="2" x2="22" y2="22"/></svg>',
        eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>',
    };

    // =========================================================================
    // 3. STYLES
    // =========================================================================
    GM_addStyle(`
        :root {
            --rail-bg: #1e2024;
            --rail-surface: #272a30;
            --rail-surface-hover: #32363e;
            --rail-border: rgba(255, 255, 255, 0.12);
            --rail-text: #f2f4f7;
            --rail-muted: #9ca3af;
            --rail-accent: #335fff;
            --rail-accent-hover: #4b72ff;
            --rail-success: #02b757;
            --rail-warn: #f59e0b;
            --rail-danger: #e5484d;
            --rail-shadow: 0 12px 36px rgba(0, 0, 0, 0.55);
        }
        body.light-theme {
            --rail-bg: #ffffff;
            --rail-surface: #f2f4f5;
            --rail-surface-hover: #e5e8eb;
            --rail-border: rgba(0, 0, 0, 0.12);
            --rail-text: #1b1d21;
            --rail-muted: #60656f;
            --rail-shadow: 0 12px 36px rgba(0, 0, 0, 0.18);
        }

        /* Item Details Page Button */
        .rail-item-info-row .row-label {
            padding-top: 6px !important;
        }
        .rail-item-page-btn {
            display: inline-flex !important;
            align-items: center !important;
            gap: 6px !important;
            padding: 6px 12px !important;
            margin-left: 0 !important;
            border-radius: 8px !important;
            border: 1px solid var(--rail-border) !important;
            background: var(--rail-surface) !important;
            color: var(--rail-text) !important;
            font-size: 13px !important;
            font-weight: 600 !important;
            cursor: pointer !important;
            vertical-align: middle !important;
            transition: background 0.15s ease, border-color 0.15s ease !important;
        }
        .rail-item-page-btn:hover {
            background: var(--rail-surface-hover) !important;
        }
        .rail-item-page-btn.rail-is-added {
            border-color: var(--rail-success) !important;
            color: var(--rail-success) !important;
        }
        .rail-item-page-btn svg {
            width: 18px !important;
            height: 18px !important;
            flex-shrink: 0 !important;
        }

        /* Avatar Page "My Lists" Button (Under Avatar Preview) */
        .rail-avatar-lists-btn {
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 7px !important;
            width: 100% !important;
            height: 36px !important;
            margin: 8px 0 4px !important;
            padding: 0 12px !important;
            border-radius: 8px !important;
            border: 1px solid rgba(255, 255, 255, 0.14) !important;
            background: var(--rail-accent) !important;
            color: #ffffff !important;
            font-family: inherit !important;
            font-size: 13.5px !important;
            font-weight: 700 !important;
            line-height: 1 !important;
            text-decoration: none !important;
            cursor: pointer !important;
            box-shadow: 0 2px 8px rgba(51, 95, 255, 0.28) !important;
            box-sizing: border-box !important;
            transition: background 0.15s ease, transform 0.12s ease, box-shadow 0.15s ease !important;
        }
        .rail-avatar-lists-btn:hover {
            background: var(--rail-accent-hover) !important;
            box-shadow: 0 4px 12px rgba(51, 95, 255, 0.38) !important;
            transform: translateY(-1px) !important;
        }
        .rail-avatar-lists-btn:active {
            transform: translateY(0) !important;
        }
        .rail-avatar-lists-btn svg {
            width: 16px !important;
            height: 16px !important;
            flex-shrink: 0 !important;
        }
        .rail-avatar-lists-count {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            min-width: 20px !important;
            height: 19px !important;
            padding: 0 6px !important;
            border-radius: 999px !important;
            background: rgba(0, 0, 0, 0.24) !important;
            color: #ffffff !important;
            font-size: 11px !important;
            font-weight: 800 !important;
            line-height: 1 !important;
        }
        .rail-avatar-lists-count:empty {
            display: none !important;
        }

        /* Avatar Page Tile Hover Button (top-left, hover-only on desktop) */
        .rail-tile-btn {
            position: absolute !important;
            top: 6px !important;
            left: 6px !important;
            z-index: 26 !important;
            width: 26px !important;
            height: 26px !important;
            padding: 0 !important;
            border-radius: 6px !important;
            border: 1px solid rgba(255, 255, 255, 0.2) !important;
            background: rgba(20, 22, 26, 0.85) !important;
            color: #ffffff !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            cursor: pointer !important;
            opacity: 0 !important;
            transition: opacity 0.15s ease, background 0.15s ease, transform 0.12s ease !important;
        }
        .item-card-container:hover .rail-tile-btn,
        .list-item:hover .rail-tile-btn,
        .rail-tile-btn:focus {
            opacity: 1 !important;
        }
        @media (hover: none) {
            .rail-tile-btn {
                opacity: 0.85 !important;
            }
        }
        .rail-tile-btn.rail-is-added {
            background: rgba(2, 183, 87, 0.92) !important;
            border-color: rgba(255, 255, 255, 0.35) !important;
        }
        .rail-tile-btn:hover {
            transform: scale(1.06) !important;
        }
        .rail-tile-btn svg {
            width: 15px !important;
            height: 15px !important;
        }

        /* Avatar Page Unlisted Tile Highlight Mode */
        body.rail-highlight-unlisted-mode .rail-tile-unlisted {
            position: relative !important;
        }
        body.rail-highlight-unlisted-mode .rail-tile-unlisted::before {
            content: '' !important;
            display: block !important;
            position: absolute !important;
            inset: 0 !important;
            width: 100% !important;
            height: 100% !important;
            z-index: 19 !important;
            opacity: 1 !important;
            visibility: visible !important;
            transition: none !important;
            border: 2.5px solid var(--rail-warn) !important;
            border-radius: 8px !important;
            background: rgba(245, 158, 11, 0.14) !important;
            box-shadow: inset 0 0 12px rgba(245, 158, 11, 0.32) !important;
            pointer-events: none !important;
            box-sizing: border-box !important;
        }

        /* Popovers (Add-to-List, Cache, Data Dropdown) */
        .rail-popover {
            position: fixed !important;
            z-index: 100020 !important;
            width: 290px !important;
            max-width: calc(100vw - 24px) !important;
            background: var(--rail-bg) !important;
            color: var(--rail-text) !important;
            border: 1px solid var(--rail-border) !important;
            border-radius: 10px !important;
            box-shadow: var(--rail-shadow) !important;
            padding: 12px !important;
            font-family: inherit !important;
            box-sizing: border-box !important;
        }
        .rail-popover.rail-data-popover {
            width: 265px !important;
            padding: 8px !important;
        }
        .rail-popover-header {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            margin-bottom: 4px !important;
        }
        .rail-popover-title {
            font-size: 15px !important;
            font-weight: 700 !important;
            margin: 0 !important;
        }
        .rail-popover-sub {
            font-size: 12px !important;
            color: var(--rail-muted) !important;
            margin: 0 0 8px 0 !important;
        }
        .rail-popover-search-wrap {
            margin-bottom: 8px !important;
        }
        .rail-popover-search-wrap .rail-input {
            width: 100% !important;
        }
        .rail-recent-section {
            margin-bottom: 8px !important;
            padding-bottom: 8px !important;
            border-bottom: 1px solid var(--rail-border) !important;
        }
        .rail-recent-label {
            font-size: 10.5px !important;
            font-weight: 700 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.04em !important;
            color: var(--rail-muted) !important;
            padding: 0 4px 4px !important;
        }
        .rail-sidebar-search-wrap {
            padding: 8px 10px 0 !important;
            flex-shrink: 0 !important;
        }
        .rail-sidebar-search-wrap .rail-input {
            width: 100% !important;
        }
        .rail-sidebar-recent-label {
            font-size: 10.5px !important;
            font-weight: 700 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.04em !important;
            color: var(--rail-muted) !important;
            padding: 6px 14px 2px !important;
        }
        .rail-popover-list {
            list-style: none !important;
            margin: 0 !important;
            padding: 0 !important;
            max-height: 260px !important;
            overflow-y: auto !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 4px !important;
        }
        .rail-popover-group-title {
            font-size: 11px !important;
            font-weight: 700 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.04em !important;
            color: var(--rail-muted) !important;
            padding: 6px 4px 2px !important;
        }
        .rail-popover-group-items {
            list-style: none !important;
            margin: 0 0 4px 10px !important;
            padding: 0 !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 3px !important;
        }
        .rail-popover-row {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            width: 100% !important;
            padding: 7px 8px !important;
            border-radius: 6px !important;
            border: none !important;
            background: var(--rail-surface) !important;
            color: var(--rail-text) !important;
            font-size: 13px !important;
            font-weight: 600 !important;
            cursor: pointer !important;
            text-align: left !important;
            gap: 8px !important;
        }
        .rail-popover-row:hover {
            background: var(--rail-surface-hover) !important;
        }
        .rail-popover-row-name {
            flex: 1 !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            white-space: nowrap !important;
        }
        .rail-popover-row-count {
            font-size: 11px !important;
            color: var(--rail-muted) !important;
            font-weight: 500 !important;
        }
        .rail-popover-row svg {
            width: 20px !important;
            height: 20px !important;
            flex-shrink: 0 !important;
        }
        .rail-popover-row.rail-checked svg {
            color: var(--rail-success) !important;
        }
        .rail-popover-create {
            margin-top: 10px !important;
            padding-top: 10px !important;
            border-top: 1px solid var(--rail-border) !important;
        }
        .rail-popover-create-row {
            display: flex !important;
            gap: 6px !important;
            margin-top: 6px !important;
        }
        .rail-cache-presets {
            display: grid !important;
            grid-template-columns: repeat(3, 1fr) !important;
            gap: 6px !important;
            margin-bottom: 10px !important;
        }
        .rail-menu-item {
            display: flex !important;
            align-items: center !important;
            gap: 9px !important;
            width: 100% !important;
            padding: 8px 10px !important;
            border-radius: 6px !important;
            border: none !important;
            background: transparent !important;
            color: var(--rail-text) !important;
            font-size: 13px !important;
            font-weight: 600 !important;
            cursor: pointer !important;
            text-align: left !important;
            box-sizing: border-box !important;
        }
        .rail-menu-item:hover:not(:disabled) {
            background: var(--rail-surface-hover) !important;
        }
        .rail-menu-item:disabled {
            opacity: 0.4 !important;
            cursor: not-allowed !important;
        }
        .rail-menu-item svg {
            width: 16px !important;
            height: 16px !important;
            flex-shrink: 0 !important;
        }
        .rail-menu-item.rail-menu-danger {
            color: var(--rail-danger) !important;
        }
        .rail-menu-item.rail-menu-danger:hover:not(:disabled) {
            background: rgba(229, 72, 77, 0.16) !important;
        }
        .rail-menu-divider {
            height: 1px !important;
            background: var(--rail-border) !important;
            margin: 6px 2px !important;
        }
        .rail-confirm-box {
            padding: 8px !important;
            border-radius: 7px !important;
            background: rgba(229, 72, 77, 0.12) !important;
            border: 1px solid rgba(229, 72, 77, 0.4) !important;
            font-size: 12px !important;
            line-height: 1.4 !important;
            color: var(--rail-text) !important;
        }
        .rail-confirm-actions {
            display: flex !important;
            gap: 6px !important;
            margin-top: 8px !important;
        }

        /* Shared Inputs & Buttons */
        .rail-input {
            flex: 1 !important;
            min-width: 0 !important;
            padding: 6px 10px !important;
            border-radius: 6px !important;
            border: 1px solid var(--rail-border) !important;
            background: var(--rail-surface) !important;
            color: var(--rail-text) !important;
            font-size: 13px !important;
            outline: none !important;
            box-sizing: border-box !important;
        }
        .rail-field {
            position: relative !important;
            display: flex !important;
            min-width: 0 !important;
        }
        .rail-field > .rail-input {
            width: 100% !important;
            padding-right: 36px !important;
        }
        .rail-whole-words {
            position: absolute !important;
            top: 50% !important;
            right: 5px !important;
            transform: translateY(-50%) !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            width: 24px !important;
            height: 22px !important;
            margin: 0 !important;
            padding: 0 !important;
            border: 0 !important;
            border-radius: 5px !important;
            background: transparent !important;
            color: var(--rail-muted) !important;
            cursor: pointer !important;
        }
        .rail-whole-words[hidden] {
            display: none !important;
        }
        .rail-whole-words svg {
            width: 17px !important;
            height: 17px !important;
        }
        .rail-whole-words:hover {
            background: var(--rail-surface-hover) !important;
            color: var(--rail-text) !important;
        }
        .rail-whole-words[aria-checked="true"] {
            background: var(--rail-accent) !important;
            color: #ffffff !important;
        }
        .rail-search-field {
            flex: 1 1 210px !important;
            max-width: 210px !important;
        }
        .rail-input:focus {
            border-color: var(--rail-accent) !important;
        }
        .rail-input.rail-input-active {
            border-color: var(--rail-accent) !important;
            background: rgba(51, 95, 255, 0.16) !important;
            font-weight: 700 !important;
        }
        .rail-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 5px !important;
            padding: 6px 11px !important;
            border-radius: 6px !important;
            border: 1px solid var(--rail-border) !important;
            background: var(--rail-surface) !important;
            color: var(--rail-text) !important;
            font-size: 12.5px !important;
            font-weight: 600 !important;
            cursor: pointer !important;
            white-space: nowrap !important;
        }
        .rail-btn:hover:not(:disabled) {
            background: var(--rail-surface-hover) !important;
        }
        .rail-btn:disabled {
            opacity: 0.45 !important;
            cursor: not-allowed !important;
        }
        .rail-btn-primary {
            background: var(--rail-accent) !important;
            border-color: var(--rail-accent) !important;
            color: #ffffff !important;
        }
        .rail-btn-primary:hover:not(:disabled) {
            background: var(--rail-accent-hover) !important;
        }
        .rail-btn-danger {
            background: var(--rail-danger) !important;
            border-color: var(--rail-danger) !important;
            color: #ffffff !important;
        }
        .rail-btn-active {
            border-color: var(--rail-accent) !important;
            color: #ffffff !important;
            background: var(--rail-accent) !important;
        }
        .rail-btn-warn-active {
            border-color: var(--rail-warn) !important;
            color: #111317 !important;
            background: var(--rail-warn) !important;
        }
        .rail-btn svg {
            width: 15px !important;
            height: 15px !important;
            flex-shrink: 0 !important;
        }
        .rail-icon-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            width: 32px !important;
            height: 32px !important;
            padding: 0 !important;
            border-radius: 7px !important;
            border: 1px solid transparent !important;
            background: transparent !important;
            color: var(--rail-muted) !important;
            cursor: pointer !important;
            flex-shrink: 0 !important;
        }
        .rail-icon-btn:hover {
            background: var(--rail-surface-hover) !important;
            border-color: var(--rail-border) !important;
            color: var(--rail-text) !important;
        }
        .rail-icon-btn svg {
            width: 18px !important;
            height: 18px !important;
        }

        /* Main Lists Manager Modal */
        .rail-backdrop,
        .rail-sidebar-scroll,
        .rail-grid-scroll,
        .rail-popover-list {
            overscroll-behavior: contain !important;
        }
        .rail-backdrop {
            position: fixed !important;
            inset: 0 !important;
            z-index: 100000 !important;
            background: rgba(0, 0, 0, 0.65) !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            padding: 16px !important;
            box-sizing: border-box !important;
        }
        .rail-modal {
            width: 1080px !important;
            max-width: 100% !important;
            height: 82vh !important;
            max-height: 780px !important;
            background: var(--rail-bg) !important;
            color: var(--rail-text) !important;
            border: 1px solid var(--rail-border) !important;
            border-radius: 12px !important;
            box-shadow: var(--rail-shadow) !important;
            display: flex !important;
            flex-direction: column !important;
            overflow: hidden !important;
            font-family: inherit !important;
        }
        .rail-modal-header {
            display: flex !important;
            flex-wrap: wrap !important;
            align-items: center !important;
            gap: 8px !important;
            padding: 12px 16px !important;
            border-bottom: 1px solid var(--rail-border) !important;
            flex-shrink: 0 !important;
        }
        .rail-modal-title {
            font-size: 16px !important;
            font-weight: 800 !important;
            margin: 0 !important;
            display: inline-flex !important;
            align-items: center !important;
            gap: 8px !important;
            margin-right: auto !important;
        }
        .rail-modal-title svg {
            width: 20px !important;
            height: 20px !important;
        }
        .rail-import-banner {
            display: flex !important;
            flex-wrap: wrap !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 10px !important;
            padding: 10px 16px !important;
            background: rgba(51, 95, 255, 0.16) !important;
            border-bottom: 1px solid var(--rail-border) !important;
            font-size: 13px !important;
        }
        .rail-modal-body {
            display: flex !important;
            flex: 1 !important;
            min-height: 0 !important;
            overflow: hidden !important;
        }
        .rail-sidebar {
            width: 288px !important;
            flex-shrink: 0 !important;
            border-right: 1px solid var(--rail-border) !important;
            display: flex !important;
            flex-direction: column !important;
            overflow: hidden !important;
        }
        .rail-sidebar-body {
            flex: 1 !important;
            min-height: 0 !important;
            display: flex !important;
            position: relative !important;
            overflow: hidden !important;
        }
        .rail-sidebar-scroll {
            flex: 1 !important;
            min-width: 0 !important;
            overflow-y: auto !important;
            padding: 0 0 10px 0 !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 4px !important;
            scrollbar-width: none !important;
            -ms-overflow-style: none !important;
        }
        .rail-sidebar-scroll::-webkit-scrollbar {
            display: none !important;
        }
        .rail-sidebar-scroll > :first-child {
            margin-top: 8px !important;
        }
        .rail-sidebar-track {
            width: 20px !important;
            flex-shrink: 0 !important;
            position: relative !important;
            background: rgba(255, 255, 255, 0.03) !important;
            border-left: 1px solid var(--rail-border) !important;
            touch-action: none !important;
            user-select: none !important;
            -webkit-user-select: none !important;
            cursor: pointer !important;
            box-sizing: border-box !important;
        }
        body.light-theme .rail-sidebar-track {
            background: rgba(0, 0, 0, 0.03) !important;
        }
        .rail-sidebar-track.rail-track-hidden {
            display: none !important;
        }
        .rail-sidebar.rail-org-active .rail-sidebar-track {
            background: rgba(51, 95, 255, 0.08) !important;
        }
        .rail-sidebar-thumb {
            position: absolute !important;
            left: 3px !important;
            right: 3px !important;
            top: 0 !important;
            min-height: 36px !important;
            border-radius: 999px !important;
            background: rgba(156, 163, 175, 0.45) !important;
            cursor: grab !important;
            transition: background 0.12s ease !important;
            will-change: transform !important;
        }
        .rail-sidebar.rail-org-active .rail-sidebar-thumb {
            background: rgba(156, 163, 175, 0.65) !important;
        }
        .rail-sidebar-track:hover .rail-sidebar-thumb {
            background: rgba(156, 163, 175, 0.78) !important;
        }
        .rail-sidebar-track.rail-track-dragging .rail-sidebar-thumb {
            background: var(--rail-accent) !important;
            cursor: grabbing !important;
        }
        @media (max-width: 720px), (hover: none) {
            .rail-sidebar-track {
                width: 28px !important;
            }
            .rail-sidebar-thumb {
                left: 4px !important;
                right: 4px !important;
                min-height: 44px !important;
            }
        }
        .rail-sidebar-footer {
            padding: 10px !important;
            border-top: 1px solid var(--rail-border) !important;
            display: flex !important;
            gap: 6px !important;
        }
        .rail-org-hint {
            font-size: 11px !important;
            color: var(--rail-muted) !important;
            background: var(--rail-surface) !important;
            border: 1px solid var(--rail-border) !important;
            border-radius: 6px !important;
            padding: 6px 8px !important;
            margin: 0 10px 4px 10px !important;
            line-height: 1.35 !important;
        }

        /* Sidebar Groups, Sticky Headers & Pointer Drag-and-Drop States */
        body.rail-is-dragging,
        body.rail-is-dragging * {
            cursor: grabbing !important;
            user-select: none !important;
            -webkit-user-select: none !important;
        }
        .rail-drag-ghost {
            position: fixed !important;
            z-index: 100060 !important;
            pointer-events: none !important;
            padding: 7px 11px !important;
            border-radius: 8px !important;
            background: var(--rail-bg) !important;
            color: var(--rail-text) !important;
            border: 1.5px solid var(--rail-accent) !important;
            box-shadow: var(--rail-shadow) !important;
            font-size: 12.5px !important;
            font-weight: 700 !important;
            max-width: 240px !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 2px !important;
            transform: translate(14px, 14px) !important;
        }
        .rail-drag-ghost.rail-ghost-invalid {
            border-color: var(--rail-border) !important;
        }
        .rail-drag-ghost-title {
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            white-space: nowrap !important;
        }
        .rail-drag-ghost-hint {
            font-size: 11px !important;
            font-weight: 500 !important;
            color: var(--rail-muted) !important;
        }
        .rail-nav-group {
            position: relative !important;
            margin: 6px 0 0 0 !important;
            padding: 0 !important;
            transition: opacity 0.12s ease !important;
        }
        .rail-nav-group.rail-dragging {
            opacity: 0.4 !important;
        }
        .rail-nav-group.rail-drop-group-before::before,
        .rail-nav-group.rail-drop-group-after::after {
            content: '' !important;
            position: absolute !important;
            left: 8px !important;
            right: 8px !important;
            height: 3px !important;
            background: var(--rail-accent) !important;
            border-radius: 2px !important;
            pointer-events: none !important;
            z-index: 15 !important;
        }
        .rail-nav-group.rail-drop-group-before::before { top: -2px !important; }
        .rail-nav-group.rail-drop-group-after::after { bottom: -2px !important; }
        .rail-nav-group-head {
            min-height: 39px !important;
            box-sizing: border-box !important;
            position: sticky !important;
            top: 0 !important;
            z-index: 10 !important;
            background: var(--rail-bg) !important;
            display: flex !important;
            align-items: center !important;
            gap: 6px !important;
            padding: 7px 12px !important;
            margin: 0 !important;
            font-size: 11.5px !important;
            font-weight: 700 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.04em !important;
            color: var(--rail-muted) !important;
            border-bottom: 1px solid var(--rail-border) !important;
            box-shadow: 0 -4px 0 var(--rail-bg) !important;
            cursor: pointer !important;
        }
        .rail-nav-group-head:hover {
            background: var(--rail-surface) !important;
            color: var(--rail-text) !important;
        }
        .rail-nav-group-head.rail-draggable {
            cursor: grab !important;
            touch-action: none !important;
        }
        .rail-nav-group-head.rail-draggable:hover {
            background: var(--rail-surface) !important;
            color: var(--rail-text) !important;
        }
        .rail-nav-group-head svg {
            width: 14px !important;
            height: 14px !important;
            flex-shrink: 0 !important;
        }
        .rail-nav-group-children {
            padding: 4px 10px 2px 18px !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 3px !important;
        }
        .rail-empty-group-drop {
            border: 1.5px dashed var(--rail-border) !important;
            border-radius: 6px !important;
            padding: 7px 10px !important;
            font-size: 11.5px !important;
            color: var(--rail-muted) !important;
            text-align: center !important;
            transition: border-color 0.12s ease, background 0.12s ease, color 0.12s ease !important;
        }
        .rail-empty-group-drop.rail-drop-into {
            border-color: var(--rail-accent) !important;
            background: rgba(51, 95, 255, 0.18) !important;
            color: var(--rail-text) !important;
        }
        .rail-nav-item {
            min-height: 40px !important;
            position: relative !important;
            display: flex !important;
            align-items: center !important;
            gap: 6px !important;
            padding: 7px 8px !important;
            border-radius: 7px !important;
            cursor: pointer !important;
            font-size: 13px !important;
            font-weight: 600 !important;
            color: var(--rail-text) !important;
            background: transparent !important;
            border: 1px solid transparent !important;
            text-align: left !important;
            width: 100% !important;
            box-sizing: border-box !important;
            transition: background 0.1s ease, opacity 0.12s ease !important;
        }
        .rail-sidebar-scroll > .rail-nav-item {
            width: calc(100% - 20px) !important;
            margin-left: 10px !important;
            margin-right: 10px !important;
        }
        .rail-nav-item.rail-draggable {
            cursor: grab !important;
            touch-action: none !important;
        }
        .rail-nav-item.rail-dragging {
            opacity: 0.38 !important;
        }
        .rail-nav-item.rail-drop-before::before,
        .rail-nav-item.rail-drop-after::after {
            content: '' !important;
            position: absolute !important;
            left: 4px !important;
            right: 4px !important;
            height: 2.5px !important;
            background: var(--rail-accent) !important;
            border-radius: 2px !important;
            pointer-events: none !important;
        }
        .rail-nav-item.rail-drop-before::before { top: -2px !important; }
        .rail-nav-item.rail-drop-after::after { bottom: -2px !important; }
        .rail-nav-item:hover {
            background: var(--rail-surface) !important;
        }
        .rail-nav-item.rail-active {
            background: var(--rail-surface-hover) !important;
            border-color: var(--rail-accent) !important;
        }
        .rail-drag-handle {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            color: var(--rail-muted) !important;
            flex-shrink: 0 !important;
            opacity: 0.75 !important;
        }
        .rail-drag-handle svg {
            width: 14px !important;
            height: 14px !important;
        }
        .rail-nav-name {
            flex: 1 !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            white-space: nowrap !important;
        }
        .rail-nav-badge {
            font-size: 11px !important;
            padding: 1px 6px !important;
            border-radius: 999px !important;
            background: var(--rail-surface) !important;
            color: var(--rail-muted) !important;
            flex-shrink: 0 !important;
        }
        .rail-org-controls {
            display: flex !important;
            align-items: center !important;
            gap: 4px !important;
            flex-shrink: 0 !important;
        }
        .rail-org-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            width: 24px !important;
            height: 24px !important;
            padding: 0 !important;
            border: 1px solid var(--rail-border) !important;
            background: var(--rail-surface) !important;
            color: var(--rail-text) !important;
            border-radius: 5px !important;
            cursor: pointer !important;
            flex-shrink: 0 !important;
        }
        .rail-org-btn svg {
            width: 14px !important;
            height: 14px !important;
        }
        .rail-org-btn:hover {
            background: var(--rail-surface-hover) !important;
        }
        .rail-org-btn.rail-del:hover {
            background: var(--rail-danger) !important;
            border-color: var(--rail-danger) !important;
            color: #ffffff !important;
        }
        .rail-org-btn.rail-org-blocked {
            background: var(--rail-warn) !important;
            border-color: var(--rail-warn) !important;
            color: #111317 !important;
        }
        .rail-org-btn.rail-org-blocked:hover {
            filter: brightness(1.08) !important;
        }
        .rail-org-btn.rail-org-partial {
            border-color: var(--rail-warn) !important;
            color: var(--rail-warn) !important;
        }

        /* Collapsible Groups & Group Toolbars */
        .rail-group-toolbar {
            display: flex !important;
            align-items: center !important;
            gap: 6px !important;
            flex-shrink: 0 !important;
        }
        .rail-group-toolbar.rail-popover-toolbar {
            margin-bottom: 8px !important;
        }
        .rail-group-toolbar.rail-sidebar-toolbar {
            padding: 8px 10px !important;
            border-bottom: 1px solid var(--rail-border) !important;
        }
        .rail-mini-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 4px !important;
            padding: 4px 8px !important;
            border-radius: 5px !important;
            border: 1px solid var(--rail-border) !important;
            background: var(--rail-surface) !important;
            color: var(--rail-text) !important;
            font-size: 11px !important;
            font-weight: 600 !important;
            cursor: pointer !important;
            white-space: nowrap !important;
            flex: 1 !important;
        }
        .rail-mini-btn:hover {
            background: var(--rail-surface-hover) !important;
        }
        .rail-mini-btn.rail-btn-active {
            border-color: var(--rail-accent) !important;
            background: var(--rail-accent) !important;
            color: #ffffff !important;
        }
        .rail-group-chevron {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            flex-shrink: 0 !important;
            transition: transform 0.14s ease !important;
        }
        .rail-group-chevron svg {
            width: 14px !important;
            height: 14px !important;
        }
        .rail-popover-group-head {
            display: flex !important;
            align-items: center !important;
            gap: 5px !important;
            width: 100% !important;
            padding: 5px 6px !important;
            margin: 2px 0 !important;
            border: none !important;
            border-radius: 6px !important;
            background: transparent !important;
            color: var(--rail-muted) !important;
            font-size: 11px !important;
            font-weight: 700 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.04em !important;
            cursor: pointer !important;
            text-align: left !important;
            box-sizing: border-box !important;
        }
        .rail-popover-group-head:hover {
            background: var(--rail-surface) !important;
            color: var(--rail-text) !important;
        }
        .rail-popover-group-name {
            flex: 1 !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            white-space: nowrap !important;
        }
        .rail-popover-group-badge {
            font-size: 10.5px !important;
            padding: 1px 6px !important;
            border-radius: 999px !important;
            background: var(--rail-surface) !important;
            color: var(--rail-muted) !important;
            font-weight: 600 !important;
            flex-shrink: 0 !important;
        }
        .rail-popover-group-badge.rail-badge-checked {
            background: rgba(2, 183, 87, 0.2) !important;
            color: var(--rail-success) !important;
        }
        .rail-popover-group.rail-collapsed .rail-popover-group-items,
        .rail-nav-group.rail-collapsed .rail-nav-group-children {
            display: none !important;
        }
        .rail-popover-group.rail-collapsed .rail-group-chevron,
        .rail-nav-group.rail-collapsed .rail-group-chevron {
            transform: rotate(-90deg) !important;
        }
        .rail-nav-group.rail-collapsed.rail-has-active .rail-nav-group-head {
            color: var(--rail-text) !important;
            border-left: 3px solid var(--rail-accent) !important;
            padding-left: 9px !important;
        }
        .rail-nav-group-head.rail-drop-into {
            background: rgba(51, 95, 255, 0.22) !important;
            color: var(--rail-text) !important;
            box-shadow: 0 -4px 0 var(--rail-bg), inset 0 0 0 1.5px var(--rail-accent) !important;
        }
        .rail-nav-group-count {
            font-size: 10.5px !important;
            padding: 1px 6px !important;
            border-radius: 999px !important;
            background: var(--rail-surface) !important;
            color: var(--rail-muted) !important;
            margin-left: auto !important;
            flex-shrink: 0 !important;
        }

        /* Main Content Virtualized Grid */
        .rail-content {
            flex: 1 !important;
            display: flex !important;
            flex-direction: column !important;
            min-width: 0 !important;
            overflow: hidden !important;
        }
        .rail-content-bar {
            display: flex !important;
            flex-wrap: wrap !important;
            align-items: center !important;
            gap: 8px !important;
            padding: 10px 16px !important;
            border-bottom: 1px solid var(--rail-border) !important;
            flex-shrink: 0 !important;
        }
        .rail-content-title {
            font-size: 15px !important;
            font-weight: 700 !important;
            margin-right: auto !important;
        }
        .rail-grid-scroll {
            flex: 1 !important;
            overflow-y: auto !important;
            padding: 14px 16px !important;
            box-sizing: border-box !important;
        }
        .rail-vspacer {
            position: relative !important;
            width: 100% !important;
        }
        .rail-vspacer > .rail-card {
            position: absolute !important;
        }
        .rail-card {
            position: relative !important;
            background: var(--rail-surface) !important;
            border: 2px solid transparent !important;
            border-radius: 10px !important;
            overflow: hidden !important;
            cursor: pointer !important;
            display: flex !important;
            flex-direction: column !important;
            box-sizing: border-box !important;
            transition: transform 0.12s ease, border-color 0.15s ease !important;
        }
        .rail-card:hover {
            transform: translateY(-2px) !important;
            border-color: var(--rail-border) !important;
        }
        .rail-card.rail-worn {
            border-color: var(--rail-success) !important;
        }
        .rail-card.rail-busy {
            opacity: 0.6 !important;
            pointer-events: none !important;
        }
        .rail-card-link,
        .rail-card-link:hover,
        .rail-card-link:visited,
        .rail-card-link:focus {
            display: flex !important;
            flex-direction: column !important;
            flex: 1 !important;
            min-height: 0 !important;
            width: 100% !important;
            height: 100% !important;
            color: inherit !important;
            text-decoration: none !important;
        }
        .rail-card-thumb {
            position: relative !important;
            width: 100% !important;
            flex: 1 !important;
            min-height: 0 !important;
            background: rgba(128, 128, 128, 0.12) !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            overflow: hidden !important;
        }
        .rail-card-thumb img {
            width: 100% !important;
            height: 100% !important;
            object-fit: contain !important;
            display: block !important;
        }
        .rail-worn-badge {
            position: absolute !important;
            top: 6px !important;
            left: 6px !important;
            width: 22px !important;
            height: 22px !important;
            border-radius: 50% !important;
            background: var(--rail-success) !important;
            color: #ffffff !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45) !important;
        }
        .rail-worn-badge svg {
            width: 13px !important;
            height: 13px !important;
        }
        .rail-type-tag {
            position: absolute !important;
            bottom: 6px !important;
            left: 6px !important;
            font-size: 10px !important;
            font-weight: 700 !important;
            padding: 2px 6px !important;
            border-radius: 4px !important;
            background: rgba(0, 0, 0, 0.72) !important;
            color: #fff !important;
        }
        .rail-card-actions {
            z-index: 3 !important;
            position: absolute !important;
            top: 6px !important;
            right: 6px !important;
            display: flex !important;
            gap: 4px !important;
            opacity: 0 !important;
            transition: opacity 0.15s ease !important;
        }
        .rail-card:hover .rail-card-actions {
            opacity: 1 !important;
        }
        @media (hover: none) {
            .rail-card-actions {
                opacity: 1 !important;
            }
        }
        .rail-card-act-btn {
            width: 26px !important;
            height: 26px !important;
            padding: 0 !important;
            border-radius: 6px !important;
            border: none !important;
            background: rgba(20, 22, 26, 0.88) !important;
            color: #ffffff !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            cursor: pointer !important;
        }
        .rail-card-act-btn:hover {
            background: var(--rail-accent) !important;
        }
        .rail-card-act-btn.rail-act-del:hover {
            background: var(--rail-danger) !important;
        }
        .rail-card-act-btn svg {
            width: 15px !important;
            height: 15px !important;
        }
        .rail-card-caption {
            height: 34px !important;
            line-height: 34px !important;
            padding: 0 8px !important;
            font-size: 12px !important;
            font-weight: 600 !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            white-space: nowrap !important;
            flex-shrink: 0 !important;
            box-sizing: border-box !important;
        }
        .rail-empty {
            text-align: center !important;
            padding: 48px 20px !important;
            color: var(--rail-muted) !important;
            font-size: 14px !important;
        }

        /* Toast */
        .rail-toast {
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
            border: 2px solid var(--rail-accent) !important;
            font-size: 13.5px !important;
            font-weight: 700 !important;
            text-align: center !important;
            line-height: 1.35 !important;
            box-shadow: 0 8px 28px rgba(0, 0, 0, 0.65) !important;
            pointer-events: none !important;
            box-sizing: border-box !important;
            animation: rail-toast-in 0.18s ease !important;
        }
        .rail-toast.rail-toast-success { border-color: var(--rail-success) !important; }
        .rail-toast.rail-toast-error { border-color: var(--rail-danger) !important; }
        @keyframes rail-toast-in {
            from { opacity: 0; transform: translate(-50%, -8px); }
            to { opacity: 1; transform: translate(-50%, 0); }
        }

        /* Unfavorite Select Mode (Avatar Page + My Lists Modal) */
        body.rail-unfav-mode .rail-tile-btn,
        body.rail-unfav-mode .rail-card-actions {
            display: none !important;
        }
        body.rail-unfav-mode #avatar-web-app .item-card-container {
            cursor: pointer !important;
        }
        body.rail-unfav-mode .item-card-container.rail-unfav-selected .item-card-thumb-container {
            position: relative !important;
        }
        body.rail-unfav-mode .item-card-container.rail-unfav-selected .item-card-thumb-container::before {
            content: '' !important;
            display: block !important;
            position: absolute !important;
            inset: 0 !important;
            width: 100% !important;
            height: 100% !important;
            z-index: 27 !important;
            opacity: 1 !important;
            visibility: visible !important;
            transition: none !important;
            border: 2.5px solid var(--rail-danger) !important;
            border-radius: 8px !important;
            background: rgba(229, 72, 77, 0.18) !important;
            box-shadow: none !important;
            pointer-events: none !important;
            box-sizing: border-box !important;
        }
        .rail-card.rail-unfav-selected {
            border-color: var(--rail-danger) !important;
        }
        .rail-card.rail-unfav-selected .rail-card-thumb::after {
            content: '' !important;
            position: absolute !important;
            inset: 0 !important;
            background: rgba(229, 72, 77, 0.18) !important;
            pointer-events: none !important;
        }
        .rail-unfav-flash {
            position: absolute !important;
            bottom: 6px !important;
            right: 6px !important;
            z-index: 29 !important;
            padding: 3px 7px !important;
            border-radius: 999px !important;
            background: rgba(2, 183, 87, 0.95) !important;
            color: #ffffff !important;
            font-size: 10.5px !important;
            font-weight: 800 !important;
            line-height: 1.2 !important;
            pointer-events: none !important;
            box-shadow: 0 2px 6px rgba(0, 0, 0, 0.5) !important;
            white-space: nowrap !important;
        }
        .rail-unfav-flash.rail-flash-warn {
            background: rgba(245, 158, 11, 0.96) !important;
            color: #111317 !important;
        }
        .rail-unfav-flash.rail-flash-error {
            background: rgba(229, 72, 77, 0.95) !important;
        }
        .rail-unfav-bar.rail-unfav-rate-limited {
            border-color: var(--rail-warn) !important;
        }
        .rail-unfav-bar.rail-unfav-rate-limited .rail-unfav-bar-info svg {
            color: var(--rail-warn) !important;
        }

        /* Floating Unfavorite Mode Action Bar */
        .rail-unfav-bar {
            position: fixed !important;
            bottom: 14px !important;
            left: 50% !important;
            transform: translateX(-50%) !important;
            z-index: 100030 !important;
            max-width: calc(100vw - 20px) !important;
            padding: 9px 12px !important;
            border-radius: 12px !important;
            background: var(--rail-bg) !important;
            color: var(--rail-text) !important;
            border: 1.5px solid var(--rail-danger) !important;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.65) !important;
            display: flex !important;
            flex-wrap: wrap !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 8px !important;
            font-family: inherit !important;
            box-sizing: border-box !important;
        }
        .rail-unfav-bar-info {
            display: inline-flex !important;
            align-items: center !important;
            gap: 6px !important;
            font-size: 13px !important;
            font-weight: 700 !important;
            margin-right: 4px !important;
            white-space: nowrap !important;
        }
        .rail-unfav-bar-info svg {
            width: 16px !important;
            height: 16px !important;
            color: var(--rail-danger) !important;
            flex-shrink: 0 !important;
        }
        .rail-unfav-bar-actions {
            display: inline-flex !important;
            align-items: center !important;
            gap: 6px !important;
        }

        /* Floating Unlisted Mode Indicator Pill */
        .rail-unlisted-bar {
            position: fixed !important;
            bottom: 14px !important;
            left: 50% !important;
            transform: translateX(-50%) !important;
            z-index: 100029 !important;
            max-width: calc(100vw - 20px) !important;
            padding: 8px 12px !important;
            border-radius: 12px !important;
            background: var(--rail-bg) !important;
            color: var(--rail-text) !important;
            border: 1.5px solid var(--rail-warn) !important;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.65) !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 10px !important;
            font-family: inherit !important;
            box-sizing: border-box !important;
        }
        body.rail-unfav-mode .rail-unlisted-bar {
            bottom: 70px !important;
        }
        .rail-unlisted-bar-info {
            display: inline-flex !important;
            align-items: center !important;
            gap: 6px !important;
            font-size: 13px !important;
            font-weight: 700 !important;
            white-space: nowrap !important;
        }
        .rail-unlisted-bar-info svg {
            width: 16px !important;
            height: 16px !important;
            color: var(--rail-warn) !important;
            flex-shrink: 0 !important;
        }
        .rail-unlisted-bar-actions {
            display: inline-flex !important;
            align-items: center !important;
            gap: 6px !important;
        }

        @media (max-width: 720px) {
            body.rail-unfav-mode .rail-unlisted-bar {
                bottom: 108px !important;
            }
            .rail-modal {
                height: 92vh !important;
                max-height: none !important;
            }
            .rail-modal-body {
                flex-direction: column !important;
            }
            .rail-sidebar {
                width: 100% !important;
                max-height: max(44%, 215px) !important;
                border-right: none !important;
                border-bottom: 1px solid var(--rail-border) !important;
            }
            .rail-sidebar-footer {
                padding: 7px 10px !important;
            }

            .rail-content-bar {
                padding: 8px 12px !important;
            }
            .rail-content-title {
                flex: 1 1 100% !important;
            }
            .rail-quick-add-wrap {
                flex: 1 1 150px !important;
                min-width: 0 !important;
            }
        }

        @media (max-width: 860px) {
            /* Header: title and close on the first row, then buttons, then the filter box */
            .rail-modal-header {
                gap: 7px !important;
                padding: 9px 12px !important;
            }
            .rail-modal-title {
                flex: 1 1 calc(100% - 48px) !important;
                order: -2 !important;
            }
            .rail-modal-close {
                order: -1 !important;
            }
            .rail-modal-header > .rail-btn {
                padding: 6px 8px !important;
                font-size: 12px !important;
            }
            .rail-search-field {
                flex: 1 1 100px !important;
                max-width: none !important;
                order: 1 !important;
            }
            .rail-modal-header > .rail-btn-cache,
            .rail-modal-header > .rail-btn-data {
                order: 2 !important;
            }
        }

        /* Short windows, such as a phone held sideways */
        @media (max-height: 520px) {
            .rail-backdrop {
                padding: 6px !important;
            }
            .rail-modal {
                height: 100% !important;
            }
            .rail-modal-header,
            .rail-content-bar,
            .rail-sidebar-footer {
                padding-top: 6px !important;
                padding-bottom: 6px !important;
            }
        }
    `);

    // =========================================================================
    // 4. UTILITIES, SETTINGS & STORAGE (1:1 Compatible With RoSeal)
    // =========================================================================
    function uid() {
        return (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
            ? crypto.randomUUID()
            : 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
    }

    // Scripts written without spaces between words can't use word edges, so they keep partial matching
    const WORD_CHAR_RE = /[\p{L}\p{N}\p{M}]/u;
    const UNSPACED_SCRIPT_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

    function isSpacedWordChar(ch) {
        return Boolean(ch) && WORD_CHAR_RE.test(ch) && !UNSPACED_SCRIPT_RE.test(ch);
    }

    // Whole-word match: "sign" matches "Stop Sign" but not "Signs" or "Designer"
    function textHasWholeWord(lowerText, lowerQuery) {
        let idx = lowerText.indexOf(lowerQuery);
        if (idx === -1) return false;
        const qChars = Array.from(lowerQuery);
        const checkStart = isSpacedWordChar(qChars[0]);
        const checkEnd = isSpacedWordChar(qChars[qChars.length - 1]);

        while (idx !== -1) {
            const end = idx + lowerQuery.length;
            const before = checkStart ? Array.from(lowerText.slice(Math.max(0, idx - 2), idx)).pop() : '';
            const after = checkEnd ? Array.from(lowerText.slice(end, end + 2))[0] : '';
            if (!isSpacedWordChar(before) && !isSpacedWordChar(after)) return true;
            idx = lowerText.indexOf(lowerQuery, idx + 1);
        }
        return false;
    }

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function loadSettings() {
        try {
            const raw = GM_getValue(SETTINGS_KEY, null);
            const parsed = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : {};
            const days = Number(parsed.cacheDays);
            return {
                cacheDays: Number.isFinite(days) && days >= 0 && days <= 365 ? Math.floor(days) : DEFAULT_CACHE_DAYS,
                groupCollapseMode: parsed.groupCollapseMode === 'collapsed' ? 'collapsed' : 'remember',
                collapsedGroups: Array.isArray(parsed.collapsedGroups)
                    ? parsed.collapsedGroups.filter((id) => typeof id === 'string')
                    : [],
                searchBlockedLists: Array.isArray(parsed.searchBlockedLists)
                    ? parsed.searchBlockedLists.filter((id) => typeof id === 'string')
                    : [],
                lastUsedListId: typeof parsed.lastUsedListId === 'string' ? parsed.lastUsedListId : null,
                wholeWords: parsed.wholeWords === true,
            };
        } catch {
            return {
                cacheDays: DEFAULT_CACHE_DAYS,
                groupCollapseMode: 'remember',
                collapsedGroups: [],
                searchBlockedLists: [],
                lastUsedListId: null,
                wholeWords: false,
            };
        }
    }

    let settings = loadSettings();
    const settingsChangeListeners = new Set();

    function saveSettings(partial) {
        const merged = { ...settings, ...partial };
        const days = Number(merged.cacheDays);
        settings = {
            cacheDays: Number.isFinite(days) && days >= 0 && days <= 365 ? Math.floor(days) : DEFAULT_CACHE_DAYS,
            groupCollapseMode: merged.groupCollapseMode === 'collapsed' ? 'collapsed' : 'remember',
            collapsedGroups: Array.isArray(merged.collapsedGroups)
                ? [...new Set(merged.collapsedGroups.filter((id) => typeof id === 'string'))]
                : [],
            searchBlockedLists: Array.isArray(merged.searchBlockedLists)
                ? [...new Set(merged.searchBlockedLists.filter((id) => typeof id === 'string'))]
                : [],
            lastUsedListId: typeof merged.lastUsedListId === 'string' ? merged.lastUsedListId : null,
            wholeWords: merged.wholeWords === true,
        };
        GM_setValue(SETTINGS_KEY, JSON.stringify(settings));
        settingsChangeListeners.forEach((fn) => fn(settings));
    }

    if (typeof GM_addValueChangeListener === 'function') {
        GM_addValueChangeListener(SETTINGS_KEY, () => {
            settings = loadSettings();
            settingsChangeListeners.forEach((fn) => fn(settings));
        });
    }

    function textMatchesSearch(text, lowerQuery) {
        const lowerText = String(text || '').toLowerCase();
        return settings.wholeWords ? textHasWholeWord(lowerText, lowerQuery) : lowerText.includes(lowerQuery);
    }

    function syncWholeWordsButtons(root) {
        root.querySelectorAll('.rail-whole-words').forEach((btn) => {
            btn.setAttribute('aria-checked', String(settings.wholeWords));
            btn.title = `Whole words: ${settings.wholeWords ? 'On' : 'Off'}\nOn: "hat" finds My Hat List, but not Hats or Chat.\nOff: it finds all three.\nApplies to every search box in Item Lists.`;
        });
    }

    function bindWholeWordsButtons(root, onToggle) {
        syncWholeWordsButtons(root);
        root.querySelectorAll('.rail-whole-words').forEach((btn) => {
            btn.addEventListener('mousedown', (e) => e.preventDefault()); // keep typing in the search box
            btn.addEventListener('click', () => {
                saveSettings({ wholeWords: !settings.wholeWords });
                onToggle?.();
            });
        });
    }

    function getCacheTtlMs() {
        return settings.cacheDays === 0 ? Infinity : settings.cacheDays * 24 * 60 * 60 * 1000;
    }

    function formatCacheLabel() {
        return settings.cacheDays === 0 ? 'Cache: Forever' : `Cache: ${settings.cacheDays}d`;
    }

    function normalizeStorageData(raw) {
        if (!raw || typeof raw !== 'object') return { lists: [] };

        let sourceLists = null;
        if (raw.avatarItemLists && Array.isArray(raw.avatarItemLists.lists)) {
            sourceLists = raw.avatarItemLists.lists;
        } else if (Array.isArray(raw.lists)) {
            sourceLists = raw.lists;
        } else if (Array.isArray(raw)) {
            sourceLists = raw;
        }
        if (!sourceLists) return { lists: [] };

        const normalizeItem = (it) => {
            if (!it || typeof it !== 'object') return null;
            const id = Number(it.id);
            if (!Number.isFinite(id) || id <= 0) return null;
            const type = it.type === 'UserOutfit' ? 'UserOutfit' : 'Asset';
            return { id, type };
        };

        const normalizeList = (l) => {
            if (!l || typeof l !== 'object') return null;
            const items = Array.isArray(l.items) ? l.items.map(normalizeItem).filter(Boolean) : [];
            const seen = new Set();
            const deduped = items.filter((it) => {
                const k = `${it.type}_${it.id}`;
                if (seen.has(k)) return false;
                seen.add(k);
                return true;
            });
            return {
                type: 'List',
                id: typeof l.id === 'string' && l.id ? l.id : uid(),
                name: String(l.name || 'Unnamed List').slice(0, MAX_NAME_LENGTH),
                items: deduped,
            };
        };

        const normalized = [];
        for (const entry of sourceLists) {
            if (!entry || typeof entry !== 'object') continue;
            if (entry.type === 'Group') {
                const subLists = Array.isArray(entry.items)
                    ? entry.items.map(normalizeList).filter(Boolean)
                    : [];
                normalized.push({
                    type: 'Group',
                    id: typeof entry.id === 'string' && entry.id ? entry.id : uid(),
                    name: entry.isDefault ? 'Unsorted' : String(entry.name || 'Unnamed Group').slice(0, MAX_NAME_LENGTH),
                    isDefault: Boolean(entry.isDefault) || undefined,
                    items: subLists,
                });
            } else {
                const list = normalizeList(entry);
                if (list) normalized.push(list);
            }
        }
        return { lists: normalized };
    }

    function loadData() {
        try {
            const raw = GM_getValue(STORAGE_KEY, null);
            if (!raw) return { lists: [] };
            return normalizeStorageData(typeof raw === 'string' ? JSON.parse(raw) : raw);
        } catch {
            return { lists: [] };
        }
    }

    let stateData = loadData();
    let itemListCountMap = new Map();
    const dataChangeListeners = new Set();

    function getAllGroupIds(data = stateData) {
        return data.lists.filter((x) => x.type === 'Group').map((x) => x.id);
    }

    function getInitialCollapsedSet(data = stateData) {
        const allIds = getAllGroupIds(data);
        if (settings.groupCollapseMode === 'collapsed') {
            return new Set(allIds);
        }
        const validSet = new Set(allIds);
        return new Set(settings.collapsedGroups.filter((id) => validSet.has(id)));
    }

    function getAllListsFlat(data = stateData) {
        const out = [];
        for (const entry of data.lists) {
            if (entry.type === 'Group') {
                for (const sub of entry.items) out.push({ list: sub, group: entry });
            } else {
                out.push({ list: entry, group: null });
            }
        }
        return out;
    }

    function rebuildItemCountIndex() {
        const nextMap = new Map();
        for (const { list } of getAllListsFlat(stateData)) {
            for (const it of list.items) {
                const key = `${it.type}_${it.id}`;
                nextMap.set(key, (nextMap.get(key) || 0) + 1);
            }
        }
        itemListCountMap = nextMap;
    }
    rebuildItemCountIndex();

    function saveData(nextData, changeKind = 'items') {
        stateData = normalizeStorageData(nextData);
        rebuildItemCountIndex();
        GM_setValue(STORAGE_KEY, JSON.stringify(stateData));
        dataChangeListeners.forEach((fn) => fn(stateData, changeKind));
    }

    function clearAllLists() {
        saveData({ lists: [] }, 'items');
        if (settings.searchBlockedLists.length > 0) {
            saveSettings({ searchBlockedLists: [] });
        }
    }

    if (typeof GM_addValueChangeListener === 'function') {
        GM_addValueChangeListener(STORAGE_KEY, (_name, _oldVal, newVal) => {
            try {
                stateData = normalizeStorageData(typeof newVal === 'string' ? JSON.parse(newVal) : newVal);
                rebuildItemCountIndex();
                dataChangeListeners.forEach((fn) => fn(stateData, 'external'));
            } catch {}
        });
    }

    function countListsContaining(itemId, itemType = 'Asset') {
        return itemListCountMap.get(`${itemType}_${Number(itemId)}`) || 0;
    }

    function toggleItemInList(listId, itemId, itemType = 'Asset') {
        const numId = Number(itemId);
        const clone = structuredClone(stateData);
        const found = getAllListsFlat(clone).find((x) => x.list.id === listId);
        if (!found) return false;

        const idx = found.list.items.findIndex((it) => it.id === numId && it.type === itemType);
        let added;
        if (idx === -1) {
            found.list.items.push({ id: numId, type: itemType });
            added = true;
        } else {
            found.list.items.splice(idx, 1);
            added = false;
        }
        saveData(clone, 'items');
        if (added) saveSettings({ lastUsedListId: listId });
        return added;
    }

    function createList(name, initialItem = null, targetGroupId = null) {
        const trimmed = name.trim().slice(0, MAX_NAME_LENGTH);
        if (!trimmed) return null;

        const clone = structuredClone(stateData);
        const newList = {
            type: 'List',
            id: uid(),
            name: trimmed,
            items: initialItem ? [{ id: Number(initialItem.id), type: initialItem.type || 'Asset' }] : [],
        };

        const hasGroups = clone.lists.some((x) => x.type === 'Group');
        if (targetGroupId) {
            const grp = clone.lists.find((x) => x.type === 'Group' && x.id === targetGroupId);
            if (grp) {
                grp.items.push(newList);
                saveData(clone, 'structure');
                if (initialItem) saveSettings({ lastUsedListId: newList.id });
                return newList;
            }
        }

        if (hasGroups) {
            let unsorted = clone.lists.find((x) => x.type === 'Group' && x.isDefault);
            if (!unsorted) {
                unsorted = { type: 'Group', id: uid(), name: 'Unsorted', isDefault: true, items: [] };
                clone.lists.push(unsorted);
            }
            unsorted.items.push(newList);
        } else {
            clone.lists.push(newList);
        }

        saveData(clone, 'structure');
        if (initialItem) saveSettings({ lastUsedListId: newList.id });
        return newList;
    }

    function createGroup(name) {
        const trimmed = name.trim().slice(0, MAX_NAME_LENGTH);
        if (!trimmed) return null;

        const clone = structuredClone(stateData);
        const topLevelLists = clone.lists.filter((x) => x.type === 'List');
        const groups = clone.lists.filter((x) => x.type === 'Group');

        if (topLevelLists.length > 0) {
            let unsorted = groups.find((x) => x.isDefault);
            if (!unsorted) {
                unsorted = { type: 'Group', id: uid(), name: 'Unsorted', isDefault: true, items: [] };
                groups.push(unsorted);
            }
            unsorted.items.push(...topLevelLists);
        }

        const newGroup = { type: 'Group', id: uid(), name: trimmed, items: [] };
        groups.unshift(newGroup);
        clone.lists = groups;
        saveData(clone, 'structure');
        return newGroup;
    }

    function renameNode(nodeId, newName) {
        const trimmed = newName.trim().slice(0, MAX_NAME_LENGTH);
        if (!trimmed) return;
        const clone = structuredClone(stateData);
        for (const entry of clone.lists) {
            if (entry.id === nodeId) {
                entry.name = trimmed;
                if (entry.type === 'Group') delete entry.isDefault;
                saveData(clone, 'structure');
                return;
            }
            if (entry.type === 'Group') {
                const sub = entry.items.find((l) => l.id === nodeId);
                if (sub) {
                    sub.name = trimmed;
                    saveData(clone, 'structure');
                    return;
                }
            }
        }
    }

    function deleteNode(nodeId) {
        const clone = structuredClone(stateData);
        const topIdx = clone.lists.findIndex((x) => x.id === nodeId);
        if (topIdx !== -1) {
            const target = clone.lists[topIdx];
            if (target.type === 'Group' && target.items.length > 0) {
                const remainingGroups = clone.lists.filter((x, i) => i !== topIdx && x.type === 'Group');
                if (remainingGroups.length > 0) {
                    let unsorted = remainingGroups.find((x) => x.isDefault);
                    if (!unsorted) {
                        unsorted = { type: 'Group', id: uid(), name: 'Unsorted', isDefault: true, items: [] };
                        clone.lists.push(unsorted);
                    }
                    unsorted.items.push(...target.items);
                    clone.lists.splice(topIdx, 1);
                } else {
                    clone.lists.splice(topIdx, 1, ...target.items);
                }
            } else {
                clone.lists.splice(topIdx, 1);
            }
        } else {
            for (const entry of clone.lists) {
                if (entry.type === 'Group') {
                    const subIdx = entry.items.findIndex((l) => l.id === nodeId);
                    if (subIdx !== -1) {
                        entry.items.splice(subIdx, 1);
                        break;
                    }
                }
            }
        }
        if (clone.lists.length === 1 && clone.lists[0].type === 'Group' && clone.lists[0].isDefault) {
            clone.lists = clone.lists[0].items;
        }
        saveData(clone, 'items');
    }

    function reorderListDnd(dragListId, targetGroupId, targetListId, position) {
        if (dragListId === targetListId) return false;
        const clone = structuredClone(stateData);
        const hasGroups = clone.lists.some((x) => x.type === 'Group');
        if (hasGroups && !targetGroupId) return false;

        let extracted = null;
        for (let i = 0; i < clone.lists.length; i++) {
            const entry = clone.lists[i];
            if (entry.type === 'List' && entry.id === dragListId) {
                extracted = clone.lists.splice(i, 1)[0];
                break;
            }
            if (entry.type === 'Group') {
                const subIdx = entry.items.findIndex((l) => l.id === dragListId);
                if (subIdx !== -1) {
                    extracted = entry.items.splice(subIdx, 1)[0];
                    break;
                }
            }
        }
        if (!extracted) return false;

        let destArray;
        if (hasGroups) {
            const grp = clone.lists.find((x) => x.type === 'Group' && x.id === targetGroupId);
            if (!grp) return false;
            destArray = grp.items;
        } else {
            destArray = clone.lists;
        }

        if (!targetListId) {
            destArray.push(extracted);
        } else {
            const targetIdx = destArray.findIndex((l) => l.id === targetListId);
            if (targetIdx === -1) {
                destArray.push(extracted);
            } else {
                const insertAt = position === 'after' ? targetIdx + 1 : targetIdx;
                destArray.splice(insertAt, 0, extracted);
            }
        }

        saveData(clone, 'structure');
        return true;
    }

    function reorderGroupDnd(dragGroupId, targetGroupId, position) {
        if (dragGroupId === targetGroupId) return false;
        const clone = structuredClone(stateData);
        const fromIdx = clone.lists.findIndex((x) => x.type === 'Group' && x.id === dragGroupId);
        if (fromIdx === -1) return false;

        const [movedGroup] = clone.lists.splice(fromIdx, 1);
        const targetIdx = clone.lists.findIndex((x) => x.type === 'Group' && x.id === targetGroupId);
        if (targetIdx === -1) return false;

        const insertAt = position === 'after' ? targetIdx + 1 : targetIdx;
        clone.lists.splice(insertAt, 0, movedGroup);
        saveData(clone, 'structure');
        return true;
    }

    function sortGroupLists(groupId) {
        const clone = structuredClone(stateData);
        const grp = clone.lists.find((x) => x.type === 'Group' && x.id === groupId);
        if (!grp || grp.items.length < 2) return false;

        grp.items.sort((a, b) =>
            (a.name || '').localeCompare(b.name || '', undefined, {
                sensitivity: 'base',
                numeric: true,
            }),
        );
        saveData(clone, 'structure');
        return true;
    }

    function toggleListSearchBlock(listId) {
        const validIds = new Set(getAllListsFlat().map((x) => x.list.id));
        const next = new Set(settings.searchBlockedLists.filter((id) => validIds.has(id)));
        let blocked;
        if (next.has(listId)) {
            next.delete(listId);
            blocked = false;
        } else {
            next.add(listId);
            blocked = true;
        }
        saveSettings({ searchBlockedLists: Array.from(next) });
        return blocked;
    }

    function toggleGroupSearchBlock(groupId) {
        const grp = stateData.lists.find((x) => x.type === 'Group' && x.id === groupId);
        if (!grp || grp.items.length === 0) return null;
        const validIds = new Set(getAllListsFlat().map((x) => x.list.id));
        const next = new Set(settings.searchBlockedLists.filter((id) => validIds.has(id)));
        const allBlocked = grp.items.every((l) => next.has(l.id));
        for (const l of grp.items) {
            if (allBlocked) {
                next.delete(l.id);
            } else {
                next.add(l.id);
            }
        }
        saveSettings({ searchBlockedLists: Array.from(next) });
        return !allBlocked;
    }

    function mergeStorageData(current, incoming) {
        const base = structuredClone(current);
        const existingFlat = getAllListsFlat(base);
        const incomingFlat = getAllListsFlat(incoming);
        const groupKey = (group) => (group && !group.isDefault ? (group.name || '').toLowerCase() : '');
        const stats = { addedItems: 0, newLists: 0 };

        // Same list = same ID, or else same name inside the same group. IDs claim their list first.
        const matches = new Map();
        const claimed = new Set();
        const claim = (incomingList, isSame) => {
            const found = existingFlat.find((x) => !claimed.has(x.list) && isSame(x));
            if (!found) return;
            claimed.add(found.list);
            matches.set(incomingList, found.list);
        };
        for (const { list } of incomingFlat) {
            if (list.id) claim(list, (x) => x.list.id === list.id);
        }
        for (const { list, group } of incomingFlat) {
            if (matches.has(list)) continue;
            claim(list, (x) => x.list.name.toLowerCase() === list.name.toLowerCase() && groupKey(x.group) === groupKey(group));
        }

        for (const { list, group } of incomingFlat) {
            const match = matches.get(list);
            if (!match) stats.newLists++;
            if (match) {
                const seen = new Set(match.items.map((it) => `${it.type}_${it.id}`));
                for (const it of list.items) {
                    const k = `${it.type}_${it.id}`;
                    if (!seen.has(k)) {
                        match.items.push({ ...it });
                        seen.add(k);
                        stats.addedItems++;
                    }
                }
            } else if (group && !group.isDefault) {
                let targetGroup = base.lists.find(
                    (g) => g.type === 'Group' && !g.isDefault && (g.name || '').toLowerCase() === (group.name || '').toLowerCase(),
                );
                if (!targetGroup) {
                    const topLists = base.lists.filter((x) => x.type === 'List');
                    const groups = base.lists.filter((x) => x.type === 'Group');
                    if (topLists.length) {
                        let unsorted = groups.find((x) => x.isDefault);
                        if (!unsorted) {
                            unsorted = { type: 'Group', id: uid(), name: 'Unsorted', isDefault: true, items: [] };
                            groups.push(unsorted);
                        }
                        unsorted.items.push(...topLists);
                    }
                    targetGroup = { type: 'Group', id: uid(), name: group.name, items: [] };
                    groups.push(targetGroup);
                    base.lists = groups;
                }
                const newList = { ...structuredClone(list), id: uid() };
                targetGroup.items.push(newList);
            } else {
                const newList = { ...structuredClone(list), id: uid() };
                if (base.lists.some((x) => x.type === 'Group')) {
                    let unsorted = base.lists.find((x) => x.type === 'Group' && x.isDefault);
                    if (!unsorted) {
                        unsorted = { type: 'Group', id: uid(), name: 'Unsorted', isDefault: true, items: [] };
                        base.lists.push(unsorted);
                    }
                    unsorted.items.push(newList);
                } else {
                    base.lists.push(newList);
                }
            }
        }
        return { data: base, ...stats };
    }

    // =========================================================================
    // 5. METADATA CACHE (VIEWPORT-DRIVEN) & ROBLOX API CLIENT
    // =========================================================================
    let csrfToken = '';
    let metaCache = (() => {
        try {
            const parsed = JSON.parse(GM_getValue(META_CACHE_KEY, '{}'));
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
            return {};
        }
    })();

    const inFlightDetails = new Set();
    const inFlightThumbs = new Set();
    let metaSaveTimer = null;

    function saveMetaCacheDebounced() {
        if (metaSaveTimer) clearTimeout(metaSaveTimer);
        metaSaveTimer = setTimeout(() => {
            const ttl = getCacheTtlMs();
            if (Number.isFinite(ttl)) {
                const pruneCutoff = Math.max(ttl * 2, 30 * 24 * 60 * 60 * 1000);
                const now = Date.now();
                for (const k of Object.keys(metaCache)) {
                    if (now - (metaCache[k]?.ts || 0) > pruneCutoff) {
                        delete metaCache[k];
                    }
                }
            }
            GM_setValue(META_CACHE_KEY, JSON.stringify(metaCache));
        }, 900);
    }

    function clearAllMetaCache() {
        metaCache = {};
        inFlightDetails.clear();
        inFlightThumbs.clear();
        GM_setValue(META_CACHE_KEY, '{}');
    }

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

    async function getCurrentAvatar() {
        const res = await rbxFetch('https://avatar.roblox.com/v2/avatar/avatar');
        if (!res.ok) throw new Error(`Avatar fetch failed (${res.status})`);
        return res.json();
    }

    async function toggleWearAsset(assetId, knownAssetTypeId = null) {
        const avatar = await getCurrentAvatar();
        const currentAssets = Array.isArray(avatar.assets) ? avatar.assets : [];
        const isWorn = currentAssets.some((a) => Number(a.id) === Number(assetId));

        let nextAssets;
        if (isWorn) {
            nextAssets = currentAssets.filter((a) => Number(a.id) !== Number(assetId));
        } else {
            let assetTypeId = knownAssetTypeId;
            if (!assetTypeId) {
                const cached = metaCache[`Asset_${assetId}`];
                if (cached?.assetType) assetTypeId = cached.assetType;
            }
            nextAssets = currentAssets.filter((a) => {
                if (assetTypeId && SINGLE_SLOT_ASSET_TYPES.has(assetTypeId)) {
                    return a.assetType?.id !== assetTypeId;
                }
                return true;
            });
            nextAssets.push({ id: Number(assetId) });
        }

        const payload = {
            assets: nextAssets.map((a) => (a.meta ? { id: Number(a.id), meta: a.meta } : { id: Number(a.id) })),
        };

        const res = await rbxFetch('https://avatar.roblox.com/v2/avatar/set-wearing-assets', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`Equip failed (${res.status})`);
        const result = await res.json();
        if (result.invalidAssetIds?.includes(Number(assetId))) {
            throw new Error('Item cannot be worn (unowned, deleted, or accessory limit reached)');
        }
        return { worn: !isWorn, assets: nextAssets };
    }

    // Roblox saves these as outfits too, but they only hold one part of an avatar
    const PARTIAL_OUTFIT_TYPES = new Set(['DynamicHead', 'Shoes', 'Animations', 'Makeup', 'PurchasedMakeup', 'CreatedMakeup']);
    const HEAD_ASSET_TYPES = [17, 18, 79]; // Head, Face, DynamicHead

    // Everything you have on, with only the matching parts swapped for the ones in this outfit
    async function mergeIntoCurrentAvatar(outfit, newAssets) {
        const replacedTypes = new Set((outfit.assets || []).map((a) => a.assetType?.id).filter(Boolean));
        if (replacedTypes.has(79)) HEAD_ASSET_TYPES.forEach((type) => replacedTypes.add(type));
        const newIds = new Set(newAssets.map((a) => a.id));

        const avatar = await getCurrentAvatar();
        if (!Array.isArray(avatar.assets)) throw new Error('Could not read your current avatar');
        const kept = avatar.assets
            .filter((a) => !replacedTypes.has(a.assetType?.id) && !newIds.has(Number(a.id)))
            .map((a) => (a.meta ? { id: Number(a.id), meta: a.meta } : { id: Number(a.id) }));
        return [...kept, ...newAssets];
    }

    async function wearUserOutfit(outfitId) {
        const detailRes = await rbxFetch(`https://avatar.roblox.com/v3/outfits/${outfitId}/details`);
        if (!detailRes.ok) throw new Error(`Could not load outfit (${detailRes.status})`);
        const outfit = await detailRes.json();

        const isPartial = PARTIAL_OUTFIT_TYPES.has(outfit.outfitType) || PARTIAL_OUTFIT_TYPES.has(outfit.inventoryType);
        let assetsPayload = (outfit.assets || []).map((a) =>
            a.meta ? { id: Number(a.id), meta: a.meta } : { id: Number(a.id) },
        );
        if (isPartial) {
            if (assetsPayload.length === 0) throw new Error('There is nothing in this to wear');
            assetsPayload = await mergeIntoCurrentAvatar(outfit, assetsPayload);
        }

        const applyPart = async (label, url, body) => {
            try {
                const res = await rbxFetch(url, { method: 'POST', body: JSON.stringify(body) });
                if (!res.ok) return { label, failed: res.status === 429 ? 'rate limited, try again in a minute' : `error ${res.status}` };
                const result = await res.json().catch(() => null);
                const rejectedItems = result?.invalidAssetIds?.length || 0;
                if (result?.success === false && !rejectedItems) return { label, failed: 'rejected by Roblox' };
                return { label, rejectedItems };
            } catch {
                return { label, failed: 'network error' };
            }
        };

        const results = await Promise.all([
            applyPart('items', 'https://avatar.roblox.com/v2/avatar/set-wearing-assets', { assets: assetsPayload }),
            !isPartial && outfit.bodyColor3s && applyPart('body colors', 'https://avatar.roblox.com/v2/avatar/set-body-colors', outfit.bodyColor3s),
            !isPartial && outfit.scale && applyPart('body scale', 'https://avatar.roblox.com/v1/avatar/set-scales', outfit.scale),
            !isPartial && outfit.playerAvatarType && applyPart('avatar type', 'https://avatar.roblox.com/v1/avatar/set-player-avatar-type', { playerAvatarType: outfit.playerAvatarType }),
        ].filter(Boolean));

        const name = outfit.name || `Outfit #${outfitId}`;
        const failed = results.filter((r) => r.failed);
        if (failed.length === results.length) {
            throw new Error(`Could not apply outfit "${name}" (${failed[0].failed})`);
        }
        const problems = failed.map((r) => `${r.label} not changed (${r.failed})`);
        const rejectedItems = results.reduce((sum, r) => sum + (r.rejectedItems || 0), 0);
        if (rejectedItems > 0) problems.push(`${rejectedItems} item(s) could not be worn (unowned or deleted)`);
        return { name, problems, isPartial };
    }

    async function fetchMetadataBatch(items, onProgress, force = false) {
        if (!items || items.length === 0) return;

        const now = Date.now();
        const ttl = getCacheTtlMs();
        const assetIdsNeedDetails = [];
        const assetIdsNeedThumb = [];
        const outfitIdsNeedDetails = [];
        const outfitIdsNeedThumb = [];

        for (const it of items) {
            const key = `${it.type}_${it.id}`;
            const cached = metaCache[key];
            const fresh = !force && cached && (!Number.isFinite(ttl) || (now - (cached.ts || 0) < ttl));

            if (it.type === 'Asset') {
                if ((!fresh || !cached?.name) && !inFlightDetails.has(key)) {
                    inFlightDetails.add(key);
                    assetIdsNeedDetails.push(it.id);
                }
                if ((!fresh || !cached?.thumb) && !inFlightThumbs.has(key)) {
                    inFlightThumbs.add(key);
                    assetIdsNeedThumb.push(it.id);
                }
            } else {
                if ((!fresh || !cached?.name) && !inFlightDetails.has(key)) {
                    inFlightDetails.add(key);
                    outfitIdsNeedDetails.push(it.id);
                }
                if ((!fresh || !cached?.thumb) && !inFlightThumbs.has(key)) {
                    inFlightThumbs.add(key);
                    outfitIdsNeedThumb.push(it.id);
                }
            }
        }

        const chunk = (arr, size) => {
            const out = [];
            for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
            return out;
        };

        const tasks = [];

        for (const batch of chunk(assetIdsNeedDetails, 100)) {
            tasks.push((async () => {
                try {
                    const res = await rbxFetch('https://catalog.roblox.com/v1/catalog/items/details', {
                        method: 'POST',
                        body: JSON.stringify({
                            items: batch.map((id) => ({ itemType: 'Asset', id })),
                        }),
                    });
                    if (res.ok) {
                        const json = await res.json();
                        for (const d of json.data || []) {
                            const key = `Asset_${d.id}`;
                            metaCache[key] = {
                                ...(metaCache[key] || {}),
                                name: d.name,
                                assetType: d.assetType,
                                ts: Date.now(),
                            };
                        }
                        saveMetaCacheDebounced();
                        onProgress?.();
                    }
                } catch {} finally {
                    batch.forEach((id) => inFlightDetails.delete(`Asset_${id}`));
                }
            })());
        }

        for (const batch of chunk(assetIdsNeedThumb, 100)) {
            tasks.push((async () => {
                try {
                    const url = `https://thumbnails.roblox.com/v1/assets?assetIds=${batch.join(',')}&returnPolicy=PlaceHolder&size=150x150&format=Webp&isCircular=false`;
                    const res = await fetch(url);
                    if (res.ok) {
                        const json = await res.json();
                        for (const t of json.data || []) {
                            if (t.imageUrl) {
                                const key = `Asset_${t.targetId}`;
                                metaCache[key] = {
                                    ...(metaCache[key] || {}),
                                    thumb: t.imageUrl,
                                    ts: Date.now(),
                                };
                            }
                        }
                        saveMetaCacheDebounced();
                        onProgress?.();
                    }
                } catch {} finally {
                    batch.forEach((id) => inFlightThumbs.delete(`Asset_${id}`));
                }
            })());
        }

        for (const batch of chunk(outfitIdsNeedThumb, 50)) {
            tasks.push((async () => {
                try {
                    const url = `https://thumbnails.roblox.com/v1/users/outfits?userOutfitIds=${batch.join(',')}&size=150x150&format=Webp&isCircular=false`;
                    const res = await fetch(url);
                    if (res.ok) {
                        const json = await res.json();
                        for (const t of json.data || []) {
                            if (t.imageUrl) {
                                const key = `UserOutfit_${t.targetId}`;
                                metaCache[key] = {
                                    ...(metaCache[key] || {}),
                                    thumb: t.imageUrl,
                                    ts: Date.now(),
                                };
                            }
                        }
                        saveMetaCacheDebounced();
                        onProgress?.();
                    }
                } catch {} finally {
                    batch.forEach((id) => inFlightThumbs.delete(`UserOutfit_${id}`));
                }
            })());
        }

        for (const batch of chunk(outfitIdsNeedDetails, 5)) {
            tasks.push((async () => {
                try {
                    await Promise.all(batch.map(async (id) => {
                        try {
                            const res = await rbxFetch(`https://avatar.roblox.com/v3/outfits/${id}/details`);
                            if (res.ok) {
                                const d = await res.json();
                                const key = `UserOutfit_${id}`;
                                metaCache[key] = {
                                    ...(metaCache[key] || {}),
                                    name: d.name || `Outfit #${id}`,
                                    ts: Date.now(),
                                };
                            }
                        } catch {}
                    }));
                    saveMetaCacheDebounced();
                    onProgress?.();
                } finally {
                    batch.forEach((id) => inFlightDetails.delete(`UserOutfit_${id}`));
                }
            })());
        }

        await Promise.all(tasks);
    }

    // =========================================================================
    // 6. TOAST NOTIFICATIONS
    // =========================================================================
    let toastTimer = null;
    function showToast(message, type = 'info') {
        document.querySelectorAll('.rail-toast').forEach((el) => el.remove());
        const toast = document.createElement('div');
        toast.className = `rail-toast ${type === 'success' ? 'rail-toast-success' : type === 'error' ? 'rail-toast-error' : ''}`;
        toast.textContent = message;
        document.body.appendChild(toast);

        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.remove(), Math.min(8000, Math.max(2600, message.length * 60)));
    }

    // =========================================================================
    // 6B. UNFAVORITE MODE (SHARED ACROSS /my/avatar & MY LISTS MODAL)
    // =========================================================================
    let unfavoriteMode = false;
    let unfavRunning = false;
    let unfavCancelRequested = false;
    let unfavProgress = { done: 0, total: 0, statusText: '', rateLimited: false };
    let unfavBarEl = null;
    let cachedLoggedInUserId = null;

    const unfavSelectedMap = new Map(); // "Asset_123" | "Bundle_123" -> { id, type, name }
    const unfavUiListeners = new Set();

    async function getLoggedInUserId() {
        if (cachedLoggedInUserId) return cachedLoggedInUserId;

        const metaId = Number(document.querySelector('meta[name="user-data"]')?.getAttribute('data-userid'));
        if (Number.isFinite(metaId) && metaId > 0) {
            cachedLoggedInUserId = metaId;
            return cachedLoggedInUserId;
        }

        const winId = Number(window.Roblox?.CurrentUser?.userId);
        if (Number.isFinite(winId) && winId > 0) {
            cachedLoggedInUserId = winId;
            return cachedLoggedInUserId;
        }

        const res = await rbxFetch('https://users.roblox.com/v1/users/authenticated');
        if (res.ok) {
            const data = await res.json().catch(() => null);
            const apiId = Number(data?.id);
            if (Number.isFinite(apiId) && apiId > 0) {
                cachedLoggedInUserId = apiId;
                return cachedLoggedInUserId;
            }
        }
        return null;
    }

    function extractUnfavTargetFromAvatarCard(card) {
        const bundleLink = card.querySelector('a[href*="/bundles/"]');
        if (bundleLink) {
            const m = (bundleLink.getAttribute('href') || '').match(/\/bundles\/(\d+)/i);
            if (m) {
                const name = card.querySelector('.item-card-name')?.textContent?.trim() || `Bundle #${m[1]}`;
                return { id: Number(m[1]), type: 'Bundle', name };
            }
        }

        const thumb = card.querySelector('.item-card-thumb, [data-thumbnail-target-id]');
        if (thumb && (thumb.getAttribute('data-thumbnail-type') || '').toLowerCase() === 'bundle') {
            const bid = Number(thumb.getAttribute('data-thumbnail-target-id'));
            if (Number.isFinite(bid) && bid > 0) {
                const name = card.querySelector('.item-card-name')?.textContent?.trim() || `Bundle #${bid}`;
                return { id: bid, type: 'Bundle', name };
            }
        }

        const info = extractAvatarCardInfo(card);
        if (!info) return null;
        if (info.type === 'UserOutfit') return { id: info.id, type: 'UserOutfit', name: '' };

        const name = card.querySelector('.item-card-name')?.textContent?.trim() || `Asset #${info.id}`;
        return { id: info.id, type: 'Asset', name };
    }

    function syncAvatarCardUnfavState(card) {
        if (!card || !card.isConnected) return;
        const host = card.querySelector('.item-card-thumb-container') || card;
        const target = extractUnfavTargetFromAvatarCard(card);
        const key = target && target.type !== 'UserOutfit' ? `${target.type}_${target.id}` : '';

        if (key) {
            host.dataset.railUnfavKey = key;
        } else {
            delete host.dataset.railUnfavKey;
        }

        const selected = Boolean(unfavoriteMode && key && unfavSelectedMap.has(key));
        card.classList.toggle('rail-unfav-selected', selected);
    }

    function syncAvatarPageUnfavHighlights() {
        const selector = SELECTORS.avatarPageCards.join(', ');
        document.querySelectorAll(selector).forEach(syncAvatarCardUnfavState);
    }

    function setTileUnfavPill(key, text, variant = 'success', autoHideMs = 2400) {
        const hosts = new Set();
        document.querySelectorAll(`[data-rail-unfav-key="${CSS.escape(key)}"]`).forEach((el) => hosts.add(el));
        document.querySelectorAll(`.rail-card[data-rail-card-key="${CSS.escape(key)}"] .rail-card-thumb`).forEach((el) => hosts.add(el));

        hosts.forEach((host) => {
            if (host._railFlashTimer) {
                clearTimeout(host._railFlashTimer);
                host._railFlashTimer = null;
            }
            let pill = host.querySelector(':scope > .rail-unfav-flash');
            if (!text) {
                if (pill) pill.remove();
                return;
            }
            if (!pill) {
                if (getComputedStyle(host).position === 'static') {
                    host.style.position = 'relative';
                }
                pill = document.createElement('span');
                host.appendChild(pill);
            }
            pill.className = `rail-unfav-flash ${
                variant === 'warn' ? 'rail-flash-warn' : variant === 'error' ? 'rail-flash-error' : ''
            }`;
            pill.textContent = text;
            if (autoHideMs > 0) {
                host._railFlashTimer = setTimeout(() => {
                    pill.remove();
                    host._railFlashTimer = null;
                }, autoHideMs);
            }
        });
    }

    function renderUnfavBar() {
        if (!unfavoriteMode || !isAvatarPage()) {
            if (unfavBarEl) {
                unfavBarEl.remove();
                unfavBarEl = null;
            }
            return;
        }

        if (!unfavBarEl) {
            unfavBarEl = document.createElement('div');
            unfavBarEl.className = 'rail-unfav-bar';
            document.body.appendChild(unfavBarEl);
        }

        const count = unfavSelectedMap.size;
        const infoText = unfavRunning
            ? (unfavProgress.statusText || `Unfavoriting ${unfavProgress.done} / ${unfavProgress.total}...`)
            : `${count} selected`;

        unfavBarEl.classList.toggle('rail-unfav-rate-limited', Boolean(unfavRunning && unfavProgress.rateLimited));
        unfavBarEl.innerHTML = `
            <span class="rail-unfav-bar-info">${ICONS.starOff}<span>${escapeHtml(infoText)}</span></span>
            <span class="rail-unfav-bar-actions">
                ${unfavRunning
                    ? '<button type="button" class="rail-btn rail-btn-danger rail-unfav-cancel">Cancel</button>'
                    : `<button type="button" class="rail-btn rail-btn-danger rail-unfav-run" ${count === 0 ? 'disabled' : ''}>Unfavorite${count > 0 ? ` (${count})` : ''}</button>`}
                <button type="button" class="rail-btn rail-unfav-clear" ${unfavRunning || count === 0 ? 'disabled' : ''}>Clear</button>
                <button type="button" class="rail-btn rail-unfav-exit" ${unfavRunning ? 'disabled' : ''}>Exit</button>
            </span>
        `;

        unfavBarEl.querySelector('.rail-unfav-run')?.addEventListener('click', runUnfavoriteQueue);
        unfavBarEl.querySelector('.rail-unfav-cancel')?.addEventListener('click', () => {
            unfavCancelRequested = true;
            showToast('Stopping...', 'info');
        });
        unfavBarEl.querySelector('.rail-unfav-clear')?.addEventListener('click', () => {
            if (unfavRunning) return;
            unfavSelectedMap.clear();
            syncAllUnfavViews();
        });
        unfavBarEl.querySelector('.rail-unfav-exit')?.addEventListener('click', () => {
            setUnfavoriteMode(false);
        });
    }

    function syncAllUnfavViews() {
        document.body.classList.toggle('rail-unfav-mode', Boolean(unfavoriteMode && isAvatarPage()));
        syncAvatarPageUnfavHighlights();
        renderUnfavBar();
        unfavUiListeners.forEach((fn) => fn());
    }

    function toggleUnfavSelection(target) {
        if (!target || target.type === 'UserOutfit' || unfavRunning) return;
        const key = `${target.type}_${target.id}`;
        if (unfavSelectedMap.has(key)) {
            unfavSelectedMap.delete(key);
        } else {
            unfavSelectedMap.set(key, target);
        }
        syncAllUnfavViews();
    }

    function setUnfavoriteMode(enabled, { silent = false } = {}) {
        const next = Boolean(enabled && isAvatarPage());
        if (!next && unfavRunning) {
            unfavCancelRequested = true;
        }
        unfavoriteMode = next;
        if (!next) {
            unfavSelectedMap.clear();
            // An active run clears these itself once it has seen the cancel request
            if (!unfavRunning) unfavCancelRequested = false;
        } else {
            closePopover();
        }
        syncAllUnfavViews();
        if (!silent) {
            showToast(
                next ? 'Unfavorite Mode ON — tap items to select' : 'Exited Unfavorite Mode',
                'info',
            );
        }
    }

    async function waitCancelable(totalMs, onSecondTick = null) {
        const deadline = Date.now() + totalMs;
        let lastSec = -1;
        while (!unfavCancelRequested) {
            const remainingMs = deadline - Date.now();
            if (remainingMs <= 0) return true;
            if (onSecondTick) {
                const sec = Math.ceil(remainingMs / 1000);
                if (sec !== lastSec) {
                    lastSec = sec;
                    onSecondTick(sec);
                }
            }
            await new Promise((r) => setTimeout(r, Math.min(250, remainingMs)));
        }
        return false;
    }

    async function unfavoriteSingleItem(userId, item, onBackoff) {
        const segment = item.type === 'Bundle' ? 'bundles' : 'assets';
        const url = `https://catalog.roblox.com/v1/favorites/users/${userId}/${segment}/${item.id}/favorite`;
        const BACKOFF_MS = [5000, 10000, 20000, 35000, 60000];
        let hitRateLimit = false;

        for (let attempt = 0; attempt <= BACKOFF_MS.length; attempt++) {
            if (unfavCancelRequested) return { status: 'canceled', hitRateLimit };
            try {
                const res = await rbxFetch(url, { method: 'DELETE' });
                if (res.ok) return { status: 'unfavorited', hitRateLimit };

                if (res.status === 429) {
                    hitRateLimit = true;
                    if (attempt < BACKOFF_MS.length) {
                        const retryAfterHeader = Number(res.headers.get('retry-after'));
                        const waitMs = Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
                            ? Math.min(120000, Math.max(1000, retryAfterHeader * 1000))
                            : BACKOFF_MS[attempt];
                        const completed = await waitCancelable(waitMs, (secLeft) => {
                            onBackoff?.(secLeft, attempt + 1, BACKOFF_MS.length);
                        });
                        if (!completed) return { status: 'canceled', hitRateLimit };
                        continue;
                    }
                    return { status: 'rate_limited', httpStatus: 429, hitRateLimit };
                }

                const errBody = await res.json().catch(() => null);
                const firstErr = Array.isArray(errBody?.errors) ? errBody.errors[0] : null;
                const errCode = Number(firstErr?.code);
                const errMsg = String(firstErr?.message || '');

                if (
                    res.status === 409 ||
                    (res.status === 400 && (errCode === 6 || /not\s*favorit|does not exist|doesn't exist/i.test(errMsg)))
                ) {
                    return { status: 'not_favorited', hitRateLimit };
                }

                return { status: 'error', httpStatus: res.status, message: errMsg, hitRateLimit };
            } catch (err) {
                if (attempt < 2) {
                    const completed = await waitCancelable(1500);
                    if (!completed) return { status: 'canceled', hitRateLimit };
                    continue;
                }
                return { status: 'error', message: err?.message || 'Network error', hitRateLimit };
            }
        }
        return { status: 'rate_limited', httpStatus: 429, hitRateLimit };
    }

    async function runUnfavoriteQueue() {
        if (unfavRunning || unfavSelectedMap.size === 0) return;

        const userId = await getLoggedInUserId();
        if (!userId) {
            showToast('Could not detect your Roblox user ID — are you logged in?', 'error');
            return;
        }

        const queue = Array.from(unfavSelectedMap.entries());
        unfavRunning = true;
        unfavCancelRequested = false;
        unfavProgress = { done: 0, total: queue.length, statusText: '', rateLimited: false };
        syncAllUnfavViews();

        let unfavoritedCount = 0;
        let rateLimitedCount = 0;
        let failedCount = 0;
        let pacingMs = 600;

        for (let i = 0; i < queue.length; i++) {
            if (unfavCancelRequested) break;

            const [key, item] = queue[i];
            unfavProgress.rateLimited = false;
            unfavProgress.statusText = `Unfavoriting ${i + 1} / ${queue.length}...`;
            renderUnfavBar();

            const result = await unfavoriteSingleItem(userId, item, (secLeft, retryNum, maxRetries) => {
                unfavProgress.rateLimited = true;
                unfavProgress.statusText = `Rate limited — retrying in ${secLeft}s (${retryNum}/${maxRetries}) • ${i}/${queue.length}`;
                renderUnfavBar();
                setTileUnfavPill(key, `Rate limited • ${secLeft}s`, 'warn', 0);
            });

            if (result.hitRateLimit) {
                pacingMs = Math.min(2000, Math.max(pacingMs, 1200));
            }
            unfavProgress.rateLimited = false;

            if (result.status === 'canceled') {
                setTileUnfavPill(key, null);
                break;
            }

            unfavProgress.done = i + 1;

            if (result.status === 'unfavorited') {
                unfavoritedCount++;
                unfavSelectedMap.delete(key);
                setTileUnfavPill(key, 'Unfavorited', 'success', 2400);
            } else if (result.status === 'not_favorited') {
                unfavSelectedMap.delete(key);
                setTileUnfavPill(key, null);
            } else if (result.status === 'rate_limited') {
                rateLimitedCount++;
                setTileUnfavPill(key, 'Rate limited', 'error', 3200);
            } else {
                failedCount++;
                setTileUnfavPill(key, result.httpStatus ? `Error ${result.httpStatus}` : 'Error', 'error', 3200);
            }

            syncAllUnfavViews();

            if (i < queue.length - 1 && !unfavCancelRequested) {
                await waitCancelable(pacingMs);
            }
        }

        const wasCanceled = unfavCancelRequested;
        unfavRunning = false;
        unfavCancelRequested = false;
        unfavProgress = { done: 0, total: 0, statusText: '', rateLimited: false };
        syncAllUnfavViews();

        const summary = [];
        if (unfavoritedCount > 0) summary.push(`Unfavorited ${unfavoritedCount}`);
        if (rateLimitedCount > 0) summary.push(`${rateLimitedCount} rate limited (still selected)`);
        if (failedCount > 0) summary.push(`${failedCount} failed (still selected)`);
        if (wasCanceled) summary.push('Canceled');

        if (summary.length > 0) {
            showToast(
                summary.join(' • '),
                rateLimitedCount > 0 || failedCount > 0 ? 'error' : 'success',
            );
        }
    }

    // Capture-phase click interceptor for /my/avatar tiles while Unfavorite Mode is active
    document.addEventListener('click', (e) => {
        if (!unfavoriteMode || !isAvatarPage()) return;
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
        if (e.target.closest?.('.rail-unfav-bar, .rail-unlisted-bar, .rail-backdrop, .rail-popover, .rail-avatar-lists-btn')) return;

        const selector = SELECTORS.avatarPageCards.join(', ');
        const card = e.target.closest?.(selector);
        if (!card) return;

        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        if (unfavRunning) return;

        const target = extractUnfavTargetFromAvatarCard(card);
        if (!target || target.type === 'UserOutfit') {
            showToast('This item cannot be unfavorited here', 'info');
            return;
        }

        toggleUnfavSelection(target);
    }, true);

    // =========================================================================
    // 7. POPOVERS (ADD-TO-LIST, CACHE SETTINGS & DATA DROPDOWN)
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
        let top = rect.bottom + 8;
        let left = rect.left;
        if (top + popRect.height > window.innerHeight - 12) {
            top = Math.max(12, rect.top - popRect.height - 8);
        }
        if (left + popRect.width > window.innerWidth - 12) {
            left = Math.max(12, window.innerWidth - popRect.width - 12);
        }
        pop.style.top = `${top}px`;
        pop.style.left = `${left}px`;
    }

    function bindPopoverDismiss(pop, anchorEl) {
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
    }

    function openAddToListPopover(anchorEl, itemId, itemType = 'Asset') {
        const numId = Number(itemId);
        if (activePopover && activePopover.dataset.railTargetKey === `${itemType}_${numId}`) {
            closePopover();
            return;
        }
        closePopover();

        const pop = document.createElement('div');
        pop.className = 'rail-popover';
        pop.dataset.railTargetKey = `${itemType}_${numId}`;

        const collapsedGroups = getInitialCollapsedSet();
        let listSearch = '';

        pop.innerHTML = `
            <div class="rail-popover-header">
                <h4 class="rail-popover-title">Add to List</h4>
                <div style="display:flex;align-items:center;gap:2px;">
                    <button type="button" class="rail-icon-btn rail-pop-open-mgr" title="Open All Lists">${ICONS.lists}</button>
                    <button type="button" class="rail-icon-btn rail-pop-close" title="Close">${ICONS.close}</button>
                </div>
            </div>
            <p class="rail-popover-sub">${itemType === 'UserOutfit' ? 'Outfit' : 'Asset'} #${numId}</p>
            <div class="rail-popover-search-wrap">
                <div class="rail-field">
                    <input type="search" class="rail-input rail-popover-search" placeholder="Search lists...">
                    <button type="button" class="rail-whole-words" role="switch" aria-label="Whole words">${ICONS.wholeWords}</button>
                </div>
            </div>
            <div class="rail-popover-body"></div>
            <div class="rail-popover-create">
                <div style="font-size:12px;font-weight:700;">Create New List</div>
                <div class="rail-popover-create-row">
                    <input type="text" class="rail-input rail-new-list-input" placeholder="List name..." maxlength="${MAX_NAME_LENGTH}">
                    <button type="button" class="rail-btn rail-btn-primary rail-create-list-btn">Add</button>
                </div>
            </div>
        `;

        const popBody = pop.querySelector('.rail-popover-body');
        const popSearchInput = pop.querySelector('.rail-popover-search');
        const newListInput = pop.querySelector('.rail-new-list-input');

        const positionPopover = () => {
            if (!pop.isConnected || !anchorEl?.isConnected) return;
            const margin = 12;
            const gap = 10;
            const avoidEl = anchorEl.closest('.item-card-container, .item-card, .rail-card') || anchorEl;
            const avoid = avoidEl.getBoundingClientRect();
            const popRect = pop.getBoundingClientRect();
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const clamp = (val, min, max) => Math.min(Math.max(val, min), Math.max(min, max));

            let left;
            let top;

            if (avoid.left - gap - popRect.width >= margin) {
                // 1. Left of item
                left = avoid.left - gap - popRect.width;
                top = clamp(avoid.top, margin, vh - popRect.height - margin);
            } else if (avoid.right + gap + popRect.width <= vw - margin) {
                // 2. Right of item
                left = avoid.right + gap;
                top = clamp(avoid.top, margin, vh - popRect.height - margin);
            } else if (avoid.bottom + gap + popRect.height <= vh - margin) {
                // 3. Below item
                left = clamp(avoid.left, margin, vw - popRect.width - margin);
                top = avoid.bottom + gap;
            } else if (avoid.top - gap - popRect.height >= margin) {
                // 4. Above item
                left = clamp(avoid.left, margin, vw - popRect.width - margin);
                top = avoid.top - gap - popRect.height;
            } else {
                // 5. Fallback (e.g., narrow mobile screen): keep fully visible
                left = clamp(avoid.left, margin, vw - popRect.width - margin);
                const preferAbove = avoid.top > vh - avoid.bottom;
                top = clamp(
                    preferAbove ? avoid.top - gap - popRect.height : avoid.bottom + gap,
                    margin,
                    vh - popRect.height - margin,
                );
            }

            pop.style.left = `${Math.round(left)}px`;
            pop.style.top = `${Math.round(top)}px`;
        };

        pop.querySelector('.rail-pop-open-mgr').addEventListener('click', () => {
            closePopover();
            openListsManager();
        });
        pop.querySelector('.rail-pop-close').addEventListener('click', closePopover);

        const renderPopoverBody = (resetScroll = false) => {
            const prevListEl = popBody.querySelector('.rail-popover-main-list');
            const prevScrollTop = (!resetScroll && prevListEl) ? prevListEl.scrollTop : 0;
            let anchorSelector = null;
            let anchorOffset = 0;

            if (!resetScroll && prevListEl && prevScrollTop > 2) {
                const listRect = prevListEl.getBoundingClientRect();
                for (const el of prevListEl.querySelectorAll('.rail-popover-group-head[data-rail-toggle-group], .rail-popover-row[data-rail-list-id]')) {
                    const r = el.getBoundingClientRect();
                    if (r.height > 0 && r.bottom > listRect.top + 4 && r.top < listRect.bottom) {
                        anchorSelector = el.dataset.railToggleGroup
                            ? `.rail-popover-group-head[data-rail-toggle-group="${CSS.escape(el.dataset.railToggleGroup)}"]`
                            : `.rail-popover-row[data-rail-list-id="${CSS.escape(el.dataset.railListId)}"]`;
                        anchorOffset = r.top - listRect.top;
                        break;
                    }
                }
            }

            const q = listSearch.trim().toLowerCase();
            const searchBlockedSet = new Set(settings.searchBlockedLists);
            const visibleGroupIds = stateData.lists
                .filter((entry) => entry.type === 'Group' && entry.items.some((l) => !searchBlockedSet.has(l.id)))
                .map((entry) => entry.id);
            const hasGroups = visibleGroupIds.length > 0;
            const allCollapsed = hasGroups && visibleGroupIds.every((id) => collapsedGroups.has(id));
            const isDefaultCollapsed = settings.groupCollapseMode === 'collapsed';

            const renderListRow = (l) => {
                const isAdded = l.items.some((it) => it.id === numId && it.type === itemType);
                return `
                    <li>
                        <button type="button" class="rail-popover-row ${isAdded ? 'rail-checked' : ''}" data-rail-list-id="${escapeHtml(l.id)}">
                            <span class="rail-popover-row-name">${escapeHtml(l.name)}</span>
                            <span class="rail-popover-row-count">${l.items.length}</span>
                            ${isAdded ? ICONS.boxChecked : ICONS.box}
                        </button>
                    </li>`;
            };

            let recentHtml = '';
            if (!q && settings.lastUsedListId && !searchBlockedSet.has(settings.lastUsedListId)) {
                const recentEntry = getAllListsFlat().find((x) => x.list.id === settings.lastUsedListId);
                if (recentEntry) {
                    recentHtml = `
                        <div class="rail-recent-section">
                            <div class="rail-recent-label">Recently Added</div>
                            <ul class="rail-popover-list" style="max-height:none;">${renderListRow(recentEntry.list)}</ul>
                        </div>`;
                }
            }

            const toolbarHtml = hasGroups && !q ? `
                <div class="rail-group-toolbar rail-popover-toolbar">
                    <button type="button" class="rail-mini-btn ${isDefaultCollapsed ? 'rail-btn-active' : ''} rail-toggle-collapse-mode" title="${
                        isDefaultCollapsed
                            ? 'Groups start collapsed every time. Click to remember open/closed state instead.'
                            : 'Remembers which groups are open/closed. Click to collapse all by default instead.'
                    }">${isDefaultCollapsed ? 'Default: Collapsed' : 'Remember State'}</button>
                    <button type="button" class="rail-mini-btn rail-toggle-all-groups">${allCollapsed ? 'Expand All' : 'Collapse All'}</button>
                </div>` : '';

            const listHtml = [];
            if (stateData.lists.length === 0) {
                listHtml.push('<div style="font-size:12.5px;color:var(--rail-muted);padding:8px 2px;">No lists yet. Create one below or import your RoSeal backup in Data.</div>');
            } else {
                for (const entry of stateData.lists) {
                    if (entry.type === 'Group') {
                        const allowedLists = entry.items.filter((l) => !searchBlockedSet.has(l.id));
                        const visibleLists = q
                            ? allowedLists.filter((l) => textMatchesSearch(l.name, q))
                            : allowedLists;
                        if (visibleLists.length === 0) continue;

                        const isCollapsed = !q && collapsedGroups.has(entry.id);
                        const checkedInGroup = visibleLists.filter((l) =>
                            l.items.some((it) => it.id === numId && it.type === itemType),
                        ).length;
                        listHtml.push(`
                            <li class="rail-popover-group ${isCollapsed ? 'rail-collapsed' : ''}">
                                <button type="button" class="rail-popover-group-head" data-rail-toggle-group="${escapeHtml(entry.id)}">
                                    <span class="rail-group-chevron">${ICONS.chevronDown}</span>
                                    <span class="rail-popover-group-name">${escapeHtml(entry.isDefault ? 'Unsorted' : (entry.name || 'Unnamed'))}</span>
                                    ${checkedInGroup > 0
                                        ? `<span class="rail-popover-group-badge rail-badge-checked" title="In ${checkedInGroup} list(s) here">✓ ${checkedInGroup}</span>`
                                        : `<span class="rail-popover-group-badge">${visibleLists.length}</span>`}
                                </button>
                                <ul class="rail-popover-group-items">
                                    ${visibleLists.map(renderListRow).join('')}
                                </ul>
                            </li>`);
                    } else {
                        if (searchBlockedSet.has(entry.id)) continue;
                        if (q && !textMatchesSearch(entry.name, q)) continue;
                        listHtml.push(renderListRow(entry));
                    }
                }
                if (listHtml.length === 0) {
                    listHtml.push(`<div style="font-size:12.5px;color:var(--rail-muted);padding:8px 2px;">${
                        q ? 'No lists match your search.' : 'All lists are hidden from Add to List.'
                    }</div>`);
                }
            }

            popBody.innerHTML = `
                ${recentHtml}
                ${toolbarHtml}
                <ul class="rail-popover-list rail-popover-main-list">${listHtml.join('')}</ul>
            `;

            const nextListEl = popBody.querySelector('.rail-popover-main-list');
            if (nextListEl) {
                nextListEl.scrollTop = resetScroll ? 0 : prevScrollTop;
                if (anchorSelector) {
                    const nextAnchor = nextListEl.querySelector(anchorSelector);
                    if (nextAnchor) {
                        const nextRect = nextAnchor.getBoundingClientRect();
                        if (nextRect.height > 0) {
                            const newOffset = nextRect.top - nextListEl.getBoundingClientRect().top;
                            nextListEl.scrollTop += newOffset - anchorOffset;
                        }
                    }
                }
            }

            popBody.querySelector('.rail-toggle-collapse-mode')?.addEventListener('click', () => {
                const nextMode = settings.groupCollapseMode === 'collapsed' ? 'remember' : 'collapsed';
                saveSettings({ groupCollapseMode: nextMode });
                collapsedGroups.clear();
                if (nextMode === 'collapsed') {
                    getAllGroupIds().forEach((id) => collapsedGroups.add(id));
                    showToast('Groups will collapse by default', 'info');
                } else {
                    getInitialCollapsedSet().forEach((id) => collapsedGroups.add(id));
                    showToast('Groups will remember expand/collapse state', 'info');
                }
                renderPopoverBody();
            });

            popBody.querySelector('.rail-toggle-all-groups')?.addEventListener('click', () => {
                const shouldExpand = visibleGroupIds.every((id) => collapsedGroups.has(id));
                if (shouldExpand) {
                    visibleGroupIds.forEach((id) => collapsedGroups.delete(id));
                } else {
                    visibleGroupIds.forEach((id) => collapsedGroups.add(id));
                }
                if (settings.groupCollapseMode === 'remember') {
                    saveSettings({ collapsedGroups: Array.from(collapsedGroups) });
                }
                renderPopoverBody();
            });

            popBody.querySelectorAll('[data-rail-toggle-group]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const gid = btn.dataset.railToggleGroup;
                    if (collapsedGroups.has(gid)) {
                        collapsedGroups.delete(gid);
                    } else {
                        collapsedGroups.add(gid);
                    }
                    if (settings.groupCollapseMode === 'remember') {
                        saveSettings({ collapsedGroups: Array.from(collapsedGroups) });
                    }
                    renderPopoverBody();
                });
            });

            popBody.querySelectorAll('.rail-popover-row').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const added = toggleItemInList(btn.dataset.railListId, numId, itemType);
                    const lName = btn.querySelector('.rail-popover-row-name').textContent;
                    showToast(added ? `Added to "${lName}"` : `Removed from "${lName}"`, added ? 'success' : 'info');
                    renderPopoverBody();
                });
            });

            positionPopover();
        };

        popSearchInput.addEventListener('input', (e) => {
            listSearch = e.target.value;
            renderPopoverBody(true);
        });
        bindWholeWordsButtons(pop, () => {
            syncWholeWordsButtons(pop);
            renderPopoverBody(true);
        });

        const doCreate = () => {
            const val = newListInput.value.trim();
            if (!val) return;
            newListInput.value = '';
            createList(val, { id: numId, type: itemType });
            showToast(`Created "${val}" & added item`, 'success');
            renderPopoverBody();
        };
        pop.querySelector('.rail-create-list-btn').addEventListener('click', doCreate);
        newListInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                doCreate();
            }
        });

        renderPopoverBody();
        document.body.appendChild(pop);
        positionPopover();
        bindPopoverDismiss(pop, anchorEl);
        activePopover = pop;
    }

    function openCacheSettingsPopover(anchorEl, onForceRefreshVisible, onCacheCleared) {
        if (activePopover && activePopover.dataset.railTargetKey === '__CACHE_SETTINGS__') {
            closePopover();
            return;
        }
        closePopover();

        const pop = document.createElement('div');
        pop.className = 'rail-popover';
        pop.dataset.railTargetKey = '__CACHE_SETTINGS__';

        const cachedCount = Object.keys(metaCache).length;
        const presets = [
            { label: '1 day', days: 1 },
            { label: '3 days', days: 3 },
            { label: '7 days', days: 7 },
            { label: '14 days', days: 14 },
            { label: '30 days', days: 30 },
            { label: 'Never', days: 0, title: 'Keep cached forever (refresh manually only)' },
        ];
        const isCustomDays = !presets.some((p) => p.days === settings.cacheDays);

        pop.innerHTML = `
            <div class="rail-popover-header">
                <h4 class="rail-popover-title">Thumbnail Cache</h4>
            </div>
            <p class="rail-popover-sub">${cachedCount.toLocaleString()} item(s) cached. Auto-recache after:</p>
            <div class="rail-cache-presets">
                ${presets.map((p) => `
                    <button type="button" class="rail-btn ${settings.cacheDays === p.days ? 'rail-btn-active' : ''}" data-days="${p.days}"${p.title ? ` title="${p.title}"` : ''}>
                        ${p.label}
                    </button>
                `).join('')}
            </div>
            <div class="rail-popover-create-row" style="margin-bottom:10px;">
                <input type="number" min="0" max="365" class="rail-input rail-custom-days ${isCustomDays ? 'rail-input-active' : ''}" value="${settings.cacheDays}" placeholder="Days (0 = Never)">
                <button type="button" class="rail-btn rail-btn-primary rail-save-days">Set Days</button>
            </div>
            <div class="rail-popover-create" style="display:flex;gap:6px;">
                <button type="button" class="rail-btn rail-refresh-visible" style="flex:1;" title="Re-fetch currently visible items">${ICONS.refresh} Refresh View</button>
                <button type="button" class="rail-btn rail-btn-danger rail-clear-cache" title="Wipe all cached thumbnails & names">Clear All</button>
            </div>
        `;

        const applyDays = (days) => {
            saveSettings({ cacheDays: days });
            showToast(days === 0 ? 'Auto-recache off (cached forever until manually refreshed)' : `Cache set to refresh every ${days} day(s)`, 'success');
            closePopover();
        };

        pop.querySelectorAll('[data-days]').forEach((btn) => {
            btn.addEventListener('click', () => applyDays(Number(btn.dataset.days)));
        });

        const customInput = pop.querySelector('.rail-custom-days');
        const saveCustom = () => {
            const val = Number.parseInt(customInput.value, 10);
            if (!Number.isFinite(val) || val < 0 || val > 365) {
                showToast('Enter a number between 0 and 365', 'error');
                return;
            }
            applyDays(val);
        };
        pop.querySelector('.rail-save-days').addEventListener('click', saveCustom);
        customInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') saveCustom();
        });

        pop.querySelector('.rail-refresh-visible').addEventListener('click', () => {
            closePopover();
            onForceRefreshVisible?.();
        });

        pop.querySelector('.rail-clear-cache').addEventListener('click', () => {
            if (!confirm('Clear all cached item names & thumbnails? They will re-fetch as you scroll.')) return;
            clearAllMetaCache();
            closePopover();
            onCacheCleared?.();
            showToast('Cleared thumbnail cache', 'success');
        });

        document.body.appendChild(pop);
        positionPopover(pop, anchorEl);
        bindPopoverDismiss(pop, anchorEl);
        activePopover = pop;
    }

    function openDataMenuPopover(anchorEl, onImportClick, onExportClick, onClearedAll) {
        if (activePopover && activePopover.dataset.railTargetKey === '__DATA_MENU__') {
            closePopover();
            return;
        }
        closePopover();

        const pop = document.createElement('div');
        pop.className = 'rail-popover rail-data-popover';
        pop.dataset.railTargetKey = '__DATA_MENU__';

        let confirmingClear = false;

        const renderMenu = () => {
            const flat = getAllListsFlat();
            const listCount = flat.length;
            const groupCount = stateData.lists.filter((x) => x.type === 'Group').length;
            const totalItems = flat.reduce((sum, x) => sum + x.list.items.length, 0);
            const hasAnything = stateData.lists.length > 0;

            pop.innerHTML = `
                <button type="button" class="rail-menu-item rail-menu-import">${ICONS.upload}<span>Import RoSeal / JSON Backup</span></button>
                <button type="button" class="rail-menu-item rail-menu-export">${ICONS.download}<span>Export JSON Backup</span></button>
                <div class="rail-menu-divider"></div>
                ${confirmingClear ? `
                    <div class="rail-confirm-box">
                        <div>Delete all <b>${listCount}</b> list(s)${groupCount ? ` in <b>${groupCount}</b> group(s)` : ''} and <b>${totalItems.toLocaleString()}</b> item(s)?</div>
                        <div style="color:var(--rail-muted);margin-top:3px;">This cannot be undone. Export a backup first if needed.</div>
                        <div class="rail-confirm-actions">
                            <button type="button" class="rail-btn rail-clear-cancel" style="flex:1;">Cancel</button>
                            <button type="button" class="rail-btn rail-btn-danger rail-clear-confirm" style="flex:1;">Delete All</button>
                        </div>
                    </div>
                ` : `
                    <button type="button" class="rail-menu-item rail-menu-danger rail-menu-clear" ${!hasAnything ? 'disabled' : ''}>
                        ${ICONS.trash}<span>Clear All Lists...</span>
                    </button>
                `}
            `;

            pop.querySelector('.rail-menu-import').addEventListener('click', () => {
                closePopover();
                onImportClick?.();
            });
            pop.querySelector('.rail-menu-export').addEventListener('click', () => {
                closePopover();
                onExportClick?.();
            });

            if (confirmingClear) {
                pop.querySelector('.rail-clear-cancel').addEventListener('click', () => {
                    confirmingClear = false;
                    renderMenu();
                });
                pop.querySelector('.rail-clear-confirm').addEventListener('click', () => {
                    clearAllLists();
                    closePopover();
                    onClearedAll?.();
                    showToast('Cleared all lists & groups', 'success');
                });
            } else {
                pop.querySelector('.rail-menu-clear')?.addEventListener('click', () => {
                    confirmingClear = true;
                    renderMenu();
                    positionPopover(pop, anchorEl);
                });
            }
        };

        renderMenu();
        document.body.appendChild(pop);
        positionPopover(pop, anchorEl);
        bindPopoverDismiss(pop, anchorEl);
        activePopover = pop;
    }

    // =========================================================================
    // 8. MAIN LISTS MANAGER & VIRTUALIZED VIEWER MODAL
    // =========================================================================
    let activeModal = null;

    function openListsManager() {
        if (activeModal) {
            activeModal.cleanup?.();
            activeModal.remove();
            activeModal = null;
            return;
        }
        closePopover();

        let selectedListId = getAllListsFlat()[0]?.list.id || '__ALL__';
        let searchQuery = '';
        let sidebarSearch = '';
        let organizeMode = false;
        let wornAssetIds = new Set();
        let pendingImport = null;
        const retriedBrokenThumbs = new Set();
        let collapsedGroupIds = getInitialCollapsedSet();
        let lastCollapseMode = settings.groupCollapseMode;
        let lastSearchBlockedSig = settings.searchBlockedLists.join(',');

        // Virtual scrolling state
        const listScrollPositions = new Map();
        let currentFilteredItems = [];
        let currentActiveListObj = null;
        let lastRenderedRange = '';
        let lastVisibleSlice = [];
        let scrollRaf = null;
        let metaFetchTimer = null;
        let avatarRedrawTimer = null;

        const triggerAvatarRedrawNow = () => {
            if (avatarRedrawTimer) {
                clearTimeout(avatarRedrawTimer);
                avatarRedrawTimer = null;
            }
            if (!isAvatarPage()) return;
            document.querySelector('.redraw-avatar .redraw-link, .redraw-link')?.click();
        };

        const scheduleAvatarRedraw = () => {
            if (!isAvatarPage()) return;
            if (avatarRedrawTimer) clearTimeout(avatarRedrawTimer);
            avatarRedrawTimer = setTimeout(triggerAvatarRedrawNow, 600);
        };

        // Pointer drag-and-drop state
        let dragState = null;
        let dropTarget = null;
        let pendingDrag = null;
        let dragGhost = null;
        let lastPointerX = 0;
        let lastPointerY = 0;
        let suppressNextClick = false;
        let dragScrollRaf = null;

        const backdrop = document.createElement('div');
        backdrop.className = 'rail-backdrop';

        const modal = document.createElement('div');
        modal.className = 'rail-modal';
        backdrop.appendChild(modal);

        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = '.json,application/json';
        fileInput.style.display = 'none';
        backdrop.appendChild(fileInput);

        // Build static modal shell ONCE
        modal.innerHTML = `
            <div class="rail-modal-header">
                <div class="rail-modal-title">${ICONS.lists} Avatar Item Lists</div>
                <div class="rail-field rail-search-field">
                    <input type="search" class="rail-input rail-search-input" placeholder="Filter items or ID...">
                    <button type="button" class="rail-whole-words" role="switch" aria-label="Whole words">${ICONS.wholeWords}</button>
                </div>
                <button type="button" class="rail-btn rail-toggle-org">${ICONS.edit} Organize</button>
                ${isAvatarPage() ? `<button type="button" class="rail-btn rail-toggle-unlisted ${unlistedMode ? 'rail-btn-warn-active' : ''}" title="Highlight tiles on /my/avatar that aren't in any list">${ICONS.highlight} Unlisted</button>` : ''}
                ${isAvatarPage() ? `<button type="button" class="rail-btn rail-toggle-unfav ${unfavoriteMode ? 'rail-btn-danger' : ''}" title="Select tiles on /my/avatar or in My Lists to batch unfavorite">${ICONS.starOff} Unfavorite</button>` : ''}
                <button type="button" class="rail-btn rail-btn-cache" title="Configure thumbnail recache days & refresh">${ICONS.clock} <span class="rail-cache-label">${escapeHtml(formatCacheLabel())}</span></button>
                <button type="button" class="rail-btn rail-btn-data" title="Import, Export, or Clear All Lists">${ICONS.database} Data ${ICONS.chevronDown}</button>
                <button type="button" class="rail-icon-btn rail-modal-close" title="Close">${ICONS.close}</button>
            </div>
            <div class="rail-import-banner-slot"></div>
            <div class="rail-modal-body">
                <aside class="rail-sidebar">
                    <div class="rail-sidebar-search-wrap">
                        <div class="rail-field">
                            <input type="search" class="rail-input rail-sidebar-search" placeholder="Search lists...">
                            <button type="button" class="rail-whole-words" role="switch" aria-label="Whole words">${ICONS.wholeWords}</button>
                        </div>
                    </div>
                    <div class="rail-sidebar-toolbar-slot"></div>
                    <div class="rail-sidebar-body">
                        <div class="rail-sidebar-scroll"></div>
                        <div class="rail-sidebar-track rail-track-hidden" title="Drag or tap to scroll lists">
                            <div class="rail-sidebar-thumb"></div>
                        </div>
                    </div>
                    <div class="rail-sidebar-footer">
                        <button type="button" class="rail-btn rail-btn-primary rail-add-list" style="flex:1;">+ List</button>
                        <button type="button" class="rail-btn rail-add-group" style="flex:1;">+ Group</button>
                    </div>
                </aside>
                <section class="rail-content">
                    <div class="rail-content-bar">
                        <div class="rail-content-title"></div>
                        <div class="rail-quick-add-wrap" style="display:flex;gap:5px;align-items:center;">
                            <input type="text" class="rail-input rail-quick-id" style="width:135px;" placeholder="Add Asset ID...">
                            <button type="button" class="rail-btn rail-quick-add-btn">+ Add</button>
                        </div>
                        <button type="button" class="rail-btn rail-sync-worn" title="Sync currently worn items">${ICONS.refresh} Sync Worn</button>
                    </div>
                    <div class="rail-grid-scroll"></div>
                </section>
            </div>
        `;

        const sidebarEl = modal.querySelector('.rail-sidebar');
        const sidebarToolbarSlot = modal.querySelector('.rail-sidebar-toolbar-slot');
        const sidebarSearchInput = modal.querySelector('.rail-sidebar-search');
        sidebarSearchInput.addEventListener('input', (e) => {
            sidebarSearch = e.target.value;
            renderSidebar();
        });
        let lastWholeWords = settings.wholeWords;
        bindWholeWordsButtons(modal);
        const sidebarScroll = modal.querySelector('.rail-sidebar-scroll');
        const sidebarTrack = modal.querySelector('.rail-sidebar-track');
        const sidebarThumb = modal.querySelector('.rail-sidebar-thumb');

        let trackDrag = null;
        let sidebarThumbRaf = null;
        const TRACK_PAD = 4;

        const getScrollbarMetrics = () => {
            const clientH = sidebarScroll.clientHeight;
            const scrollH = sidebarScroll.scrollHeight;
            const maxScroll = Math.max(0, scrollH - clientH);
            const trackH = sidebarTrack.clientHeight;
            const usableTrack = Math.max(0, trackH - TRACK_PAD * 2);
            const minThumb = (window.innerWidth <= 720 || window.matchMedia('(hover: none)').matches) ? 44 : 36;
            const thumbH = scrollH > 0
                ? Math.min(usableTrack, Math.max(minThumb, Math.round((clientH / scrollH) * usableTrack)))
                : usableTrack;
            const maxThumbTop = Math.max(0, usableTrack - thumbH);
            return { maxScroll, thumbH, maxThumbTop };
        };

        const syncSidebarScrollbar = () => {
            const { maxScroll, thumbH, maxThumbTop } = getScrollbarMetrics();
            if (maxScroll <= 1) {
                sidebarTrack.classList.add('rail-track-hidden');
                return;
            }
            sidebarTrack.classList.remove('rail-track-hidden');
            const ratio = Math.max(0, Math.min(1, sidebarScroll.scrollTop / maxScroll));
            const thumbTop = Math.round(ratio * maxThumbTop);
            sidebarThumb.style.height = `${thumbH}px`;
            sidebarThumb.style.transform = `translateY(${TRACK_PAD + thumbTop}px)`;
        };

        const scrubSidebarToClientY = (clientY, grabOffset) => {
            const { maxScroll, maxThumbTop } = getScrollbarMetrics();
            if (maxScroll <= 1 || maxThumbTop <= 0) return;
            const trackRect = sidebarTrack.getBoundingClientRect();
            const rawTop = clientY - trackRect.top - TRACK_PAD - grabOffset;
            const clampedTop = Math.max(0, Math.min(maxThumbTop, rawTop));
            sidebarScroll.scrollTop = (clampedTop / maxThumbTop) * maxScroll;
            syncSidebarScrollbar();
        };

        const onTrackPointerMove = (e) => {
            if (!trackDrag || e.pointerId !== trackDrag.pointerId) return;
            e.preventDefault();
            scrubSidebarToClientY(e.clientY, trackDrag.grabOffset);
        };

        const stopTrackDrag = () => {
            if (!trackDrag) return;
            const pid = trackDrag.pointerId;
            trackDrag = null;
            sidebarTrack.classList.remove('rail-track-dragging');
            try { sidebarTrack.releasePointerCapture?.(pid); } catch {}
            window.removeEventListener('pointermove', onTrackPointerMove, true);
            window.removeEventListener('pointerup', onTrackPointerUp, true);
            window.removeEventListener('pointercancel', onTrackPointerUp, true);
        };

        const onTrackPointerUp = (e) => {
            if (!trackDrag || e.pointerId !== trackDrag.pointerId) return;
            stopTrackDrag();
        };

        sidebarTrack.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            if (trackDrag) return;
            e.preventDefault();
            e.stopPropagation();

            const thumbRect = sidebarThumb.getBoundingClientRect();
            const onThumb = e.clientY >= thumbRect.top && e.clientY <= thumbRect.bottom;
            const grabOffset = onThumb ? (e.clientY - thumbRect.top) : (thumbRect.height / 2);

            trackDrag = { pointerId: e.pointerId, grabOffset };
            sidebarTrack.classList.add('rail-track-dragging');
            try { sidebarTrack.setPointerCapture?.(e.pointerId); } catch {}

            if (!onThumb) scrubSidebarToClientY(e.clientY, grabOffset);

            window.addEventListener('pointermove', onTrackPointerMove, true);
            window.addEventListener('pointerup', onTrackPointerUp, true);
            window.addEventListener('pointercancel', onTrackPointerUp, true);
        });

        sidebarScroll.addEventListener('scroll', () => {
            if (sidebarThumbRaf) return;
            sidebarThumbRaf = requestAnimationFrame(() => {
                sidebarThumbRaf = null;
                syncSidebarScrollbar();
            });
        }, { passive: true });
        const gridScroll = modal.querySelector('.rail-grid-scroll');
        const contentTitleEl = modal.querySelector('.rail-content-title');
        const quickAddWrap = modal.querySelector('.rail-quick-add-wrap');
        const quickInput = modal.querySelector('.rail-quick-id');
        const importBannerSlot = modal.querySelector('.rail-import-banner-slot');
        const orgToggleBtn = modal.querySelector('.rail-toggle-org');
        const unlistedToggleBtn = modal.querySelector('.rail-toggle-unlisted');
        const unfavToggleBtn = modal.querySelector('.rail-toggle-unfav');
        const cacheBtn = modal.querySelector('.rail-btn-cache');
        const cacheLabelEl = modal.querySelector('.rail-cache-label');
        const dataBtn = modal.querySelector('.rail-btn-data');

        const getActiveItems = () => {
            if (selectedListId === '__ALL__') {
                const seen = new Set();
                const all = [];
                for (const { list } of getAllListsFlat()) {
                    for (const it of list.items) {
                        const k = `${it.type}_${it.id}`;
                        if (!seen.has(k)) {
                            seen.add(k);
                            all.push(it);
                        }
                    }
                }
                return { title: 'All Listed Items', list: null, items: all };
            }
            const found = getAllListsFlat().find((x) => x.list.id === selectedListId);
            if (!found) {
                selectedListId = '__ALL__';
                return getActiveItems();
            }
            return { title: found.list.name, list: found.list, items: found.list.items };
        };

        const renderImportBanner = () => {
            if (!pendingImport) {
                importBannerSlot.innerHTML = '';
                return;
            }
            const preview = mergeStorageData(stateData, pendingImport.data);
            importBannerSlot.innerHTML = `
                <div class="rail-import-banner">
                    <span>Ready to import <b>${pendingImport.listCount}</b> list(s) with <b>${pendingImport.itemCount}</b> item(s) from backup.<br>
                    <b>Merge</b> adds ${preview.addedItems} missing item(s) to your existing lists (including any you removed since the backup) and creates ${preview.newLists} new list(s). <b>Replace</b> makes your lists match the backup exactly.</span>
                    <div style="display:flex;gap:6px;">
                        <button type="button" class="rail-btn rail-btn-primary rail-imp-merge">Merge With Current</button>
                        <button type="button" class="rail-btn rail-btn-danger rail-imp-replace">Replace Current</button>
                        <button type="button" class="rail-btn rail-imp-cancel">Cancel</button>
                    </div>
                </div>`;

            importBannerSlot.querySelector('.rail-imp-merge').addEventListener('click', () => {
                const merged = mergeStorageData(stateData, pendingImport.data);
                saveData(merged.data, 'items');
                showToast(`Merged: ${merged.addedItems} item(s) added to existing lists, ${merged.newLists} new list(s)`, 'success');
                pendingImport = null;
                renderImportBanner();
                renderSidebar();
                refreshGridData(true);
            });
            importBannerSlot.querySelector('.rail-imp-replace').addEventListener('click', () => {
                saveData(pendingImport.data, 'items');
                listScrollPositions.clear();
                selectedListId = getAllListsFlat()[0]?.list.id || '__ALL__';
                showToast(`Imported ${pendingImport.listCount} list(s)`, 'success');
                pendingImport = null;
                renderImportBanner();
                renderSidebar();
                refreshGridData(true);
            });
            importBannerSlot.querySelector('.rail-imp-cancel').addEventListener('click', () => {
                pendingImport = null;
                renderImportBanner();
            });
        };

        // --- Virtual Grid Renderer (keyed card reuse — zero scroll flicker) ---
        const mountedCards = new Map(); // index -> { el, key, thumb, name, isWorn, isUnfavSelected, x, y, w, h }

        const syncCardElement = (entry, it) => {
            const key = `${it.type}_${it.id}`;
            const meta = metaCache[key] || {};
            const isWorn = it.type === 'Asset' && wornAssetIds.has(it.id);
            const isUnfavSelected = Boolean(unfavoriteMode && it.type === 'Asset' && unfavSelectedMap.has(key));
            const displayName = meta.name || `${it.type === 'UserOutfit' ? 'Outfit' : 'Asset'} #${it.id}`;
            const thumbUrl = meta.thumb || '';

            if (entry.isUnfavSelected !== isUnfavSelected) {
                entry.isUnfavSelected = isUnfavSelected;
                entry.el.classList.toggle('rail-unfav-selected', isUnfavSelected);
            }

            if (entry.isWorn !== isWorn) {
                entry.isWorn = isWorn;
                entry.el.classList.toggle('rail-worn', isWorn);
                const thumbBox = entry.el.querySelector('.rail-card-thumb');
                const existingBadge = thumbBox?.querySelector('.rail-worn-badge');
                if (isWorn && !existingBadge && thumbBox) {
                    const badge = document.createElement('span');
                    badge.className = 'rail-worn-badge';
                    badge.title = 'Currently Wearing';
                    badge.innerHTML = ICONS.check;
                    thumbBox.appendChild(badge);
                } else if (!isWorn && existingBadge) {
                    existingBadge.remove();
                }
            }

            if (entry.name !== displayName) {
                entry.name = displayName;
                entry.el.title = displayName;
                const cap = entry.el.querySelector('.rail-card-caption');
                if (cap) cap.textContent = displayName;
            }

            if (entry.thumb !== thumbUrl) {
                entry.thumb = thumbUrl;
                const thumbBox = entry.el.querySelector('.rail-card-thumb');
                if (thumbBox) {
                    const existingImg = thumbBox.querySelector('img');
                    const placeholder = thumbBox.querySelector('.rail-thumb-placeholder');
                    if (thumbUrl) {
                        if (placeholder) placeholder.remove();
                        if (existingImg) {
                            existingImg.src = thumbUrl;
                        } else {
                            const img = document.createElement('img');
                            img.src = thumbUrl;
                            img.alt = '';
                            img.decoding = 'async';
                            img.addEventListener('error', () => {
                                if (retriedBrokenThumbs.has(key)) return;
                                retriedBrokenThumbs.add(key);
                                if (metaCache[key]) delete metaCache[key].thumb;
                                fetchMetadataBatch([it], () => {
                                    if (backdrop.isConnected) syncAllMountedCards();
                                }, true);
                            });
                            thumbBox.prepend(img);
                        }
                    } else {
                        if (existingImg) existingImg.remove();
                        if (!placeholder) {
                            const span = document.createElement('span');
                            span.className = 'rail-thumb-placeholder';
                            span.style.cssText = 'font-size:11px;color:var(--rail-muted);';
                            span.textContent = 'Loading...';
                            thumbBox.prepend(span);
                        }
                    }
                }
            }
        };

        const syncAllMountedCards = () => {
            for (const [idx, entry] of mountedCards) {
                const it = currentFilteredItems[idx];
                if (it) syncCardElement(entry, it);
            }
        };

        const scheduleViewportMetaFetch = (force = false) => {
            if (metaFetchTimer) clearTimeout(metaFetchTimer);
            const run = () => {
                if (!backdrop.isConnected || lastVisibleSlice.length === 0) return;
                fetchMetadataBatch(lastVisibleSlice, () => {
                    if (backdrop.isConnected) syncAllMountedCards();
                }, force);
            };
            if (force) {
                run();
            } else {
                metaFetchTimer = setTimeout(run, 80);
            }
        };

        const buildCardElement = (it, list) => {
            const key = `${it.type}_${it.id}`;
            const meta = metaCache[key] || {};
            const isWorn = it.type === 'Asset' && wornAssetIds.has(it.id);
            const isUnfavSelected = Boolean(unfavoriteMode && it.type === 'Asset' && unfavSelectedMap.has(key));
            const isAsset = it.type === 'Asset';
            const displayName = meta.name || `${it.type === 'UserOutfit' ? 'Outfit' : 'Asset'} #${it.id}`;
            const thumbUrl = meta.thumb || '';
            const catalogUrl = isAsset ? `https://www.roblox.com/catalog/${it.id}` : '';

            const card = document.createElement('div');
            card.className = `rail-card ${isWorn ? 'rail-worn' : ''} ${isUnfavSelected ? 'rail-unfav-selected' : ''}`;
            card.dataset.railCardKey = key;
            card.title = displayName;

            const innerHtml = `
                <div class="rail-card-thumb">
                    ${thumbUrl
                        ? `<img src="${escapeHtml(thumbUrl)}" alt="" decoding="async">`
                        : '<span class="rail-thumb-placeholder" style="font-size:11px;color:var(--rail-muted);">Loading...</span>'}
                    ${isWorn ? `<span class="rail-worn-badge" title="Currently Wearing">${ICONS.check}</span>` : ''}
                    ${it.type === 'UserOutfit' ? '<span class="rail-type-tag">Outfit</span>' : ''}
                </div>
                <div class="rail-card-caption">${escapeHtml(displayName)}</div>
            `;

            card.innerHTML = `
                ${isAsset
                    ? `<a class="rail-card-link" href="${catalogUrl}" target="_blank" rel="noopener">${innerHtml}</a>`
                    : `<div class="rail-card-link">${innerHtml}</div>`}
                <div class="rail-card-actions">
                    ${isAsset ? `<button type="button" class="rail-card-act-btn rail-act-open" title="Open Catalog Page">${ICONS.extLink}</button>` : ''}
                    <button type="button" class="rail-card-act-btn rail-act-lists" title="Manage Lists">${ICONS.lists}</button>
                    ${list ? `<button type="button" class="rail-card-act-btn rail-act-del" title="Remove from this list">${ICONS.close}</button>` : ''}
                </div>
            `;

            const img = card.querySelector('img');
            if (img) {
                img.addEventListener('error', () => {
                    if (retriedBrokenThumbs.has(key)) return;
                    retriedBrokenThumbs.add(key);
                    if (metaCache[key]) delete metaCache[key].thumb;
                    fetchMetadataBatch([it], () => {
                        if (backdrop.isConnected) syncAllMountedCards();
                    }, true);
                });
            }

            card.querySelector('.rail-act-open')?.addEventListener('click', (e) => {
                e.stopPropagation();
                window.open(catalogUrl, '_blank', 'noopener');
            });

            card.querySelector('.rail-act-lists')?.addEventListener('click', (e) => {
                e.stopPropagation();
                openAddToListPopover(e.currentTarget, it.id, it.type);
            });

            card.querySelector('.rail-act-del')?.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleItemInList(list.id, it.id, it.type);
                showToast(`Removed from "${list.name}"`);
            });

            card.querySelector('.rail-card-link').addEventListener('click', async (e) => {
                if (isAsset && (e.ctrlKey || e.metaKey || e.shiftKey)) return;
                e.preventDefault();

                const latestMeta = metaCache[key] || {};
                const latestName = latestMeta.name || `${it.type === 'UserOutfit' ? 'Outfit' : 'Asset'} #${it.id}`;

                if (unfavoriteMode) {
                    if (unfavRunning) return;
                    if (it.type !== 'Asset') {
                        showToast('This item cannot be unfavorited here', 'info');
                        return;
                    }
                    toggleUnfavSelection({ id: it.id, type: 'Asset', name: latestName });
                    return;
                }

                card.classList.add('rail-busy');
                try {
                    if (it.type === 'UserOutfit') {
                        const outfit = await wearUserOutfit(it.id);
                        await refreshWorn(true);
                        scheduleAvatarRedraw();
                        if (outfit.problems.length > 0) {
                            showToast(`"${outfit.name}" only partly applied: ${outfit.problems.join(' • ')}`, 'error');
                        } else {
                            showToast(outfit.isPartial ? `Equipped ${outfit.name}` : `Applied outfit "${outfit.name}"`, 'success');
                        }
                    } else {
                        const res = await toggleWearAsset(it.id, latestMeta.assetType);
                        wornAssetIds = new Set(res.assets.map((a) => Number(a.id)));
                        syncAllMountedCards();
                        scheduleAvatarRedraw();
                        showToast(res.worn ? `Equipped ${latestName}` : `Unequipped ${latestName}`, 'success');
                    }
                } catch (err) {
                    showToast(err.message || 'Failed to update avatar', 'error');
                } finally {
                    card.classList.remove('rail-busy');
                }
            });

            return { el: card, key, thumb: thumbUrl, name: displayName, isWorn, isUnfavSelected, x: -1, y: -1, w: -1, h: -1 };
        };

        const renderVisibleWindow = (forceDomUpdate = false, targetScrollTop = null) => {
            const total = currentFilteredItems.length;
            if (total === 0) {
                mountedCards.clear();
                lastRenderedRange = 'empty';
                lastVisibleSlice = [];
                gridScroll.innerHTML = `<div class="rail-empty">${
                    searchQuery.trim()
                        ? 'No items match your search (search checks Asset IDs and cached item names).'
                        : 'This list is empty. Add items from any Catalog page, your Avatar Editor, or paste an Asset ID above.'
                }</div>`;
                gridScroll.scrollTop = 0;
                return;
            }

            const GAP = 12;
            const MIN_CARD_W = window.innerWidth <= 720 ? 105 : 128;
            const innerW = Math.max(120, gridScroll.clientWidth - 32);
            const cols = Math.max(1, Math.floor((innerW + GAP) / (MIN_CARD_W + GAP)));
            const cardW = (innerW - GAP * (cols - 1)) / cols;
            const rowHeight = Math.ceil(cardW + 38);
            const rowStride = rowHeight + GAP;

            const totalRows = Math.ceil(total / cols);
            const totalHeight = Math.max(0, totalRows * rowStride - GAP);

            let spacer = gridScroll.querySelector(':scope > .rail-vspacer');
            if (!spacer) {
                mountedCards.clear();
                gridScroll.innerHTML = '';
                spacer = document.createElement('div');
                spacer.className = 'rail-vspacer';
                gridScroll.appendChild(spacer);
            }
            const heightPx = `${totalHeight}px`;
            if (spacer.style.height !== heightPx) {
                spacer.style.height = heightPx;
            }

            if (targetScrollTop !== null) {
                gridScroll.scrollTop = targetScrollTop;
            }

            const scrollTop = gridScroll.scrollTop;
            const viewH = Math.max(200, gridScroll.clientHeight);
            const OVERSCAN_ROWS = 3;

            const startRow = Math.max(0, Math.floor(scrollTop / rowStride) - OVERSCAN_ROWS);
            const endRow = Math.min(totalRows - 1, Math.ceil((scrollTop + viewH) / rowStride) + OVERSCAN_ROWS);
            const startIdx = startRow * cols;
            const endIdx = Math.min(total, (endRow + 1) * cols);

            const rangeKey = `${startIdx}_${endIdx}_${cols}_${Math.round(cardW)}_${rowHeight}_${total}`;
            if (!forceDomUpdate && rangeKey === lastRenderedRange) return;
            lastRenderedRange = rangeKey;

            for (const [idx, entry] of mountedCards) {
                if (idx < startIdx || idx >= endIdx) {
                    entry.el.remove();
                    mountedCards.delete(idx);
                }
            }

            const newFrag = document.createDocumentFragment();
            const slice = [];
            for (let idx = startIdx; idx < endIdx; idx++) {
                const it = currentFilteredItems[idx];
                slice.push(it);
                const row = Math.floor(idx / cols);
                const col = idx % cols;
                const x = Math.round(col * (cardW + GAP));
                const y = row * rowStride;
                const w = Math.floor(cardW);

                let entry = mountedCards.get(idx);
                if (!entry) {
                    entry = buildCardElement(it, currentActiveListObj);
                    entry.x = x;
                    entry.y = y;
                    entry.w = w;
                    entry.h = rowHeight;
                    entry.el.style.left = `${x}px`;
                    entry.el.style.top = `${y}px`;
                    entry.el.style.width = `${w}px`;
                    entry.el.style.height = `${rowHeight}px`;
                    mountedCards.set(idx, entry);
                    newFrag.appendChild(entry.el);
                } else {
                    if (entry.x !== x) { entry.x = x; entry.el.style.left = `${x}px`; }
                    if (entry.y !== y) { entry.y = y; entry.el.style.top = `${y}px`; }
                    if (entry.w !== w) { entry.w = w; entry.el.style.width = `${w}px`; }
                    if (entry.h !== rowHeight) { entry.h = rowHeight; entry.el.style.height = `${rowHeight}px`; }
                    if (forceDomUpdate) syncCardElement(entry, it);
                }
            }
            if (newFrag.childNodes.length > 0) {
                spacer.appendChild(newFrag);
            }

            lastVisibleSlice = slice;
            scheduleViewportMetaFetch(false);
        };

        const refreshGridData = (scrollMode = false) => {
            const { title, list, items } = getActiveItems();
            currentActiveListObj = list;
            quickAddWrap.style.display = list ? 'flex' : 'none';

            const q = searchQuery.trim().toLowerCase();
            currentFilteredItems = q
                ? items.filter((it) => {
                    const meta = metaCache[`${it.type}_${it.id}`];
                    return textMatchesSearch(it.id, q) || textMatchesSearch(meta?.name, q);
                })
                : items;

            contentTitleEl.textContent = `${title} (${currentFilteredItems.length}${q ? ` / ${items.length}` : ''})`;

            for (const entry of mountedCards.values()) entry.el.remove();
            mountedCards.clear();
            lastRenderedRange = '';

            let targetScrollTop = null;
            if (scrollMode === 'restore') {
                targetScrollTop = listScrollPositions.get(selectedListId) || 0;
            } else if (scrollMode === true || scrollMode === 'reset') {
                targetScrollTop = 0;
            }
            renderVisibleWindow(true, targetScrollTop);
        };

        const refreshWorn = async (silent = true) => {
            try {
                const avatar = await getCurrentAvatar();
                wornAssetIds = new Set((avatar.assets || []).map((a) => Number(a.id)));
                syncAllMountedCards();
                if (!silent) showToast('Synced currently worn items', 'success');
            } catch {
                if (!silent) showToast('Could not read current avatar (are you logged in?)', 'error');
            }
        };

        // --- Sidebar Renderer + Smooth Scroll-Wheel Pointer Drag-and-Drop ---
        const clearDropHighlights = () => {
            sidebarScroll.querySelectorAll('.rail-drop-before, .rail-drop-after, .rail-drop-into, .rail-drop-group-before, .rail-drop-group-after').forEach((el) => {
                el.classList.remove('rail-drop-before', 'rail-drop-after', 'rail-drop-into', 'rail-drop-group-before', 'rail-drop-group-after');
            });
        };

        const updateGhost = (clientX, clientY, hint, valid) => {
            if (!dragGhost) return;
            dragGhost.style.left = `${clientX}px`;
            dragGhost.style.top = `${clientY}px`;
            dragGhost.classList.toggle('rail-ghost-invalid', !valid);
            const hintEl = dragGhost.querySelector('.rail-drag-ghost-hint');
            if (hintEl) hintEl.textContent = hint;
        };

        const updateDropTargetAt = (clientX, clientY) => {
            clearDropHighlights();
            dropTarget = null;
            if (!dragState) return;

            const el = document.elementFromPoint(clientX, clientY);
            if (!el || !sidebarScroll.contains(el)) {
                updateGhost(clientX, clientY, 'Release to snap back', false);
                return;
            }

            if (dragState.kind === 'List') {
                const listEl = el.closest('.rail-nav-item[data-rail-list-id]');
                if (listEl && listEl.dataset.railListId !== dragState.id) {
                    const rect = listEl.getBoundingClientRect();
                    const pos = clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                    listEl.classList.add(pos === 'before' ? 'rail-drop-before' : 'rail-drop-after');
                    dropTarget = {
                        kind: 'List',
                        targetGroupId: listEl.dataset.railGroupId || null,
                        targetListId: listEl.dataset.railListId,
                        position: pos,
                    };
                    updateGhost(clientX, clientY, `Drop ${pos} "${listEl.dataset.railListName}"`, true);
                    return;
                }

                const emptySlot = el.closest('.rail-empty-group-drop');
                if (emptySlot) {
                    emptySlot.classList.add('rail-drop-into');
                    dropTarget = {
                        kind: 'List',
                        targetGroupId: emptySlot.dataset.railEmptyGroup,
                        targetListId: null,
                        position: 'into',
                    };
                    updateGhost(clientX, clientY, `Drop into "${emptySlot.dataset.railGroupName}"`, true);
                    return;
                }

                const collapsedHead = el.closest('.rail-nav-group.rail-collapsed > .rail-nav-group-head');
                if (collapsedHead) {
                    const groupBox = collapsedHead.closest('.rail-nav-group');
                    const targetGroupId = groupBox?.dataset.railGroupContainer;
                    if (targetGroupId) {
                        collapsedHead.classList.add('rail-drop-into');
                        dropTarget = {
                            kind: 'List',
                            targetGroupId,
                            targetListId: null,
                            position: 'into',
                        };
                        updateGhost(clientX, clientY, `Drop into "${groupBox.dataset.railGroupName}"`, true);
                        return;
                    }
                }

                updateGhost(clientX, clientY, 'Drop on a list or empty/collapsed group (snaps back)', false);
                return;
            }

            if (dragState.kind === 'Group') {
                const groupBox = el.closest('.rail-nav-group[data-rail-group-container]');
                if (groupBox && groupBox.dataset.railGroupContainer !== dragState.id) {
                    const sRect = sidebarScroll.getBoundingClientRect();
                    const gRect = groupBox.getBoundingClientRect();
                    const visTop = Math.max(sRect.top, gRect.top);
                    const visBottom = Math.min(sRect.bottom, gRect.bottom);
                    const pos = clientY < (visTop + visBottom) / 2 ? 'before' : 'after';

                    groupBox.classList.add(pos === 'before' ? 'rail-drop-group-before' : 'rail-drop-group-after');
                    dropTarget = {
                        kind: 'Group',
                        targetGroupId: groupBox.dataset.railGroupContainer,
                        position: pos,
                    };
                    updateGhost(clientX, clientY, `Drop ${pos === 'before' ? 'above' : 'below'} "${groupBox.dataset.railGroupName}"`, true);
                    return;
                }

                updateGhost(clientX, clientY, 'Drop above or below another group', false);
            }
        };

        const onDragSidebarScroll = () => {
            if (!dragState || dragScrollRaf) return;
            dragScrollRaf = requestAnimationFrame(() => {
                dragScrollRaf = null;
                if (dragState) updateDropTargetAt(lastPointerX, lastPointerY);
            });
        };

        const onDragWheelOutside = (e) => {
            if (!dragState) return;
            if (sidebarScroll.contains(e.target)) return;
            e.preventDefault();
            sidebarScroll.scrollBy({ top: e.deltaY, behavior: 'smooth' });
        };

        const stopPointerDrag = (canceled = false) => {
            window.removeEventListener('pointermove', onDragPointerMove, true);
            window.removeEventListener('pointerup', onDragPointerUp, true);
            window.removeEventListener('pointercancel', onDragPointerCancel, true);
            window.removeEventListener('wheel', onDragWheelOutside, { capture: true });
            window.removeEventListener('keydown', onDragKeyDown, true);
            sidebarScroll.removeEventListener('scroll', onDragSidebarScroll);
            if (dragScrollRaf) {
                cancelAnimationFrame(dragScrollRaf);
                dragScrollRaf = null;
            }

            const active = dragState;
            const target = dropTarget;

            if (active?.sourceEl) active.sourceEl.classList.remove('rail-dragging');
            document.body.classList.remove('rail-is-dragging');
            clearDropHighlights();
            if (dragGhost) {
                dragGhost.remove();
                dragGhost = null;
            }

            pendingDrag = null;
            dragState = null;
            dropTarget = null;

            if (!canceled && active && target) {
                if (active.kind === 'List' && target.kind === 'List') {
                    reorderListDnd(active.id, target.targetGroupId, target.targetListId, target.position);
                } else if (active.kind === 'Group' && target.kind === 'Group') {
                    reorderGroupDnd(active.id, target.targetGroupId, target.position);
                }
            }

            if (active) {
                setTimeout(() => { suppressNextClick = false; }, 0);
            }
        };

        const onDragPointerMove = (e) => {
            lastPointerX = e.clientX;
            lastPointerY = e.clientY;

            if (!dragState && pendingDrag) {
                if (Math.hypot(e.clientX - pendingDrag.startX, e.clientY - pendingDrag.startY) < 5) {
                    return;
                }
                dragState = pendingDrag;
                suppressNextClick = true;
                dragState.sourceEl?.classList.add('rail-dragging');
                document.body.classList.add('rail-is-dragging');

                dragGhost = document.createElement('div');
                dragGhost.className = 'rail-drag-ghost';
                dragGhost.innerHTML = `
                    <div class="rail-drag-ghost-title">${escapeHtml(dragState.kind === 'Group' ? `Group: ${dragState.name}` : dragState.name)}</div>
                    <div class="rail-drag-ghost-hint">Use scroll wheel while dragging</div>
                `;
                document.body.appendChild(dragGhost);
            }

            if (dragState) {
                e.preventDefault();
                updateDropTargetAt(e.clientX, e.clientY);
            }
        };

        const onDragKeyDown = (e) => {
            if (e.key === 'Escape' && (dragState || pendingDrag)) {
                e.preventDefault();
                e.stopImmediatePropagation();
                stopPointerDrag(true);
            }
        };

        const onDragPointerUp = () => stopPointerDrag(false);
        const onDragPointerCancel = () => stopPointerDrag(true);

        sidebarScroll.addEventListener('pointerdown', (e) => {
            if (!organizeMode || e.button !== 0) return;
            if (e.target.closest('.rail-org-controls')) return;

            const listEl = e.target.closest('.rail-nav-item[data-rail-list-id]');
            if (listEl) {
                pendingDrag = {
                    kind: 'List',
                    id: listEl.dataset.railListId,
                    name: listEl.dataset.railListName || 'List',
                    sourceEl: listEl,
                    startX: e.clientX,
                    startY: e.clientY,
                };
            } else {
                const headEl = e.target.closest('.rail-nav-group-head[data-rail-group-drag]');
                if (!headEl) return;
                const groupBox = headEl.closest('.rail-nav-group');
                pendingDrag = {
                    kind: 'Group',
                    id: headEl.dataset.railGroupDrag,
                    name: groupBox?.dataset.railGroupName || 'Group',
                    sourceEl: groupBox,
                    startX: e.clientX,
                    startY: e.clientY,
                };
            }

            lastPointerX = e.clientX;
            lastPointerY = e.clientY;
            window.addEventListener('pointermove', onDragPointerMove, true);
            window.addEventListener('pointerup', onDragPointerUp, true);
            window.addEventListener('pointercancel', onDragPointerCancel, true);
            window.addEventListener('wheel', onDragWheelOutside, { capture: true, passive: false });
            window.addEventListener('keydown', onDragKeyDown, true);
            sidebarScroll.addEventListener('scroll', onDragSidebarScroll, { passive: true });
        });

        const renderSidebarToolbar = () => {
            const groupIds = getAllGroupIds();
            if (groupIds.length === 0) {
                sidebarToolbarSlot.innerHTML = '';
                return;
            }
            const allCollapsed = groupIds.every((id) => collapsedGroupIds.has(id));
            const isDefaultCollapsed = settings.groupCollapseMode === 'collapsed';

            sidebarToolbarSlot.innerHTML = `
                <div class="rail-group-toolbar rail-sidebar-toolbar">
                    <button type="button" class="rail-mini-btn ${isDefaultCollapsed ? 'rail-btn-active' : ''} rail-sb-collapse-mode" title="${
                        isDefaultCollapsed
                            ? 'Groups start collapsed every time. Click to remember open/closed state instead.'
                            : 'Remembers which groups are open/closed. Click to collapse all by default instead.'
                    }">${isDefaultCollapsed ? 'Default: Collapsed' : 'Remember State'}</button>
                    <button type="button" class="rail-mini-btn rail-sb-toggle-all">${allCollapsed ? 'Expand All' : 'Collapse All'}</button>
                </div>`;

            sidebarToolbarSlot.querySelector('.rail-sb-collapse-mode').addEventListener('click', () => {
                const nextMode = settings.groupCollapseMode === 'collapsed' ? 'remember' : 'collapsed';
                lastCollapseMode = nextMode;
                saveSettings({ groupCollapseMode: nextMode });
                collapsedGroupIds = getInitialCollapsedSet();
                showToast(
                    nextMode === 'collapsed'
                        ? 'Groups will collapse by default'
                        : 'Groups will remember expand/collapse state',
                    'info',
                );
                renderSidebar();
            });

            sidebarToolbarSlot.querySelector('.rail-sb-toggle-all').addEventListener('click', () => {
                const ids = getAllGroupIds();
                const shouldExpand = ids.every((id) => collapsedGroupIds.has(id));
                collapsedGroupIds.clear();
                if (!shouldExpand) {
                    ids.forEach((id) => collapsedGroupIds.add(id));
                }
                if (settings.groupCollapseMode === 'remember') {
                    saveSettings({ collapsedGroups: Array.from(collapsedGroupIds) });
                }
                renderSidebar();
            });
        };

        const renderSidebar = () => {
            const prevScrollTop = sidebarScroll.scrollTop;
            let anchorSelector = null;
            let anchorOffset = 0;

            if (prevScrollTop > 2) {
                const sRect = sidebarScroll.getBoundingClientRect();
                const stickyClearance = sRect.top + 42;

                for (const el of sidebarScroll.querySelectorAll('.rail-nav-item[data-rail-select]')) {
                    const r = el.getBoundingClientRect();
                    if (r.height > 0 && r.bottom > stickyClearance && r.top < sRect.bottom) {
                        anchorSelector = `.rail-nav-item[data-rail-select="${CSS.escape(el.dataset.railSelect)}"]`;
                        anchorOffset = r.top - sRect.top;
                        break;
                    }
                }

                if (!anchorSelector) {
                    for (const el of sidebarScroll.querySelectorAll('.rail-nav-group[data-rail-group-container]')) {
                        const r = el.getBoundingClientRect();
                        if (r.height > 0 && r.bottom > sRect.top + 4 && r.top < sRect.bottom) {
                            anchorSelector = `.rail-nav-group[data-rail-group-container="${CSS.escape(el.dataset.railGroupContainer)}"]`;
                            anchorOffset = r.top - sRect.top;
                            break;
                        }
                    }
                }
            }

            renderSidebarToolbar();
            const searchBlockedSet = new Set(settings.searchBlockedLists);
            const allFlat = getAllListsFlat();
            const uniqueAllCount = new Set(allFlat.flatMap((x) => x.list.items.map((it) => `${it.type}_${it.id}`))).size;

            const buildSidebarRow = (l, parentGroup) => {
                const active = selectedListId === l.id;
                const isSearchBlocked = searchBlockedSet.has(l.id);
                const gripHtml = organizeMode ? `<span class="rail-drag-handle" title="Drag to reorder">${ICONS.grip}</span>` : '';
                const rightHtml = organizeMode
                    ? `<span class="rail-org-controls">
                           <button type="button" class="rail-org-btn rail-act-search-block ${isSearchBlocked ? 'rail-org-blocked' : ''}" data-rail-node="${escapeHtml(l.id)}" data-rail-name="${escapeHtml(l.name)}" title="${isSearchBlocked ? 'Hidden from Add to List (click to show)' : 'Hide from Add to List'}">${ICONS.eyeOff}</button>
                           <button type="button" class="rail-org-btn rail-act-ren" data-rail-node="${escapeHtml(l.id)}" data-rail-name="${escapeHtml(l.name)}" title="Rename List">${ICONS.edit}</button>
                           <button type="button" class="rail-org-btn rail-del rail-act-del-node" data-rail-node="${escapeHtml(l.id)}" data-rail-name="${escapeHtml(l.name)}" title="Delete List">${ICONS.close}</button>
                       </span>`
                    : `<span class="rail-nav-badge">${l.items.length}</span>`;

                return `
                    <div class="rail-nav-item ${active ? 'rail-active' : ''} ${organizeMode ? 'rail-draggable' : ''}"
                         data-rail-select="${escapeHtml(l.id)}"
                         data-rail-list-id="${escapeHtml(l.id)}"
                         data-rail-list-name="${escapeHtml(l.name)}"
                         data-rail-group-id="${escapeHtml(parentGroup?.id || '')}">
                        ${gripHtml}
                        <span class="rail-nav-name">${escapeHtml(l.name)}</span>
                        ${rightHtml}
                    </div>`;
            };

            const q = sidebarSearch.trim().toLowerCase();
            const parts = [];
            if (organizeMode) {
                parts.push('<div class="rail-org-hint">Drag lists or group headers (use your scroll wheel while dragging). Click headers to collapse. Press Esc to cancel.</div>');
            }

            if (!q) {
                parts.push(`
                    <div class="rail-nav-item ${selectedListId === '__ALL__' ? 'rail-active' : ''}" data-rail-select="__ALL__">
                        <span class="rail-nav-name">All Listed Items</span>
                        <span class="rail-nav-badge">${uniqueAllCount}</span>
                    </div>`);

                if (!organizeMode && settings.lastUsedListId) {
                    const recentEntry = allFlat.find((x) => x.list.id === settings.lastUsedListId);
                    if (recentEntry) {
                        parts.push('<div class="rail-sidebar-recent-label">Recently Added</div>');
                        parts.push(`
                            <div class="rail-nav-item ${selectedListId === recentEntry.list.id ? 'rail-active' : ''}" data-rail-select="${escapeHtml(recentEntry.list.id)}">
                                <span class="rail-nav-name">${escapeHtml(recentEntry.list.name)}</span>
                                <span class="rail-nav-badge">${recentEntry.list.items.length}</span>
                            </div>`);
                    }
                }
            }

            let matchCount = 0;
            for (const entry of stateData.lists) {
                if (entry.type === 'Group') {
                    const visibleItems = q
                        ? entry.items.filter((sub) => textMatchesSearch(sub.name, q))
                        : entry.items;
                    if (q && visibleItems.length === 0) continue;
                    matchCount += visibleItems.length;

                    const gName = entry.isDefault ? 'Unsorted' : (entry.name || 'Unnamed');
                    const isCollapsed = !q && collapsedGroupIds.has(entry.id);
                    const hasActive = visibleItems.some((sub) => sub.id === selectedListId);
                    const blockedCount = entry.items.filter((sub) => searchBlockedSet.has(sub.id)).length;
                    const allGroupBlocked = entry.items.length > 0 && blockedCount === entry.items.length;
                    const partialGroupBlocked = blockedCount > 0 && blockedCount < entry.items.length;
                    const gGrip = organizeMode ? `<span class="rail-drag-handle" title="Drag to reorder group">${ICONS.grip}</span>` : '';
                    const gRight = organizeMode
                        ? `<span class="rail-org-controls" style="margin-left:auto;">
                               ${entry.items.length > 0 ? `<button type="button" class="rail-org-btn rail-act-group-search-block ${allGroupBlocked ? 'rail-org-blocked' : partialGroupBlocked ? 'rail-org-partial' : ''}" data-rail-node="${escapeHtml(entry.id)}" data-rail-name="${escapeHtml(gName)}" title="${allGroupBlocked ? 'All lists hidden from Add to List (click to show all)' : partialGroupBlocked ? `${blockedCount}/${entry.items.length} lists hidden from Add to List (click to hide all)` : 'Hide all lists in this group from Add to List'}">${ICONS.eyeOff}</button>` : ''}
                               ${entry.items.length > 1 ? `<button type="button" class="rail-org-btn rail-act-sort" data-rail-node="${escapeHtml(entry.id)}" data-rail-name="${escapeHtml(gName)}" title="Sort Lists A–Z">${ICONS.sortAZ}</button>` : ''}
                               ${!entry.isDefault ? `<button type="button" class="rail-org-btn rail-act-ren" data-rail-node="${escapeHtml(entry.id)}" data-rail-name="${escapeHtml(gName)}" title="Rename Group">${ICONS.edit}</button>` : ''}
                               ${!entry.isDefault ? `<button type="button" class="rail-org-btn rail-del rail-act-del-node" data-rail-node="${escapeHtml(entry.id)}" data-rail-name="${escapeHtml(gName)}" title="Ungroup">${ICONS.close}</button>` : ''}
                           </span>`
                        : `<span class="rail-nav-group-count">${visibleItems.length}</span>`;

                    const childrenHtml = visibleItems.length > 0
                        ? visibleItems.map((sub) => buildSidebarRow(sub, entry)).join('')
                        : (organizeMode && !q
                            ? `<div class="rail-empty-group-drop" data-rail-empty-group="${escapeHtml(entry.id)}" data-rail-group-name="${escapeHtml(gName)}">Drop list here</div>`
                            : '');

                    parts.push(`
                        <div class="rail-nav-group ${isCollapsed ? 'rail-collapsed' : ''} ${hasActive ? 'rail-has-active' : ''}"
                             data-rail-group-container="${escapeHtml(entry.id)}"
                             data-rail-group-name="${escapeHtml(gName)}">
                            <div class="rail-nav-group-head ${organizeMode ? 'rail-draggable' : ''}" data-rail-group-drag="${escapeHtml(entry.id)}">
                                ${gGrip}
                                <span class="rail-group-chevron" title="${isCollapsed ? 'Expand' : 'Collapse'}">${ICONS.chevronDown}</span>
                                ${ICONS.folder}
                                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(gName)}</span>
                                ${gRight}
                            </div>
                            <div class="rail-nav-group-children">
                                ${childrenHtml}
                            </div>
                        </div>`);
                } else {
                    if (q && !textMatchesSearch(entry.name, q)) continue;
                    matchCount++;
                    parts.push(buildSidebarRow(entry, null));
                }
            }

            if (q && matchCount === 0) {
                parts.push('<div style="font-size:12.5px;color:var(--rail-muted);padding:12px 14px;">No lists match your search.</div>');
            }

            sidebarScroll.innerHTML = parts.join('');
            sidebarScroll.scrollTop = prevScrollTop;

            if (anchorSelector) {
                const nextAnchor = sidebarScroll.querySelector(anchorSelector);
                if (nextAnchor) {
                    const nextRect = nextAnchor.getBoundingClientRect();
                    if (nextRect.height > 0) {
                        const newOffset = nextRect.top - sidebarScroll.getBoundingClientRect().top;
                        sidebarScroll.scrollTop += newOffset - anchorOffset;
                    }
                }
            }

            syncSidebarScrollbar();

            sidebarScroll.querySelectorAll('.rail-nav-group-head[data-rail-group-drag]').forEach((headEl) => {
                headEl.addEventListener('click', (e) => {
                    if (suppressNextClick || e.target.closest('.rail-org-controls')) return;
                    const gid = headEl.dataset.railGroupDrag;
                    if (collapsedGroupIds.has(gid)) {
                        collapsedGroupIds.delete(gid);
                    } else {
                        collapsedGroupIds.add(gid);
                    }
                    if (settings.groupCollapseMode === 'remember') {
                        saveSettings({ collapsedGroups: Array.from(collapsedGroupIds) });
                    }
                    renderSidebar();
                });
            });

            sidebarScroll.querySelectorAll('[data-rail-select]').forEach((row) => {
                row.addEventListener('click', (e) => {
                    if (suppressNextClick || e.target.closest('.rail-org-controls')) return;
                    const nextId = row.dataset.railSelect;
                    if (nextId === selectedListId) return;
                    if (!searchQuery.trim()) {
                        listScrollPositions.set(selectedListId, gridScroll.scrollTop);
                    }
                    selectedListId = nextId;
                    renderSidebar();
                    refreshGridData(searchQuery.trim() ? 'reset' : 'restore');
                });
            });

            sidebarScroll.querySelectorAll('.rail-act-search-block').forEach((btn) => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const blocked = toggleListSearchBlock(btn.dataset.railNode);
                    showToast(
                        blocked
                            ? `Hid "${btn.dataset.railName}" from Add to List`
                            : `Showing "${btn.dataset.railName}" in Add to List`,
                        'info',
                    );
                });
            });

            sidebarScroll.querySelectorAll('.rail-act-group-search-block').forEach((btn) => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const blocked = toggleGroupSearchBlock(btn.dataset.railNode);
                    if (blocked === null) return;
                    showToast(
                        blocked
                            ? `Hid all lists in "${btn.dataset.railName}" from Add to List`
                            : `Showing all lists in "${btn.dataset.railName}" in Add to List`,
                        'info',
                    );
                });
            });

            sidebarScroll.querySelectorAll('.rail-act-sort').forEach((btn) => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (sortGroupLists(btn.dataset.railNode)) {
                        showToast(`Sorted "${btn.dataset.railName}" A–Z`, 'success');
                    }
                });
            });

            sidebarScroll.querySelectorAll('.rail-act-ren').forEach((btn) => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const next = prompt('Rename to:', btn.dataset.railName);
                    if (next?.trim()) {
                        renameNode(btn.dataset.railNode, next);
                    }
                });
            });

            sidebarScroll.querySelectorAll('.rail-act-del-node').forEach((btn) => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (confirm(`Delete "${btn.dataset.railName}"? (Deleting a group keeps its lists.)`)) {
                        deleteNode(btn.dataset.railNode);
                    }
                });
            });
        };

        // Virtual scroll listener
        gridScroll.addEventListener('scroll', () => {
            if (!searchQuery.trim()) {
                listScrollPositions.set(selectedListId, gridScroll.scrollTop);
            }
            if (scrollRaf) return;
            scrollRaf = requestAnimationFrame(() => {
                scrollRaf = null;
                renderVisibleWindow(false);
            });
        }, { passive: true });

        const resizeObserver = new ResizeObserver(() => {
            renderVisibleWindow(false);
            syncSidebarScrollbar();
        });
        resizeObserver.observe(gridScroll);
        resizeObserver.observe(sidebarScroll);

        // Header & Toolbar static bindings
        const onSettingsChanged = () => {
            if (settings.wholeWords !== lastWholeWords) {
                lastWholeWords = settings.wholeWords;
                syncWholeWordsButtons(modal);
                renderSidebar();
                if (searchQuery.trim()) refreshGridData('reset');
            }
            cacheLabelEl.textContent = formatCacheLabel();
            const nextBlockedSig = settings.searchBlockedLists.join(',');
            const blockedChanged = nextBlockedSig !== lastSearchBlockedSig;
            if (blockedChanged) lastSearchBlockedSig = nextBlockedSig;

            if (settings.groupCollapseMode !== lastCollapseMode) {
                lastCollapseMode = settings.groupCollapseMode;
                collapsedGroupIds = getInitialCollapsedSet();
                renderSidebar();
            } else if (settings.groupCollapseMode === 'remember') {
                collapsedGroupIds = getInitialCollapsedSet();
                renderSidebar();
            } else if (blockedChanged && organizeMode) {
                renderSidebar();
            }
        };

        const onUnlistedUiChanged = () => {
            unlistedToggleBtn?.classList.toggle('rail-btn-warn-active', unlistedMode);
        };

        const onUnfavUiChanged = () => {
            unfavToggleBtn?.classList.toggle('rail-btn-danger', unfavoriteMode);
            syncAllMountedCards();
        };

        const MODAL_SCROLL_SEL = '.rail-sidebar-scroll, .rail-grid-scroll, .rail-popover-list';
        let lastModalTouchY = 0;

        const getScrollTarget = (target) => {
            const el = target instanceof Element ? target : target?.parentElement;
            return el?.closest?.(MODAL_SCROLL_SEL) || null;
        };

        const onModalWheel = (e) => {
            if (dragState) return;
            const scroller = getScrollTarget(e.target);
            if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 1) {
                e.preventDefault();
                return;
            }
            const atTop = scroller.scrollTop <= 0;
            const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
            if ((e.deltaY < 0 && atTop) || (e.deltaY > 0 && atBottom)) {
                e.preventDefault();
            }
        };

        const onModalTouchStart = (e) => {
            if (e.touches.length === 1) {
                lastModalTouchY = e.touches[0].clientY;
            }
        };

        const onModalTouchMove = (e) => {
            if (dragState || pendingDrag || trackDrag || e.touches.length !== 1) return;
            const el = e.target instanceof Element ? e.target : e.target?.parentElement;
            if (el?.closest?.('input, textarea, select, .rail-sidebar-track')) return;

            const currentY = e.touches[0].clientY;
            const dy = lastModalTouchY - currentY;
            lastModalTouchY = currentY;

            const scroller = getScrollTarget(el);
            if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 1) {
                e.preventDefault();
                return;
            }
            const atTop = scroller.scrollTop <= 0;
            const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
            if ((dy < 0 && atTop) || (dy > 0 && atBottom)) {
                e.preventDefault();
            }
        };

        const closeModal = () => {
            if (avatarRedrawTimer) triggerAvatarRedrawNow();
            stopPointerDrag(true);
            stopTrackDrag();
            closePopover();
            if (scrollRaf) cancelAnimationFrame(scrollRaf);
            if (sidebarThumbRaf) cancelAnimationFrame(sidebarThumbRaf);
            if (metaFetchTimer) clearTimeout(metaFetchTimer);
            resizeObserver.disconnect();
            document.removeEventListener('keydown', onEsc, true);
            window.removeEventListener('wheel', onModalWheel, true);
            window.removeEventListener('touchstart', onModalTouchStart, true);
            window.removeEventListener('touchmove', onModalTouchMove, true);
            dataChangeListeners.delete(onDataChanged);
            settingsChangeListeners.delete(onSettingsChanged);
            unlistedUiListeners.delete(onUnlistedUiChanged);
            unfavUiListeners.delete(onUnfavUiChanged);
            backdrop.remove();
            activeModal = null;
        };

        modal.querySelector('.rail-modal-close').addEventListener('click', closeModal);

        orgToggleBtn.addEventListener('click', () => {
            organizeMode = !organizeMode;
            orgToggleBtn.classList.toggle('rail-btn-active', organizeMode);
            sidebarEl.classList.toggle('rail-org-active', organizeMode);
            renderSidebar();
        });

        unlistedToggleBtn?.addEventListener('click', () => {
            setUnlistedMode(!unlistedMode);
        });

        unfavToggleBtn?.addEventListener('click', () => {
            const next = !unfavoriteMode;
            setUnfavoriteMode(next);
            if (next) closeModal();
        });

        cacheBtn.addEventListener('click', () => {
            openCacheSettingsPopover(
                cacheBtn,
                () => {
                    showToast('Refreshing visible thumbnails...', 'info');
                    scheduleViewportMetaFetch(true);
                },
                () => {
                    retriedBrokenThumbs.clear();
                    renderVisibleWindow(true);
                },
            );
        });

        const triggerExport = () => {
            const payload = { avatarItemLists: stateData };
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `roblox-item-lists-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1500);
            showToast('Exported lists backup JSON', 'success');
        };

        dataBtn.addEventListener('click', () => {
            openDataMenuPopover(
                dataBtn,
                () => {
                    fileInput.value = '';
                    fileInput.click();
                },
                triggerExport,
                () => {
                    listScrollPositions.clear();
                    selectedListId = '__ALL__';
                    renderSidebar();
                    refreshGridData(true);
                },
            );
        });

        modal.querySelector('.rail-search-input').addEventListener('input', (e) => {
            if (!searchQuery.trim()) {
                listScrollPositions.set(selectedListId, gridScroll.scrollTop);
            }
            searchQuery = e.target.value;
            refreshGridData(searchQuery.trim() ? 'reset' : 'restore');
        });

        modal.querySelector('.rail-add-list').addEventListener('click', () => {
            const name = prompt('New list name:');
            if (!name?.trim()) return;
            if (!searchQuery.trim()) {
                listScrollPositions.set(selectedListId, gridScroll.scrollTop);
            }
            const created = createList(name);
            if (created) {
                selectedListId = created.id;
                showToast(`Created list "${created.name}"`, 'success');
                renderSidebar();
                refreshGridData(true);
            }
        });

        modal.querySelector('.rail-add-group').addEventListener('click', () => {
            const name = prompt('New group name:');
            if (!name?.trim()) return;
            const created = createGroup(name);
            if (created) {
                showToast(`Created group "${created.name}"`, 'success');
            }
        });

        modal.querySelector('.rail-sync-worn').addEventListener('click', () => refreshWorn(false));

        const doQuickAdd = () => {
            const { list } = getActiveItems();
            if (!list) return;
            const match = quickInput.value.trim().match(/(\d+)/);
            if (!match) {
                showToast('Enter a numeric Asset ID or catalog URL', 'error');
                return;
            }
            const id = Number(match[1]);
            if (!list.items.some((it) => it.id === id && it.type === 'Asset')) {
                toggleItemInList(list.id, id, 'Asset');
                quickInput.value = '';
                showToast(`Added Asset #${id} to "${list.name}"`, 'success');
            } else {
                showToast(`Asset #${id} is already in "${list.name}"`);
            }
        };
        modal.querySelector('.rail-quick-add-btn').addEventListener('click', doQuickAdd);
        quickInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') doQuickAdd();
        });

        fileInput.addEventListener('change', async () => {
            const file = fileInput.files?.[0];
            if (!file) return;
            try {
                const parsed = JSON.parse(await file.text());
                const normalized = normalizeStorageData(parsed);
                const flat = getAllListsFlat(normalized);
                const itemCount = flat.reduce((sum, x) => sum + x.list.items.length, 0);
                if (flat.length === 0) {
                    showToast('No item lists found in that JSON file', 'error');
                    return;
                }

                if (getAllListsFlat().length === 0) {
                    saveData(normalized, 'items');
                    selectedListId = getAllListsFlat()[0]?.list.id || '__ALL__';
                    showToast(`Imported ${flat.length} list(s) (${itemCount} items)!`, 'success');
                    renderSidebar();
                    refreshGridData(true);
                } else {
                    pendingImport = { data: normalized, listCount: flat.length, itemCount };
                    renderImportBanner();
                }
            } catch {
                showToast('Invalid JSON file', 'error');
            }
        });

        const onEsc = (e) => {
            if (e.key === 'Escape' && !activePopover && !dragState) closeModal();
        };

        const onDataChanged = (_data, changeKind) => {
            renderSidebar();
            if (changeKind === 'structure') {
                const { title, items } = getActiveItems();
                const q = searchQuery.trim();
                contentTitleEl.textContent = `${title} (${currentFilteredItems.length}${q ? ` / ${items.length}` : ''})`;
            } else {
                refreshGridData(false);
            }
        };

        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) closeModal();
        });
        window.addEventListener('wheel', onModalWheel, { capture: true, passive: false });
        window.addEventListener('touchstart', onModalTouchStart, { capture: true, passive: true });
        window.addEventListener('touchmove', onModalTouchMove, { capture: true, passive: false });
        document.addEventListener('keydown', onEsc, true);
        dataChangeListeners.add(onDataChanged);
        settingsChangeListeners.add(onSettingsChanged);
        unlistedUiListeners.add(onUnlistedUiChanged);
        unfavUiListeners.add(onUnfavUiChanged);

        backdrop.cleanup = closeModal;
        document.body.appendChild(backdrop);
        activeModal = backdrop;

        renderImportBanner();
        renderSidebar();
        requestAnimationFrame(() => {
            refreshGridData(true);
            refreshWorn(true);
        });
    }

    // =========================================================================
    // 9. PAGE INTEGRATIONS (Catalog Item Page & Avatar Editor)
    // =========================================================================
    function getCatalogAssetIdFromUrl() {
        const match = window.location.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?catalog\/(\d+)/i);
        return match ? Number(match[1]) : null;
    }

    function isAvatarPage() {
        return /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?my\/avatar/i.test(window.location.pathname);
    }

    let unlistedMode = false;
    let unlistedBarEl = null;
    const unlistedUiListeners = new Set();

    function renderUnlistedBar() {
        if (!unlistedMode || !isAvatarPage()) {
            if (unlistedBarEl) {
                unlistedBarEl.remove();
                unlistedBarEl = null;
            }
            return;
        }

        if (!unlistedBarEl) {
            unlistedBarEl = document.createElement('div');
            unlistedBarEl.className = 'rail-unlisted-bar';
            unlistedBarEl.innerHTML = `
                <span class="rail-unlisted-bar-info">${ICONS.highlight}<span>Unlisted Mode</span></span>
                <span class="rail-unlisted-bar-actions">
                    <button type="button" class="rail-btn rail-unlisted-exit">Exit</button>
                </span>
            `;
            unlistedBarEl.querySelector('.rail-unlisted-exit').addEventListener('click', () => {
                setUnlistedMode(false);
            });
            document.body.appendChild(unlistedBarEl);
        }
    }

    function applyUnlistedHighlightMode() {
        const active = Boolean(unlistedMode && isAvatarPage());
        document.body.classList.toggle('rail-highlight-unlisted-mode', active);
        renderUnlistedBar();
    }

    function setUnlistedMode(enabled, { silent = false } = {}) {
        unlistedMode = Boolean(enabled && isAvatarPage());
        applyUnlistedHighlightMode();
        unlistedUiListeners.forEach((fn) => fn());
        if (!silent) {
            showToast(
                unlistedMode ? 'Highlighting unlisted tiles on Avatar page' : 'Unlisted tile highlight off',
                'info',
            );
        }
    }

    // --- 9A. Item Details Page (/catalog/<id>) ---
    function updateItemPageButtonState(btn, assetId) {
        const count = countListsContaining(assetId, 'Asset');
        const nextSig = `${assetId}_${count}`;
        if (btn.dataset.railSig === nextSig) return;
        btn.dataset.railSig = nextSig;
        btn.classList.toggle('rail-is-added', count > 0);
        btn.innerHTML = `${count > 0 ? ICONS.listCheck : ICONS.listAdd}<span>${
            count > 0 ? `In ${count} List${count === 1 ? '' : 's'}` : 'Add to List'
        }</span>`;
    }

    function tryAttachItemPageInline(assetId) {
        if (document.querySelector('.rail-item-info-row')) return true;
        for (const sel of SELECTORS.itemPageDetailsContainer) {
            const container = document.querySelector(sel);
            if (container && container.querySelector('.item-info-row-container')) {
                const row = document.createElement('div');
                row.className = 'clearfix item-info-row-container rail-item-info-row';

                const label = document.createElement('div');
                label.className = 'font-header-1 text-subheader text-label text-overflow row-label';
                label.textContent = 'Lists';

                const content = document.createElement('div');
                content.className = 'row-content';

                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'rail-item-page-btn';
                btn.dataset.railAssetId = String(assetId);
                updateItemPageButtonState(btn, assetId);
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    openAddToListPopover(btn, assetId, 'Asset');
                });

                content.appendChild(btn);
                row.appendChild(label);
                row.appendChild(content);
                container.appendChild(row);
                return true;
            }
        }
        return false;
    }

    function setupItemPageButton() {
        const assetId = getCatalogAssetIdFromUrl();
        document.querySelectorAll('.rail-item-info-row, .rail-item-page-btn').forEach((el) => el.remove());
        if (!assetId) return;

        tryAttachItemPageInline(assetId);
    }

    // --- 9B. Avatar Editor Page (/my/avatar) ---
    function findAvatarPreviewWrapper() {
        const leftWrapper = document.querySelector('.left-wrapper-placeholder .left-wrapper, .left-wrapper');
        if (leftWrapper) return leftWrapper;
        const redraw = document.querySelector('.redraw-avatar');
        if (redraw?.parentElement) return redraw.parentElement;
        return null;
    }

    function cleanupAvatarListsButton() {
        document.querySelectorAll('.rail-avatar-lists-btn').forEach((el) => el.remove());
    }

    function updateAvatarListsButtonBadge(btn = document.querySelector('.rail-avatar-lists-btn')) {
        if (!btn) return;
        const badge = btn.querySelector('.rail-avatar-lists-count');
        if (!badge) return;
        const listCount = getAllListsFlat().length;
        badge.textContent = listCount > 0 ? String(listCount) : '';
    }

    function tryAttachAvatarListsButton() {
        if (!isAvatarPage()) return false;
        const wrapper = findAvatarPreviewWrapper();
        if (!wrapper) return false;

        const existing = wrapper.querySelector(':scope > .rail-avatar-lists-btn');
        if (existing) {
            updateAvatarListsButtonBadge(existing);
            return true;
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rail-avatar-lists-btn';
        btn.title = 'Open Avatar Item Lists';
        btn.innerHTML = `${ICONS.lists}<span>My Lists</span><span class="rail-avatar-lists-count"></span>`;
        updateAvatarListsButtonBadge(btn);

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            openListsManager();
        });

        const advancedBtn = wrapper.querySelector(':scope > .rovalra-advanced-avatar-btn');
        const redrawRow = wrapper.querySelector(':scope > .redraw-avatar');
        if (advancedBtn) {
            advancedBtn.insertAdjacentElement('afterend', btn);
        } else if (redrawRow) {
            redrawRow.insertAdjacentElement('afterend', btn);
        } else {
            wrapper.appendChild(btn);
        }
        return true;
    }

    function extractAvatarCardInfo(card) {
        const link = card.querySelector('a[href*="/catalog/"]');
        if (link) {
            const match = (link.getAttribute('href') || '').match(/\/catalog\/(\d+)/i);
            if (match) return { id: Number(match[1]), type: 'Asset' };
        }
        const thumb = card.querySelector('.item-card-thumb, [data-thumbnail-target-id]');
        if (thumb) {
            const targetId = Number(thumb.getAttribute('data-thumbnail-target-id'));
            const tType = thumb.getAttribute('data-thumbnail-type');
            if (Number.isFinite(targetId) && targetId > 0) {
                if (tType === 'Outfit') return { id: targetId, type: 'UserOutfit' };
                if (tType === 'Asset' || !tType) return { id: targetId, type: 'Asset' };
            }
        }
        const dataEl = card.hasAttribute('data-item-id') ? card : card.querySelector('[data-item-id]');
        if (dataEl) {
            const id = Number(dataEl.getAttribute('data-item-id'));
            const dType = (dataEl.getAttribute('data-item-type') || '').toLowerCase();
            if (Number.isFinite(id) && id > 0) {
                return { id, type: dType === 'outfit' ? 'UserOutfit' : 'Asset' };
            }
        }
        return null;
    }

    function updateAvatarTileButton(card) {
        if (!isAvatarPage() || !card || !card.isConnected) return;
        syncAvatarCardUnfavState(card);
        const info = extractAvatarCardInfo(card);
        const host = card.querySelector('.item-card-thumb-container') || card;
        let btn = host.querySelector(':scope > .rail-tile-btn');

        if (!info) {
            host.classList.remove('rail-tile-unlisted');
            if (btn) btn.remove();
            return;
        }

        const count = countListsContaining(info.id, info.type);
        const nextSig = `${info.type}_${info.id}_${count}`;

        if (btn && btn.dataset.railSig === nextSig) {
            return;
        }

        if (getComputedStyle(host).position === 'static') {
            host.style.position = 'relative';
        }
        host.classList.toggle('rail-tile-unlisted', count === 0);

        if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'rail-tile-btn';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                openAddToListPopover(btn, Number(btn.dataset.railId), btn.dataset.railType);
            });
            host.appendChild(btn);
        }

        btn.dataset.railSig = nextSig;
        btn.dataset.railId = String(info.id);
        btn.dataset.railType = info.type;
        btn.classList.toggle('rail-is-added', count > 0);
        btn.title = count > 0 ? `In ${count} list(s) — click to manage` : 'Add to List';
        btn.innerHTML = count > 0 ? ICONS.listCheck : ICONS.listAdd;
    }

    function setupAvatarPageControls() {
        applyUnlistedHighlightMode();
        if (!isAvatarPage()) {
            cleanupAvatarListsButton();
            return;
        }

        tryAttachAvatarListsButton();

        const selector = SELECTORS.avatarPageCards.join(', ');
        document.querySelectorAll(selector).forEach(updateAvatarTileButton);
    }

    function refreshAllVisibleBadges() {
        const assetId = getCatalogAssetIdFromUrl();
        if (assetId) {
            document.querySelectorAll('.rail-item-page-btn').forEach((btn) => {
                updateItemPageButtonState(btn, assetId);
            });
        }
        if (isAvatarPage()) {
            updateAvatarListsButtonBadge();
            const selector = SELECTORS.avatarPageCards.join(', ');
            document.querySelectorAll(selector).forEach(updateAvatarTileButton);
        }
    }

    dataChangeListeners.add(refreshAllVisibleBadges);

    // =========================================================================
    // 10. ROUTE WATCHER & BATCHED MUTATION OBSERVER
    // =========================================================================
    let lastHref = window.location.href;
    const cardSelector = SELECTORS.avatarPageCards.join(', ');
    const pendingCards = new Set();
    let flushScheduled = false;
    let needsItemAttachCheck = false;
    let needsAvatarAttachCheck = false;

    function isOwnUiNode(node) {
        if (!node || node.nodeType !== 1) return false;
        return Boolean(node.closest?.(
            '.rail-tile-btn, .rail-popover, .rail-backdrop, .rail-item-info-row, .rail-item-page-btn, .rail-avatar-lists-btn, .rail-toast, .rail-drag-ghost, .rail-unfav-bar, .rail-unlisted-bar, .rail-unfav-flash',
        ));
    }

    function scheduleFlush() {
        if (flushScheduled) return;
        flushScheduled = true;
        requestAnimationFrame(() => {
            flushScheduled = false;
            checkHref();

            if (needsItemAttachCheck) {
                needsItemAttachCheck = false;
                const assetId = getCatalogAssetIdFromUrl();
                if (assetId && !document.querySelector('.rail-item-info-row')) {
                    tryAttachItemPageInline(assetId);
                }
            }

            if (needsAvatarAttachCheck) {
                needsAvatarAttachCheck = false;
                if (isAvatarPage()) {
                    tryAttachAvatarListsButton();
                }
            }

            if (pendingCards.size > 0) {
                const batch = Array.from(pendingCards);
                pendingCards.clear();
                if (isAvatarPage()) {
                    for (const card of batch) {
                        updateAvatarTileButton(card);
                    }
                }
            }
        });
    }

    function onRouteChange() {
        pendingCards.clear();
        closePopover();
        if (!isAvatarPage() && unfavoriteMode) {
            setUnfavoriteMode(false, { silent: true });
        }
        if (!isAvatarPage() && unlistedMode) {
            setUnlistedMode(false, { silent: true });
        }
        setupItemPageButton();
        setupAvatarPageControls();
    }

    function checkHref() {
        if (window.location.href !== lastHref) {
            lastHref = window.location.href;
            onRouteChange();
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
        const onCatalog = Boolean(getCatalogAssetIdFromUrl());
        const onAvatar = isAvatarPage();
        if (!onCatalog && !onAvatar) return;

        let queuedAny = false;

        if (onCatalog && !document.querySelector('.rail-item-info-row')) {
            needsItemAttachCheck = true;
            queuedAny = true;
        }

        if (onAvatar) {
            if (!document.querySelector('.rail-avatar-lists-btn')) {
                needsAvatarAttachCheck = true;
                queuedAny = true;
            }

            for (const m of mutations) {
                if (isOwnUiNode(m.target)) continue;

                if (m.type === 'attributes') {
                    const card = m.target.closest?.(cardSelector);
                    if (card) {
                        pendingCards.add(card);
                        queuedAny = true;
                    }
                    continue;
                }

                for (const node of m.addedNodes) {
                    if (node.nodeType !== 1 || isOwnUiNode(node)) continue;
                    if (
                        node.matches?.('.left-wrapper, .left-wrapper-placeholder, .redraw-avatar') ||
                        node.querySelector?.('.left-wrapper, .redraw-avatar')
                    ) {
                        needsAvatarAttachCheck = true;
                        queuedAny = true;
                    }
                    if (node.matches?.(cardSelector)) {
                        pendingCards.add(node);
                        queuedAny = true;
                    }
                    const nested = node.querySelectorAll?.(cardSelector);
                    if (nested && nested.length) {
                        for (const c of nested) pendingCards.add(c);
                        queuedAny = true;
                    }
                }
            }
        }

        if (queuedAny) scheduleFlush();
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['href', 'data-thumbnail-target-id', 'data-thumbnail-type', 'data-item-id'],
    });

    requestAnimationFrame(() => onRouteChange());
})();
