// ==UserScript==
// @name         Roblox Catalog Creator Blocker
// @namespace    roblox-catalog-creator-blocker
// @version      2.1.10
// @description  Hide catalog items from blocked creators, groups, or keywords, allowlist creators or keywords with thumbnail indicators, and toggle blocking from Catalog headers and User/Group 3-dots menus.
// @author       LeiSatan
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-creator-blocker.user.js
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-catalog-creator-blocker.user.js
// @match        *://*.roblox.com/*
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // =========================================================================
    // 1. CONFIG & SELECTORS
    // =========================================================================
    const DATA_KEY = 'roblox_catalog_creator_blocker_data_v1';
    const SETTINGS_KEY = 'roblox_catalog_creator_blocker_settings_v1';
    const NAME_CACHE_KEY = 'roblox_catalog_creator_blocker_names_v1';
    const SEEN_KEY = 'roblox_catalog_creator_blocker_seen_v1';
    const DEFAULT_AUTO_PRUNE_DAYS = 30;
    const SEEN_TOUCH_INTERVAL_MS = 10 * 60 * 1000;
    const BATCH_SIZE = 100;
    const BATCH_COOLDOWN_MS = 650;
    const RETRY_BACKOFF_MS = [4000, 8000, 15000, 25000, 40000];

    // Virtual list row geometry
    const ROW_HEIGHT = 60;
    const ROW_GAP = 6;
    const ROW_STRIDE = ROW_HEIGHT + ROW_GAP;
    const ROW_OVERSCAN = 6;

    const IS_IN_IFRAME = window.top !== window.self;

    const SELECTORS = {
        headingContainer: '.catalog-header .heading-container',
        buyBtnsContainer: '.buy-btns-container',
        buyRobuxBtn: 'a.buy-robux',
        catalogItemCard: '.catalog-item-container',
        inventoryItemCard: '.item-card-container',
        itemCardThumb: '.item-card-thumb-container, .thumbnail-2d-container',
        itemCardName: '.item-card-name',
        catalogCreatorLink: 'a.creator-name',
        anyCreatorLink: 'a.creator-name, .item-card-creator a[href*="/users/"], .item-card-creator a[href*="/groups/"], .item-card-creator a[href*="/communities/"]',
        itemPageCreatorContainer: '.item-details-creator-container',
        muiMenuList: 'ul.MuiMenu-list[role="menu"]',
        muiMenuItem: 'li.contextual-menu-actions-menu-item[role="menuitem"]',
        foundationMenu: '.foundation-web-menu[role="menu"]',
        foundationMenuItem: 'button.foundation-web-menu-item[role="menuitem"]',
        legacyPopoverMenu: '#popover-content ul.dropdown-menu, .popover-content ul.dropdown-menu',
    };

    // =========================================================================
    // 2. INLINE SVG ICONS
    // =========================================================================
    const ICONS = {
        wholeWords: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="10.5" r="3"/><path d="M10 7.5v6"/><path d="M14 4.5v9"/><circle cx="17" cy="10.5" r="3"/><path d="M3 17v2.5h18V17"/></svg>',
        shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 4v5c0 5-3.5 8.5-7 9-3.5-.5-7-4-7-9V7l7-4z"/><line x1="9" y1="9" x2="15" y2="15"/><line x1="15" y1="9" x2="9" y2="15"/></svg>',
        shieldCheck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 4v5c0 5-3.5 8.5-7 9-3.5-.5-7-4-7-9V7l7-4z"/><polyline points="9 12 11 14 15 10"/></svg>',
        chevronDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>',
        list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>',
        upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
        download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
        refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
        trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>',
        close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
        extLink: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
        store: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
    };

    // =========================================================================
    // 3. STYLES
    // =========================================================================
    GM_addStyle(`
        :root {
            --rcb-bg: #1e2024;
            --rcb-surface: #272a30;
            --rcb-surface-hover: #32363e;
            --rcb-border: rgba(255, 255, 255, 0.14);
            --rcb-text: #f2f4f7;
            --rcb-muted: #9ca3af;
            --rcb-accent: #335fff;
            --rcb-accent-hover: #4b72ff;
            --rcb-success: #02b757;
            --rcb-warn: #f59e0b;
            --rcb-danger: #e5484d;
            --rcb-action-block: #f05a5f;
            --rcb-action-allow: #19c96c;
            --rcb-action-undo: #6e92ff;
            --rcb-allowed-badge: #8b5cf6;
            --rcb-allowed-pill-text: #a78bfa;
            --rcb-shadow: 0 12px 36px rgba(0, 0, 0, 0.55);
        }
        body.light-theme {
            --rcb-bg: #ffffff;
            --rcb-surface: #f2f4f5;
            --rcb-surface-hover: #e5e8eb;
            --rcb-border: rgba(0, 0, 0, 0.14);
            --rcb-text: #1b1d21;
            --rcb-muted: #60656f;
            --rcb-action-block: #d6363c;
            --rcb-action-allow: #029346;
            --rcb-action-undo: #2751e0;
            --rcb-allowed-badge: #7c3aed;
            --rcb-allowed-pill-text: #6d28d9;
            --rcb-shadow: 0 12px 36px rgba(0, 0, 0, 0.18);
        }

        /* Hidden catalog tile */
        .rcb-hidden-tile {
            display: none !important;
        }

        /* Thumbnail Badges: Blocked (top-left) & Allowed (bottom-right) */
        .rcb-badge-host {
            position: relative !important;
        }
        .rcb-blocked-badge,
        .rcb-allowed-badge {
            position: absolute !important;
            z-index: 6 !important;
            width: 22px !important;
            height: 22px !important;
            border-radius: 50% !important;
            color: #ffffff !important;
            border: 1.5px solid rgba(0, 0, 0, 0.35) !important;
            box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45) !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            pointer-events: none !important;
            box-sizing: border-box !important;
        }
        .rcb-blocked-badge {
            top: 6px !important;
            left: 6px !important;
            background: var(--rcb-danger) !important;
        }
        .rcb-allowed-badge {
            bottom: 6px !important;
            right: 6px !important;
            background: var(--rcb-allowed-badge) !important;
        }
        .rcb-blocked-badge svg,
        .rcb-allowed-badge svg {
            width: 13px !important;
            height: 13px !important;
            display: block !important;
        }

        /* Blocked / Allowed creator pill on item & bundle pages */
        .rcb-item-page-badge {
            display: inline-flex !important;
            align-items: center !important;
            gap: 4px !important;
            margin-left: 6px !important;
            padding: 2px 7px !important;
            border-radius: 999px !important;
            background: rgba(229, 72, 77, 0.16) !important;
            border: 1px solid rgba(229, 72, 77, 0.5) !important;
            color: var(--rcb-action-block) !important;
            font-size: 11px !important;
            font-weight: 700 !important;
            line-height: 1.2 !important;
            vertical-align: middle !important;
            white-space: nowrap !important;
        }
        .rcb-item-page-badge.rcb-item-page-allowed {
            background: rgba(139, 92, 246, 0.16) !important;
            border-color: rgba(139, 92, 246, 0.55) !important;
            color: var(--rcb-allowed-pill-text) !important;
        }
        .rcb-item-page-badge svg {
            width: 12px !important;
            height: 12px !important;
            flex-shrink: 0 !important;
        }

        /* Shared Catalog Header Slot (Desktop + Mobile) */
        body.rcx-on-catalog .catalog-header a.buy-robux {
            display: none !important;
        }
        .rcx-catalog-slot {
            display: inline-flex !important;
            align-items: center !important;
            gap: 8px !important;
            flex-shrink: 0 !important;
        }
        .rcx-catalog-slot.rcx-slot-desktop {
            margin: 0 8px 0 12px !important;
        }
        .rcx-catalog-slot.rcx-slot-mobile {
            gap: 6px !important;
            margin: 0 0 0 auto !important;
        }
        body:not(.rcx-mobile-header) .rcx-slot-mobile {
            display: none !important;
        }
        body.rcx-mobile-header .rcx-slot-desktop {
            display: none !important;
        }

        /* Replacement Button (Shared Desktop + Mobile Styles) */
        .rcb-catalog-dropdown-btn {
            order: 20 !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 6px !important;
            margin: 0 !important;
            padding: 0 12px !important;
            border-radius: 8px !important;
            border: 1px solid var(--rcb-border) !important;
            background: var(--rcb-surface) !important;
            color: var(--rcb-text) !important;
            font-size: 13.5px !important;
            font-weight: 600 !important;
            line-height: 1 !important;
            white-space: nowrap !important;
            cursor: pointer !important;
            box-sizing: border-box !important;
            flex-shrink: 0 !important;
            transition: background 0.15s ease, border-color 0.15s ease, opacity 0.15s ease !important;
        }
        .rcb-catalog-dropdown-btn.rcb-desktop-btn {
            height: 38px !important;
        }
        .rcb-catalog-dropdown-btn.rcb-mobile-btn {
            height: 32px !important;
            padding: 0 10px !important;
            font-size: 12.5px !important;
            gap: 5px !important;
        }
        .rcb-catalog-dropdown-btn:hover {
            background: var(--rcb-surface-hover) !important;
        }
        .rcb-catalog-dropdown-btn.rcb-btn-hiding {
            background: var(--rcb-accent) !important;
            border-color: var(--rcb-accent) !important;
            color: #ffffff !important;
        }
        .rcb-catalog-dropdown-btn.rcb-btn-hiding:hover {
            background: var(--rcb-accent-hover) !important;
        }
        .rcb-catalog-dropdown-btn.rcb-btn-paused {
            border-color: rgba(245, 158, 11, 0.55) !important;
        }
        .rcb-catalog-dropdown-btn.rcb-btn-off {
            opacity: 0.78 !important;
        }
        .rcb-catalog-dropdown-btn svg {
            width: 15px !important;
            height: 15px !important;
            flex-shrink: 0 !important;
        }
        .rcb-catalog-dropdown-btn .rcb-btn-caret svg {
            width: 14px !important;
            height: 14px !important;
            opacity: 0.85 !important;
        }
        .rcb-pill-status {
            font-size: 12px !important;
            font-weight: 700 !important;
            opacity: 0.9 !important;
        }
        .rcb-pill-status:empty {
            display: none !important;
        }
        .rcb-pill-paused {
            color: var(--rcb-warn) !important;
            opacity: 1 !important;
        }
        @media (max-width: 540px) {
            .rcb-catalog-dropdown-btn .rcb-btn-label-extra {
                display: none !important;
            }
        }

        /* Dropdown Popover */
        .rcb-popover {
            position: fixed !important;
            z-index: 100020 !important;
            width: 295px !important;
            max-width: calc(100vw - 24px) !important;
            background: var(--rcb-bg) !important;
            color: var(--rcb-text) !important;
            border: 1px solid var(--rcb-border) !important;
            border-radius: 10px !important;
            box-shadow: var(--rcb-shadow) !important;
            padding: 10px !important;
            font-family: inherit !important;
            box-sizing: border-box !important;
        }
        .rcb-toggle-row {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 10px !important;
            padding: 8px 10px !important;
            border-radius: 7px !important;
            background: var(--rcb-surface) !important;
            cursor: pointer !important;
            user-select: none !important;
        }
        .rcb-toggle-row:hover {
            background: var(--rcb-surface-hover) !important;
        }
        .rcb-toggle-label {
            display: flex !important;
            flex-direction: column !important;
            gap: 2px !important;
        }
        .rcb-toggle-title {
            font-size: 13px !important;
            font-weight: 700 !important;
        }
        .rcb-toggle-sub {
            font-size: 11px !important;
            color: var(--rcb-muted) !important;
        }
        .rcb-switch {
            position: relative !important;
            width: 36px !important;
            height: 20px !important;
            border-radius: 999px !important;
            background: rgba(156, 163, 175, 0.35) !important;
            flex-shrink: 0 !important;
            transition: background 0.15s ease !important;
        }
        .rcb-switch::after {
            content: '' !important;
            position: absolute !important;
            top: 2px !important;
            left: 2px !important;
            width: 16px !important;
            height: 16px !important;
            border-radius: 50% !important;
            background: #ffffff !important;
            transition: transform 0.15s ease !important;
        }
        .rcb-switch.rcb-on {
            background: var(--rcb-success) !important;
        }
        .rcb-switch.rcb-on::after {
            transform: translateX(16px) !important;
        }
        .rcb-pause-notice {
            margin-top: 8px !important;
            padding: 7px 9px !important;
            border-radius: 6px !important;
            background: rgba(245, 158, 11, 0.14) !important;
            border: 1px solid rgba(245, 158, 11, 0.4) !important;
            color: var(--rcb-warn) !important;
            font-size: 11.5px !important;
            line-height: 1.35 !important;
        }
        .rcb-menu-divider {
            height: 1px !important;
            background: var(--rcb-border) !important;
            margin: 8px 2px !important;
        }
        .rcb-menu-item {
            display: flex !important;
            align-items: center !important;
            gap: 9px !important;
            width: 100% !important;
            padding: 8px 10px !important;
            border-radius: 6px !important;
            border: none !important;
            background: transparent !important;
            color: var(--rcb-text) !important;
            font-size: 13px !important;
            font-weight: 600 !important;
            cursor: pointer !important;
            text-align: left !important;
            box-sizing: border-box !important;
        }
        .rcb-menu-item:hover:not(:disabled) {
            background: var(--rcb-surface-hover) !important;
        }
        .rcb-menu-item:disabled {
            opacity: 0.4 !important;
            cursor: not-allowed !important;
        }
        .rcb-menu-item svg {
            width: 16px !important;
            height: 16px !important;
            flex-shrink: 0 !important;
        }
        .rcb-menu-item.rcb-menu-danger {
            color: var(--rcb-danger) !important;
        }
        .rcb-menu-item.rcb-menu-danger:hover:not(:disabled) {
            background: rgba(229, 72, 77, 0.16) !important;
        }
        .rcb-menu-badge {
            margin-left: auto !important;
            font-size: 11px !important;
            padding: 1px 6px !important;
            border-radius: 999px !important;
            background: var(--rcb-surface) !important;
            color: var(--rcb-muted) !important;
            white-space: nowrap !important;
        }
        .rcb-confirm-box {
            padding: 8px !important;
            border-radius: 7px !important;
            background: rgba(229, 72, 77, 0.12) !important;
            border: 1px solid rgba(229, 72, 77, 0.4) !important;
            font-size: 12px !important;
            line-height: 1.4 !important;
            color: var(--rcb-text) !important;
        }
        .rcb-confirm-actions {
            display: flex !important;
            gap: 6px !important;
            margin-top: 8px !important;
        }

        /* Shared Buttons & Inputs */
        .rcb-input,
        .rcb-select {
            padding: 6px 10px !important;
            border-radius: 6px !important;
            border: 1px solid var(--rcb-border) !important;
            background-color: var(--rcb-surface) !important;
            color: var(--rcb-text) !important;
            font-size: 13px !important;
            outline: none !important;
            box-sizing: border-box !important;
        }
        .rcb-select {
            cursor: pointer !important;
            appearance: none !important;
            -webkit-appearance: none !important;
            -moz-appearance: none !important;
            padding: 6px 28px 6px 10px !important;
            background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath fill='%23d1d5db' d='M0 0h10L5 6z'/%3E%3C/svg%3E") !important;
            background-repeat: no-repeat !important;
            background-position: right 9px center !important;
            background-size: 10px 6px !important;
            transition: background-color 0.14s ease, border-color 0.14s ease !important;
        }
        .rcb-select:hover {
            background-color: var(--rcb-surface-hover) !important;
        }
        .rcb-select option {
            background-color: var(--rcb-bg) !important;
            color: var(--rcb-text) !important;
        }
        body.light-theme .rcb-select {
            background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath fill='%23374151' d='M0 0h10L5 6z'/%3E%3C/svg%3E") !important;
        }
        .rcb-input:focus,
        .rcb-select:focus {
            border-color: var(--rcb-accent) !important;
        }
        .rcb-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 5px !important;
            padding: 6px 11px !important;
            border-radius: 6px !important;
            border: 1px solid var(--rcb-border) !important;
            background: var(--rcb-surface) !important;
            color: var(--rcb-text) !important;
            font-size: 12.5px !important;
            font-weight: 600 !important;
            cursor: pointer !important;
            white-space: nowrap !important;
        }
        .rcb-btn:hover:not(:disabled) {
            background: var(--rcb-surface-hover) !important;
        }
        .rcb-btn:disabled {
            opacity: 0.45 !important;
            cursor: not-allowed !important;
        }
        .rcb-btn-sm {
            padding: 3px 9px !important;
            font-size: 11.5px !important;
        }
        .rcb-btn-primary {
            background: var(--rcb-accent) !important;
            border-color: var(--rcb-accent) !important;
            color: #ffffff !important;
        }
        .rcb-btn-primary:hover:not(:disabled) {
            background: var(--rcb-accent-hover) !important;
        }
        .rcb-btn-danger {
            background: var(--rcb-danger) !important;
            border-color: var(--rcb-danger) !important;
            color: #ffffff !important;
        }
        .rcb-btn-active {
            background: var(--rcb-accent) !important;
            border-color: var(--rcb-accent) !important;
            color: #ffffff !important;
        }
        .rcb-btn svg {
            width: 15px !important;
            height: 15px !important;
            flex-shrink: 0 !important;
        }
        .rcb-icon-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            width: 30px !important;
            height: 30px !important;
            padding: 0 !important;
            border-radius: 6px !important;
            border: 1px solid transparent !important;
            background: transparent !important;
            color: var(--rcb-muted) !important;
            cursor: pointer !important;
            flex-shrink: 0 !important;
            text-decoration: none !important;
        }
        .rcb-icon-btn:hover {
            background: var(--rcb-surface-hover) !important;
            border-color: var(--rcb-border) !important;
            color: var(--rcb-text) !important;
        }
        .rcb-icon-btn svg {
            width: 16px !important;
            height: 16px !important;
        }

        /* Manager Modal */
        .rcb-backdrop {
            position: fixed !important;
            inset: 0 !important;
            z-index: 100030 !important;
            background: rgba(0, 0, 0, 0.65) !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            padding: 16px !important;
            box-sizing: border-box !important;
        }
        .rcb-modal {
            width: 760px !important;
            max-width: 100% !important;
            height: 78vh !important;
            max-height: 680px !important;
            background: var(--rcb-bg) !important;
            color: var(--rcb-text) !important;
            border: 1px solid var(--rcb-border) !important;
            border-radius: 12px !important;
            box-shadow: var(--rcb-shadow) !important;
            display: flex !important;
            flex-direction: column !important;
            overflow: hidden !important;
            font-family: inherit !important;
        }
        .rcb-modal-header {
            display: flex !important;
            flex-wrap: wrap !important;
            align-items: center !important;
            gap: 8px !important;
            padding: 12px 16px !important;
            border-bottom: 1px solid var(--rcb-border) !important;
            flex-shrink: 0 !important;
        }
        .rcb-modal-title {
            font-size: 16px !important;
            font-weight: 800 !important;
            display: inline-flex !important;
            align-items: center !important;
            gap: 8px !important;
            margin-right: auto !important;
        }
        .rcb-modal-title svg {
            width: 20px !important;
            height: 20px !important;
        }
        .rcb-import-banner {
            display: flex !important;
            flex-wrap: wrap !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 10px !important;
            padding: 10px 16px !important;
            background: rgba(51, 95, 255, 0.16) !important;
            border-bottom: 1px solid var(--rcb-border) !important;
            font-size: 13px !important;
        }
        .rcb-modal-controls {
            display: flex !important;
            flex-wrap: wrap !important;
            align-items: center !important;
            gap: 8px !important;
            padding: 10px 16px !important;
            border-bottom: 1px solid var(--rcb-border) !important;
            flex-shrink: 0 !important;
        }
        .rcb-tabs {
            display: inline-flex !important;
            gap: 4px !important;
            flex-wrap: wrap !important;
        }
        .rcb-field {
            position: relative !important;
            display: flex !important;
            min-width: 0 !important;
        }
        .rcb-field > .rcb-input {
            width: 100% !important;
            padding-right: 36px !important;
        }
        .rcb-whole-words {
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
            color: var(--rcb-muted) !important;
            cursor: pointer !important;
        }
        .rcb-whole-words[hidden] {
            display: none !important;
        }
        .rcb-whole-words svg {
            width: 17px !important;
            height: 17px !important;
        }
        .rcb-whole-words:hover {
            background: var(--rcb-surface-hover) !important;
            color: var(--rcb-text) !important;
        }
        .rcb-whole-words[aria-checked="true"] {
            background: var(--rcb-accent) !important;
            color: #ffffff !important;
        }
        .rcb-search-field {
            flex: 1 1 150px !important;
            min-width: 150px !important;
        }
        .rcb-add-field {
            flex: 1 !important;
        }
        .rcb-add-bar {
            display: flex !important;
            gap: 6px !important;
            padding: 10px 16px !important;
            border-bottom: 1px solid var(--rcb-border) !important;
            flex-shrink: 0 !important;
        }
        .rcb-add-input {
            min-width: 0 !important;
        }
        .rcb-prune-bar {
            display: flex !important;
            flex-wrap: wrap !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 10px !important;
            padding: 8px 16px !important;
            background: var(--rcb-surface) !important;
            border-bottom: 1px solid var(--rcb-border) !important;
            font-size: 12.5px !important;
            flex-shrink: 0 !important;
        }
        .rcb-prune-toggle {
            display: inline-flex !important;
            align-items: center !important;
            gap: 8px !important;
            cursor: pointer !important;
            user-select: none !important;
            font-weight: 600 !important;
            color: var(--rcb-text) !important;
        }
        .rcb-prune-days-wrap {
            display: inline-flex !important;
            align-items: center !important;
            gap: 6px !important;
            color: var(--rcb-muted) !important;
            font-size: 12px !important;
        }
        .rcb-prune-days-wrap.rcb-disabled {
            opacity: 0.45 !important;
        }
        .rcb-prune-days {
            width: 62px !important;
            padding: 3px 7px !important;
            text-align: center !important;
            font-size: 12px !important;
        }
        .rcb-creator-seen {
            font-size: 11px !important;
            color: var(--rcb-muted) !important;
            white-space: nowrap !important;
            flex-shrink: 0 !important;
        }
        .rcb-creator-seen::before {
            content: '• ' !important;
        }

        /* Fetch Queue Status Bar */
        .rcb-fetch-bar {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 10px !important;
            padding: 7px 16px !important;
            background: rgba(51, 95, 255, 0.11) !important;
            border-bottom: 1px solid var(--rcb-border) !important;
            font-size: 12px !important;
            color: var(--rcb-text) !important;
            flex-shrink: 0 !important;
        }
        .rcb-fetch-bar.rcb-fetch-warn {
            background: rgba(245, 158, 11, 0.13) !important;
            color: var(--rcb-warn) !important;
        }
        .rcb-fetch-bar.rcb-fetch-paused {
            background: var(--rcb-surface) !important;
            color: var(--rcb-muted) !important;
        }
        .rcb-fetch-bar.rcb-fetch-error {
            background: rgba(229, 72, 77, 0.14) !important;
            color: var(--rcb-danger) !important;
        }
        .rcb-fetch-left {
            display: inline-flex !important;
            align-items: center !important;
            gap: 8px !important;
            min-width: 0 !important;
        }
        .rcb-dot {
            width: 8px !important;
            height: 8px !important;
            border-radius: 50% !important;
            background: var(--rcb-accent) !important;
            flex-shrink: 0 !important;
        }
        .rcb-dot.rcb-dot-pulse {
            animation: rcb-pulse 1.2s ease-in-out infinite !important;
        }
        .rcb-fetch-warn .rcb-dot { background: var(--rcb-warn) !important; }
        .rcb-fetch-paused .rcb-dot { background: var(--rcb-muted) !important; }
        .rcb-fetch-error .rcb-dot { background: var(--rcb-danger) !important; }
        @keyframes rcb-pulse {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.35; transform: scale(0.78); }
        }

        /* Virtualized List Container */
        .rcb-list-scroll {
            flex: 1 !important;
            overflow-y: auto !important;
            padding: 10px 16px !important;
            box-sizing: border-box !important;
        }
        .rcb-vspacer {
            position: relative !important;
            width: 100% !important;
        }
        .rcb-vspacer > .rcb-creator-row {
            position: absolute !important;
            left: 0 !important;
            right: 0 !important;
            height: ${ROW_HEIGHT}px !important;
            box-sizing: border-box !important;
        }
        .rcb-creator-row {
            display: flex !important;
            align-items: center !important;
            gap: 10px !important;
            padding: 8px 10px !important;
            border-radius: 8px !important;
            background: var(--rcb-surface) !important;
            border: 1px solid var(--rcb-border) !important;
        }
        .rcb-type-pill {
            font-size: 10.5px !important;
            font-weight: 700 !important;
            text-transform: uppercase !important;
            padding: 2px 7px !important;
            border-radius: 999px !important;
            background: rgba(51, 95, 255, 0.18) !important;
            color: #8aa4ff !important;
            flex-shrink: 0 !important;
        }
        .rcb-type-pill.rcb-type-user {
            background: rgba(2, 183, 87, 0.18) !important;
            color: var(--rcb-success) !important;
        }
        .rcb-type-pill.rcb-type-keyword {
            background: rgba(245, 158, 11, 0.18) !important;
            color: var(--rcb-warn) !important;
        }
        .rcb-creator-info {
            flex: 1 !important;
            min-width: 0 !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 2px !important;
        }
        .rcb-creator-name {
            font-size: 13.5px !important;
            font-weight: 700 !important;
            color: var(--rcb-text) !important;
            text-decoration: none !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            white-space: nowrap !important;
            line-height: 1.3 !important;
        }
        a.rcb-creator-name:hover {
            text-decoration: underline !important;
        }
        .rcb-creator-meta {
            display: flex !important;
            align-items: center !important;
            gap: 6px !important;
            flex-wrap: nowrap !important;
            overflow: hidden !important;
        }
        .rcb-creator-id {
            font-size: 11px !important;
            color: var(--rcb-muted) !important;
            white-space: nowrap !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
        }
        .rcb-row-status {
            font-size: 10.5px !important;
            font-weight: 600 !important;
            padding: 1px 6px !important;
            border-radius: 4px !important;
            background: rgba(156, 163, 175, 0.16) !important;
            color: var(--rcb-muted) !important;
            white-space: nowrap !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
        }
        .rcb-row-status.rcb-status-fetching {
            background: rgba(51, 95, 255, 0.2) !important;
            color: #8aa4ff !important;
        }
        .rcb-row-status.rcb-status-waiting {
            background: rgba(245, 158, 11, 0.16) !important;
            color: var(--rcb-warn) !important;
        }
        .rcb-row-status-slot {
            display: inline-flex !important;
            min-width: 0 !important;
        }
        .rcb-empty {
            text-align: center !important;
            padding: 40px 16px !important;
            color: var(--rcb-muted) !important;
            font-size: 13.5px !important;
        }

        /* Manager on narrow windows and phones */
        @media (max-width: 540px) {
            .rcb-modal {
                height: 92vh !important;
                max-height: none !important;
            }
            .rcb-modal-header {
                padding: 9px 12px !important;
            }
            .rcb-modal-title {
                flex: 1 1 calc(100% - 48px) !important;
                order: -2 !important;
            }
            .rcb-mgr-close {
                order: -1 !important;
            }
            .rcb-modal-controls,
            .rcb-add-bar,
            .rcb-prune-bar {
                padding: 8px 12px !important;
            }
            .rcb-list-scroll {
                padding: 8px 10px !important;
            }
            .rcb-creator-row {
                gap: 6px !important;
                padding: 8px !important;
            }
            /* The name already links to the page, and the ID is in that link */
            .rcb-creator-row > a.rcb-icon-btn,
            .rcb-creator-id:not(:only-child) {
                display: none !important;
            }
            .rcb-creator-seen {
                flex-shrink: 1 !important;
                overflow: hidden !important;
                text-overflow: ellipsis !important;
            }
            .rcb-creator-seen::before {
                content: none !important;
            }
        }

        /* Short windows, such as a phone held sideways */
        @media (max-height: 520px) {
            .rcb-backdrop {
                padding: 6px !important;
            }
            .rcb-modal {
                height: 100% !important;
            }
            .rcb-modal-header,
            .rcb-modal-controls,
            .rcb-add-bar,
            .rcb-prune-bar {
                padding-top: 5px !important;
                padding-bottom: 5px !important;
            }
        }

        /* Toast */
        .rcb-toast {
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
            border: 2px solid var(--rcb-accent) !important;
            font-size: 13.5px !important;
            font-weight: 700 !important;
            text-align: center !important;
            line-height: 1.35 !important;
            box-shadow: 0 8px 28px rgba(0, 0, 0, 0.65) !important;
            pointer-events: none !important;
            box-sizing: border-box !important;
            animation: rcb-toast-in 0.18s ease !important;
        }
        .rcb-toast.rcb-toast-success,
        .rcb-toast.rcb-toast-allow { border-color: var(--rcb-success) !important; }
        .rcb-toast.rcb-toast-error,
        .rcb-toast.rcb-toast-block { border-color: var(--rcb-danger) !important; }
        .rcb-toast.rcb-toast-undo { border-color: var(--rcb-accent) !important; }

        /* Action Colors: Manager Buttons & 3-Dots Menus */
        .rcb-btn-block {
            background: var(--rcb-danger) !important;
            border-color: var(--rcb-danger) !important;
            color: #ffffff !important;
        }
        .rcb-btn-block:hover:not(:disabled) {
            filter: brightness(1.1) !important;
        }
        .rcb-btn-allow {
            background: var(--rcb-success) !important;
            border-color: var(--rcb-success) !important;
            color: #ffffff !important;
        }
        .rcb-btn-allow:hover:not(:disabled) {
            filter: brightness(1.08) !important;
        }
        .rcb-btn-undo {
            border-color: rgba(110, 146, 255, 0.45) !important;
            color: var(--rcb-action-undo) !important;
        }
        .rcb-btn-undo:hover:not(:disabled) {
            background: rgba(51, 95, 255, 0.16) !important;
            border-color: var(--rcb-action-undo) !important;
        }
        [data-rcb-menu-item="block"],
        [data-rcb-menu-item="block"] * {
            color: var(--rcb-action-block) !important;
            font-weight: 600 !important;
        }
        [data-rcb-menu-item="allow"],
        [data-rcb-menu-item="allow"] * {
            color: var(--rcb-action-allow) !important;
            font-weight: 600 !important;
        }
        [data-rcb-menu-item="undo"],
        [data-rcb-menu-item="undo"] * {
            color: var(--rcb-action-undo) !important;
            font-weight: 600 !important;
        }
        @keyframes rcb-toast-in {
            from { opacity: 0; transform: translate(-50%, -8px); }
            to { opacity: 1; transform: translate(-50%, 0); }
        }
    `);

    // =========================================================================
    // 4. STORAGE, SETTINGS & ROSEAL BACKUP IMPORT/EXPORT
    // =========================================================================
    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function creatorKey(type, id) {
        return `${type}_${Number(id)}`;
    }

    function normalizeCreatorEntry(entry) {
        if (!entry || typeof entry !== 'object') return null;
        const id = Number(entry.id);
        if (!Number.isFinite(id) || id <= 0) return null;
        const rawType = String(entry.type || '').toLowerCase();
        const type = rawType === 'group' || rawType === 'community' || rawType === '2' ? 'Group' : 'User';
        return { id, type };
    }

    function dedupeCreators(arr) {
        const seen = new Set();
        const out = [];
        for (const item of arr || []) {
            const norm = normalizeCreatorEntry(item);
            if (!norm) continue;
            const k = creatorKey(norm.type, norm.id);
            if (seen.has(k)) continue;
            seen.add(k);
            out.push(norm);
        }
        return out;
    }

    function normalizeKeywordEntry(entry) {
        if (typeof entry === 'string') {
            const cleaned = entry.trim();
            return cleaned || null;
        }
        if (entry && typeof entry === 'object') {
            const val = entry.keyword ?? entry.text ?? entry.value ?? '';
            if (typeof val === 'string') {
                const cleaned = val.trim();
                return cleaned || null;
            }
        }
        return null;
    }

    function dedupeKeywords(arr) {
        const seen = new Set();
        const out = [];
        for (const item of arr || []) {
            const norm = normalizeKeywordEntry(item);
            if (!norm) continue;
            const lower = norm.toLowerCase();
            if (seen.has(lower)) continue;
            seen.add(lower);
            out.push(norm);
        }
        return out;
    }

    function extractRulesFromPayload(raw) {
        if (!raw || typeof raw !== 'object') {
            return { blocked: [], allowed: [], keywords: [], allowedKeywords: [], partialKeywords: [], foundAnyKey: false };
        }

        const blockedContainer =
            raw.blockedItems ||
            raw.blocked_items ||
            raw.blockedItemsData ||
            raw.blocked ||
            null;
        const allowedContainer =
            raw['blockedItems.allowedItems'] ||
            raw.blockedItems?.allowedItems ||
            raw.allowedItems ||
            raw.allowed_items ||
            raw.allowedItemsData ||
            raw.allowed ||
            null;

        const blockedList = Array.isArray(blockedContainer)
            ? blockedContainer
            : Array.isArray(blockedContainer?.creators)
                ? blockedContainer.creators
                : Array.isArray(raw.blockedCreators)
                    ? raw.blockedCreators
                    : null;

        const allowedList = Array.isArray(allowedContainer)
            ? allowedContainer
            : Array.isArray(allowedContainer?.creators)
                ? allowedContainer.creators
                : Array.isArray(raw.allowedCreators)
                    ? raw.allowedCreators
                    : null;

        const keywordList = Array.isArray(blockedContainer?.keywords)
            ? blockedContainer.keywords
            : Array.isArray(raw.keywords)
                ? raw.keywords
                : Array.isArray(raw.blockedKeywords)
                    ? raw.blockedKeywords
                    : Array.isArray(raw.blocked_keywords)
                        ? raw.blocked_keywords
                        : null;

        const allowedKeywordList = Array.isArray(allowedContainer?.keywords)
            ? allowedContainer.keywords
            : Array.isArray(raw.allowedKeywords)
                ? raw.allowedKeywords
                : Array.isArray(raw.allowed_keywords)
                    ? raw.allowed_keywords
                    : null;

        return {
            blocked: dedupeCreators(blockedList || []),
            allowed: dedupeCreators(allowedList || []),
            keywords: dedupeKeywords(keywordList || []),
            allowedKeywords: dedupeKeywords(allowedKeywordList || []),
            // Keywords that also match inside longer words. Any keyword not listed here matches whole words.
            partialKeywords: dedupeKeywords(Array.isArray(raw.partialKeywords) ? raw.partialKeywords : []),
            foundAnyKey:
                blockedList !== null ||
                allowedList !== null ||
                keywordList !== null ||
                allowedKeywordList !== null,
        };
    }

    // Nothing can be blocked and allowed at once: Allowed wins, matching how tiles are filtered
    function removeConflictingRules(data) {
        const allowedKeys = new Set(data.allowed.map((c) => creatorKey(c.type, c.id)));
        const allowedWords = new Set(data.allowedKeywords.map((kw) => kw.toLowerCase()));
        const keywords = data.keywords.filter((kw) => !allowedWords.has(kw.toLowerCase()));
        const usedWords = new Set([...keywords, ...data.allowedKeywords].map((kw) => kw.toLowerCase()));
        return {
            ...data,
            blocked: data.blocked.filter((c) => !allowedKeys.has(creatorKey(c.type, c.id))),
            keywords,
            partialKeywords: (data.partialKeywords || []).map((kw) => kw.toLowerCase()).filter((kw) => usedWords.has(kw)),
        };
    }

    function loadData() {
        try {
            const raw = GM_getValue(DATA_KEY, null);
            if (!raw) return { blocked: [], allowed: [], keywords: [], allowedKeywords: [], partialKeywords: [] };
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            const { blocked, allowed, keywords, allowedKeywords, partialKeywords } = extractRulesFromPayload(parsed);
            return removeConflictingRules({ blocked, allowed, keywords, allowedKeywords, partialKeywords });
        } catch {
            return { blocked: [], allowed: [], keywords: [], allowedKeywords: [], partialKeywords: [] };
        }
    }

    function clampPruneDays(val) {
        const num = Number(val);
        if (!Number.isFinite(num) || num < 1) return DEFAULT_AUTO_PRUNE_DAYS;
        return Math.min(365, Math.floor(num));
    }

    function loadSettings() {
        try {
            const raw = GM_getValue(SETTINGS_KEY, null);
            const parsed = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : {};
            return {
                enabled: parsed.enabled !== false, // default true
                autoPruneEnabled: Boolean(parsed.autoPruneEnabled),
                autoPruneDays: clampPruneDays(parsed.autoPruneDays),
                wholeWords: parsed.wholeWords === true,
            };
        } catch {
            return {
                enabled: true,
                autoPruneEnabled: false,
                autoPruneDays: DEFAULT_AUTO_PRUNE_DAYS,
                wholeWords: false,
            };
        }
    }

    function loadSeenMap() {
        try {
            const parsed = JSON.parse(GM_getValue(SEEN_KEY, '{}'));
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
            return {};
        }
    }

    let stateData = loadData();
    let settings = loadSettings();
    let lastSeenMap = loadSeenMap();
    let blockedSet = new Set();
    let allowedSet = new Set();
    let normalizedBlockedKeywords = [];
    let normalizedAllowedKeywords = [];
    const stateListeners = new Set();

    let seenSaveTimer = null;
    let seenDirty = false;

    function flushSeenMapNow() {
        if (seenSaveTimer) {
            clearTimeout(seenSaveTimer);
            seenSaveTimer = null;
        }
        if (seenDirty) {
            seenDirty = false;
            GM_setValue(SEEN_KEY, JSON.stringify(lastSeenMap));
        }
    }

    function scheduleSeenSave(delayMs = 2500) {
        seenDirty = true;
        if (seenSaveTimer) return;
        seenSaveTimer = setTimeout(flushSeenMapNow, delayMs);
    }

    window.addEventListener('pagehide', flushSeenMapNow);

    function syncSeenWithBlocked(blockedList, saveImmediately = false) {
        const now = Date.now();
        const activeKeys = new Set();
        let changed = false;

        for (const c of blockedList) {
            const k = creatorKey(c.type, c.id);
            activeKeys.add(k);
            if (!Number.isFinite(lastSeenMap[k])) {
                lastSeenMap[k] = now;
                changed = true;
            }
        }

        for (const k of Object.keys(lastSeenMap)) {
            if (!activeKeys.has(k)) {
                delete lastSeenMap[k];
                changed = true;
            }
        }

        if (changed) {
            if (saveImmediately) {
                seenDirty = true;
                flushSeenMapNow();
            } else {
                scheduleSeenSave();
            }
        }
    }

    function markCreatorSeen(type, id) {
        const k = creatorKey(type, id);
        if (!blockedSet.has(k)) return;
        const now = Date.now();
        const prev = Number(lastSeenMap[k]);
        if (Number.isFinite(prev) && now - prev < SEEN_TOUCH_INTERVAL_MS) return;
        lastSeenMap[k] = now;
        scheduleSeenSave();
    }

    function formatLastSeen(type, id) {
        const ts = Number(lastSeenMap[creatorKey(type, id)]);
        if (!Number.isFinite(ts)) return 'Seen today';
        const diffDays = Math.floor((Date.now() - ts) / 86400000);
        if (diffDays <= 0) return 'Seen today';
        if (diffDays === 1) return 'Seen 1d ago';
        return `Seen ${diffDays}d ago`;
    }

    function rebuildSets() {
        blockedSet = new Set(stateData.blocked.map((c) => creatorKey(c.type, c.id)));
        allowedSet = new Set(stateData.allowed.map((c) => creatorKey(c.type, c.id)));
        const partial = new Set(stateData.partialKeywords);
        const toRule = (kw) => ({ raw: kw, lower: kw.toLowerCase(), whole: !partial.has(kw.toLowerCase()) });
        normalizedBlockedKeywords = stateData.keywords.map(toRule);
        normalizedAllowedKeywords = stateData.allowedKeywords.map(toRule);
    }
    rebuildSets();
    syncSeenWithBlocked(stateData.blocked, true);

    function notifyStateListeners() {
        stateListeners.forEach((fn) => fn());
    }

    function saveData(next) {
        stateData = removeConflictingRules({
            blocked: dedupeCreators(next.blocked),
            allowed: dedupeCreators(next.allowed),
            keywords: dedupeKeywords(next.keywords !== undefined ? next.keywords : stateData.keywords),
            allowedKeywords: dedupeKeywords(next.allowedKeywords !== undefined ? next.allowedKeywords : stateData.allowedKeywords),
            partialKeywords: dedupeKeywords(next.partialKeywords !== undefined ? next.partialKeywords : stateData.partialKeywords),
        });
        rebuildSets();
        syncSeenWithBlocked(stateData.blocked, true);
        GM_setValue(DATA_KEY, JSON.stringify(stateData));
        notifyStateListeners();
    }

    function saveSettings(partial) {
        settings = {
            ...settings,
            ...partial,
            enabled: partial.enabled !== undefined ? Boolean(partial.enabled) : settings.enabled,
            autoPruneEnabled: partial.autoPruneEnabled !== undefined
                ? Boolean(partial.autoPruneEnabled)
                : settings.autoPruneEnabled,
            autoPruneDays: partial.autoPruneDays !== undefined
                ? clampPruneDays(partial.autoPruneDays)
                : settings.autoPruneDays,
            wholeWords: partial.wholeWords !== undefined ? Boolean(partial.wholeWords) : settings.wholeWords,
        };
        GM_setValue(SETTINGS_KEY, JSON.stringify(settings));
        notifyStateListeners();
    }

    function pruneStaleBlockedCreators(notify = true) {
        if (!settings.autoPruneEnabled || stateData.blocked.length === 0) return 0;
        syncSeenWithBlocked(stateData.blocked, true);

        const cutoff = Date.now() - settings.autoPruneDays * 86400000;
        const kept = stateData.blocked.filter((c) => {
            const ts = Number(lastSeenMap[creatorKey(c.type, c.id)]);
            return !Number.isFinite(ts) || ts >= cutoff;
        });

        const removed = stateData.blocked.length - kept.length;
        if (removed > 0) {
            saveData({
                blocked: kept,
                allowed: stateData.allowed,
                keywords: stateData.keywords,
                allowedKeywords: stateData.allowedKeywords,
            });
            if (notify) {
                showToast(`Auto-removed ${removed} blocked creator(s) unseen for ${settings.autoPruneDays}+ day(s)`, 'undo');
            }
        }
        return removed;
    }

    if (typeof GM_addValueChangeListener === 'function') {
        GM_addValueChangeListener(DATA_KEY, () => {
            stateData = loadData();
            rebuildSets();
            syncSeenWithBlocked(stateData.blocked, false);
            notifyStateListeners();
        });
        GM_addValueChangeListener(SETTINGS_KEY, () => {
            settings = loadSettings();
            notifyStateListeners();
        });
        GM_addValueChangeListener(SEEN_KEY, () => {
            lastSeenMap = loadSeenMap();
        });
    }

    function isCreatorExplicitlyBlocked(type, id) {
        return blockedSet.has(creatorKey(type, id));
    }

    function isCreatorExplicitlyAllowed(type, id) {
        return allowedSet.has(creatorKey(type, id));
    }

    // RoSeal precedence: Allowed overrides Blocked
    function shouldHideCreator(type, id) {
        const key = creatorKey(type, id);
        if (allowedSet.has(key)) return false;
        return blockedSet.has(key);
    }

    function hasBlockedKeyword(keyword) {
        const lower = String(keyword || '').trim().toLowerCase();
        if (!lower) return false;
        return normalizedBlockedKeywords.some((k) => k.lower === lower);
    }

    function hasAllowedKeyword(keyword) {
        const lower = String(keyword || '').trim().toLowerCase();
        if (!lower) return false;
        return normalizedAllowedKeywords.some((k) => k.lower === lower);
    }

    // Scripts written without spaces between words can't use word edges, so they keep partial matching
    const WORD_CHAR_RE = /[\p{L}\p{N}\p{M}]/u;
    const UNSPACED_SCRIPT_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

    function isSpacedWordChar(ch) {
        return Boolean(ch) && WORD_CHAR_RE.test(ch) && !UNSPACED_SCRIPT_RE.test(ch);
    }

    // Whole-word match: "cat" matches "Cat Ears" but not "Location"
    function titleHasWholeKeyword(lowerTitle, lowerKeyword) {
        if (!lowerKeyword) return false;
        const kwChars = Array.from(lowerKeyword);
        const checkStart = isSpacedWordChar(kwChars[0]);
        const checkEnd = isSpacedWordChar(kwChars[kwChars.length - 1]);

        let idx = lowerTitle.indexOf(lowerKeyword);
        while (idx !== -1) {
            const end = idx + lowerKeyword.length;
            const before = checkStart ? Array.from(lowerTitle.slice(Math.max(0, idx - 2), idx)).pop() : '';
            const after = checkEnd ? Array.from(lowerTitle.slice(end, end + 2))[0] : '';
            if (!isSpacedWordChar(before) && !isSpacedWordChar(after)) return true;
            idx = lowerTitle.indexOf(lowerKeyword, idx + 1);
        }
        return false;
    }

    function textMatches(lowerText, lowerQuery, wholeWords) {
        return wholeWords ? titleHasWholeKeyword(lowerText, lowerQuery) : lowerText.includes(lowerQuery);
    }

    function isPartialKeyword(keyword) {
        return stateData.partialKeywords.includes(String(keyword).toLowerCase());
    }

    function withKeywordMode(keyword, wholeWords) {
        const lower = keyword.toLowerCase();
        const others = stateData.partialKeywords.filter((kw) => kw !== lower);
        return wholeWords ? others : [...others, lower];
    }

    function setKeywordMode(keyword, wholeWords) {
        saveData({
            blocked: stateData.blocked,
            allowed: stateData.allowed,
            partialKeywords: withKeywordMode(keyword, wholeWords),
        });
    }

    function findMatchedKeywordInList(title, list) {
        if (list.length === 0 || !title) return null;
        const lowerTitle = title.toLowerCase();
        for (let i = 0; i < list.length; i++) {
            if (textMatches(lowerTitle, list[i].lower, list[i].whole)) {
                return list[i].raw;
            }
        }
        return null;
    }

    function findMatchedBlockedKeyword(title) {
        return findMatchedKeywordInList(title, normalizedBlockedKeywords);
    }

    function findMatchedAllowedKeyword(title) {
        return findMatchedKeywordInList(title, normalizedAllowedKeywords);
    }

    function addBlockedKeyword(keyword, wholeWords) {
        const cleaned = String(keyword || '').trim();
        if (!cleaned || hasBlockedKeyword(cleaned)) return false;
        const lower = cleaned.toLowerCase();
        saveData({
            blocked: stateData.blocked,
            allowed: stateData.allowed,
            keywords: [...stateData.keywords, cleaned],
            allowedKeywords: stateData.allowedKeywords.filter((k) => k.toLowerCase() !== lower),
            partialKeywords: withKeywordMode(cleaned, wholeWords),
        });
        return true;
    }

    function removeBlockedKeyword(keyword) {
        const lower = String(keyword || '').trim().toLowerCase();
        saveData({
            blocked: stateData.blocked,
            allowed: stateData.allowed,
            keywords: stateData.keywords.filter((k) => k.toLowerCase() !== lower),
            allowedKeywords: stateData.allowedKeywords,
        });
    }

    function addAllowedKeyword(keyword, wholeWords) {
        const cleaned = String(keyword || '').trim();
        if (!cleaned || hasAllowedKeyword(cleaned)) return false;
        const lower = cleaned.toLowerCase();
        saveData({
            blocked: stateData.blocked,
            allowed: stateData.allowed,
            keywords: stateData.keywords.filter((k) => k.toLowerCase() !== lower),
            allowedKeywords: [...stateData.allowedKeywords, cleaned],
            partialKeywords: withKeywordMode(cleaned, wholeWords),
        });
        return true;
    }

    function removeAllowedKeyword(keyword) {
        const lower = String(keyword || '').trim().toLowerCase();
        saveData({
            blocked: stateData.blocked,
            allowed: stateData.allowed,
            keywords: stateData.keywords,
            allowedKeywords: stateData.allowedKeywords.filter((k) => k.toLowerCase() !== lower),
        });
    }

    function setCreatorBlocked(type, id, blocked) {
        const numId = Number(id);
        const nextBlocked = blocked
            ? dedupeCreators([...stateData.blocked, { id: numId, type }])
            : stateData.blocked.filter((c) => !(c.id === numId && c.type === type));
        const nextAllowed = blocked
            ? stateData.allowed.filter((c) => !(c.id === numId && c.type === type))
            : stateData.allowed;
        saveData({
            blocked: nextBlocked,
            allowed: nextAllowed,
            keywords: stateData.keywords,
            allowedKeywords: stateData.allowedKeywords,
        });
    }

    function setCreatorAllowed(type, id, allowed) {
        const numId = Number(id);
        const nextAllowed = allowed
            ? dedupeCreators([...stateData.allowed, { id: numId, type }])
            : stateData.allowed.filter((c) => !(c.id === numId && c.type === type));
        const nextBlocked = allowed
            ? stateData.blocked.filter((c) => !(c.id === numId && c.type === type))
            : stateData.blocked;
        saveData({
            blocked: nextBlocked,
            allowed: nextAllowed,
            keywords: stateData.keywords,
            allowedKeywords: stateData.allowedKeywords,
        });
    }

    function mergeImportData(incoming) {
        const isNewKeyword = (kw) => !hasBlockedKeyword(kw) && !hasAllowedKeyword(kw);
        // Current rules win when the backup disagrees about a creator or keyword
        saveData({
            blocked: [...stateData.blocked, ...incoming.blocked.filter((c) => !isCreatorExplicitlyAllowed(c.type, c.id))],
            allowed: [...stateData.allowed, ...incoming.allowed.filter((c) => !isCreatorExplicitlyBlocked(c.type, c.id))],
            keywords: [...stateData.keywords, ...(incoming.keywords || []).filter((kw) => !hasAllowedKeyword(kw))],
            allowedKeywords: [...stateData.allowedKeywords, ...(incoming.allowedKeywords || []).filter((kw) => !hasBlockedKeyword(kw))],
            partialKeywords: [...stateData.partialKeywords, ...(incoming.partialKeywords || []).filter(isNewKeyword)],
        });
    }

    function hasAnySavedRules() {
        return (
            stateData.blocked.length > 0 ||
            stateData.allowed.length > 0 ||
            stateData.keywords.length > 0 ||
            stateData.allowedKeywords.length > 0
        );
    }

    function exportBackupJson() {
        const payload = {
            blockedItems: {
                creators: stateData.blocked,
                keywords: stateData.keywords,
            },
            'blockedItems.allowedItems': {
                creators: stateData.allowed,
                keywords: stateData.allowedKeywords,
            },
            partialKeywords: stateData.partialKeywords,
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `roblox-blocked-creators-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
        showToast('Exported blocked & allowed rules JSON', 'success');
    }

    // =========================================================================
    // 5. PERMANENT NAME CACHE & RATE-LIMIT-SAFE SEQUENTIAL RESOLVER
    // =========================================================================
    function loadNameCache() {
        try {
            const parsed = JSON.parse(GM_getValue(NAME_CACHE_KEY, '{}'));
            if (!parsed || typeof parsed !== 'object') return {};
            // Older versions saved usernames with the "@" shown on tiles
            for (const key in parsed) {
                const entry = parsed[key];
                if (key.startsWith('User_') && entry?.name?.startsWith('@')) entry.name = entry.name.slice(1);
            }
            return parsed;
        } catch {
            return {};
        }
    }

    let nameCache = loadNameCache();

    // Pick up names saved by other open tabs, keeping the newest entry for each creator
    function mergeSavedNames() {
        const saved = loadNameCache();
        for (const key in saved) {
            const mine = nameCache[key];
            if (!mine || (Number(saved[key]?.ts) || 0) > (Number(mine.ts) || 0)) nameCache[key] = saved[key];
        }
    }

    let nameCacheSaveTimer = null;
    let nameCacheDirty = false;

    function flushNameCacheNow() {
        if (nameCacheSaveTimer) {
            clearTimeout(nameCacheSaveTimer);
            nameCacheSaveTimer = null;
        }
        if (nameCacheDirty) {
            nameCacheDirty = false;
            mergeSavedNames();
            GM_setValue(NAME_CACHE_KEY, JSON.stringify(nameCache));
        }
    }

    function scheduleNameCacheSave(delayMs = 2500) {
        nameCacheDirty = true;
        if (nameCacheSaveTimer) return;
        nameCacheSaveTimer = setTimeout(flushNameCacheNow, delayMs);
    }

    window.addEventListener('pagehide', flushNameCacheNow);

    function rememberCreatorName(type, id, name) {
        if (!name || !id) return;
        const key = creatorKey(type, id);
        const existing = nameCache[key];
        if (existing && !existing.missing && existing.name === name) {
            return;
        }
        nameCache[key] = { name: String(name), ts: Date.now() };
        scheduleNameCacheSave();
    }

    function markCreatorMissing(type, id) {
        const key = creatorKey(type, id);
        nameCache[key] = { name: '', missing: true, ts: Date.now() };
        scheduleNameCacheSave();
    }

    function getCachedCreatorName(type, id) {
        const entry = nameCache[creatorKey(type, id)];
        return entry && !entry.missing ? (entry.name || '') : '';
    }

    function isCreatorMarkedMissing(type, id) {
        return Boolean(nameCache[creatorKey(type, id)]?.missing);
    }

    // Never auto-expires: only returns true for IDs that have never been fetched
    function needsNameFetch(type, id) {
        const entry = nameCache[creatorKey(type, id)];
        if (!entry) return true;
        if (entry.missing) return false;
        return !entry.name;
    }

    async function lookupUserByName(username) {
        let res;
        try {
            res = await fetch('https://users.roblox.com/v1/usernames/users', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ usernames: [username], excludeBannedUsers: false }),
            });
            if (res.ok) {
                const hit = (await res.json())?.data?.[0];
                if (!hit?.id) return { error: `No Roblox user named "${username}"` };
                rememberCreatorName('User', hit.id, hit.name);
                return { id: Number(hit.id) };
            }
        } catch {}
        return {
            error: res?.status === 429
                ? 'Roblox is rate limiting lookups — try again shortly'
                : 'Roblox had a problem looking that up — try again',
        };
    }

    function abortableSleep(ms, signal) {
        return new Promise((resolve, reject) => {
            if (signal?.aborted) {
                reject(new DOMException('Aborted', 'AbortError'));
                return;
            }
            const timer = setTimeout(() => {
                signal?.removeEventListener('abort', onAbort);
                resolve();
            }, ms);
            const onAbort = () => {
                clearTimeout(timer);
                reject(new DOMException('Aborted', 'AbortError'));
            };
            signal?.addEventListener('abort', onAbort, { once: true });
        });
    }

    async function fetchBatchWithBackoff(type, ids, signal, onWaitTick) {
        const url = type === 'Group'
            ? `https://groups.roblox.com/v2/groups?groupIds=${ids.join(',')}`
            : 'https://users.roblox.com/v1/users';

        const fetchOptions = type === 'Group'
            ? { method: 'GET', credentials: 'include', signal }
            : {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userIds: ids, excludeBannedUsers: false }),
                signal,
            };

        for (let attempt = 0; attempt <= RETRY_BACKOFF_MS.length; attempt++) {
            if (signal.aborted) throw new DOMException('Aborted', 'AbortError');

            let res;
            try {
                res = await fetch(url, fetchOptions);
            } catch (err) {
                if (err?.name === 'AbortError' || signal.aborted) throw err;
                if (attempt >= RETRY_BACKOFF_MS.length) return { ok: false, reason: 'network' };
                res = null;
            }

            if (res && res.ok) {
                const json = await res.json();
                const returnedIds = new Set();
                for (const item of json.data || []) {
                    if (item?.id && item?.name) {
                        rememberCreatorName(type, item.id, item.name);
                        returnedIds.add(Number(item.id));
                    }
                }
                for (const id of ids) {
                    if (!returnedIds.has(Number(id))) {
                        markCreatorMissing(type, id);
                    }
                }
                scheduleNameCacheSave(2500);
                return { ok: true };
            }

            flushNameCacheNow();

            const status = res?.status || 0;
            const retryable = !res || status === 429 || status >= 500;
            if (!retryable || attempt >= RETRY_BACKOFF_MS.length) {
                return { ok: false, reason: status === 429 ? 'ratelimit' : `http_${status}` };
            }

            const retryAfterHeader = Number(res?.headers?.get('Retry-After'));
            const waitMs = Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
                ? Math.min(retryAfterHeader * 1000, 60000)
                : RETRY_BACKOFF_MS[attempt];

            const deadline = Date.now() + waitMs;
            while (Date.now() < deadline) {
                const secsLeft = Math.max(1, Math.ceil((deadline - Date.now()) / 1000));
                onWaitTick?.(secsLeft, status === 429);
                await abortableSleep(Math.min(1000, Math.max(100, deadline - Date.now())), signal);
            }
        }
        return { ok: false, reason: 'exhausted' };
    }

    // =========================================================================
    // 6. TOAST NOTIFICATIONS
    // =========================================================================
    let toastTimer = null;
    const TOAST_CLASSES = {
        success: 'rcb-toast-success',
        error: 'rcb-toast-error',
        block: 'rcb-toast-block',
        allow: 'rcb-toast-allow',
        undo: 'rcb-toast-undo',
    };
    function showToast(message, type = 'info') {
        document.querySelectorAll('.rcb-toast').forEach((el) => el.remove());
        const toast = document.createElement('div');
        toast.className = `rcb-toast ${TOAST_CLASSES[type] || ''}`;
        toast.textContent = message;
        document.body.appendChild(toast);

        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.remove(), 2600);
    }

    // =========================================================================
    // 7. CATALOG HEADER DROPDOWN & VIRTUALIZED MANAGER MODAL
    // =========================================================================
    let activePopover = null;
    let activeModal = null;
    let hiddenCountOnPage = 0;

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
        let left = rect.right - popRect.width;

        if (top + popRect.height > window.innerHeight - 12) {
            top = Math.max(12, rect.top - popRect.height - 8);
        }
        if (left < 12) {
            left = Math.max(12, rect.left);
        }
        if (left + popRect.width > window.innerWidth - 12) {
            left = Math.max(12, window.innerWidth - popRect.width - 12);
        }

        pop.style.top = `${top}px`;
        pop.style.left = `${left}px`;
    }

    function triggerImportFilePicker(onParsed) {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.style.display = 'none';
        document.body.appendChild(input);

        input.addEventListener('change', async () => {
            const file = input.files?.[0];
            input.remove();
            if (!file) return;
            try {
                const parsed = JSON.parse(await file.text());
                const extracted = extractRulesFromPayload(parsed);
                const total =
                    extracted.blocked.length +
                    extracted.allowed.length +
                    extracted.keywords.length +
                    extracted.allowedKeywords.length;
                if (!extracted.foundAnyKey || total === 0) {
                    showToast('No blocked or allowed rules found in that JSON file', 'error');
                    return;
                }
                onParsed(extracted);
            } catch {
                showToast('Invalid JSON file', 'error');
            }
        });

        input.click();
    }

    function formatImportSummary(extracted) {
        const parts = [];
        const blockedTotal = extracted.blocked.length + extracted.keywords.length;
        const allowedTotal = extracted.allowed.length + extracted.allowedKeywords.length;
        if (blockedTotal > 0) parts.push(`${blockedTotal} blocked`);
        if (allowedTotal > 0) parts.push(`${allowedTotal} allowed`);
        return parts.join(' & ') || '0 rules';
    }

    function openManagerModal(initialPendingImport = null) {
        if (activeModal) {
            activeModal.cleanup?.();
            activeModal.remove();
            activeModal = null;
            if (!initialPendingImport) return;
        }
        closePopover();

        let activeTab = 'blocked'; // 'blocked' | 'allowed'
        let typeFilter = 'all';    // 'all' | 'Group' | 'User' | 'Keyword'
        let searchQuery = '';
        let pendingImport = initialPendingImport;

        // Virtual scrolling state
        let currentFiltered = [];
        const mountedRows = new Map(); // index -> { el, sig, y }
        let lastRangeKey = '';
        let listScrollRaf = null;

        // Safe sequential fetch queue state (strictly tied to this modal)
        let fetchAbort = null;
        let userPausedFetch = false;
        const fetchState = {
            status: 'idle', // 'idle' | 'fetching' | 'waiting' | 'paused' | 'error'
            isRecache: false,
            total: 0,
            retrySec: 0,
            isRateLimit: false,
            errorReason: '',
            activeBatchKeys: new Set(),
            queuedKeys: new Set(),
        };

        const backdrop = document.createElement('div');
        backdrop.className = 'rcb-backdrop';

        const modal = document.createElement('div');
        modal.className = 'rcb-modal';
        backdrop.appendChild(modal);

        modal.innerHTML = `
            <div class="rcb-modal-header">
                <div class="rcb-modal-title">${ICONS.shield} Blocked & Allowed Rules</div>
                <button type="button" class="rcb-btn rcb-mgr-recache" title="Manually re-fetch all creator names on this tab">${ICONS.refresh} Recache Names</button>
                <button type="button" class="rcb-icon-btn rcb-mgr-close" title="Close">${ICONS.close}</button>
            </div>
            <div class="rcb-import-slot"></div>
            <div class="rcb-modal-controls">
                <div class="rcb-tabs">
                    <button type="button" class="rcb-btn rcb-tab-blocked"></button>
                    <button type="button" class="rcb-btn rcb-tab-allowed"></button>
                </div>
                <select class="rcb-select rcb-type-filter">
                    <option value="all">All</option>
                    <option value="Group">Groups Only</option>
                    <option value="User">Users Only</option>
                    <option value="Keyword">Keywords Only</option>
                </select>
                <div class="rcb-field rcb-search-field">
                    <input type="search" class="rcb-input rcb-search-input" placeholder="Filter by name, ID, or keyword...">
                    <button type="button" class="rcb-whole-words" role="switch" aria-label="Whole words">${ICONS.wholeWords}</button>
                </div>
            </div>
            <div class="rcb-add-bar">
                <select class="rcb-select rcb-add-type">
                    <option value="Group">Group</option>
                    <option value="User">User</option>
                    <option value="Keyword">Keyword</option>
                </select>
                <div class="rcb-field rcb-add-field">
                    <input type="text" class="rcb-input rcb-add-input" placeholder="Paste Group/Profile URL or numeric ID...">
                    <button type="button" class="rcb-whole-words rcb-whole-words-add" role="switch" aria-label="Whole words">${ICONS.wholeWords}</button>
                </div>
                <button type="button" class="rcb-btn rcb-btn-primary rcb-add-submit">+ Add</button>
            </div>
            <div class="rcb-prune-bar">
                <div class="rcb-prune-toggle" role="switch" aria-checked="false" title="Automatically unblock creators that haven't appeared on the catalog in the set number of days">
                    <span class="rcb-switch rcb-prune-switch"></span>
                    <span>Auto-remove unseen blocked creators</span>
                </div>
                <div class="rcb-prune-days-wrap">
                    <span>after</span>
                    <input type="number" class="rcb-input rcb-prune-days" min="1" max="365" step="1">
                    <span>days</span>
                </div>
            </div>
            <div class="rcb-fetch-slot"></div>
            <div class="rcb-list-scroll"></div>
        `;

        const importSlot = modal.querySelector('.rcb-import-slot');
        const fetchSlot = modal.querySelector('.rcb-fetch-slot');
        const recacheBtn = modal.querySelector('.rcb-mgr-recache');
        const tabBlockedBtn = modal.querySelector('.rcb-tab-blocked');
        const tabAllowedBtn = modal.querySelector('.rcb-tab-allowed');
        const typeFilterSelect = modal.querySelector('.rcb-type-filter');
        const searchInput = modal.querySelector('.rcb-search-input');
        const wholeWordsBtns = modal.querySelectorAll('.rcb-whole-words');
        const addTypeSelect = modal.querySelector('.rcb-add-type');
        const addInput = modal.querySelector('.rcb-add-input');
        const addSubmitBtn = modal.querySelector('.rcb-add-submit');
        const listScroll = modal.querySelector('.rcb-list-scroll');
        const pruneBar = modal.querySelector('.rcb-prune-bar');
        const pruneToggle = modal.querySelector('.rcb-prune-toggle');
        const pruneSwitch = modal.querySelector('.rcb-prune-switch');
        const pruneDaysWrap = modal.querySelector('.rcb-prune-days-wrap');
        const pruneDaysInput = modal.querySelector('.rcb-prune-days');

        const syncPruneControls = () => {
            pruneBar.style.display = activeTab === 'blocked' ? '' : 'none';
            pruneToggle.setAttribute('aria-checked', String(settings.autoPruneEnabled));
            pruneSwitch.classList.toggle('rcb-on', settings.autoPruneEnabled);
            pruneDaysWrap.classList.toggle('rcb-disabled', !settings.autoPruneEnabled);
            pruneDaysInput.disabled = !settings.autoPruneEnabled;
            if (document.activeElement !== pruneDaysInput) {
                pruneDaysInput.value = String(settings.autoPruneDays);
            }
        };

        pruneToggle.addEventListener('click', () => {
            const next = !settings.autoPruneEnabled;
            saveSettings({ autoPruneEnabled: next });
            if (next) {
                const removed = pruneStaleBlockedCreators(false);
                showToast(
                    removed > 0
                        ? `Auto-remove enabled — removed ${removed} unseen creator(s)`
                        : `Auto-remove enabled (${settings.autoPruneDays} days)`,
                    'info',
                );
            } else {
                showToast('Auto-remove unseen creators disabled', 'info');
            }
        });

        const commitPruneDays = () => {
            const nextDays = clampPruneDays(pruneDaysInput.value);
            pruneDaysInput.value = String(nextDays);
            if (nextDays === settings.autoPruneDays) return;
            saveSettings({ autoPruneDays: nextDays });
            const removed = pruneStaleBlockedCreators(false);
            showToast(
                removed > 0
                    ? `Updated to ${nextDays}d — removed ${removed} unseen creator(s)`
                    : `Auto-remove threshold set to ${nextDays} day(s)`,
                'info',
            );
        };
        pruneDaysInput.addEventListener('change', commitPruneDays);
        pruneDaysInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                commitPruneDays();
                pruneDaysInput.blur();
            }
        });

        const syncAddControls = () => {
            const isBlockedTab = activeTab === 'blocked';
            const addingKeyword = addTypeSelect.value === 'Keyword';
            wholeWordsBtns.forEach((btn) => {
                const forAdding = btn.classList.contains('rcb-whole-words-add');
                const verb = !forAdding ? 'finds' : (isBlockedTab ? 'blocks' : 'allows');
                btn.hidden = forAdding && !addingKeyword;
                btn.setAttribute('aria-checked', String(settings.wholeWords));
                btn.title = `Whole words: ${settings.wholeWords ? 'On' : 'Off'}\nOn: "cat" ${verb} Cat Ears, but not Cats or Location.\nOff: it ${verb} all three.\nApplies to the filter and to keywords you add next. Keywords you already have don't change.`;
            });
            addInput.placeholder = addingKeyword
                ? (isBlockedTab
                    ? `Enter ${settings.wholeWords ? 'whole word' : 'keyword'} or phrase to block in item titles...`
                    : `Enter ${settings.wholeWords ? 'whole word' : 'keyword'} or phrase to allow in item titles...`)
                : (addTypeSelect.value === 'User'
                    ? 'Username, profile link, or ID...'
                    : 'Group link or ID...');
            addSubmitBtn.textContent = isBlockedTab ? '+ Block' : '+ Allow';
            addSubmitBtn.classList.remove('rcb-btn-primary');
            addSubmitBtn.classList.toggle('rcb-btn-block', isBlockedTab);
            addSubmitBtn.classList.toggle('rcb-btn-allow', !isBlockedTab);
        };

        // --- Row Status Helper & Virtualized Row Builder ---
        const getRowStatusInfo = (c, name) => {
            const key = creatorKey(c.type, c.id);
            if (fetchState.activeBatchKeys.has(key)) {
                if (fetchState.status === 'waiting' && !fetchState.isRateLimit) {
                    return { code: 'retrying', html: '<span class="rcb-row-status rcb-status-waiting">Retrying...</span>' };
                }
                if (fetchState.status === 'waiting') {
                    return { code: 'rate_limit', html: '<span class="rcb-row-status rcb-status-waiting">Rate limited — waiting...</span>' };
                }
                return {
                    code: name ? 'recaching' : 'fetching',
                    html: `<span class="rcb-row-status rcb-status-fetching">${name ? 'Recaching...' : 'Fetching name...'}</span>`,
                };
            }
            if (!name) {
                if (fetchState.queuedKeys.has(key)) {
                    if (fetchState.status === 'paused' || fetchState.status === 'error') {
                        return { code: 'paused', html: '<span class="rcb-row-status">Not fetched yet</span>' };
                    }
                    return { code: 'waiting', html: '<span class="rcb-row-status rcb-status-waiting">Waiting to fetch</span>' };
                }
                if (isCreatorMarkedMissing(c.type, c.id)) {
                    return { code: 'missing', html: '<span class="rcb-row-status">Unavailable / deleted</span>' };
                }
            } else if (
                fetchState.isRecache &&
                fetchState.queuedKeys.has(key) &&
                fetchState.status !== 'paused' &&
                fetchState.status !== 'error'
            ) {
                return { code: 'queued_recache', html: '<span class="rcb-row-status rcb-status-waiting">Queued to recache</span>' };
            }
            return { code: 'none', html: '' };
        };

        const buildRowEntry = (item) => {
            if (item._kind === 'keyword') {
                const kw = item.keyword;
                const isBlockedTab = activeTab === 'blocked';
                const isPartial = isPartialKeyword(kw);
                const row = document.createElement('div');
                row.className = 'rcb-creator-row';
                row.innerHTML = `
                    <span class="rcb-type-pill rcb-type-keyword">Keyword</span>
                    <div class="rcb-creator-info">
                        <span class="rcb-creator-name">${escapeHtml(kw)}</span>
                        <div class="rcb-creator-meta">
                            <span class="rcb-creator-id">${
                                `${isBlockedTab ? 'Hides' : 'Allows'} catalog titles containing this ${
                                    isPartial ? 'text, even inside other words' : 'whole word or phrase'
                                } (${isBlockedTab ? 'Allowed rules override' : 'overrides blocked rules'})`
                            }</span>
                        </div>
                    </div>
                    <button type="button" class="rcb-btn rcb-kw-mode-btn" title="${
                        isPartial ? 'Switch to matching the whole word only' : 'Switch to matching anywhere, even inside other words'
                    }">${isPartial ? 'Anywhere' : 'Whole word'}</button>
                    <button type="button" class="rcb-btn rcb-btn-undo rcb-remove-btn">${isBlockedTab ? 'Unblock' : 'Unallow'}</button>
                `;
                row.querySelector('.rcb-kw-mode-btn').addEventListener('click', () => {
                    setKeywordMode(kw, isPartial);
                    showToast(`"${kw}" now matches ${isPartial ? 'whole words only' : 'anywhere in a title'}`, 'info');
                });
                row.querySelector('.rcb-remove-btn').addEventListener('click', () => {
                    if (isBlockedTab) {
                        removeBlockedKeyword(kw);
                        showToast(`Unblocked keyword "${kw}"`, 'undo');
                    } else {
                        removeAllowedKeyword(kw);
                        showToast(`Removed keyword "${kw}" from Allowed`, 'undo');
                    }
                });
                return {
                    el: row,
                    sig: `kw_${activeTab}_${kw.toLowerCase()}`,
                    y: -1,
                };
            }

            const c = item;
            const name = getCachedCreatorName(c.type, c.id);
            const displayName = name || `${c.type} #${c.id}`;
            const profileUrl = c.type === 'Group'
                ? `https://www.roblox.com/communities/${c.id}`
                : `https://www.roblox.com/users/${c.id}/profile`;
            const storeUrl = name
                ? `https://www.roblox.com/catalog?taxonomy=wNYJso48d1XnhMyFWT3oX3&CreatorName=${encodeURIComponent(name)}&CreatorType=${c.type}&salesTypeFilter=1&SortType=3`
                : '';
            const status = getRowStatusInfo(c, name);

            const row = document.createElement('div');
            row.className = 'rcb-creator-row';
            row.innerHTML = `
                <span class="rcb-type-pill ${c.type === 'User' ? 'rcb-type-user' : ''}">${c.type}</span>
                <div class="rcb-creator-info">
                    <a class="rcb-creator-name" href="${profileUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(displayName)}</a>
                    <div class="rcb-creator-meta">
                        <span class="rcb-creator-id">ID: ${c.id}</span>
                        ${activeTab === 'blocked' ? `<span class="rcb-creator-seen">${escapeHtml(formatLastSeen(c.type, c.id))}</span>` : ''}
                        <span class="rcb-row-status-slot">${status.html}</span>
                    </div>
                </div>
                <span class="rcb-store-link-slot" style="display:inline-flex;">${
                    storeUrl
                        ? `<a class="rcb-icon-btn" href="${storeUrl}" target="_blank" rel="noopener noreferrer" title="Open Store (Auto-pauses blocker)">${ICONS.store}</a>`
                        : ''
                }</span>
                <a class="rcb-icon-btn" href="${profileUrl}" target="_blank" rel="noopener noreferrer" title="Open ${c.type} Page">${ICONS.extLink}</a>
                <button type="button" class="rcb-btn rcb-btn-undo rcb-remove-btn">${activeTab === 'blocked' ? 'Unblock' : 'Unallow'}</button>
            `;

            row.querySelector('.rcb-remove-btn').addEventListener('click', () => {
                const latestName = getCachedCreatorName(c.type, c.id) || `${c.type} #${c.id}`;
                if (activeTab === 'blocked') {
                    setCreatorBlocked(c.type, c.id, false);
                    showToast(`Unblocked "${latestName}"`, 'undo');
                } else {
                    setCreatorAllowed(c.type, c.id, false);
                    showToast(`Removed "${latestName}" from Allowed`, 'undo');
                }
            });

            return {
                el: row,
                sig: `${c.type}_${c.id}_${activeTab}_${name}_${status.code}`,
                y: -1,
            };
        };

        const syncRowEntry = (entry, item) => {
            if (item._kind === 'keyword') return;
            const c = item;
            const name = getCachedCreatorName(c.type, c.id);
            const status = getRowStatusInfo(c, name);
            const nextSig = `${c.type}_${c.id}_${activeTab}_${name}_${status.code}`;
            if (entry.sig === nextSig) return;
            entry.sig = nextSig;

            const displayName = name || `${c.type} #${c.id}`;
            const nameEl = entry.el.querySelector('.rcb-creator-name');
            if (nameEl) nameEl.textContent = displayName;

            const statusSlot = entry.el.querySelector('.rcb-row-status-slot');
            if (statusSlot) statusSlot.innerHTML = status.html;

            const storeSlot = entry.el.querySelector('.rcb-store-link-slot');
            if (storeSlot) {
                const storeUrl = name
                    ? `https://www.roblox.com/catalog?taxonomy=wNYJso48d1XnhMyFWT3oX3&CreatorName=${encodeURIComponent(name)}&CreatorType=${c.type}&salesTypeFilter=1&SortType=3`
                    : '';
                storeSlot.innerHTML = storeUrl
                    ? `<a class="rcb-icon-btn" href="${storeUrl}" target="_blank" rel="noopener noreferrer" title="Open Store (Auto-pauses blocker)">${ICONS.store}</a>`
                    : '';
            }
        };

        const syncMountedRowsOnly = () => {
            for (const [idx, entry] of mountedRows) {
                const item = currentFiltered[idx];
                if (item && item._kind !== 'keyword') syncRowEntry(entry, item);
            }
        };

        const renderVisibleRows = (forceSync = false) => {
            const total = currentFiltered.length;
            if (total === 0) {
                mountedRows.clear();
                lastRangeKey = 'empty';
                const isBlockedTab = activeTab === 'blocked';
                const totalInTab = isBlockedTab
                    ? stateData.blocked.length + stateData.keywords.length
                    : stateData.allowed.length + stateData.allowedKeywords.length;
                const kwCountInTab = isBlockedTab ? stateData.keywords.length : stateData.allowedKeywords.length;

                let emptyMsg;
                if (totalInTab === 0) {
                    emptyMsg = `No ${activeTab} creators or keywords yet. Import a JSON backup, add one above, or use the 3-dots menu on any User or Group page.`;
                } else if (typeFilter === 'Keyword' && kwCountInTab === 0) {
                    emptyMsg = `No ${activeTab} keywords yet. Choose Keyword in the add bar above to add one.`;
                } else {
                    emptyMsg = 'No rules match your filter.';
                }
                listScroll.innerHTML = `<div class="rcb-empty">${emptyMsg}</div>`;
                return;
            }

            const viewH = Math.max(200, listScroll.clientHeight);
            const scrollTop = listScroll.scrollTop;
            const startIdx = Math.max(0, Math.floor(scrollTop / ROW_STRIDE) - ROW_OVERSCAN);
            const endIdx = Math.min(total, Math.ceil((scrollTop + viewH) / ROW_STRIDE) + ROW_OVERSCAN);

            const rangeKey = `${startIdx}_${endIdx}_${total}`;
            if (!forceSync && rangeKey === lastRangeKey) return;
            lastRangeKey = rangeKey;

            let spacer = listScroll.querySelector(':scope > .rcb-vspacer');
            if (!spacer) {
                mountedRows.clear();
                listScroll.innerHTML = '';
                spacer = document.createElement('div');
                spacer.className = 'rcb-vspacer';
                listScroll.appendChild(spacer);
            }
            spacer.style.height = `${Math.max(0, total * ROW_STRIDE - ROW_GAP)}px`;

            for (const [idx, entry] of mountedRows) {
                if (idx < startIdx || idx >= endIdx) {
                    entry.el.remove();
                    mountedRows.delete(idx);
                }
            }

            const newFrag = document.createDocumentFragment();
            for (let idx = startIdx; idx < endIdx; idx++) {
                const item = currentFiltered[idx];
                const y = idx * ROW_STRIDE;
                let entry = mountedRows.get(idx);
                if (!entry) {
                    entry = buildRowEntry(item);
                    entry.y = y;
                    entry.el.style.top = `${y}px`;
                    mountedRows.set(idx, entry);
                    newFrag.appendChild(entry.el);
                } else {
                    if (entry.y !== y) {
                        entry.y = y;
                        entry.el.style.top = `${y}px`;
                    }
                    if (forceSync) syncRowEntry(entry, item);
                }
            }
            if (newFrag.childNodes.length > 0) {
                spacer.appendChild(newFrag);
            }
        };

        const refreshListData = (resetScroll = false) => {
            const isBlockedTab = activeTab === 'blocked';
            const creatorSource = isBlockedTab ? stateData.blocked : stateData.allowed;
            const keywordSource = isBlockedTab ? stateData.keywords : stateData.allowedKeywords;
            const keywordEntries = keywordSource.map((kw) => ({ _kind: 'keyword', keyword: kw }));

            tabBlockedBtn.textContent = `Blocked (${stateData.blocked.length + stateData.keywords.length})`;
            tabAllowedBtn.textContent = `Allowed (${stateData.allowed.length + stateData.allowedKeywords.length})`;
            tabBlockedBtn.classList.toggle('rcb-btn-block', isBlockedTab);
            tabAllowedBtn.classList.toggle('rcb-btn-allow', !isBlockedTab);

            recacheBtn.disabled = creatorSource.length === 0;
            syncAddControls();
            syncPruneControls();

            const q = searchQuery.trim().toLowerCase();
            const filteredKeywords = (typeFilter === 'all' || typeFilter === 'Keyword')
                ? (!q ? keywordEntries : keywordEntries.filter((k) => textMatches(k.keyword.toLowerCase(), q, settings.wholeWords)))
                : [];
            const filteredCreators = (typeFilter !== 'Keyword')
                ? ((typeFilter === 'all' && !q)
                    ? creatorSource
                    : creatorSource.filter((c) => {
                        if (typeFilter !== 'all' && c.type !== typeFilter) return false;
                        if (!q) return true;
                        const cachedName = getCachedCreatorName(c.type, c.id).toLowerCase();
                        return textMatches(String(c.id), q, settings.wholeWords) || textMatches(cachedName, q, settings.wholeWords);
                    }))
                : [];

            currentFiltered = [...filteredKeywords, ...filteredCreators];

            for (const entry of mountedRows.values()) entry.el.remove();
            mountedRows.clear();
            lastRangeKey = '';

            if (resetScroll) {
                listScroll.scrollTop = 0;
            }
            renderVisibleRows(true);
        };

        const updateRowsAfterBatch = () => {
            if (searchQuery.trim()) {
                refreshListData(false);
            } else {
                syncMountedRowsOnly();
            }
        };

        // --- Sequential Fetch Queue (Full List, Runs Only While Modal Is Open) ---
        const stopFetchQueue = (nextStatus = 'idle', preserveQueue = false) => {
            if (fetchAbort) {
                fetchAbort.abort();
                fetchAbort = null;
            }
            fetchState.status = nextStatus;
            fetchState.retrySec = 0;
            fetchState.activeBatchKeys.clear();
            if (!preserveQueue) {
                fetchState.queuedKeys.clear();
                fetchState.total = 0;
                fetchState.isRecache = false;
            }
            flushNameCacheNow();
        };

        const renderFetchBar = () => {
            const remaining = fetchState.queuedKeys.size;
            if (fetchState.status === 'idle' || remaining === 0) {
                fetchSlot.innerHTML = '';
                return;
            }

            const done = Math.max(0, fetchState.total - remaining);
            const modeWord = fetchState.isRecache ? 'Recaching' : 'Fetching';

            let barClass = 'rcb-fetch-bar';
            let dotClass = 'rcb-dot rcb-dot-pulse';
            let text = '';
            let actionLabel = 'Pause';
            let actionClass = 'rcb-fetch-pause';

            const progress = `${done} / ${fetchState.total} (${remaining} left)`;

            if (fetchState.status === 'fetching') {
                text = `${modeWord} names: ${progress}`;
            } else if (fetchState.status === 'waiting') {
                barClass += ' rcb-fetch-warn';
                text = fetchState.isRateLimit
                    ? `Rate limited — retrying in ${fetchState.retrySec}s • ${progress}`
                    : `Roblox had a problem — retrying in ${fetchState.retrySec}s • ${progress}`;
            } else if (fetchState.status === 'paused') {
                barClass += ' rcb-fetch-paused';
                dotClass = 'rcb-dot';
                text = `${fetchState.isRecache ? 'Recache' : 'Name lookup'} paused • ${progress}`;
                actionLabel = 'Resume';
                actionClass = 'rcb-fetch-resume';
            } else if (fetchState.status === 'error') {
                barClass += ' rcb-fetch-error';
                dotClass = 'rcb-dot';
                const problem = fetchState.errorReason === 'ratelimit'
                    ? 'Paused after repeated rate limits'
                    : fetchState.errorReason === 'network'
                        ? "Couldn't reach Roblox"
                        : "Roblox couldn't load some names";
                text = `${problem} • ${progress}`;
                actionLabel = 'Retry';
                actionClass = 'rcb-fetch-resume';
            }

            fetchSlot.innerHTML = `
                <div class="${barClass}">
                    <span class="rcb-fetch-left">
                        <span class="${dotClass}"></span>
                        <span>${escapeHtml(text)}</span>
                    </span>
                    <button type="button" class="rcb-btn rcb-btn-sm ${actionClass}">${actionLabel}</button>
                </div>`;

            fetchSlot.querySelector('.rcb-fetch-pause')?.addEventListener('click', () => {
                userPausedFetch = true;
                stopFetchQueue('paused', true);
                renderFetchBar();
                syncMountedRowsOnly();
            });
            fetchSlot.querySelector('.rcb-fetch-resume')?.addEventListener('click', () => {
                userPausedFetch = false;
                startFetchQueue({ resume: true });
            });
        };

        const startFetchQueue = async ({ forceAll = false, resume = false } = {}) => {
            const activeList = activeTab === 'blocked' ? stateData.blocked : stateData.allowed;
            const prevIsRecache = fetchState.isRecache;
            const prevTotal = fetchState.total;
            const prevQueuedKeys = resume ? new Set(fetchState.queuedKeys) : null;

            stopFetchQueue('idle', false);
            if (!backdrop.isConnected) return;
            mergeSavedNames();

            let targets;
            if (forceAll) {
                targets = [...activeList];
                userPausedFetch = false;
            } else if (resume && prevQueuedKeys && prevQueuedKeys.size > 0) {
                targets = activeList.filter((c) => prevQueuedKeys.has(creatorKey(c.type, c.id)) || needsNameFetch(c.type, c.id));
            } else {
                targets = activeList.filter((c) => needsNameFetch(c.type, c.id));
            }

            if (targets.length === 0) {
                renderFetchBar();
                return;
            }

            const isRecache = forceAll || (resume && prevIsRecache);
            const total = (resume && prevTotal >= targets.length) ? prevTotal : targets.length;

            if (userPausedFetch && !forceAll) {
                fetchState.status = 'paused';
                fetchState.isRecache = isRecache;
                fetchState.total = total;
                fetchState.queuedKeys = new Set(targets.map((c) => creatorKey(c.type, c.id)));
                renderFetchBar();
                syncMountedRowsOnly();
                return;
            }

            const controller = new AbortController();
            fetchAbort = controller;

            const groupIds = targets.filter((c) => c.type === 'Group').map((c) => c.id);
            const userIds = targets.filter((c) => c.type === 'User').map((c) => c.id);

            const batches = [];
            for (let i = 0; i < groupIds.length; i += BATCH_SIZE) {
                batches.push({ type: 'Group', ids: groupIds.slice(i, i + BATCH_SIZE) });
            }
            for (let i = 0; i < userIds.length; i += BATCH_SIZE) {
                batches.push({ type: 'User', ids: userIds.slice(i, i + BATCH_SIZE) });
            }

            fetchState.status = 'fetching';
            fetchState.isRecache = isRecache;
            fetchState.total = total;
            fetchState.queuedKeys = new Set(targets.map((c) => creatorKey(c.type, c.id)));
            fetchState.activeBatchKeys = new Set();

            renderFetchBar();
            syncMountedRowsOnly();

            let skippedReason = '';
            try {
                for (let i = 0; i < batches.length; i++) {
                    if (controller.signal.aborted || !backdrop.isConnected) return;

                    const batch = batches[i];
                    const batchKeys = batch.ids.map((id) => creatorKey(batch.type, id));
                    fetchState.status = 'fetching';
                    fetchState.activeBatchKeys = new Set(batchKeys);
                    renderFetchBar();
                    syncMountedRowsOnly();

                    const result = await fetchBatchWithBackoff(
                        batch.type,
                        batch.ids,
                        controller.signal,
                        (secsLeft, isRateLimit) => {
                            if (controller.signal.aborted || !backdrop.isConnected) return;
                            fetchState.status = 'waiting';
                            fetchState.retrySec = secsLeft;
                            fetchState.isRateLimit = isRateLimit;
                            renderFetchBar();
                            syncMountedRowsOnly();
                        },
                    );

                    if (controller.signal.aborted || !backdrop.isConnected) return;

                    if (!result.ok && /^http_4/.test(result.reason)) {
                        // Roblox refused this batch outright, so carry on with the others
                        skippedReason = result.reason;
                        fetchState.activeBatchKeys.clear();
                        if (i < batches.length - 1) await abortableSleep(BATCH_COOLDOWN_MS, controller.signal);
                        continue;
                    }

                    if (!result.ok) {
                        fetchState.status = 'error';
                        fetchState.errorReason = result.reason;
                        fetchState.activeBatchKeys.clear();
                        flushNameCacheNow();
                        renderFetchBar();
                        syncMountedRowsOnly();
                        return;
                    }

                    for (const k of batchKeys) fetchState.queuedKeys.delete(k);
                    fetchState.activeBatchKeys.clear();
                    renderFetchBar();
                    updateRowsAfterBatch();

                    if (i < batches.length - 1) {
                        await abortableSleep(BATCH_COOLDOWN_MS, controller.signal);
                    }
                }

                if (!controller.signal.aborted && backdrop.isConnected && skippedReason) {
                    fetchState.status = 'error';
                    fetchState.errorReason = skippedReason;
                    flushNameCacheNow();
                    renderFetchBar();
                    syncMountedRowsOnly();
                } else if (!controller.signal.aborted && backdrop.isConnected) {
                    const finishedRecache = fetchState.isRecache;
                    fetchState.status = 'idle';
                    fetchState.isRecache = false;
                    fetchState.total = 0;
                    fetchState.activeBatchKeys.clear();
                    fetchState.queuedKeys.clear();
                    fetchAbort = null;
                    flushNameCacheNow();
                    renderFetchBar();
                    updateRowsAfterBatch();
                    if (finishedRecache) {
                        showToast(`Finished recaching ${activeTab} creator names`, 'success');
                    }
                    // Creators added while this run was busy still need their names
                    const latestList = activeTab === 'blocked' ? stateData.blocked : stateData.allowed;
                    if (latestList.some((c) => needsNameFetch(c.type, c.id))) startFetchQueue();
                }
            } catch (err) {
                if (err?.name !== 'AbortError' && backdrop.isConnected) {
                    fetchState.status = 'error';
                    fetchState.errorReason = 'unexpected';
                    fetchState.activeBatchKeys.clear();
                    flushNameCacheNow();
                    renderFetchBar();
                    syncMountedRowsOnly();
                }
            }
        };

        const queueNameFetch = (type, id) => {
            if (!needsNameFetch(type, id)) return;
            if (fetchState.status === 'idle') {
                startFetchQueue();
            } else if (fetchState.status === 'paused' || fetchState.status === 'error') {
                // Wait for Resume or Retry; a running fetch picks new creators up when it finishes
                const key = creatorKey(type, id);
                if (!fetchState.queuedKeys.has(key)) {
                    fetchState.queuedKeys.add(key);
                    fetchState.total++;
                }
                renderFetchBar();
                syncMountedRowsOnly();
            }
        };

        const renderImportBanner = () => {
            if (!pendingImport) {
                importSlot.innerHTML = '';
                return;
            }
            const blockedTotal = pendingImport.blocked.length + pendingImport.keywords.length;
            const allowedTotal = pendingImport.allowed.length + pendingImport.allowedKeywords.length;
            importSlot.innerHTML = `
                <div class="rcb-import-banner">
                    <span>Ready to import <b>${blockedTotal}</b> blocked and <b>${allowedTotal}</b> allowed rule(s).</span>
                    <div style="display:flex;gap:6px;">
                        <button type="button" class="rcb-btn rcb-btn-primary rcb-imp-merge">Merge</button>
                        <button type="button" class="rcb-btn rcb-btn-danger rcb-imp-replace">Replace</button>
                        <button type="button" class="rcb-btn rcb-imp-cancel">Cancel</button>
                    </div>
                </div>`;

            importSlot.querySelector('.rcb-imp-merge').addEventListener('click', () => {
                mergeImportData(pendingImport);
                showToast(`Merged ${formatImportSummary(pendingImport)}`, 'success');
                pendingImport = null;
                renderImportBanner();
                startFetchQueue();
            });
            importSlot.querySelector('.rcb-imp-replace').addEventListener('click', () => {
                saveData(pendingImport);
                showToast(`Imported ${formatImportSummary(pendingImport)}`, 'success');
                pendingImport = null;
                renderImportBanner();
                startFetchQueue();
            });
            importSlot.querySelector('.rcb-imp-cancel').addEventListener('click', () => {
                pendingImport = null;
                renderImportBanner();
            });
        };

        // Virtual scroll & resize listeners
        listScroll.addEventListener('scroll', () => {
            if (listScrollRaf) return;
            listScrollRaf = requestAnimationFrame(() => {
                listScrollRaf = null;
                renderVisibleRows(false);
            });
        }, { passive: true });

        const listResizeObserver = new ResizeObserver(() => {
            renderVisibleRows(false);
        });
        listResizeObserver.observe(listScroll);

        const onStateChanged = () => {
            const activeList = activeTab === 'blocked' ? stateData.blocked : stateData.allowed;
            const validKeys = new Set(activeList.map((c) => creatorKey(c.type, c.id)));
            for (const k of Array.from(fetchState.queuedKeys)) {
                if (!validKeys.has(k)) fetchState.queuedKeys.delete(k);
            }
            renderImportBanner();
            renderFetchBar();
            refreshListData(false);
        };

        const closeModal = () => {
            stopFetchQueue('idle', false);
            if (listScrollRaf) cancelAnimationFrame(listScrollRaf);
            listResizeObserver.disconnect();
            document.removeEventListener('keydown', onEsc, true);
            stateListeners.delete(onStateChanged);
            backdrop.remove();
            activeModal = null;
        };

        const onEsc = (e) => {
            if (e.key === 'Escape') closeModal();
        };

        modal.querySelector('.rcb-mgr-close').addEventListener('click', closeModal);
        recacheBtn.addEventListener('click', () => {
            const activeList = activeTab === 'blocked' ? stateData.blocked : stateData.allowed;
            if (activeList.length === 0) return;
            showToast(`Recaching ${activeList.length} ${activeTab} creator name(s)...`, 'info');
            startFetchQueue({ forceAll: true });
        });

        tabBlockedBtn.addEventListener('click', () => {
            if (activeTab === 'blocked') return;
            activeTab = 'blocked';
            refreshListData(true);
            startFetchQueue();
        });
        tabAllowedBtn.addEventListener('click', () => {
            if (activeTab === 'allowed') return;
            activeTab = 'allowed';
            refreshListData(true);
            startFetchQueue();
        });
        typeFilterSelect.addEventListener('change', () => {
            typeFilter = typeFilterSelect.value;
            refreshListData(true);
        });
        addTypeSelect.addEventListener('change', syncAddControls);
        wholeWordsBtns.forEach((btn) => {
            btn.addEventListener('mousedown', (e) => e.preventDefault()); // keep typing in the box
            btn.addEventListener('click', () => saveSettings({ wholeWords: !settings.wholeWords }));
        });
        searchInput.addEventListener('input', () => {
            searchQuery = searchInput.value;
            refreshListData(true);
        });

        const doManualAdd = async () => {
            if (addSubmitBtn.disabled) return;
            const raw = addInput.value.trim();
            if (!raw) return;

            if (addTypeSelect.value === 'Keyword') {
                if (activeTab === 'blocked') {
                    if (!addBlockedKeyword(raw, settings.wholeWords)) {
                        showToast(`Keyword "${raw}" is already blocked`, 'info');
                        return;
                    }
                    showToast(`Blocked keyword "${raw}"${settings.wholeWords ? ' (whole word)' : ''}`, 'block');
                } else {
                    if (!addAllowedKeyword(raw, settings.wholeWords)) {
                        showToast(`Keyword "${raw}" is already allowed`, 'info');
                        return;
                    }
                    showToast(`Allowed keyword "${raw}"${settings.wholeWords ? ' (whole word)' : ''}`, 'allow');
                }
                addInput.value = '';
                return;
            }

            const linkMatch = raw.match(/(?:^|\/)(groups|communities|users)\/(\d+)/i);
            const plainId = raw.match(/^#?(\d+)$/);
            const username = raw.match(/^@?([A-Za-z0-9_]{3,20})$/);
            const wantsUser = addTypeSelect.value === 'User' || raw.startsWith('@');
            const targetTab = activeTab;
            let type = addTypeSelect.value;
            let id = 0;

            if (linkMatch) {
                type = linkMatch[1].toLowerCase() === 'users' ? 'User' : 'Group';
                id = Number(linkMatch[2]);
            } else if (plainId) {
                id = Number(plainId[1]);
            } else if (wantsUser && username) {
                type = 'User';
                addSubmitBtn.disabled = true;
                const found = await lookupUserByName(username[1]);
                addSubmitBtn.disabled = false;
                if (found.error) {
                    showToast(found.error, 'error');
                    return;
                }
                id = found.id;
            }

            if (!id) {
                showToast(
                    type === 'Group'
                        ? 'Groups need a group link or ID'
                        : 'Enter a username, profile link, or ID',
                    'error',
                );
                return;
            }

            const label = getCachedCreatorName(type, id) || `${type} #${id}`;
            if (targetTab === 'blocked') {
                setCreatorBlocked(type, id, true);
                showToast(`Blocked ${label}`, 'block');
            } else {
                setCreatorAllowed(type, id, true);
                showToast(`Allowed ${label}`, 'allow');
            }
            addInput.value = '';
            if (backdrop.isConnected && targetTab === activeTab) queueNameFetch(type, id);
        };
        addSubmitBtn.addEventListener('click', doManualAdd);
        addInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') doManualAdd();
        });

        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) closeModal();
        });
        document.addEventListener('keydown', onEsc, true);
        stateListeners.add(onStateChanged);

        backdrop.cleanup = closeModal;
        document.body.appendChild(backdrop);
        activeModal = backdrop;

        renderImportBanner();
        refreshListData(true);
        startFetchQueue();
    }

    function openHeaderDropdown(anchorEl) {
        if (activePopover) {
            closePopover();
            return;
        }

        const pop = document.createElement('div');
        pop.className = 'rcb-popover';
        let confirmingClear = false;

        const renderPop = () => {
            const paused = hasActiveCreatorFilter();
            const blockedTotal = stateData.blocked.length + stateData.keywords.length;
            const allowedTotal = stateData.allowed.length + stateData.allowedKeywords.length;
            const totalRules = blockedTotal + allowedTotal;

            pop.innerHTML = `
                <div class="rcb-toggle-row rcb-toggle-enabled" role="switch" aria-checked="${settings.enabled}">
                    <div class="rcb-toggle-label">
                        <span class="rcb-toggle-title">Hide Blocked Items</span>
                        <span class="rcb-toggle-sub">${
                            !settings.enabled
                                ? 'Disabled — showing all tiles'
                                : paused
                                    ? 'Auto-paused for creator filter'
                                    : hiddenCountOnPage > 0
                                        ? `Hiding ${hiddenCountOnPage} tile(s) on this page`
                                        : 'Active on Catalog (All Creators)'
                        }</span>
                    </div>
                    <span class="rcb-switch ${settings.enabled ? 'rcb-on' : ''}"></span>
                </div>
                ${paused && settings.enabled ? `
                    <div class="rcb-pause-notice">
                        Paused while viewing a specific creator's store. Reset to <b>All Creators</b> to resume hiding blocked tiles.
                    </div>
                ` : ''}
                <div class="rcb-menu-divider"></div>
                <button type="button" class="rcb-menu-item rcb-act-manage">
                    ${ICONS.list}<span>Manage Blocked / Allowed</span>
                    <span class="rcb-menu-badge">${blockedTotal} / ${allowedTotal}</span>
                </button>
                <button type="button" class="rcb-menu-item rcb-act-import">
                    ${ICONS.upload}<span>Import RoSeal / JSON Backup</span>
                </button>
                <button type="button" class="rcb-menu-item rcb-act-export">
                    ${ICONS.download}<span>Export JSON Backup</span>
                </button>
                <div class="rcb-menu-divider"></div>
                ${confirmingClear ? `
                    <div class="rcb-confirm-box">
                        <div>Clear all <b>${blockedTotal}</b> blocked and <b>${allowedTotal}</b> allowed rule(s)?</div>
                        <div class="rcb-confirm-actions">
                            <button type="button" class="rcb-btn rcb-clr-cancel" style="flex:1;">Cancel</button>
                            <button type="button" class="rcb-btn rcb-btn-danger rcb-clr-confirm" style="flex:1;">Clear All</button>
                        </div>
                    </div>
                ` : `
                    <button type="button" class="rcb-menu-item rcb-menu-danger rcb-act-clear" ${totalRules === 0 ? 'disabled' : ''}>
                        ${ICONS.trash}<span>Clear All Rules...</span>
                    </button>
                `}
            `;

            pop.querySelector('.rcb-toggle-enabled').addEventListener('click', () => {
                const next = !settings.enabled;
                saveSettings({ enabled: next });
                showToast(next ? 'Catalog blocking enabled' : 'Catalog blocking disabled', 'info');
                renderPop();
            });

            pop.querySelector('.rcb-act-manage').addEventListener('click', () => {
                closePopover();
                openManagerModal();
            });

            pop.querySelector('.rcb-act-import').addEventListener('click', () => {
                closePopover();
                triggerImportFilePicker((extracted) => {
                    if (!hasAnySavedRules()) {
                        saveData(extracted);
                        showToast(`Imported ${formatImportSummary(extracted)}`, 'success');
                    } else {
                        openManagerModal(extracted);
                    }
                });
            });

            pop.querySelector('.rcb-act-export').addEventListener('click', () => {
                closePopover();
                exportBackupJson();
            });

            if (confirmingClear) {
                pop.querySelector('.rcb-clr-cancel').addEventListener('click', () => {
                    confirmingClear = false;
                    renderPop();
                });
                pop.querySelector('.rcb-clr-confirm').addEventListener('click', () => {
                    saveData({ blocked: [], allowed: [], keywords: [], allowedKeywords: [], partialKeywords: [] });
                    closePopover();
                    showToast('Cleared all blocked & allowed rules', 'success');
                });
            } else {
                pop.querySelector('.rcb-act-clear')?.addEventListener('click', () => {
                    confirmingClear = true;
                    renderPop();
                    positionPopover(pop, anchorEl);
                });
            }
        };

        renderPop();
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

    // =========================================================================
    // 8. CATALOG-ONLY FILTER ENGINE & BUY-ROBUX SLOT BUTTONS (DESKTOP + MOBILE)
    // =========================================================================
    function isCatalogBrowsePage() {
        return /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(?:catalog|marketplace)\/?$/i.test(window.location.pathname);
    }

    function hasActiveCreatorFilter() {
        const params = new URLSearchParams(window.location.search);
        for (const [k, v] of params.entries()) {
            const lower = k.toLowerCase();
            if ((lower === 'creatorname' || lower === 'creatortargetid') && v.trim() !== '') {
                return true;
            }
        }
        return false;
    }

    let cachedLoggedInUserId = null;
    function getLoggedInUserId() {
        if (cachedLoggedInUserId !== null) return cachedLoggedInUserId;
        const metaId = document.querySelector('meta[name="user-data"]')?.dataset?.userid;
        const numMeta = Number(metaId);
        if (Number.isFinite(numMeta) && numMeta > 0) {
            cachedLoggedInUserId = numMeta;
            return cachedLoggedInUserId;
        }
        const winId = Number(window.Roblox?.CurrentUser?.userId);
        if (Number.isFinite(winId) && winId > 0) {
            cachedLoggedInUserId = winId;
            return cachedLoggedInUserId;
        }
        return null;
    }

    function isOtherUserInventoryPage() {
        const match = window.location.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?users\/(\d+)\/inventory(?:\/|$)/i);
        if (!match) return false;
        const pageUserId = Number(match[1]);
        const myUserId = getLoggedInUserId();
        return myUserId === null || pageUserId !== myUserId;
    }

    function isFavoritesPage() {
        return /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?users\/\d+\/favorites(?:\/|$)/i.test(window.location.pathname);
    }

    function isBadgeListPage() {
        return isOtherUserInventoryPage() || isFavoritesPage();
    }

    function isItemDetailsPage() {
        if (IS_IN_IFRAME) return false;
        return /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(?:catalog|bundles)\/\d+/i.test(window.location.pathname);
    }

    function parseCreatorFromLink(link) {
        if (!link) return null;
        const href = link.getAttribute('href') || '';
        const name = link.textContent?.trim() || '';

        const groupMatch = href.match(/\/(?:groups|communities|ugc-group-store)\/(\d+)/i);
        if (groupMatch) {
            return { type: 'Group', id: Number(groupMatch[1]), name };
        }
        const userMatch = href.match(/\/(?:users|ugc-creator-store)\/(\d+)/i);
        if (userMatch) {
            return { type: 'User', id: Number(userMatch[1]), name: name.replace(/^@/, '') };
        }
        if (name.toLowerCase() === 'roblox') {
            return { type: 'User', id: 1, name: 'Roblox' };
        }
        return null;
    }

    function parseTileCreator(cardEl) {
        const link = cardEl.querySelector(SELECTORS.anyCreatorLink);
        return parseCreatorFromLink(link);
    }

    // Roblox leaves the creator line off catalog tiles for its own items only
    function isRobloxMadeTile(cardEl) {
        return Boolean(cardEl.querySelector('.item-card-price'))
            && !cardEl.matches('[data-rcu-uncapped="1"], .ruc-card-wrap')
            && !cardEl.querySelector(SELECTORS.anyCreatorLink);
    }

    function parseTileTitle(cardEl) {
        const nameEl = cardEl.querySelector(SELECTORS.itemCardName);
        const text = nameEl?.getAttribute('title') || nameEl?.textContent || '';
        if (text.trim()) return text.trim();
        const link = cardEl.querySelector('a.item-card-link[title]');
        return (link?.getAttribute('title') || '').trim();
    }

    function setTileBlockedBadge(cardEl, show, labelText = 'Blocked creator') {
        if (!cardEl || !cardEl.isConnected) return;
        const existing = cardEl.querySelector('.rcb-blocked-badge');
        if (!show) {
            if (existing) existing.remove();
            return;
        }
        const host = cardEl.querySelector(SELECTORS.itemCardThumb) || cardEl;
        if (getComputedStyle(host).position === 'static') {
            host.classList.add('rcb-badge-host');
        }
        if (existing) {
            if (existing.parentElement !== host) host.appendChild(existing);
            if (existing.getAttribute('title') !== labelText) {
                existing.setAttribute('title', labelText);
                existing.setAttribute('aria-label', labelText);
            }
            return;
        }
        const badge = document.createElement('span');
        badge.className = 'rcb-blocked-badge';
        badge.setAttribute('title', labelText);
        badge.setAttribute('aria-label', labelText);
        badge.innerHTML = ICONS.shield;
        host.appendChild(badge);
    }

    function setTileAllowedBadge(cardEl, show, labelText = 'Allowed creator') {
        if (!cardEl || !cardEl.isConnected) return;
        const existing = cardEl.querySelector('.rcb-allowed-badge');
        if (!show) {
            if (existing) existing.remove();
            return;
        }
        const host = cardEl.querySelector(SELECTORS.itemCardThumb) || cardEl;
        if (getComputedStyle(host).position === 'static') {
            host.classList.add('rcb-badge-host');
        }
        if (existing) {
            if (existing.parentElement !== host) host.appendChild(existing);
            if (existing.getAttribute('title') !== labelText) {
                existing.setAttribute('title', labelText);
                existing.setAttribute('aria-label', labelText);
            }
            return;
        }
        const badge = document.createElement('span');
        badge.className = 'rcb-allowed-badge';
        badge.setAttribute('title', labelText);
        badge.setAttribute('aria-label', labelText);
        badge.innerHTML = ICONS.shieldCheck;
        host.appendChild(badge);
    }

    function getHideTarget(cardEl) {
        const parent = cardEl.parentElement;
        if (parent && parent.tagName === 'LI') return parent;
        return cardEl;
    }

    function isMobileHeaderActive() {
        const searchBar = document.getElementById('search-bar');
        if (searchBar) return getComputedStyle(searchBar).display === 'none';
        const mobileSearch = document.querySelector('.mobile-search-container');
        if (mobileSearch) return getComputedStyle(mobileSearch).display !== 'none';
        return window.innerWidth <= 991;
    }

    function syncHeaderLayoutMode() {
        if (!isCatalogBrowsePage()) {
            document.body.classList.remove('rcx-mobile-header');
            return;
        }
        document.body.classList.toggle('rcx-mobile-header', isMobileHeaderActive());
    }

    function getOrCreateCatalogSlot(container, mode) {
        const cls = mode === 'mobile' ? 'rcx-slot-mobile' : 'rcx-slot-desktop';
        let slot = container.querySelector(`:scope > .rcx-catalog-slot.${cls}`);
        if (!slot) {
            slot = document.createElement('div');
            slot.className = `rcx-catalog-slot ${cls}`;
            const buyRobuxBtn = container.querySelector(SELECTORS.buyRobuxBtn);
            if (buyRobuxBtn) {
                buyRobuxBtn.insertAdjacentElement('afterend', slot);
            } else if (mode === 'desktop') {
                container.prepend(slot);
            } else {
                container.appendChild(slot);
            }
        }
        return slot;
    }

    function makeDropdownButton(extraClass) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `rcb-catalog-dropdown-btn ${extraClass}`;
        btn.title = 'Blocked & Allowed Catalog Creators and Keywords';
        btn.innerHTML =
            `${ICONS.shield}` +
            `<span>Blocked<span class="rcb-btn-label-extra"> Creators</span></span>` +
            `<span class="rcb-pill-status"></span>` +
            `<span class="rcb-btn-caret">${ICONS.chevronDown}</span>`;

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            openHeaderDropdown(btn);
        });
        return btn;
    }

    function updateCatalogHeaderButton() {
        const paused = hasActiveCreatorFilter();
        const active = settings.enabled && !paused;

        document.querySelectorAll('.rcb-catalog-dropdown-btn').forEach((btn) => {
            btn.classList.toggle('rcb-btn-hiding', active && hiddenCountOnPage > 0);
            btn.classList.toggle('rcb-btn-paused', settings.enabled && paused);
            btn.classList.toggle('rcb-btn-off', !settings.enabled);

            const statusSpan = btn.querySelector('.rcb-pill-status');
            if (!statusSpan) return;

            statusSpan.classList.toggle('rcb-pill-paused', settings.enabled && paused);
            if (!settings.enabled) {
                statusSpan.textContent = '(Off)';
            } else if (paused) {
                statusSpan.textContent = '(Paused)';
            } else if (hiddenCountOnPage > 0) {
                statusSpan.textContent = `(${hiddenCountOnPage})`;
            } else {
                statusSpan.textContent = '';
            }
        });
    }

    let desktopBtnRef = null;
    let mobileBtnRef = null;
    const hiddenTargets = new Set();
    const pendingCards = new Set();

    function areHeaderButtonsMounted() {
        return Boolean(desktopBtnRef?.isConnected && mobileBtnRef?.isConnected);
    }

    function ensureCatalogHeaderButton(forceLayoutSync = false) {
        const onCatalog = isCatalogBrowsePage();
        document.body.classList.toggle('rcx-on-catalog', onCatalog);

        if (!onCatalog) {
            desktopBtnRef = null;
            mobileBtnRef = null;
            document.body.classList.remove('rcx-mobile-header');
            document.querySelectorAll('.rcb-catalog-dropdown-btn').forEach((el) => el.remove());
            document.querySelectorAll('.rcx-catalog-slot').forEach((s) => {
                if (s.children.length === 0) s.remove();
            });
            return;
        }

        let injected = false;

        const desktopContainer = document.querySelector(SELECTORS.buyBtnsContainer);
        if (desktopContainer) {
            const slot = getOrCreateCatalogSlot(desktopContainer, 'desktop');
            let btn = slot.querySelector('.rcb-desktop-btn');
            if (!btn) {
                btn = makeDropdownButton('rcb-desktop-btn');
                slot.appendChild(btn);
                injected = true;
            }
            desktopBtnRef = btn;
        } else {
            desktopBtnRef = null;
        }

        const mobileContainer = document.querySelector(SELECTORS.headingContainer);
        if (mobileContainer) {
            const slot = getOrCreateCatalogSlot(mobileContainer, 'mobile');
            let btn = slot.querySelector('.rcb-mobile-btn');
            if (!btn) {
                btn = makeDropdownButton('rcb-mobile-btn');
                slot.appendChild(btn);
                injected = true;
            }
            mobileBtnRef = btn;
        } else {
            mobileBtnRef = null;
        }

        if (forceLayoutSync || injected) {
            syncHeaderLayoutMode();
            updateCatalogHeaderButton();
        }
    }

    function isTargetInHiddenGrid(target, cache = null) {
        const listParent = target?.parentElement;
        if (!listParent || listParent.nodeType !== 1) return false;
        if (cache && cache.has(listParent)) return cache.get(listParent);

        let cur = listParent;
        let hidden = false;
        while (cur && cur.nodeType === 1 && cur !== document.documentElement) {
            if (cur.getClientRects().length > 0) {
                hidden = false;
                break;
            }
            if (getComputedStyle(cur).display === 'none') {
                hidden = true;
                break;
            }
            cur = cur.parentElement;
        }
        if (cache) cache.set(listParent, hidden);
        return hidden;
    }

    function syncHiddenCount(forceButtonUpdate = false) {
        const visCache = new Map();
        let nextCount = 0;
        for (const target of hiddenTargets) {
            if (!target.isConnected) {
                hiddenTargets.delete(target);
            } else if (!isTargetInHiddenGrid(target, visCache)) {
                nextCount++;
            }
        }
        if (forceButtonUpdate || nextCount !== hiddenCountOnPage) {
            hiddenCountOnPage = nextCount;
            updateCatalogHeaderButton();
        }
    }

    function processCatalogCard(card, active, creatorFiltered) {
        if (!card || !card.isConnected) return;
        const target = getHideTarget(card);
        let info = parseTileCreator(card);
        const title = parseTileTitle(card);
        if (
            !info && title &&
            (isCreatorExplicitlyBlocked('User', 1) || isCreatorExplicitlyAllowed('User', 1)) &&
            isRobloxMadeTile(card)
        ) {
            info = { type: 'User', id: 1, name: 'Roblox' };
        }

        if (!info && !title) {
            target.classList.remove('rcb-hidden-tile');
            hiddenTargets.delete(target);
            setTileBlockedBadge(card, false);
            setTileAllowedBadge(card, false);
            delete card.dataset.rcbParsed;
            return;
        }

        if (info && title) {
            card.dataset.rcbParsed = '1';
        } else {
            delete card.dataset.rcbParsed;
        }

        if (info) {
            if (info.name) rememberCreatorName(info.type, info.id, info.name);
            if (isCreatorExplicitlyBlocked(info.type, info.id)) {
                markCreatorSeen(info.type, info.id);
            }
        }

        const isCreatorAllowed = info ? isCreatorExplicitlyAllowed(info.type, info.id) : false;
        const matchedAllowedKeyword = title ? findMatchedAllowedKeyword(title) : null;
        const isAllowed = isCreatorAllowed || Boolean(matchedAllowedKeyword);

        const isCreatorBlocked = (!isAllowed && info) ? isCreatorExplicitlyBlocked(info.type, info.id) : false;
        const matchedBlockedKeyword = (!isAllowed && title) ? findMatchedBlockedKeyword(title) : null;
        const isBlocked = isCreatorBlocked || Boolean(matchedBlockedKeyword);

        // Allowed indicator (bottom-right): creator badge hides on single-creator store filter
        const showCreatorAllowed = isCreatorAllowed && !creatorFiltered;
        const showKeywordAllowed = Boolean(matchedAllowedKeyword);
        if (showCreatorAllowed || showKeywordAllowed) {
            const parts = [];
            if (showCreatorAllowed) parts.push(info?.name ? `Allowed creator: ${info.name}` : 'Allowed creator');
            if (showKeywordAllowed) parts.push(`Allowed keyword: "${matchedAllowedKeyword}"`);
            setTileAllowedBadge(card, true, parts.join(' · '));
        } else {
            setTileAllowedBadge(card, false);
        }

        if (!active) {
            target.classList.remove('rcb-hidden-tile');
            hiddenTargets.delete(target);
            // Show blocked badge on Catalog only when blocking is toggled Off
            if (!settings.enabled && isBlocked) {
                const label = isCreatorBlocked
                    ? (info?.name ? `Blocked creator: ${info.name}` : 'Blocked creator')
                    : `Blocked keyword: "${matchedBlockedKeyword}"`;
                setTileBlockedBadge(card, true, label);
            } else {
                setTileBlockedBadge(card, false);
            }
            return;
        }

        setTileBlockedBadge(card, false);
        target.classList.toggle('rcb-hidden-tile', isBlocked);
        if (isBlocked) {
            hiddenTargets.add(target);
        } else {
            hiddenTargets.delete(target);
        }
    }

    function scanCatalogTiles() {
        pendingCards.clear();
        if (!isCatalogBrowsePage()) {
            hiddenTargets.clear();
            hiddenCountOnPage = 0;
            return;
        }

        const creatorFiltered = hasActiveCreatorFilter();
        const active = settings.enabled && !creatorFiltered;
        hiddenTargets.clear();

        document.querySelectorAll(SELECTORS.catalogItemCard).forEach((card) => {
            processCatalogCard(card, active, creatorFiltered);
        });

        syncHiddenCount(true);
    }

    function processPendingCards() {
        if (!isCatalogBrowsePage()) {
            pendingCards.clear();
            return;
        }

        const creatorFiltered = hasActiveCreatorFilter();
        const active = settings.enabled && !creatorFiltered;
        for (const card of pendingCards) {
            processCatalogCard(card, active, creatorFiltered);
        }
        pendingCards.clear();
        syncHiddenCount(false);
    }

    function processBadgeCard(card) {
        if (!card || !card.isConnected) return;
        const info = parseTileCreator(card);
        if (!info) {
            setTileBlockedBadge(card, false);
            setTileAllowedBadge(card, false);
            delete card.dataset.rcbParsed;
            return;
        }
        card.dataset.rcbParsed = '1';
        if (info.name) rememberCreatorName(info.type, info.id, info.name);

        const isBlocked = shouldHideCreator(info.type, info.id);
        const isAllowed = isCreatorExplicitlyAllowed(info.type, info.id);
        const blockedLabel = info.name ? `Blocked creator: ${info.name}` : 'Blocked creator';
        const allowedLabel = info.name ? `Allowed creator: ${info.name}` : 'Allowed creator';

        setTileBlockedBadge(card, isBlocked, blockedLabel);
        setTileAllowedBadge(card, isAllowed, allowedLabel);
    }

    function scanBadgeListTiles() {
        pendingCards.clear();
        if (!isBadgeListPage()) return;
        document.querySelectorAll(SELECTORS.inventoryItemCard).forEach((card) => {
            processBadgeCard(card);
        });
    }

    function processPendingBadgeCards() {
        if (!isBadgeListPage()) {
            pendingCards.clear();
            return;
        }
        for (const card of pendingCards) {
            processBadgeCard(card);
        }
        pendingCards.clear();
    }

    function updateItemPageCreatorBadge() {
        if (!isItemDetailsPage()) return;
        const container = document.querySelector(SELECTORS.itemPageCreatorContainer);
        if (!container) return;

        const link =
            container.querySelector('a.text-name') ||
            container.querySelector('a[href*="/users/"], a[href*="/groups/"], a[href*="/communities/"]');
        const info = parseCreatorFromLink(link);
        const existing = container.querySelector('.rcb-item-page-badge');

        if (!info) {
            if (existing) existing.remove();
            return;
        }

        if (info.name) rememberCreatorName(info.type, info.id, info.name);

        const isBlocked = shouldHideCreator(info.type, info.id);
        const isAllowed = isCreatorExplicitlyAllowed(info.type, info.id);
        const desiredState = isAllowed ? 'allowed' : (isBlocked ? 'blocked' : '');

        if (!desiredState) {
            if (existing) existing.remove();
            return;
        }

        if (existing && existing.dataset.rcbState === desiredState) return;
        if (existing) existing.remove();

        const pill = document.createElement('span');
        pill.className = `rcb-item-page-badge${desiredState === 'allowed' ? ' rcb-item-page-allowed' : ''}`;
        pill.dataset.rcbState = desiredState;
        if (desiredState === 'allowed') {
            pill.title = 'Allowed creator — exempt from creator and keyword blocks';
            pill.innerHTML = `${ICONS.shieldCheck}<span>Allowed</span>`;
        } else {
            pill.title = 'Blocked creator — items hidden on Catalog';
            pill.innerHTML = `${ICONS.shield}<span>Blocked</span>`;
        }

        const searchBtn = container.querySelector('#rsbc-search-by-creator-btn');
        if (searchBtn) {
            searchBtn.insertAdjacentElement('beforebegin', pill);
        } else {
            container.appendChild(pill);
        }
    }

    stateListeners.add(() => {
        if (!IS_IN_IFRAME && isCatalogBrowsePage()) {
            ensureCatalogHeaderButton(false);
            scanCatalogTiles();
        } else if (isBadgeListPage()) {
            scanBadgeListTiles();
        } else if (isItemDetailsPage()) {
            updateItemPageCreatorBadge();
        }
    });

    // =========================================================================
    // 9. USER PROFILE & GROUP/COMMUNITY 3-DOTS MENU INTEGRATION
    // =========================================================================
    function getCreatorPageInfo() {
        const path = window.location.pathname;

        const groupMatch = path.match(/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(?:groups|communities)\/(\d+)/i);
        if (groupMatch) {
            const nameEl =
                document.querySelector('h1.group-name') ||
                document.querySelector('.group-title h1') ||
                document.querySelector('[data-testid="group-name"]') ||
                document.querySelector('h1');
            const name = nameEl?.textContent?.trim() || '';
            const id = Number(groupMatch[1]);
            if (name) rememberCreatorName('Group', id, name);
            if (isCreatorExplicitlyBlocked('Group', id)) markCreatorSeen('Group', id);
            return { type: 'Group', id, name };
        }

        const userMatch = path.match(/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?users\/(\d+)(?:\/profile)?\/?$/i);
        if (userMatch) {
            // Only the username works in store links, so never fall back to the display name
            const nameEl =
                document.querySelector('.profile-platform-container .stylistic-alts-username') ||
                document.querySelector('.profile-header-username');
            const pageName = nameEl?.textContent?.trim()?.replace(/^@/, '') || '';
            const id = Number(userMatch[1]);
            if (pageName) rememberCreatorName('User', id, pageName);
            const name = pageName || getCachedCreatorName('User', id);
            if (isCreatorExplicitlyBlocked('User', id)) markCreatorSeen('User', id);
            return { type: 'User', id, name };
        }

        return null;
    }

    function clampPaperToViewport(menuList) {
        const paper =
            menuList.closest('.MuiPopover-paper, .MuiMenu-paper, .MuiPaper-root') ||
            menuList.parentElement;
        if (!paper) return;

        const adjust = () => {
            if (!paper.isConnected) return;
            const margin = 8;
            const width = paper.offsetWidth || paper.getBoundingClientRect().width;
            if (!width) return;

            const styleLeft = parseFloat(paper.style.left);
            const currentLeft = Number.isFinite(styleLeft)
                ? styleLeft
                : paper.getBoundingClientRect().left;
            const maxLeft = Math.max(margin, window.innerWidth - width - margin);

            if (currentLeft > maxLeft) {
                paper.style.left = `${Math.floor(maxLeft)}px`;
            }
            paper.style.maxWidth = `calc(100vw - ${margin * 2}px)`;
        };

        adjust();
        requestAnimationFrame(adjust);
        setTimeout(adjust, 120);
    }

    function dismissMuiMenu(menuList) {
        const backdrop = menuList.closest('.MuiModal-root, .MuiPopover-root')?.querySelector('.MuiBackdrop-root');
        if (backdrop) {
            backdrop.click();
            return;
        }
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    }

    function dismissFoundationMenu(menuEl) {
        const dialog = menuEl.closest('[role="dialog"]');
        const target = dialog || menuEl;
        target.dispatchEvent(new KeyboardEvent('keydown', {
            key: 'Escape',
            code: 'Escape',
            keyCode: 27,
            bubbles: true,
            cancelable: true,
        }));
        requestAnimationFrame(() => {
            if (dialog?.isConnected && dialog.getAttribute('data-state') === 'open') {
                const trigger = document.getElementById('user-profile-header-contextual-menu-button');
                if (trigger?.getAttribute('aria-expanded') === 'true') trigger.click();
            }
        });
    }

    function injectIntoMuiMenu(menuList) {
        const creator = getCreatorPageInfo();
        if (!creator) return;

        const sampleItem = menuList.querySelector(SELECTORS.muiMenuItem);
        if (!sampleItem) return;

        menuList.querySelectorAll('[data-rcb-menu-item]').forEach((el) => el.remove());

        const isBlocked = isCreatorExplicitlyBlocked(creator.type, creator.id);
        const isAllowed = isCreatorExplicitlyAllowed(creator.type, creator.id);
        const labelName = creator.name || `${creator.type} #${creator.id}`;

        const makeMenuItem = (kind, text, onClick) => {
            const li = document.createElement('li');
            li.className = sampleItem.className;
            li.setAttribute('role', 'menuitem');
            li.setAttribute('tabindex', '-1');
            li.dataset.rcbMenuItem = kind;
            li.textContent = text;
            li.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                onClick();
                dismissMuiMenu(menuList);
            });
            return li;
        };

        if (!isAllowed) {
            menuList.appendChild(
                makeMenuItem(
                    isBlocked ? 'undo' : 'block',
                    isBlocked ? 'Unblock Catalog Items' : 'Block Catalog Items',
                    () => {
                        setCreatorBlocked(creator.type, creator.id, !isBlocked);
                        showToast(
                            isBlocked
                                ? `Unblocked catalog items by "${labelName}"`
                                : `Blocked catalog items by "${labelName}"`,
                            isBlocked ? 'undo' : 'block',
                        );
                    },
                ),
            );
        }

        if (!isBlocked) {
            menuList.appendChild(
                makeMenuItem(
                    isAllowed ? 'undo' : 'allow',
                    isAllowed ? 'Unallow Catalog Items' : 'Allow Catalog Items',
                    () => {
                        setCreatorAllowed(creator.type, creator.id, !isAllowed);
                        showToast(
                            isAllowed
                                ? `Removed "${labelName}" from Allowed`
                                : `Allowed catalog items by "${labelName}"`,
                            isAllowed ? 'undo' : 'allow',
                        );
                    },
                ),
            );
        }

        clampPaperToViewport(menuList);
    }

    function isProfileContextFoundationMenu(menuEl) {
        const dialog = menuEl.closest('[role="dialog"]');
        const trigger = document.getElementById('user-profile-header-contextual-menu-button');
        if (trigger && dialog?.id && trigger.getAttribute('aria-controls') === dialog.id) {
            return true;
        }
        if (dialog?.getAttribute('aria-label') === 'Contextual menu') {
            return true;
        }
        return Boolean(menuEl.querySelector('a[href*="/inventory"], a[href*="/favorites"]'));
    }

    function injectIntoFoundationMenu(menuEl) {
        const creator = getCreatorPageInfo();
        if (!creator || creator.type !== 'User') return;
        if (!isProfileContextFoundationMenu(menuEl)) return;

        const groupEl = menuEl.querySelector('[role="group"]') || menuEl;
        const sampleBtn =
            groupEl.querySelector('button.foundation-web-menu-item[data-radix-collection-item]') ||
            groupEl.querySelector(SELECTORS.foundationMenuItem);
        if (!sampleBtn) return;

        groupEl.querySelectorAll('[data-rcb-menu-item]').forEach((el) => el.remove());

        const isBlocked = isCreatorExplicitlyBlocked(creator.type, creator.id);
        const isAllowed = isCreatorExplicitlyAllowed(creator.type, creator.id);
        const labelName = creator.name || `${creator.type} #${creator.id}`;

        const makeMenuItem = (kind, text, onClick) => {
            const btn = sampleBtn.cloneNode(true);
            btn.removeAttribute('id');
            btn.removeAttribute('data-radix-collection-item');
            btn.setAttribute('tabindex', '-1');
            btn.dataset.rcbMenuItem = kind;

            const titleSpan = btn.querySelector('.foundation-web-menu-item-title');
            if (titleSpan) {
                titleSpan.textContent = text;
            } else {
                btn.textContent = text;
            }

            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                onClick();
                dismissFoundationMenu(menuEl);
            });
            return btn;
        };

        if (!isAllowed) {
            groupEl.appendChild(
                makeMenuItem(
                    isBlocked ? 'undo' : 'block',
                    isBlocked ? 'Unblock Catalog Items' : 'Block Catalog Items',
                    () => {
                        setCreatorBlocked(creator.type, creator.id, !isBlocked);
                        showToast(
                            isBlocked
                                ? `Unblocked catalog items by "${labelName}"`
                                : `Blocked catalog items by "${labelName}"`,
                            isBlocked ? 'undo' : 'block',
                        );
                    },
                ),
            );
        }

        if (!isBlocked) {
            groupEl.appendChild(
                makeMenuItem(
                    isAllowed ? 'undo' : 'allow',
                    isAllowed ? 'Unallow Catalog Items' : 'Allow Catalog Items',
                    () => {
                        setCreatorAllowed(creator.type, creator.id, !isAllowed);
                        showToast(
                            isAllowed
                                ? `Removed "${labelName}" from Allowed`
                                : `Allowed catalog items by "${labelName}"`,
                            isAllowed ? 'undo' : 'allow',
                        );
                    },
                ),
            );
        }
    }

    function injectIntoLegacyMenu(menuList) {
        const creator = getCreatorPageInfo();
        if (!creator) return;
        if (!menuList.querySelector('#report-abuse, #block-user, [ng-click*="report"], [ng-click*="block"]')) return;

        menuList.querySelectorAll('[data-rcb-menu-item]').forEach((el) => el.remove());

        const isBlocked = isCreatorExplicitlyBlocked(creator.type, creator.id);
        const isAllowed = isCreatorExplicitlyAllowed(creator.type, creator.id);
        const labelName = creator.name || `${creator.type} #${creator.id}`;

        const makeLegacyItem = (kind, text, onClick) => {
            const li = document.createElement('li');
            li.dataset.rcbMenuItem = kind;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = text;
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                onClick();
            });
            li.appendChild(btn);
            return li;
        };

        if (!isAllowed) {
            menuList.appendChild(
                makeLegacyItem(isBlocked ? 'undo' : 'block', isBlocked ? 'Unblock Catalog Items' : 'Block Catalog Items', () => {
                    setCreatorBlocked(creator.type, creator.id, !isBlocked);
                    showToast(
                        isBlocked
                            ? `Unblocked catalog items by "${labelName}"`
                            : `Blocked catalog items by "${labelName}"`,
                        isBlocked ? 'undo' : 'block',
                    );
                }),
            );
        }

        if (!isBlocked) {
            menuList.appendChild(
                makeLegacyItem(isAllowed ? 'undo' : 'allow', isAllowed ? 'Unallow Catalog Items' : 'Allow Catalog Items', () => {
                    setCreatorAllowed(creator.type, creator.id, !isAllowed);
                    showToast(
                        isAllowed
                            ? `Removed "${labelName}" from Allowed`
                            : `Allowed catalog items by "${labelName}"`,
                        isAllowed ? 'undo' : 'allow',
                    );
                }),
            );
        }
    }

    function scanContextualMenus() {
        if (!getCreatorPageInfo()) return;
        document.querySelectorAll(SELECTORS.muiMenuList).forEach((ul) => {
            if (!ul.querySelector('[data-rcb-menu-item]')) {
                injectIntoMuiMenu(ul);
            }
        });
        document.querySelectorAll(SELECTORS.foundationMenu).forEach((menu) => {
            if (!menu.querySelector('[data-rcb-menu-item]')) {
                injectIntoFoundationMenu(menu);
            }
        });
        document.querySelectorAll(SELECTORS.legacyPopoverMenu).forEach((ul) => {
            if (!ul.querySelector('[data-rcb-menu-item]')) {
                injectIntoLegacyMenu(ul);
            }
        });
    }

    // =========================================================================
    // 10. ROUTE WATCHER & MUTATION OBSERVER
    // =========================================================================
    let lastHref = window.location.href;
    let rafId = null;
    let needsFullScan = false;
    let needsHeaderEnsure = false;
    let needsLayoutSync = false;
    let needsHiddenPrune = false;
    let needsMenuScan = false;
    let needsItemBadge = false;

    const MENU_HINT_SELECTOR = `${SELECTORS.muiMenuList}, ${SELECTORS.foundationMenu}, ${SELECTORS.legacyPopoverMenu}, [role="menu"], [role="dialog"], .MuiPopover-root, .MuiModal-root, .popover`;

    function isOwnUiNode(node) {
        if (!node || node.nodeType !== 1) return false;
        return Boolean(node.closest?.(
            '.rcb-catalog-dropdown-btn, .rcb-popover, .rcb-backdrop, .rcb-toast, .rcb-blocked-badge, .rcb-allowed-badge, .rcb-item-page-badge, [data-rcb-menu-item]',
        ));
    }

    function isCreatorPagePath() {
        const path = window.location.pathname;
        return /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(?:(?:groups|communities)\/\d+|users\/\d+(?:\/profile)?\/?$)/i.test(path);
    }

    function collectCardsFromNode(node, cardSelector) {
        if (!node || node.nodeType !== 1) return false;
        if (node.matches?.(cardSelector)) {
            pendingCards.add(node);
            return true;
        }
        const enclosingCard = node.closest?.(cardSelector);
        if (enclosingCard) {
            if (
                !enclosingCard.dataset.rcbParsed ||
                node.matches?.(SELECTORS.anyCreatorLink) ||
                node.querySelector?.(SELECTORS.anyCreatorLink) ||
                node.matches?.(SELECTORS.itemCardName) ||
                node.querySelector?.(SELECTORS.itemCardName)
            ) {
                pendingCards.add(enclosingCard);
                return true;
            }
            return false;
        }
        if (node.querySelectorAll) {
            const cards = node.querySelectorAll(cardSelector);
            if (cards.length > 0) {
                for (const card of cards) pendingCards.add(card);
                return true;
            }
        }
        return false;
    }

    function nodeMayContainMenu(node) {
        if (!node || node.nodeType !== 1) return false;
        if (
            node.matches?.(MENU_HINT_SELECTOR) ||
            node.closest?.(`${SELECTORS.muiMenuList}, ${SELECTORS.foundationMenu}, ${SELECTORS.legacyPopoverMenu}`)
        ) {
            return true;
        }
        return Boolean(node.querySelector?.(MENU_HINT_SELECTOR));
    }

    function flushScheduledWork() {
        const doFull = needsFullScan;
        const doHeader = needsHeaderEnsure;
        const doLayout = needsLayoutSync;
        const doPrune = needsHiddenPrune;
        const doMenus = needsMenuScan;
        const doItemBadge = needsItemBadge;

        needsFullScan = false;
        needsHeaderEnsure = false;
        needsLayoutSync = false;
        needsHiddenPrune = false;
        needsMenuScan = false;
        needsItemBadge = false;

        if (IS_IN_IFRAME) {
            if (isBadgeListPage()) {
                if (doFull) scanBadgeListTiles();
                else if (pendingCards.size > 0) processPendingBadgeCards();
            } else {
                pendingCards.clear();
            }
            return;
        }

        if (isCatalogBrowsePage()) {
            if (doHeader || doLayout) {
                ensureCatalogHeaderButton(doLayout);
            }
            if (doFull) {
                scanCatalogTiles();
            } else if (pendingCards.size > 0) {
                processPendingCards();
            } else if (doPrune) {
                syncHiddenCount(false);
            }
        } else {
            if (doHeader || doFull) {
                ensureCatalogHeaderButton(false);
                hiddenTargets.clear();
                hiddenCountOnPage = 0;
            }
            if (isBadgeListPage()) {
                if (doFull) scanBadgeListTiles();
                else if (pendingCards.size > 0) processPendingBadgeCards();
            } else {
                pendingCards.clear();
            }
            if (isItemDetailsPage() && (doFull || doItemBadge)) {
                updateItemPageCreatorBadge();
            }
            if (doMenus || doFull) {
                scanContextualMenus();
            }
        }
    }

    function scheduleWork({ full = false, header = false, layout = false, prune = false, menus = false, itemBadge = false } = {}) {
        if (full) needsFullScan = true;
        if (header) needsHeaderEnsure = true;
        if (layout) needsLayoutSync = true;
        if (prune) needsHiddenPrune = true;
        if (menus) needsMenuScan = true;
        if (itemBadge) needsItemBadge = true;

        if (rafId) return;
        rafId = requestAnimationFrame(() => {
            rafId = null;
            flushScheduledWork();
        });
    }

    function checkHref() {
        if (window.location.href !== lastHref) {
            lastHref = window.location.href;
            closePopover();
            scheduleWork({ full: true, header: true, layout: true, menus: true });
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
    window.addEventListener('resize', () => {
        if (isCatalogBrowsePage()) {
            scheduleWork({ header: true, layout: true });
        }
    }, { passive: true });

    const observer = new MutationObserver((mutations) => {
        checkHref();
        const onCatalog = !IS_IN_IFRAME && isCatalogBrowsePage();
        const onBadgeList = isBadgeListPage();
        const onItemPage = !IS_IN_IFRAME && isItemDetailsPage();
        const onCreatorPage = !IS_IN_IFRAME && !onCatalog && isCreatorPagePath();
        if (!onCatalog && !onBadgeList && !onItemPage && !onCreatorPage) return;

        let queueCards = false;
        let queueHeader = false;
        let queuePrune = false;
        let queueMenus = false;
        let queueItemBadge = false;

        if (onCatalog) {
            const needButtons = !areHeaderButtonsMounted();
            for (const m of mutations) {
                if (isOwnUiNode(m.target)) continue;

                if (m.type === 'attributes') {
                    if (m.target.matches?.(SELECTORS.anyCreatorLink)) {
                        const card = m.target.closest(SELECTORS.catalogItemCard);
                        if (card) {
                            pendingCards.add(card);
                            queueCards = true;
                        }
                    }
                    continue;
                }

                if (m.removedNodes.length > 0 && hiddenTargets.size > 0) {
                    queuePrune = true;
                }

                if (m.addedNodes.length > 0) {
                    if (
                        needButtons &&
                        !queueHeader &&
                        m.target.matches?.(`${SELECTORS.buyBtnsContainer}, ${SELECTORS.headingContainer}`)
                    ) {
                        queueHeader = true;
                    }

                    for (const node of m.addedNodes) {
                        if (node.nodeType !== 1 || isOwnUiNode(node)) continue;
                        if (collectCardsFromNode(node, SELECTORS.catalogItemCard)) {
                            queueCards = true;
                        }
                        if (
                            needButtons &&
                            !queueHeader &&
                            !m.target.closest?.(SELECTORS.catalogItemCard) &&
                            (
                                node.matches?.('.catalog-header, .buy-btns-container, .heading-container, a.buy-robux') ||
                                (!node.matches?.(SELECTORS.catalogItemCard) &&
                                    node.tagName !== 'LI' &&
                                    Boolean(node.querySelector?.('.buy-btns-container, .heading-container')))
                            )
                        ) {
                            queueHeader = true;
                        }
                    }
                }
            }
        } else if (onBadgeList) {
            for (const m of mutations) {
                if (isOwnUiNode(m.target)) continue;
                if (m.type === 'attributes') {
                    if (m.target.matches?.(SELECTORS.anyCreatorLink)) {
                        const card = m.target.closest(SELECTORS.inventoryItemCard);
                        if (card) {
                            pendingCards.add(card);
                            queueCards = true;
                        }
                    }
                    continue;
                }
                if (m.addedNodes.length > 0) {
                    for (const node of m.addedNodes) {
                        if (node.nodeType !== 1 || isOwnUiNode(node)) continue;
                        if (collectCardsFromNode(node, SELECTORS.inventoryItemCard)) {
                            queueCards = true;
                        }
                    }
                }
            }
        } else if (onItemPage) {
            for (const m of mutations) {
                if (isOwnUiNode(m.target)) continue;
                if (
                    m.target.matches?.(SELECTORS.itemPageCreatorContainer) ||
                    m.target.closest?.(SELECTORS.itemPageCreatorContainer)
                ) {
                    queueItemBadge = true;
                    break;
                }
                for (const node of m.addedNodes) {
                    if (node.nodeType !== 1 || isOwnUiNode(node)) continue;
                    if (
                        node.matches?.(SELECTORS.itemPageCreatorContainer) ||
                        node.querySelector?.(SELECTORS.itemPageCreatorContainer)
                    ) {
                        queueItemBadge = true;
                        break;
                    }
                }
                if (queueItemBadge) break;
            }
        } else if (onCreatorPage) {
            for (const m of mutations) {
                if (m.type !== 'childList' || m.addedNodes.length === 0 || isOwnUiNode(m.target)) continue;
                for (const node of m.addedNodes) {
                    if (node.nodeType !== 1 || isOwnUiNode(node)) continue;
                    if (nodeMayContainMenu(node)) {
                        queueMenus = true;
                        break;
                    }
                }
                if (queueMenus) break;
            }
        }

        if (queueCards || queueHeader || queuePrune || queueMenus || queueItemBadge) {
            scheduleWork({
                header: queueHeader,
                prune: queuePrune,
                menus: queueMenus,
                itemBadge: queueItemBadge,
            });
        }
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['href'],
    });

    if (!IS_IN_IFRAME) {
        const bodyClassObserver = new MutationObserver(() => {
            if (isCatalogBrowsePage() && hiddenTargets.size > 0) {
                scheduleWork({ prune: true });
            }
        });
        bodyClassObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        pruneStaleBlockedCreators(true);
    }

    scheduleWork({ full: true, header: !IS_IN_IFRAME, layout: !IS_IN_IFRAME, menus: !IS_IN_IFRAME, itemBadge: !IS_IN_IFRAME });
})();
