// ==UserScript==
// @name         Roblox Rolimon's UGC Archive Viewer
// @namespace    roblox-rolimons-ugc-archive-viewer
// @version      1.0.8
// @description  RAM-only /catalog viewer for Rolimon's UGC JSON exports mounted in the catalog toolbar slot, with merged JSON export, chunked infinite scroll, per-tile manual Fetch, API-grouped fetch options, and LZ4/Zstd .rbxm transparency inspection.
// @author       LeiSatan
// @license      MIT
// @match        https://www.roblox.com/catalog*
// @match        https://www.roblox.com/*/catalog*
// @require      https://cdn.jsdelivr.net/npm/fzstd@0.1.1/umd/index.js
// @grant        GM_addStyle
// @grant        GM_xmlhttpRequest
// @connect      thumbnails.roblox.com
// @connect      catalog.roblox.com
// @connect      assetdelivery.roblox.com
// @connect      *.rbxcdn.com
// @noframes
// @downloadURL  https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-rolimons-ugc-archive-viewer.user.js
// @updateURL    https://raw.githubusercontent.com/LeiS8n/roblox-userscripts/main/roblox-rolimons-ugc-archive-viewer.user.js
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const SHELL_ID = 'ruc-archive-shell';
    const BAR_ID = 'ruc-archive-bar';
    const GRID_ID = 'ruc-archive-grid';
    const CHUNK_SIZE = 72;

    // RAM-only session state (never persisted to GM_setValue or IndexedDB)
    const state = {
        open: false,
        items: [],                 // normalized & indexed entries
        byKey: new Map(),          // key -> item
        loadedFiles: [],           // { name, count }
        thumbCache: new Map(),       // key -> { url, state }
        detailsCache: new Map(),     // key -> detailsObj
        assetCache: new Map(),       // key -> assetInspectionObj
        selectedKeys: new Set(),
        renderedCount: 0,
        search: '',
        scope: 'all',              // all | name | creator | id
        types: new Set(),
        priceMode: 'all',          // all | free | max
        maxPrice: '',
        dateStart: '',
        dateEnd: '',
        transparencyFilter: 'all', // all | transparent | opaque | inspected
        sort: 'newest',            // newest | oldest | price-asc | price-desc | creator
        fetchOpts: {
            thumbs: true,
            details: true,
            asset: true,
            showPrice: true,
            showStock: true,
            showFavorites: true,
            showDescription: false,
            showTransparency: true,
            showMaterials: true,
            showEffects: true,
            checkTextureAlpha: false,
        },
        dropdownOpen: false,
        exportParts: 1,
        busyText: '',
        busyTone: 'normal',
    };

    let csrfToken = '';
    let searchDebounceTimer = null;
    let sentinelObserver = null;
    let fileInputEl = null;
    let headerResizeObserver = null;
    let observedHeaderEl = null;

    // =========================================================================
    // 1. STYLES (Toolbar Slot + Archive Grid)
    // =========================================================================
    GM_addStyle(`
        /* Shared fallback slot layout if Owned Indicators / Creator Blocker are off */
        .buy-btns-container .rcx-catalog-slot.rcx-slot-desktop {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            margin-left: 8px;
            flex-shrink: 0;
        }
        .ruc-catalog-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            height: 36px;
            padding: 0 11px;
            border-radius: 8px;
            border: 1px solid rgba(255, 255, 255, 0.16);
            background: #232527;
            color: #f2f3f5;
            font-size: 13px;
            font-weight: 600;
            line-height: 1;
            white-space: nowrap;
            cursor: pointer;
            box-sizing: border-box;
            transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
        }
        .ruc-catalog-btn:hover {
            background: #2f3237;
            border-color: rgba(255, 255, 255, 0.28);
        }
        .ruc-catalog-btn.is-active {
            background: #335fff;
            border-color: #335fff;
            color: #ffffff;
        }
        .ruc-catalog-btn.is-active:hover {
            background: #254ee0;
            border-color: #254ee0;
        }
        .ruc-catalog-btn svg {
            width: 15px;
            height: 15px;
            flex-shrink: 0;
        }
        .ruc-catalog-btn.ruc-mobile-btn {
            height: 32px;
            padding: 0 9px;
            font-size: 12px;
            gap: 5px;
        }
        .ruc-btn-count {
            font-size: 11px;
            opacity: 0.85;
            font-variant-numeric: tabular-nums;
        }
        .ruc-btn-count:empty {
            display: none;
        }
        body.light-theme .ruc-catalog-btn:not(.is-active) {
            background: #f2f4f5;
            border-color: rgba(0, 0, 0, 0.16);
            color: #111214;
        }
        body.light-theme .ruc-catalog-btn:not(.is-active):hover {
            background: #e5e7eb;
        }

        /* Hide native results & native sort/filter bar while Archive View is open */
        body.ruc-archive-open .catalog-heading-container,
        body.ruc-archive-open #react-items-container,
        body.ruc-archive-open #rcu-root,
        body.ruc-archive-open .catalog-results-container > ul.organic-items-wrapper:not(#${GRID_ID}),
        body.ruc-archive-open .results-container > ul.organic-items-wrapper:not(#${GRID_ID}) {
            display: none !important;
        }
        body.ruc-archive-open .catalog-container,
        body.ruc-archive-open .catalog-content,
        body.ruc-archive-open .catalog-results-container,
        body.ruc-archive-open .results-container {
            overflow: visible !important;
        }

        #${SHELL_ID} {
            width: 100%;
            box-sizing: border-box;
            margin: 0 0 24px;
        }
        #${SHELL_ID}.ruc-hidden {
            display: none !important;
        }
        #ruc-bar-dock {
            position: sticky;
            top: var(--ruc-sticky-top, 104px);
            z-index: 900;
            margin: 0 0 12px;
        }
        #ruc-bar-dock::before {
            content: '';
            position: absolute;
            left: -2px;
            right: -2px;
            top: -36px;
            bottom: 50%;
            background: var(--ruc-page-bg, #121215);
            pointer-events: none;
            z-index: 0;
        }
        body.light-theme #ruc-bar-dock::before {
            background: var(--ruc-page-bg, #ffffff);
        }
        #${BAR_ID} {
            display: flex;
            flex-direction: column;
            gap: 8px;
            margin: 0;
            padding: 12px;
            border-radius: 10px;
            background: #18191c;
            border: 1px solid rgba(255, 255, 255, 0.12);
            box-shadow: 0 6px 18px rgba(0, 0, 0, 0.38);
            color: #f2f3f5;
            font-size: 12.5px;
            position: relative;
            z-index: 1;
        }
        body.light-theme #${BAR_ID} {
            background: #ffffff;
            border-color: rgba(0, 0, 0, 0.14);
            color: #111214;
        }
        .ruc-row {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
        }
        .ruc-btn, .ruc-input, .ruc-select {
            height: 30px;
            border-radius: 6px;
            border: 1px solid rgba(255, 255, 255, 0.16);
            background: #232529;
            color: #f2f3f5;
            font-size: 12px;
            padding: 0 10px;
            box-sizing: border-box;
        }
        body.light-theme .ruc-btn:not(.ruc-btn-primary),
        body.light-theme .ruc-input,
        body.light-theme .ruc-select {
            background: #f3f4f6;
            border-color: rgba(0, 0, 0, 0.16);
            color: #111214;
        }
        .ruc-btn {
            cursor: pointer;
            font-weight: 600;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            white-space: nowrap;
        }
        .ruc-btn:hover:not(:disabled) { background: #2f3238; }
        body.light-theme .ruc-btn:not(.ruc-btn-primary):hover:not(:disabled) { background: #e5e7eb; }
        .ruc-btn:disabled { opacity: 0.45; cursor: not-allowed; }
        .ruc-btn-primary { background: #335fff; border-color: #335fff; color: #fff; }
        .ruc-btn-primary:hover:not(:disabled) { background: #254ee0; }
        .ruc-btn-danger { color: #f87171; border-color: rgba(248, 113, 113, 0.45); }
        .ruc-drop {
            outline: 2px dashed #335fff !important;
            outline-offset: 2px;
        }
        .ruc-empty-drop {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 8px;
            padding: 28px 16px;
            border-radius: 10px;
            border: 2px dashed rgba(255, 255, 255, 0.16);
            background: rgba(255, 255, 255, 0.02);
            color: #9ca3af;
            text-align: center;
        }
        body.light-theme .ruc-empty-drop {
            border-color: rgba(0, 0, 0, 0.18);
            background: rgba(0, 0, 0, 0.02);
            color: #4b5563;
        }
        .ruc-dropdown {
            position: absolute;
            top: calc(100% + 4px);
            left: 12px;
            width: min(440px, calc(100% - 24px));
            max-height: 72vh;
            overflow-y: auto;
            padding: 12px;
            border-radius: 10px;
            background: #1e2024;
            border: 1px solid rgba(255, 255, 255, 0.2);
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65);
            color: #f2f3f5;
            z-index: 9999;
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .ruc-group {
            padding: 8px 10px;
            border-radius: 8px;
            background: rgba(0, 0, 0, 0.25);
            border: 1px solid rgba(255, 255, 255, 0.08);
            display: flex;
            flex-direction: column;
            gap: 5px;
        }
        .ruc-group-title {
            font-weight: 700;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        .ruc-cost {
            font-size: 11px;
            color: #9ca3af;
            font-weight: 500;
        }
        .ruc-check {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-size: 11.5px;
            cursor: pointer;
            user-select: none;
        }
        .ruc-chips {
            display: flex;
            flex-wrap: wrap;
            gap: 5px;
            max-height: 82px;
            overflow-y: auto;
        }
        .ruc-chip {
            padding: 3px 8px;
            border-radius: 999px;
            font-size: 11px;
            border: 1px solid rgba(255, 255, 255, 0.16);
            background: #232529;
            color: #d1d5db;
            cursor: pointer;
        }
        .ruc-chip.is-active {
            background: #23a55a;
            border-color: #23a55a;
            color: #fff;
            font-weight: 600;
        }
        .ruc-status {
            font-size: 11.5px;
            color: #9ca3af;
            font-variant-numeric: tabular-nums;
        }
        .ruc-status.is-ok { color: #4ade80; }
        .ruc-status.is-warn { color: #fbbf24; }
        .ruc-status.is-error { color: #f87171; }

        /* Grid & cards: NO !important on display so Creator Blocker & Hide Owned can hide tiles */
        ul#${GRID_ID} {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
            gap: 14px;
            list-style: none;
            padding: 0;
            margin: 12px 0 24px;
        }
        ul#${GRID_ID} > li.ruc-card-wrap {
            display: block;
            margin: 0;
            padding: 0;
            min-width: 0;
            content-visibility: auto;
            contain-intrinsic-size: 270px;
        }
        .ruc-card.item-card-container {
            position: relative;
            display: flex;
            flex-direction: column;
            gap: 6px;
            padding: 8px;
            border-radius: 10px;
            background: #1e2024;
            border: 1px solid rgba(255, 255, 255, 0.09);
            box-sizing: border-box;
            height: 100%;
        }
        body.light-theme .ruc-card.item-card-container {
            background: #ffffff;
            border-color: rgba(0, 0, 0, 0.12);
        }
        .ruc-thumb-wrap.item-card-thumb-container {
            position: relative;
            width: 100%;
            aspect-ratio: 1 / 1;
            border-radius: 8px;
            overflow: hidden;
            background: #121316;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .ruc-thumb-wrap img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .ruc-thumb-placeholder {
            font-size: 11px;
            color: #6b7280;
            text-align: center;
            padding: 8px;
        }
        .ruc-fetch-btn {
            position: absolute;
            top: 6px;
            right: 6px;
            height: 22px;
            padding: 0 7px;
            border-radius: 5px;
            border: 1px solid rgba(255, 255, 255, 0.25);
            background: rgba(17, 18, 21, 0.88);
            color: #fff;
            font-size: 10.5px;
            font-weight: 700;
            cursor: pointer;
            z-index: 3;
        }
        .ruc-fetch-btn:hover:not(:disabled) { background: #335fff; border-color: #335fff; }
        .ruc-select-box {
            position: absolute;
            top: 6px;
            left: 6px;
            z-index: 3;
            width: 16px;
            height: 16px;
            cursor: pointer;
            accent-color: #335fff;
        }
        .ruc-title.item-card-name {
            font-size: 12.5px;
            font-weight: 600;
            color: #f3f4f6;
            text-decoration: none;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            display: block;
        }
        body.light-theme .ruc-title.item-card-name { color: #111214; }
        .ruc-creator-line.item-card-secondary-info {
            font-size: 11px;
            color: #9ca3af;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .ruc-creator.creator-name {
            color: #cbd5e1;
            text-decoration: none;
            font-size: 11px;
        }
        body.light-theme .ruc-creator.creator-name { color: #374151; }
        .ruc-meta.item-card-price {
            font-size: 11.5px;
            color: #9ca3af;
            display: flex;
            justify-content: space-between;
            gap: 6px;
        }
        .ruc-badges {
            display: flex;
            flex-wrap: wrap;
            gap: 4px;
        }
        .ruc-pill {
            font-size: 10px;
            padding: 1px 6px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.08);
            color: #e5e7eb;
            border: 1px solid rgba(255, 255, 255, 0.14);
        }
        .ruc-pill-hit {
            background: rgba(74, 222, 128, 0.18);
            border-color: rgba(74, 222, 128, 0.5);
            color: #4ade80;
            font-weight: 700;
        }
        .ruc-pill-warn {
            background: rgba(251, 191, 36, 0.16);
            border-color: rgba(251, 191, 36, 0.45);
            color: #fbbf24;
        }
        .ruc-desc {
            font-size: 10.5px;
            color: #9ca3af;
            line-height: 1.3;
            max-height: 2.6em;
            overflow: hidden;
        }
        .ruc-sentinel {
            padding: 14px;
            text-align: center;
            color: #9ca3af;
            font-size: 12px;
        }
    `);

    // =========================================================================
    // 2. NETWORK & BINARY/XML .RBXM PARSER
    // =========================================================================
    function extractHeader(rawHeaders, name) {
        const rx = new RegExp(`^${name}:\\s*(.+)$`, 'im');
        const m = String(rawHeaders || '').match(rx);
        return m ? m[1].trim() : '';
    }

    function gmRequest({ method = 'GET', url, headers = {}, data = null, responseType = 'text', retryCsrf = true }) {
        return new Promise((resolve, reject) => {
            const reqHeaders = { ...headers };
            if (method !== 'GET' && csrfToken && !reqHeaders['X-CSRF-TOKEN']) {
                reqHeaders['X-CSRF-TOKEN'] = csrfToken;
            }
            GM_xmlhttpRequest({
                method,
                url,
                headers: reqHeaders,
                data,
                responseType,
                onload: (res) => {
                    const freshCsrf = extractHeader(res.responseHeaders, 'x-csrf-token');
                    if (res.status === 403 && retryCsrf && freshCsrf) {
                        csrfToken = freshCsrf;
                        gmRequest({
                            method,
                            url,
                            headers: { ...headers, 'X-CSRF-TOKEN': freshCsrf },
                            data,
                            responseType,
                            retryCsrf: false,
                        }).then(resolve, reject);
                        return;
                    }
                    if (res.status >= 200 && res.status < 300) resolve(res);
                    else reject(new Error(`HTTP ${res.status} for ${url}`));
                },
                onerror: () => reject(new Error(`Network error for ${url}`)),
                ontimeout: () => reject(new Error(`Timeout for ${url}`)),
            });
        });
    }

    function readU32LE(buf, off) {
        return (buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16) | (buf[off + 3] << 24)) >>> 0;
    }

    function decompressLz4Block(src, expectedLen) {
        const out = new Uint8Array(expectedLen);
        let sPos = 0;
        let dPos = 0;
        while (sPos < src.length && dPos < expectedLen) {
            const token = src[sPos++];
            let litLen = token >> 4;
            if (litLen === 15) {
                let b;
                do { b = src[sPos++]; litLen += b; } while (b === 255 && sPos < src.length);
            }
            if (litLen > 0) {
                out.set(src.subarray(sPos, sPos + litLen), dPos);
                sPos += litLen;
                dPos += litLen;
            }
            if (sPos >= src.length || dPos >= expectedLen) break;
            const offset = src[sPos] | (src[sPos + 1] << 8);
            sPos += 2;
            if (offset === 0 || offset > dPos) break;
            let matchLen = (token & 0x0f) + 4;
            if ((token & 0x0f) === 15) {
                let b;
                do { b = src[sPos++]; matchLen += b; } while (b === 255 && sPos < src.length);
            }
            for (let i = 0; i < matchLen && dPos < expectedLen; i++) {
                out[dPos] = out[dPos - offset];
                dPos++;
            }
        }
        return out;
    }

    function unpackRbxmChunk(compressedLen, uncompressedLen, dataSlice) {
        if (compressedLen === 0) return dataSlice;
        // Zstd magic: 28 B5 2F FD
        if (dataSlice[0] === 0x28 && dataSlice[1] === 0xb5 && dataSlice[2] === 0x2f && dataSlice[3] === 0xfd) {
            const zstdLib = window.fzstd || (typeof fzstd !== 'undefined' ? fzstd : null);
            if (!zstdLib?.decompress) {
                throw new Error('Zstd chunk encountered but fzstd is unavailable');
            }
            return zstdLib.decompress(dataSlice);
        }
        return decompressLz4Block(dataSlice, uncompressedLen);
    }

    function readInterleavedU32(bytes, offset, count) {
        const out = new Uint32Array(count);
        for (let i = 0; i < count; i++) {
            out[i] = (
                (bytes[offset + i] << 24) |
                (bytes[offset + count + i] << 16) |
                (bytes[offset + count * 2 + i] << 8) |
                bytes[offset + count * 3 + i]
            ) >>> 0;
        }
        return out;
    }

    function decodeRbxmFloat32(u32) {
        // Roblox rotates IEEE-754 float left by 1 bit before interleaving
        const ieee = ((u32 >>> 1) | ((u32 & 1) << 31)) >>> 0;
        const buf = new ArrayBuffer(4);
        const dv = new DataView(buf);
        dv.setUint32(0, ieee, false);
        return dv.getFloat32(0, false);
    }

    const MATERIAL_NAMES = {
        256: 'Plastic', 272: 'Wood', 288: 'Slate', 800: 'Concrete', 816: 'CorrodedMetal',
        832: 'DiamondPlate', 848: 'Foil', 864: 'Grass', 880: 'Ice', 896: 'Marble',
        912: 'Granite', 928: 'Brick', 944: 'Pebble', 960: 'Sand', 976: 'Fabric',
        1008: 'SmoothPlastic', 1040: 'Metal', 1056: 'WoodPlanks', 1072: 'Cobblestone',
        1088: 'Air', 1104: 'Water', 1120: 'Rock', 1136: 'Glacier', 1152: 'Snow',
        1168: 'Sandstone', 1184: 'Mud', 1200: 'Basalt', 1216: 'Ground', 1232: 'CrackedLava',
        1248: 'Neon', 1264: 'Glass', 1280: 'Asphalt', 1296: 'LeafyGrass', 1312: 'Salt',
        1328: 'Limestone', 1344: 'Pavement', 1360: 'ForceField',
    };

    const ALPHA_MODE_NAMES = {
        0: 'Overlay',
        1: 'Transparency',
        2: 'TintMask',
    };

    const EFFECT_CLASSES = [
        'ParticleEmitter', 'PointLight', 'SpotLight', 'SurfaceLight',
        'Highlight', 'Beam', 'Sparkles', 'Fire', 'Smoke',
    ];

    function parseXmlRbxmSummary(text) {
        const classes = new Set();
        const materials = new Set();
        const alphaModes = new Set();
        const reasons = [];
        let transparent = false;
        let maxTransparency = 0;

        for (const m of text.matchAll(/<Item\s+class="([^"]+)"/g)) classes.add(m[1]);
        for (const m of text.matchAll(/<float\s+name="Transparency">([^<]+)<\/float>/g)) {
            const v = parseFloat(m[1]);
            if (Number.isFinite(v) && v > maxTransparency) maxTransparency = v;
            if (Number.isFinite(v) && v > 0.01) {
                transparent = true;
                reasons.push(`Transparency=${v.toFixed(2)}`);
            }
        }
        for (const m of text.matchAll(/<token\s+name="AlphaMode">(\d+)<\/token>/g)) {
            const label = ALPHA_MODE_NAMES[Number(m[1])] || m[1];
            alphaModes.add(label);
            if (label === 'Transparency') {
                transparent = true;
                reasons.push('SurfaceAppearance:Transparency');
            }
        }
        for (const m of text.matchAll(/<token\s+name="Material">(\d+)<\/token>/g)) {
            const label = MATERIAL_NAMES[Number(m[1])] || m[1];
            if (label !== 'Plastic' && label !== 'SmoothPlastic') materials.add(label);
            if (label === 'Glass' || label === 'ForceField') {
                transparent = true;
                reasons.push(`Material:${label}`);
            }
        }
        const texMatch = text.match(/rbxassetid:\/\/(\d+)/) || text.match(/id=(\d+)/);

        return {
            format: 'rbxmx',
            transparent,
            maxTransparency,
            reasons: Array.from(new Set(reasons)),
            materials: Array.from(materials),
            alphaModes: Array.from(alphaModes),
            effects: EFFECT_CLASSES.filter((c) => classes.has(c)),
            classes: Array.from(classes),
            textureAssetId: texMatch ? texMatch[1] : null,
            textureAlphaChecked: false,
            textureHasAlpha: null,
        };
    }

    function parseRbxmSummary(arrayBuffer) {
        const bytes = new Uint8Array(arrayBuffer);
        const header = String.fromCharCode(...bytes.slice(0, 14));
        if (!header.startsWith('<roblox!')) {
            if (header.startsWith('<roblox')) {
                return parseXmlRbxmSummary(new TextDecoder().decode(bytes));
            }
            return { format: 'unknown', transparent: false, reasons: ['Non-model asset format'], materials: [], effects: [] };
        }

        const classes = new Set();
        const materials = new Set();
        const alphaModes = new Set();
        const reasons = [];
        let transparent = false;
        let maxTransparency = 0;
        let textureAssetId = null;

        let pos = 32; // 14-byte sig + 2-byte version + 8-byte counts + 8-byte reserved
        const classMetaById = new Map(); // classId -> { name, count }
        const decoder = new TextDecoder();

        while (pos + 16 <= bytes.length) {
            const chunkName = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
            const compLen = readU32LE(bytes, pos + 4);
            const uncompLen = readU32LE(bytes, pos + 8);
            pos += 16;

            const payloadLen = compLen === 0 ? uncompLen : compLen;
            if (pos + payloadLen > bytes.length) break;

            const slice = bytes.subarray(pos, pos + payloadLen);
            pos += payloadLen;
            if (chunkName === 'END ') break;

            let chunk;
            try {
                chunk = unpackRbxmChunk(compLen, uncompLen, slice);
            } catch (err) {
                return { format: 'zstd_error', transparent: false, reasons: [err.message], materials: [], effects: [] };
            }

            if (chunkName === 'INST' && chunk.length >= 13) {
                const classId = readU32LE(chunk, 0);
                const nameLen = readU32LE(chunk, 4);
                const nameEnd = 8 + nameLen;
                if (nameEnd + 5 <= chunk.length) {
                    const className = decoder.decode(chunk.subarray(8, nameEnd));
                    // 1 byte objectFormat, then u32 instanceCount
                    const count = readU32LE(chunk, nameEnd + 1);
                    classMetaById.set(classId, { name: className, count });
                    classes.add(className);
                }
            } else if (chunkName === 'PROP' && chunk.length >= 9) {
                const classId = readU32LE(chunk, 0);
                const propNameLen = readU32LE(chunk, 4);
                const nameEnd = 8 + propNameLen;
                if (nameEnd >= chunk.length) continue;

                const propName = decoder.decode(chunk.subarray(8, nameEnd));
                const typeId = chunk[nameEnd];
                const meta = classMetaById.get(classId);
                const className = meta?.name || '';
                const count = meta?.count || 0;
                const valOffset = nameEnd + 1;

                if (propName === 'Transparency' && typeId === 0x04 && count > 0 && valOffset + count * 4 <= chunk.length) {
                    const rawVals = readInterleavedU32(chunk, valOffset, count);
                    for (let i = 0; i < count; i++) {
                        const val = decodeRbxmFloat32(rawVals[i]);
                        if (Number.isFinite(val) && val > maxTransparency) maxTransparency = val;
                        if (Number.isFinite(val) && val > 0.01) {
                            transparent = true;
                            reasons.push(`Transparency=${val.toFixed(2)}`);
                            break;
                        }
                    }
                } else if (propName === 'Material' && (typeId === 0x12 || typeId === 0x03) && count > 0 && valOffset + count * 4 <= chunk.length) {
                    const rawVals = readInterleavedU32(chunk, valOffset, count);
                    for (let i = 0; i < count; i++) {
                        const code = typeId === 0x03 ? ((rawVals[i] >>> 1) ^ -(rawVals[i] & 1)) : rawVals[i];
                        const label = MATERIAL_NAMES[code] || String(code);
                        if (label !== 'Plastic' && label !== 'SmoothPlastic') materials.add(label);
                        if (label === 'Glass' || label === 'ForceField') {
                            transparent = true;
                            reasons.push(`Material:${label}`);
                        }
                    }
                } else if (propName === 'AlphaMode' && className === 'SurfaceAppearance' && (typeId === 0x12 || typeId === 0x03) && count > 0 && valOffset + count * 4 <= chunk.length) {
                    const rawVals = readInterleavedU32(chunk, valOffset, count);
                    for (let i = 0; i < count; i++) {
                        const code = typeId === 0x03 ? ((rawVals[i] >>> 1) ^ -(rawVals[i] & 1)) : rawVals[i];
                        const mode = ALPHA_MODE_NAMES[code] || String(code);
                        alphaModes.add(mode);
                        if (mode === 'Transparency') {
                            transparent = true;
                            reasons.push('SurfaceAppearance:Transparency');
                        }
                    }
                } else if (!textureAssetId && /^(TextureId|TextureID|ColorMap|ColorMapContent|TextureContent)$/i.test(propName)) {
                    const text = decoder.decode(chunk.subarray(valOffset));
                    const m = text.match(/rbxassetid:\/\/(\d+)/) || text.match(/id=(\d+)/);
                    if (m) textureAssetId = m[1];
                }
            }
        }

        return {
            format: 'rbxm',
            transparent,
            maxTransparency,
            reasons: Array.from(new Set(reasons)),
            materials: Array.from(materials),
            alphaModes: Array.from(alphaModes),
            effects: EFFECT_CLASSES.filter((c) => classes.has(c)),
            classes: Array.from(classes),
            textureAssetId,
            textureAlphaChecked: false,
            textureHasAlpha: null,
        };
    }

    async function checkTextureAlpha(assetId) {
        const locRes = await gmRequest({
            url: `https://assetdelivery.roblox.com/v2/assetId/${assetId}`,
            responseType: 'json',
        });
        const locData = typeof locRes.response === 'string' ? JSON.parse(locRes.response) : locRes.response;
        const cdnUrl = locData?.locations?.[0]?.location;
        if (!cdnUrl) return null;

        const imgRes = await gmRequest({ url: cdnUrl, responseType: 'blob' });
        const bitmap = await createImageBitmap(imgRes.response);
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(bitmap.width, 64);
        canvas.height = Math.min(bitmap.height, 64);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 3; i < data.length; i += 4) {
            if (data[i] > 0 && data[i] < 255) return true;
        }
        return false;
    }

    // =========================================================================
    // 3. FETCH PIPELINES (MANUAL / OPT-IN ONLY)
    // =========================================================================
    async function fetchBatchThumbnails(items) {
        const reqs = items.map((it) => ({
            requestId: it.key,
            targetId: Number(it.id),
            type: it.itemType === 'Bundle' ? 'BundleThumbnail' : 'Asset',
            size: '150x150',
            format: 'Png',
            isCircular: false,
        }));

        for (let i = 0; i < reqs.length; i += 100) {
            const slice = reqs.slice(i, i + 100);
            const res = await gmRequest({
                method: 'POST',
                url: 'https://thumbnails.roblox.com/v1/batch',
                headers: { 'Content-Type': 'application/json' },
                data: JSON.stringify(slice),
                responseType: 'json',
            });
            const payload = typeof res.response === 'string' ? JSON.parse(res.response) : res.response;
            for (const row of payload?.data || []) {
                state.thumbCache.set(row.requestId, {
                    url: row.imageUrl || '',
                    state: row.state || 'Unknown',
                });
            }
        }
    }

    const ASSET_TYPE_NAMES = {
        8: 'Hat Accessory', 18: 'Face', 19: 'Gear', 41: 'Hair Accessory', 42: 'Face Accessory',
        43: 'Neck Accessory', 44: 'Shoulder Accessory', 45: 'Front Accessory', 46: 'Back Accessory',
        47: 'Waist Accessory', 64: 'T-Shirt Accessory', 65: 'Shirt Accessory', 66: 'Sweater Accessory',
        67: 'Jacket Accessory', 68: 'Pants Accessory', 69: 'Shorts Accessory', 70: 'Left Shoe',
        71: 'Right Shoe', 72: 'Dress / Skirt Accessory', 76: 'Eyebrow Accessory', 77: 'Eyelash Accessory',
        79: 'Dynamic Head',
    };

    async function fetchBatchDetails(items) {
        for (let i = 0; i < items.length; i += 100) {
            const slice = items.slice(i, i + 100);
            const body = {
                items: slice.map((it) => ({
                    itemType: it.itemType,
                    id: Number(it.id),
                })),
            };
            const res = await gmRequest({
                method: 'POST',
                url: 'https://catalog.roblox.com/v1/catalog/items/details',
                headers: { 'Content-Type': 'application/json' },
                data: JSON.stringify(body),
                responseType: 'json',
            });
            const payload = typeof res.response === 'string' ? JSON.parse(res.response) : res.response;
            for (const row of payload?.data || []) {
                const key = `${row.itemType || 'Asset'}_${row.id}`;
                state.detailsCache.set(key, row);
                const item = state.byKey.get(key);
                if (item && (!item.rawType || item.rawType === 'Unknown') && row.assetType) {
                    const mapped = ASSET_TYPE_NAMES[row.assetType];
                    if (mapped) {
                        item.rawType = mapped;
                        item._search = `${item.name} ${item.creatorName} ${item.rawType} ${item.id}`.toLowerCase();
                    }
                }
            }
        }
    }

    async function fetchAssetInspection(item) {
        if (item.itemType !== 'Asset') {
            const bundleRes = { format: 'bundle', transparent: false, reasons: ['Bundle'], materials: [], effects: [] };
            state.assetCache.set(item.key, bundleRes);
            return bundleRes;
        }
        const locRes = await gmRequest({
            url: `https://assetdelivery.roblox.com/v2/assetId/${item.id}`,
            responseType: 'json',
        });
        const locData = typeof locRes.response === 'string' ? JSON.parse(locRes.response) : locRes.response;
        const cdnUrl = locData?.locations?.[0]?.location;
        if (!cdnUrl) throw new Error('No CDN location returned');

        const binRes = await gmRequest({ url: cdnUrl, responseType: 'arraybuffer' });
        const summary = parseRbxmSummary(binRes.response);

        if (state.fetchOpts.checkTextureAlpha && summary.textureAssetId) {
            try {
                const hasAlpha = await checkTextureAlpha(summary.textureAssetId);
                summary.textureAlphaChecked = true;
                summary.textureHasAlpha = hasAlpha;
                if (hasAlpha) {
                    summary.transparent = true;
                    summary.reasons.push('TextureAlpha<255');
                }
            } catch {
                summary.reasons.push('TextureAlpha:err');
            }
        }

        state.assetCache.set(item.key, summary);
        return summary;
    }

    async function runManualFetch(targetItems, overrideOpts = null) {
        const opts = overrideOpts || state.fetchOpts;
        if (!targetItems.length) return;

        setBusy(`Fetching ${targetItems.length} item(s)…`, 'normal');
        try {
            if (opts.thumbs) {
                await fetchBatchThumbnails(targetItems);
            }
            if (opts.details) {
                await fetchBatchDetails(targetItems);
            }
            if (opts.asset) {
                for (let i = 0; i < targetItems.length; i++) {
                    const it = targetItems[i];
                    setBusy(`Inspecting model ${i + 1}/${targetItems.length} (${it.name})…`, 'normal');
                    try {
                        await fetchAssetInspection(it);
                    } catch (err) {
                        state.assetCache.set(it.key, {
                            format: 'error',
                            transparent: false,
                            reasons: [err.message || 'Fetch error'],
                            materials: [],
                            effects: [],
                        });
                    }
                }
            }
            setBusy(`Fetched ${targetItems.length} item(s).`, 'ok');
            rerenderGridPreserveScroll();
        } catch (err) {
            setBusy(`Fetch error: ${err.message}`, 'error');
        }
    }

    // =========================================================================
    // 4. IMPORT, INDEXING & FILTERING (RAM-ONLY)
    // =========================================================================
    function ingestJsonText(fileName, text) {
        const parsed = JSON.parse(text);
        const rawItems = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.items) ? parsed.items : []);
        let added = 0;

        for (const raw of rawItems) {
            const id = String(raw.id || '').trim();
            if (!id) continue;
            const itemType = raw.itemType === 'Bundle' ? 'Bundle' : 'Asset';
            const key = raw.key || `${itemType}_${id}`;
            if (state.byKey.has(key)) continue;

            const publishedAt = raw.publishedAt || '';
            const ts = Date.parse(publishedAt) || 0;
            const name = String(raw.name || `Item ${id}`);
            const rawType = String(raw.rawType || 'Unknown');
            const creatorName = String(raw.creatorName || '');
            const creatorUrl = raw.creatorUrl || '';
            let creatorType = raw.creatorType || 'Unknown';
            let creatorId = raw.creatorId || null;
            if ((!creatorId || creatorType === 'Unknown') && creatorUrl) {
                const gm = creatorUrl.match(/rolimons\.com\/ugc-group-store\/(\d+)/i);
                const um = creatorUrl.match(/rolimons\.com\/ugc-creator-store\/(\d+)/i);
                if (gm) { creatorType = 'Group'; creatorId = gm[1]; }
                else if (um) { creatorType = 'User'; creatorId = um[1]; }
            }
            const price = typeof raw.price === 'number' ? raw.price : null;

            const entry = {
                key,
                id,
                itemType,
                name,
                rawType,
                price,
                priceRaw: raw.priceRaw || (price === 0 ? 'Free' : (price !== null ? String(price) : '')),
                creatorName,
                creatorType,
                creatorId,
                creatorUrl,
                publishedAt,
                ts,
                url: raw.url || `https://www.roblox.com/${itemType === 'Bundle' ? 'bundles' : 'catalog'}/${id}`,
                _search: `${name} ${creatorName} ${rawType} ${id}`.toLowerCase(),
            };
            state.byKey.set(key, entry);
            state.items.push(entry);
            added++;
        }

        state.loadedFiles.push({ name: fileName, count: added });
    }

    async function handleFiles(fileList) {
        const files = Array.from(fileList || []);
        if (!files.length) return;
        state.open = true;
        document.body.classList.add('ruc-archive-open');
        syncSlotButtons();
        setBusy(`Importing ${files.length} JSON file(s)…`, 'normal');
        try {
            for (const f of files) {
                const txt = await f.text();
                ingestJsonText(f.name, txt);
            }
            setBusy(`Loaded ${state.items.length.toLocaleString()} unique items across ${state.loadedFiles.length} file(s) in RAM.`, 'ok');
            renderArchiveView();
            syncSlotButtons();
        } catch (err) {
            setBusy(`Import failed: ${err.message}`, 'error');
        }
    }

    function getFilteredSortedItems() {
        const q = state.search.trim().toLowerCase();
        const maxP = state.maxPrice !== '' ? Number(state.maxPrice) : null;
        const startMs = state.dateStart ? Date.parse(`${state.dateStart}T00:00:00Z`) : null;
        const endMs = state.dateEnd ? Date.parse(`${state.dateEnd}T23:59:59Z`) : null;

        const out = state.items.filter((it) => {
            if (q) {
                if (state.scope === 'id') {
                    if (!it.id.includes(q)) return false;
                } else if (state.scope === 'name') {
                    if (!it.name.toLowerCase().includes(q)) return false;
                } else if (state.scope === 'creator') {
                    if (!it.creatorName.toLowerCase().includes(q)) return false;
                } else if (!it._search.includes(q)) {
                    return false;
                }
            }
            if (state.types.size > 0 && !state.types.has(it.rawType)) return false;
            const det = state.detailsCache.get(it.key);
            const effPrice = det?.price ?? it.price;
            if (state.priceMode === 'free' && effPrice !== 0) return false;
            if (state.priceMode === 'max' && maxP !== null && (effPrice === null || effPrice > maxP)) return false;
            if (startMs && (!it.ts || it.ts < startMs)) return false;
            if (endMs && (!it.ts || it.ts > endMs)) return false;

            const assetInfo = state.assetCache.get(it.key);
            if (state.transparencyFilter === 'transparent' && !assetInfo?.transparent) return false;
            if (state.transparencyFilter === 'opaque' && (!assetInfo || assetInfo.transparent)) return false;
            if (state.transparencyFilter === 'inspected' && !assetInfo) return false;
            return true;
        });

        out.sort((a, b) => {
            if (state.sort === 'oldest') return a.ts - b.ts;
            if (state.sort === 'creator') return a.creatorName.localeCompare(b.creatorName);
            const pa = state.detailsCache.get(a.key)?.price ?? a.price ?? Number.POSITIVE_INFINITY;
            const pb = state.detailsCache.get(b.key)?.price ?? b.price ?? Number.POSITIVE_INFINITY;
            if (state.sort === 'price-asc') return pa - pb;
            if (state.sort === 'price-desc') return pb - pa;
            return b.ts - a.ts;
        });

        return out;
    }

    // =========================================================================
    // 5. CATALOG TOOLBAR SLOT BUTTONS (DESKTOP + MOBILE)
    // =========================================================================
    function createSlotButton(isMobile) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `ruc-catalog-btn ${isMobile ? 'ruc-mobile-btn' : 'ruc-desktop-btn'}`;
        btn.setAttribute('aria-pressed', String(state.open));
        btn.title = "Open Rolimon's UGC JSON Archive Viewer (RAM-only)";
        btn.innerHTML = `
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 8v13H3V8"></path>
                <path d="M1 3h22v5H1z"></path>
                <path d="M10 12h4"></path>
            </svg>
            <span>UGC Archive</span>
            <span class="ruc-btn-count"></span>
        `;
        btn.addEventListener('click', () => {
            setArchiveOpen(!state.open);
        });
        return btn;
    }

    function syncSlotButtons() {
        const countText = state.items.length > 0 ? `(${state.items.length.toLocaleString()})` : '';
        document.querySelectorAll('.ruc-catalog-btn').forEach((btn) => {
            btn.classList.toggle('is-active', state.open);
            btn.setAttribute('aria-pressed', String(state.open));
            const countEl = btn.querySelector('.ruc-btn-count');
            if (countEl) countEl.textContent = countText;
        });
    }

    function ensureSlotButtonsMounted() {
        // 1. Desktop slot inside #search-bar .buy-btns-container
        const buyBtns = document.querySelector('#search-bar .buy-btns-container, .search-container .buy-btns-container');
        if (buyBtns) {
            let desktopSlot = buyBtns.querySelector('.rcx-catalog-slot.rcx-slot-desktop')
                || buyBtns.querySelector('.rcx-catalog-slot');
            if (!desktopSlot) {
                desktopSlot = document.createElement('div');
                desktopSlot.className = 'rcx-catalog-slot rcx-slot-desktop';
                const buyRobux = buyBtns.querySelector('.buy-robux');
                if (buyRobux) buyRobux.insertAdjacentElement('afterend', desktopSlot);
                else buyBtns.prepend(desktopSlot);
            }
            if (!desktopSlot.querySelector('.ruc-catalog-btn')) {
                desktopSlot.appendChild(createSlotButton(false));
            }
        }

        // 2. Mobile slot if present (created by Owned Indicators / Creator Blocker)
        const mobileSlot = document.querySelector('.rcx-catalog-slot.rcx-slot-mobile');
        if (mobileSlot && !mobileSlot.querySelector('.ruc-catalog-btn')) {
            mobileSlot.appendChild(createSlotButton(true));
        }

        syncSlotButtons();
        syncStickyOffset();
    }

    function detectPageBgColor(startEl) {
        let el = startEl?.parentElement || document.querySelector('.catalog-content, .content, #container-main') || document.body;
        while (el) {
            const bg = getComputedStyle(el).backgroundColor;
            if (bg && bg !== 'transparent' && !/^rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)$/i.test(bg)) {
                return bg;
            }
            el = el.parentElement;
        }
        return document.body.classList.contains('light-theme') ? '#ffffff' : '#121215';
    }

    function syncStickyOffset() {
        const header = document.querySelector('.catalog-header');
        let headerBottom = 44;
        if (header) {
            const cs = getComputedStyle(header);
            const rect = header.getBoundingClientRect();
            if (cs.position === 'sticky' || cs.position === 'fixed') {
                const stickyTop = parseFloat(cs.top) || 0;
                headerBottom = Math.max(0, Math.round(stickyTop + rect.height));
            } else {
                const nav = document.querySelector('#header, .rbx-header');
                headerBottom = nav ? Math.round(nav.getBoundingClientRect().height) : 40;
            }
            if (typeof ResizeObserver !== 'undefined' && observedHeaderEl !== header) {
                if (headerResizeObserver) headerResizeObserver.disconnect();
                headerResizeObserver = new ResizeObserver(() => syncStickyOffset());
                headerResizeObserver.observe(header);
                observedHeaderEl = header;
            }
        }

        const shell = document.getElementById(SHELL_ID);
        let topPx = headerBottom;
        if (state.open && shell && shell.isConnected && !shell.classList.contains('ruc-hidden')) {
            const naturalTop = Math.round(shell.getBoundingClientRect().top + window.scrollY);
            if (naturalTop >= headerBottom && naturalTop <= headerBottom + 32) {
                topPx = naturalTop;
            }
            document.documentElement.style.setProperty('--ruc-page-bg', detectPageBgColor(shell));
        }
        document.documentElement.style.setProperty('--ruc-sticky-top', `${topPx}px`);
    }

    function setArchiveOpen(open) {
        state.open = Boolean(open);
        document.body.classList.toggle('ruc-archive-open', state.open);
        syncSlotButtons();
        syncStickyOffset();

        const shell = document.getElementById(SHELL_ID);
        if (state.open) {
            renderArchiveView();
        } else if (shell) {
            shell.classList.add('ruc-hidden');
        }
    }

    // =========================================================================
    // 6. ARCHIVE PANEL & CHUNKED INFINITE SCROLL
    // =========================================================================
    function setBusy(text, tone = 'normal') {
        state.busyText = text;
        state.busyTone = tone;
        const el = document.querySelector(`#${BAR_ID} .ruc-status-main`);
        if (el) {
            el.textContent = text;
            el.className = `ruc-status ruc-status-main ${tone !== 'normal' ? `is-${tone}` : ''}`;
        }
    }

    function ensureFileInput() {
        if (fileInputEl) return fileInputEl;
        fileInputEl = document.createElement('input');
        fileInputEl.type = 'file';
        fileInputEl.accept = '.json,application/json';
        fileInputEl.multiple = true;
        fileInputEl.style.display = 'none';
        fileInputEl.addEventListener('change', () => {
            handleFiles(fileInputEl.files);
            fileInputEl.value = '';
        });
        document.body.appendChild(fileInputEl);
        return fileInputEl;
    }

    function ensureArchiveShell() {
        let shell = document.getElementById(SHELL_ID);
        if (shell && shell.isConnected) {
            shell.classList.remove('ruc-hidden');
            return shell;
        }
        shell = document.createElement('div');
        shell.id = SHELL_ID;

        const resultsAnchor =
            document.querySelector('#react-items-container') ||
            document.querySelector('.results-container') ||
            document.querySelector('.catalog-results-container');

        if (resultsAnchor && resultsAnchor.parentElement) {
            resultsAnchor.insertAdjacentElement('beforebegin', shell);
        } else {
            const mainHost = document.querySelector('.catalog-content, main') || document.body;
            mainHost.prepend(shell);
        }
        return shell;
    }

    function buildCardEl(it) {
        const li = document.createElement('li');
        li.className = 'ruc-card-wrap catalog-item-container';
        li.dataset.itemId = it.id;

        const card = document.createElement('div');
        card.className = 'ruc-card item-card-container';

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'ruc-select-box';
        cb.checked = state.selectedKeys.has(it.key);
        cb.addEventListener('change', () => {
            if (cb.checked) state.selectedKeys.add(it.key);
            else state.selectedKeys.delete(it.key);
            updateSelectionLabel();
        });

        const fetchBtn = document.createElement('button');
        fetchBtn.type = 'button';
        fetchBtn.className = 'ruc-fetch-btn';
        fetchBtn.textContent = 'Fetch';
        fetchBtn.title = 'Fetch selected API groups for this tile';
        fetchBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            runManualFetch([it]);
        });

        const thumbWrap = document.createElement('div');
        thumbWrap.className = 'ruc-thumb-wrap item-card-thumb-container';
        const thumb = state.thumbCache.get(it.key);
        if (thumb?.url) {
            const img = document.createElement('img');
            img.src = thumb.url;
            img.alt = it.name;
            img.loading = 'lazy';
            thumbWrap.appendChild(img);
        } else {
            const ph = document.createElement('div');
            ph.className = 'ruc-thumb-placeholder';
            ph.textContent = thumb?.state ? thumb.state : `${it.itemType} #${it.id}`;
            thumbWrap.appendChild(ph);
        }
        thumbWrap.appendChild(cb);
        thumbWrap.appendChild(fetchBtn);

        const title = document.createElement('a');
        title.className = 'ruc-title item-card-name';
        title.href = it.url;
        title.target = '_blank';
        title.rel = 'noopener';
        title.textContent = it.name;

        const creatorLine = document.createElement('div');
        creatorLine.className = 'ruc-creator-line item-card-secondary-info';
        creatorLine.textContent = 'By ';
        const creator = document.createElement('a');
        creator.className = 'ruc-creator creator-name';
        creator.href = it.creatorUrl || '#';
        creator.target = '_blank';
        creator.rel = 'noopener';
        creator.textContent = it.creatorName || 'Unknown Creator';
        creatorLine.appendChild(creator);

        const det = state.detailsCache.get(it.key);
        const priceVal = det?.price ?? it.price;
        const meta = document.createElement('div');
        meta.className = 'ruc-meta item-card-price';
        const typeSpan = document.createElement('span');
        typeSpan.textContent = formatTypeLabel(it.rawType);
        typeSpan.title = it.rawType;
        const priceSpan = document.createElement('span');
        priceSpan.textContent = priceVal === 0 ? 'Free' : (priceVal !== null ? `R$ ${priceVal}` : (it.priceRaw || '—'));
        meta.append(typeSpan, priceSpan);

        const badges = document.createElement('div');
        badges.className = 'ruc-badges';

        const assetInfo = state.assetCache.get(it.key);
        if (assetInfo && state.fetchOpts.showTransparency) {
            const pill = document.createElement('span');
            pill.className = `ruc-pill ${assetInfo.transparent ? 'ruc-pill-hit' : ''}`;
            pill.title = (assetInfo.reasons || []).join(' · ');
            pill.textContent = assetInfo.transparent
                ? (assetInfo.reasons?.[0] || 'Transparent')
                : (assetInfo.format === 'zstd_error' || assetInfo.format === 'error' ? 'Inspect Err' : 'Opaque');
            badges.appendChild(pill);
        }
        if (assetInfo && state.fetchOpts.showMaterials && assetInfo.materials?.length) {
            const pill = document.createElement('span');
            pill.className = 'ruc-pill ruc-pill-warn';
            pill.textContent = assetInfo.materials.join(', ');
            badges.appendChild(pill);
        }
        if (assetInfo && state.fetchOpts.showEffects && assetInfo.effects?.length) {
            const pill = document.createElement('span');
            pill.className = 'ruc-pill';
            pill.textContent = `FX: ${assetInfo.effects.join(', ')}`;
            badges.appendChild(pill);
        }
        if (det && state.fetchOpts.showFavorites && typeof det.favoriteCount === 'number') {
            const pill = document.createElement('span');
            pill.className = 'ruc-pill';
            pill.textContent = `★ ${det.favoriteCount.toLocaleString()}`;
            badges.appendChild(pill);
        }
        if (det && state.fetchOpts.showStock && det.unitsAvailableForConsumption != null) {
            const pill = document.createElement('span');
            pill.className = 'ruc-pill';
            pill.textContent = `Stock: ${det.unitsAvailableForConsumption}`;
            badges.appendChild(pill);
        }

        card.append(thumbWrap, title, creatorLine, meta, badges);

        if (det && state.fetchOpts.showDescription && det.description) {
            const desc = document.createElement('div');
            desc.className = 'ruc-desc';
            desc.textContent = det.description;
            card.appendChild(desc);
        }

        li.appendChild(card);
        return li;
    }

    function updateSelectionLabel() {
        const el = document.querySelector(`#${BAR_ID} .ruc-sel-count`);
        if (el) el.textContent = `${state.selectedKeys.size} selected`;
    }

    function renderChunks(filteredItems, reset = false) {
        const grid = document.getElementById(GRID_ID);
        if (!grid) return;
        if (reset) {
            grid.innerHTML = '';
            state.renderedCount = 0;
        }
        const nextSlice = filteredItems.slice(state.renderedCount, state.renderedCount + CHUNK_SIZE);
        const frag = document.createDocumentFragment();
        for (const it of nextSlice) frag.appendChild(buildCardEl(it));
        grid.appendChild(frag);
        state.renderedCount += nextSlice.length;

        const visBtn = document.querySelector(`#${BAR_ID} .ruc-fetch-vis-btn`);
        if (visBtn) {
            visBtn.textContent = `Fetch Rendered (${state.renderedCount.toLocaleString()})`;
            visBtn.disabled = state.renderedCount === 0;
        }

        const sentinel = document.getElementById('ruc-sentinel');
        if (sentinel) {
            sentinel.textContent = state.renderedCount < filteredItems.length
                ? `Showing ${state.renderedCount.toLocaleString()} / ${filteredItems.length.toLocaleString()} (scroll for more)`
                : `Showing all ${filteredItems.length.toLocaleString()} matching items`;
        }
    }

    function formatTypeLabel(raw) {
        const s = String(raw || '').trim();
        if (!s) return 'Unknown';
        const cleaned = s
            .replace(/^new\s+ugc\s+/i, '')
            .replace(/\s+accessory$/i, '')
            .trim();
        return cleaned || s;
    }

    function refreshTypeChips() {
        const chipsEl = document.querySelector(`#${BAR_ID} .ruc-chips`);
        if (!chipsEl) return;
        chipsEl.innerHTML = '';
        const typeCounts = new Map();
        for (const it of state.items) typeCounts.set(it.rawType, (typeCounts.get(it.rawType) || 0) + 1);
        Array.from(typeCounts.entries()).sort((a, b) => b[1] - a[1]).forEach(([t, c]) => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = `ruc-chip ${state.types.has(t) ? 'is-active' : ''}`;
            chip.textContent = `${formatTypeLabel(t)} (${c.toLocaleString()})`;
            chip.title = t;
            chip.addEventListener('click', () => {
                if (state.types.has(t)) state.types.delete(t);
                else state.types.add(t);
                renderArchiveView();
            });
            chipsEl.appendChild(chip);
        });
    }

    function rerenderGridPreserveScroll() {
        const y = window.scrollY;
        refreshTypeChips();
        const filtered = getFilteredSortedItems();
        renderChunks(filtered, true);
        window.scrollTo(0, y);
    }

    function buildFetchDropdown() {
        const dd = document.createElement('div');
        dd.className = 'ruc-dropdown';
        dd.innerHTML = `
            <div class="ruc-group">
                <div class="ruc-group-title">
                    <label class="ruc-check"><input type="checkbox" data-opt="thumbs"> 1. Thumbnails</label>
                    <span class="ruc-cost">1 call / 100 items</span>
                </div>
            </div>
            <div class="ruc-group">
                <div class="ruc-group-title">
                    <label class="ruc-check"><input type="checkbox" data-opt="details"> 2. Live Catalog Details</label>
                    <span class="ruc-cost">1 call / 100 items</span>
                </div>
                <label class="ruc-check"><input type="checkbox" data-opt="showPrice"> Live price &amp; sale status</label>
                <label class="ruc-check"><input type="checkbox" data-opt="showStock"> Limited / remaining stock</label>
                <label class="ruc-check"><input type="checkbox" data-opt="showFavorites"> Favorites count</label>
                <label class="ruc-check"><input type="checkbox" data-opt="showDescription"> Description text</label>
            </div>
            <div class="ruc-group">
                <div class="ruc-group-title">
                    <label class="ruc-check"><input type="checkbox" data-opt="asset"> 3. Model / .rbxm Inspection</label>
                    <span class="ruc-cost">1 lookup + 1 CDN / item</span>
                </div>
                <label class="ruc-check"><input type="checkbox" data-opt="showTransparency"> Transparency &amp; SurfaceAppearance AlphaMode</label>
                <label class="ruc-check"><input type="checkbox" data-opt="showMaterials"> Non-default materials (Glass, ForceField, Neon)</label>
                <label class="ruc-check"><input type="checkbox" data-opt="showEffects"> Embedded FX (ParticleEmitter, Highlight, Light)</label>
                <label class="ruc-check"><input type="checkbox" data-opt="checkTextureAlpha"> Extra call: decode texture PNG alpha (&lt;255)</label>
            </div>
        `;
        dd.querySelectorAll('input[data-opt]').forEach((inp) => {
            const key = inp.dataset.opt;
            inp.checked = Boolean(state.fetchOpts[key]);
            inp.addEventListener('change', () => {
                state.fetchOpts[key] = inp.checked;
                if (state.items.length > 0) rerenderGridPreserveScroll();
            });
        });
        return dd;
    }

    let isExportingMerged = false;

    async function exportMergedArchiveJSON() {
        if (!state.items.length || isExportingMerged) return;
        isExportingMerged = true;

        try {
            const sorted = [...state.items].sort((a, b) => (b.ts || 0) - (a.ts || 0));
            const partCount = Math.max(1, Math.min(50, sorted.length, Math.floor(Number(state.exportParts) || 1)));
            const toIsoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
            const exportedAt = new Date().toISOString();
            const BATCH = 1000;
            const partSizes = [];
            let totalBytes = 0;

            for (let p = 0; p < partCount; p++) {
                const start = Math.floor((p * sorted.length) / partCount);
                const end = Math.floor(((p + 1) * sorted.length) / partCount);
                const partItems = sorted.slice(start, end);
                if (!partItems.length) continue;

                setBusy(`Building merged export${partCount > 1 ? ` (part ${p + 1}/${partCount})` : ''}…`, 'normal');

                let minTs = Infinity;
                let maxTs = 0;
                for (const it of partItems) {
                    if (it.ts > 0) {
                        if (it.ts < minTs) minTs = it.ts;
                        if (it.ts > maxTs) maxTs = it.ts;
                    }
                }
                const dateSpan = (minTs !== Infinity && maxTs > 0)
                    ? `${toIsoDay(minTs)}_to_${toIsoDay(maxTs)}`
                    : '';

                const meta = {
                    version: '1.0.8',
                    exportedAt,
                    mergedFiles: state.loadedFiles.length,
                    ...(partCount > 1 ? { partNumber: p + 1, totalParts: partCount } : {}),
                    dateSpan,
                    count: partItems.length,
                };

                const header = JSON.stringify(meta);
                const chunks = [`${header.slice(0, -1)},"items":[`];
                for (let i = 0; i < partItems.length; i += BATCH) {
                    const slice = partItems.slice(i, i + BATCH);
                    const chunkStr = slice.map((it, idx) => {
                        const clean = {
                            key: it.key,
                            id: it.id,
                            itemType: it.itemType,
                            name: it.name,
                            rawType: it.rawType,
                            price: it.price,
                            priceRaw: it.priceRaw,
                            creatorName: it.creatorName,
                            creatorType: it.creatorType,
                            creatorId: it.creatorId,
                            creatorUrl: it.creatorUrl,
                            publishedAt: it.publishedAt,
                            url: it.url,
                        };
                        return `${(i === 0 && idx === 0) ? '' : ','}${JSON.stringify(clean)}`;
                    }).join('');
                    chunks.push(chunkStr);
                }
                chunks.push(']}');

                const blob = new Blob(chunks, { type: 'application/json' });
                totalBytes += blob.size;
                partSizes.push(`${(blob.size / (1024 * 1024)).toFixed(2)} MB`);

                const url = URL.createObjectURL(blob);
                const spanSlug = dateSpan ? `_${dateSpan}` : '';
                const partSlug = partCount > 1 ? `_part${p + 1}of${partCount}` : '';
                const filename = `rolimons-ugc-merged${partSlug}${spanSlug}_${partItems.length}items.json`;

                const a = document.createElement('a');
                a.href = url;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 10000);

                if (p + 1 < partCount) {
                    await new Promise((r) => setTimeout(r, 450));
                }
            }

            const totalMb = (totalBytes / (1024 * 1024)).toFixed(2);
            setBusy(
                partCount === 1
                    ? `Exported ${sorted.length.toLocaleString()} items (${totalMb} MB) into 1 merged JSON.`
                    : `Exported ${sorted.length.toLocaleString()} items into ${partCount} parts (${partSizes.join(' + ')} = ${totalMb} MB).`,
                'ok',
            );
        } finally {
            isExportingMerged = false;
        }
    }

    function unloadArchive() {
        state.items = [];
        state.byKey.clear();
        state.loadedFiles = [];
        state.thumbCache.clear();
        state.detailsCache.clear();
        state.assetCache.clear();
        state.selectedKeys.clear();
        state.types.clear();
        state.renderedCount = 0;
        state.busyText = 'RAM cleared. Import or drop JSON files below.';
        state.busyTone = 'normal';
        if (sentinelObserver) {
            sentinelObserver.disconnect();
            sentinelObserver = null;
        }
        syncSlotButtons();
        renderArchiveView();
    }

    function renderArchiveView() {
        const shell = ensureArchiveShell();
        shell.innerHTML = '';

        const bar = document.createElement('div');
        bar.id = BAR_ID;
        bar.innerHTML = `
            <div class="ruc-row">
                <button type="button" class="ruc-btn ruc-btn-primary ruc-import-btn">Import JSONs (RAM)</button>
                <button type="button" class="ruc-btn ruc-export-merged-btn" ${state.items.length ? '' : 'disabled'} title="Merge all imported caches and split evenly into the selected number of JSON file(s)">Export Merged</button>
                <label class="ruc-check" title="Number of JSON files to split the merged export into">Parts <input type="number" class="ruc-input ruc-export-parts" min="1" max="50" style="width:54px;" value="${state.exportParts}" ${state.items.length ? '' : 'disabled'}></label>
                <button type="button" class="ruc-btn ruc-fetch-menu-btn">Fetch Options ▾</button>
                <button type="button" class="ruc-btn ruc-fetch-sel-btn" ${state.items.length ? '' : 'disabled'}>Fetch Selected</button>
                <button type="button" class="ruc-btn ruc-fetch-vis-btn" ${state.items.length ? '' : 'disabled'}>Fetch Rendered (${CHUNK_SIZE})</button>
                <span class="ruc-status ruc-sel-count">${state.selectedKeys.size} selected</span>
                <button type="button" class="ruc-btn ruc-btn-danger ruc-unload-btn" style="margin-left:auto;">Unload RAM</button>
            </div>
            <div class="ruc-row">
                <input type="search" class="ruc-input ruc-search" style="flex:1;min-width:190px;" placeholder="Search name, creator, or ID..." value="${state.search.replace(/"/g, '&quot;')}">
                <select class="ruc-select ruc-scope">
                    <option value="all">All fields</option>
                    <option value="name">Name</option>
                    <option value="creator">Creator</option>
                    <option value="id">Exact ID</option>
                </select>
                <select class="ruc-select ruc-trans">
                    <option value="all">Transparency: Any</option>
                    <option value="transparent">Transparent only</option>
                    <option value="opaque">Opaque only</option>
                    <option value="inspected">Inspected only</option>
                </select>
                <select class="ruc-select ruc-sort">
                    <option value="newest">Sort: Newest</option>
                    <option value="oldest">Sort: Oldest</option>
                    <option value="price-asc">Sort: Price Low → High</option>
                    <option value="price-desc">Sort: Price High → Low</option>
                    <option value="creator">Sort: Creator A–Z</option>
                </select>
            </div>
            <div class="ruc-row">
                <select class="ruc-select ruc-price-mode">
                    <option value="all">Price: Any</option>
                    <option value="free">Free only</option>
                    <option value="max">Max R$</option>
                </select>
                <input type="number" class="ruc-input ruc-max-price" style="width:90px;" placeholder="Max R$" value="${state.maxPrice}">
                <label class="ruc-check">From <input type="date" class="ruc-input ruc-date-start" value="${state.dateStart}"></label>
                <label class="ruc-check">To <input type="date" class="ruc-input ruc-date-end" value="${state.dateEnd}"></label>
            </div>
            <div class="ruc-chips"></div>
            <div class="ruc-status ruc-status-main ${state.busyTone !== 'normal' ? `is-${state.busyTone}` : ''}">${state.busyText || (state.items.length ? `RAM Archive: ${state.items.length.toLocaleString()} items across ${state.loadedFiles.length} file(s). Drop more .json files here.` : 'No JSON files loaded yet. Click Import JSONs or drop your exported splits here.')}</div>
        `;
        const dock = document.createElement('div');
        dock.id = 'ruc-bar-dock';
        dock.appendChild(bar);
        shell.appendChild(dock);
        syncStickyOffset();

        bar.querySelector('.ruc-scope').value = state.scope;
        bar.querySelector('.ruc-trans').value = state.transparencyFilter;
        bar.querySelector('.ruc-sort').value = state.sort;
        bar.querySelector('.ruc-price-mode').value = state.priceMode;

        const wireDropTarget = (el) => {
            el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('ruc-drop'); });
            el.addEventListener('dragleave', () => el.classList.remove('ruc-drop'));
            el.addEventListener('drop', (e) => {
                e.preventDefault();
                el.classList.remove('ruc-drop');
                handleFiles(e.dataTransfer?.files);
            });
        };
        wireDropTarget(bar);

        bar.querySelector('.ruc-import-btn').addEventListener('click', () => ensureFileInput().click());
        bar.querySelector('.ruc-fetch-menu-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            state.dropdownOpen = !state.dropdownOpen;
            const existing = bar.querySelector('.ruc-dropdown');
            if (existing) existing.remove();
            if (state.dropdownOpen) bar.appendChild(buildFetchDropdown());
        });

        const getSelectedItems = () => state.items.filter((it) => state.selectedKeys.has(it.key));
        const getRenderedItems = () => {
            const filtered = getFilteredSortedItems();
            return filtered.slice(0, Math.min(filtered.length, state.renderedCount || CHUNK_SIZE));
        };

        bar.querySelector('.ruc-export-merged-btn').addEventListener('click', exportMergedArchiveJSON);
        bar.querySelector('.ruc-export-parts').addEventListener('input', (e) => {
            const n = Math.floor(Number(e.target.value));
            if (Number.isFinite(n) && n >= 1) state.exportParts = Math.min(50, n);
        });
        bar.querySelector('.ruc-fetch-sel-btn').addEventListener('click', () => runManualFetch(getSelectedItems()));
        bar.querySelector('.ruc-fetch-vis-btn').addEventListener('click', () => runManualFetch(getRenderedItems()));
        bar.querySelector('.ruc-unload-btn').addEventListener('click', unloadArchive);

        if (state.items.length === 0) {
            const emptyBox = document.createElement('div');
            emptyBox.className = 'ruc-empty-drop';
            emptyBox.innerHTML = `
                <div>Drop one or more exported Rolimon's UGC <b>.json</b> files here (stored in RAM only — clears on refresh).</div>
                <button type="button" class="ruc-btn ruc-btn-primary">Choose JSON Files</button>
            `;
            emptyBox.querySelector('button').addEventListener('click', () => ensureFileInput().click());
            wireDropTarget(emptyBox);
            shell.appendChild(emptyBox);
            return;
        }

        refreshTypeChips();

        const triggerFilter = () => {
            clearTimeout(searchDebounceTimer);
            searchDebounceTimer = setTimeout(() => {
                renderChunks(getFilteredSortedItems(), true);
            }, 140);
        };

        bar.querySelector('.ruc-search').addEventListener('input', (e) => { state.search = e.target.value; triggerFilter(); });
        bar.querySelector('.ruc-scope').addEventListener('change', (e) => { state.scope = e.target.value; renderChunks(getFilteredSortedItems(), true); });
        bar.querySelector('.ruc-trans').addEventListener('change', (e) => { state.transparencyFilter = e.target.value; renderChunks(getFilteredSortedItems(), true); });
        bar.querySelector('.ruc-sort').addEventListener('change', (e) => { state.sort = e.target.value; renderChunks(getFilteredSortedItems(), true); });
        bar.querySelector('.ruc-price-mode').addEventListener('change', (e) => { state.priceMode = e.target.value; renderChunks(getFilteredSortedItems(), true); });
        bar.querySelector('.ruc-max-price').addEventListener('input', (e) => { state.maxPrice = e.target.value; triggerFilter(); });
        bar.querySelector('.ruc-date-start').addEventListener('change', (e) => { state.dateStart = e.target.value; renderChunks(getFilteredSortedItems(), true); });
        bar.querySelector('.ruc-date-end').addEventListener('change', (e) => { state.dateEnd = e.target.value; renderChunks(getFilteredSortedItems(), true); });

        // Using ul.organic-items-wrapper lets Duplicate Creator Highlighter watch this grid automatically
        const grid = document.createElement('ul');
        grid.id = GRID_ID;
        grid.className = 'organic-items-wrapper';
        shell.appendChild(grid);

        const sentinel = document.createElement('div');
        sentinel.id = 'ruc-sentinel';
        sentinel.className = 'ruc-sentinel';
        shell.appendChild(sentinel);

        renderChunks(getFilteredSortedItems(), true);

        if (sentinelObserver) sentinelObserver.disconnect();
        sentinelObserver = new IntersectionObserver((entries) => {
            if (!entries.some((en) => en.isIntersecting)) return;
            const filtered = getFilteredSortedItems();
            if (state.renderedCount < filtered.length) {
                renderChunks(filtered, false);
            }
        }, { rootMargin: '600px' });
        sentinelObserver.observe(sentinel);
    }

    // =========================================================================
    // 7. GLOBAL LISTENERS & SLOT OBSERVER
    // =========================================================================
    document.addEventListener('click', (e) => {
        if (state.dropdownOpen && !e.target.closest?.('.ruc-dropdown, .ruc-fetch-menu-btn')) {
            state.dropdownOpen = false;
            document.querySelector(`#${BAR_ID} .ruc-dropdown`)?.remove();
        }
    });

    let mountTimer = null;
    const slotObserver = new MutationObserver(() => {
        if (mountTimer) return;
        mountTimer = setTimeout(() => {
            mountTimer = null;
            ensureSlotButtonsMounted();
        }, 120);
    });

    window.addEventListener('resize', syncStickyOffset, { passive: true });
    slotObserver.observe(document.body, { childList: true, subtree: true });
    ensureSlotButtonsMounted();
})();
