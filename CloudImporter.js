//@version=1.0
/* =========================================================================
 *  CloudImporter · 云端导入器  v1.0
 *  网易我的世界 基岩版 / 跑路科技 JS 环境
 *
 *  作用：把放在云端的建筑文件（JSON 蓝图）拉进本地，落到
 *        BuilderMaster/build/ 目录，再由 BuilderMaster 导入。
 *        不用再拿数据线或文件管理器往手机里拷文件。
 *
 *  设计说明：本脚本只做"取 + 存"，不解析建筑、不发任何 world 命令，
 *        也不涉及账号密码与服务器连接。真正放置交给 BuilderMaster。
 * ========================================================================= */
(function () {
    'use strict';

    var VERSION = '1.0';

    /* ---------------- 依赖 ---------------- */
    var _fs = null, _https = null, _menu = null, _gui = null, _mc = null;
    try { _fs = require("fs"); } catch (e) {}
    try { _https = require("https"); } catch (e) {}
    try { _menu = require("menu"); } catch (e) {}
    try { _gui = require("gui"); } catch (e) {}
    try { _mc = require("minecraft"); } catch (e) {}

    var RES = '';
    try { RES = getResource(); } catch (e) {}

    var BM_DIR = RES + '/BuilderMaster';
    var BUILD_DIR = BM_DIR + '/build';
    var CLOUD_DIR = RES + '/CloudImporter';
    var CACHE_DIR = CLOUD_DIR + '/cache';
    var CFG_FILE = CLOUD_DIR + '/config.json';

    /* 云端库地址：可以改，指向你自己的 library.json */
    var DEFAULT_LIB = 'https://wuxiaohax114514.github.io/cloud-importer/library.json';

    var CFG = {
        lib: DEFAULT_LIB,
        saveToBuild: true,      /* 存到 BuilderMaster/build，导入列表直接能看到 */
        autoImport: true,       /* 存好后尝试让 BuilderMaster 立刻导入 */
        maxMB: 8,
        lang: 'zh'
    };

    var UI = { id: 'CloudImporterUI', tag: 'CloudImporterUI', page: 'home', list: [], page2: 0, msg: '' };
    var ST = { lib: null, loading: false, dl: null };

    /* ---------------- 基础工具 ---------------- */
    function L(zh, en) { return CFG.lang === 'en' ? en : zh; }

    function msg(t) {
        try { clientMessage('§l§b[CloudImporter] §r§f' + t); } catch (e) {}
    }

    function readText(p) {
        try { return _fs.read(p) || ''; } catch (e) { return ''; }
    }
    function writeText(p, d) {
        try { _fs.write(p, d); return true; } catch (e) { return false; }
    }
    function mkdirs(p) { try { _fs.createDirectories(p); } catch (e) {} }

    function jsonOr(txt, def) {
        try { var o = JSON.parse(txt); return o || def; } catch (e) { return def; }
    }

    function loadCfg() {
        var t = readText(CFG_FILE);
        if (!t) return;
        var o = jsonOr(t, null);
        if (!o) return;
        for (var k in o) { if (Object.prototype.hasOwnProperty.call(o, k) && CFG[k] !== undefined) CFG[k] = o[k]; }
    }
    function saveCfg() { writeText(CFG_FILE, JSON.stringify(CFG)); }

    function fmtSize(n) {
        n = n | 0;
        if (n < 1024) return n + ' B';
        if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
        return (n / 1024 / 1024).toFixed(1) + ' MB';
    }

    function safeName(s) {
        s = String(s || 'cloud');
        s = s.replace(/[\\/:*?"<>|\s]+/g, '_');
        if (s.length > 40) s = s.substring(0, 40);
        return s || 'cloud';
    }

    /* ---------------- 网络：带跳转跟随的 GET ---------------- */
    function httpGet(url, cb, hop) {
        hop = hop || 0;
        var done = false;
        function finish(code, body) { if (done) return; done = true; cb(code | 0, body || ''); }
        if (!_https || typeof _https.get !== 'function') { finish(-1, ''); return; }
        try {
            _https.get(url, { 'User-Agent': 'CloudImporter/' + VERSION }, function (status, body, headers) {
                var code = status | 0;
                var txt = '';
                try {
                    if (typeof body === 'string') txt = body;
                    else if (body && body.byteLength !== undefined) {
                        var u8 = new Uint8Array(body), out = [];
                        for (var i = 0; i < u8.length; i++) out.push(u8[i]);
                        /* 只解码拉丁/UTF-8 常见字符，建筑 JSON 是纯 ASCII */
                        var s = '';
                        for (var j = 0; j < out.length; j++) s += String.fromCharCode(out[j]);
                        try { txt = decodeURIComponent(escape(s)); } catch (e2) { txt = s; }
                    }
                } catch (e) { txt = ''; }

                if (code >= 300 && code < 400 && hop < 4) {
                    var loc = '';
                    try { loc = (headers && (headers.location || headers.Location)) || ''; } catch (eH) {}
                    if (loc) { done = true; httpGet(loc, cb, hop + 1); return; }
                }
                finish(code, txt);
            });
        } catch (e) { finish(-2, ''); return; }
        setTimeout(function () { finish(-3, ''); }, 30000);
    }

    /* ---------------- 云端库 ---------------- */
    function fetchLib(manual) {
        if (ST.loading) return;
        ST.loading = true;
        UI.msg = L('§7正在读取云端库…', '§7Loading cloud library…');
        render();
        msg(L('§7读取云端库：', '§7Fetching: ') + CFG.lib);
        httpGet(CFG.lib, function (code, body) {
            ST.loading = false;
            if (code !== 200 || !body) {
                UI.msg = L('§c云端库读取失败 §7代码 ', '§cLibrary failed §7code ') + code;
                msg(UI.msg);
                render();
                return;
            }
            var o = jsonOr(body, null);
            if (!o) { UI.msg = L('§c云端库不是有效 JSON', '§cLibrary is not valid JSON'); render(); return; }
            var items = (o.items || o.builds || o) || [];
            if (!(items instanceof Array)) items = [];
            ST.lib = o;
            UI.list = [];
            for (var i = 0; i < items.length; i++) {
                var it = items[i] || {};
                if (!it.url) continue;
                UI.list.push({
                    name: String(it.name || ('build' + i)),
                    url: String(it.url),
                    size: it.size || 0,
                    author: it.author || '',
                    note: it.note || '',
                    dim: it.dim || ''
                });
            }
            UI.page2 = 0;
            UI.page = 'list';
            UI.msg = UI.list.length ? L('§a共 ', '§a') + UI.list.length + L(' 个建筑', ' builds') : L('§e云端库还是空的', '§eLibrary is empty');
            msg(UI.msg);
            render();
        });
    }

    /* ---------------- 下载 ---------------- */
    function download(url, name) {
        if (ST.dl) { msg(L('§e正在下载另一个，等它完', '§eAnother download is running')); return; }
        ST.dl = { url: url, name: name || '' };
        msg(L('§7开始下载：', '§7Downloading: ') + url);
        var t0 = Date.now();
        httpGet(url, function (code, body) {
            ST.dl = null;
            var ms = Date.now() - t0;
            if (code !== 200 || !body) { msg(L('§c下载失败 §7代码 ', '§cDownload failed §7code ') + code); render(); return; }

            var limit = (CFG.maxMB | 0) * 1024 * 1024;
            if (body.length > limit) { msg(L('§c文件太大，超过 ', '§cToo large, over ') + CFG.maxMB + ' MB'); render(); return; }

            /* 必须是 JSON 蓝图；不接受二进制 or HTML 错误页 */
            var data = jsonOr(body, null);
            if (!data) {
                var head = body.substring(0, 60).replace(/\s+/g, ' ');
                msg(L('§c这不是建筑 JSON §7开头：', '§cNot a build JSON §7head: ') + head);
                render();
                return;
            }
            if (!(data.blocks instanceof Array)) {
                msg(L('§cJSON 里没有 blocks 数组，格式不对', '§cNo blocks array in JSON'));
                render();
                return;
            }

            var base = safeName(name || data.name || 'cloud');
            var dir = CFG.saveToBuild ? BUILD_DIR : CLOUD_DIR;
            mkdirs(CFG.saveToBuild ? BM_DIR : CLOUD_DIR);
            mkdirs(dir);
            var file = base + '.json';
            var path = dir + '/' + file;
            var n = 1;
            while (readText(path)) { file = base + '_' + (n++) + '.json'; path = dir + '/' + file; }

            var ok = writeText(path, body);
            if (!ok) { msg(L('§c写文件失败：', '§cWrite failed: ') + path); render(); return; }

            var cnt = data.blocks.length;
            msg(L('§a已保存 §f', '§aSaved §f') + file + L(' §7（', ' §7(') + cnt + L(' 块，', ' blocks, ') + fmtSize(body.length) + L('，', ', ') + (ms / 1000).toFixed(1) + 's）');
            UI.msg = L('§a已保存 ', '§aSaved ') + file;
            render();

            /* 让 BuilderMaster 立刻导入（它在线才有） */
            if (CFG.saveToBuild && CFG.autoImport) {
                var hook = null;
                try { hook = global.__BuilderMasterImport; } catch (e) {}
                if (typeof hook === 'function') {
                    setTimeout(function () {
                        try { hook(file); msg(L('§7已交给 BuilderMaster 导入', '§7Handed to BuilderMaster')); }
                        catch (e) { msg(L('§e交给 BuilderMaster 失败，去导入列表手动选', '§eHook failed, pick it in the import list')); }
                    }, 200);
                } else {
                    msg(L('§7提示：去 BuilderMaster → 导入 里选它就行', '§7Tip: open BuilderMaster → Import and pick it'));
                }
            }
        });
    }

    /* ---------------- 界面 ---------------- */
    function row(text, key, size, color) {
        return { text: text, key: key, size: size || 12, color: color || '#FFFFFF' };
    }

    function pageJson() {
        var items = [];
        if (UI.page === 'home') {
            items.push(row('§l' + L('云端导入器', 'Cloud Importer') + ' §7v' + VERSION, 'noop', 16, '#7CD8FF'));
            items.push(row(L('把云端的建筑直接拉到本地 build 目录', 'Pull cloud builds into your local build folder'), 'noop', 11, '#8A8A94'));
            items.push(row(L('§f云端建筑库', '§fCloud library'), 'lib', 14, '#FFFFFF'));
            items.push(row(L('§f粘贴链接下载', '§fDownload from URL'), 'paste', 14, '#FFFFFF'));
            items.push(row(L('§7库地址：', '§7Library: ') + CFG.lib.replace(/^https?:\/\//, '').substring(0, 34), 'setlib', 11, '#8A8A94'));
            items.push(row(L('§7存到：', '§7Saves to: ') + (CFG.saveToBuild ? 'BuilderMaster/build' : 'CloudImporter'), 'tosave', 11, '#8A8A94'));
            items.push(row(L('§7自动导入：', '§7Auto import: ') + (CFG.autoImport ? L('开', 'on') : L('关', 'off')), 'autoimp', 11, '#8A8A94'));
            items.push(row(L('§7语言：', '§7Language: ') + (CFG.lang === 'zh' ? '中文' : 'English'), 'lang', 11, '#8A8A94'));
            if (UI.msg) items.push(row(UI.msg, 'noop', 11, '#B9B9C2'));
            items.push(row(L('关闭', 'Close'), 'close', 12, '#9A9A9A'));
        } else if (UI.page === 'list') {
            items.push(row('§l' + L('云端建筑库', 'Cloud library') + ' §7(' + UI.list.length + ')', 'noop', 15, '#7CD8FF'));
            if (!UI.list.length) {
                items.push(row(L('§7还没有建筑，先往 library.json 里加', '§7Empty — add entries to library.json'), 'noop', 11, '#8A8A94'));
            }
            var per = 7, start = UI.page2 * per, end = Math.min(UI.list.length, start + per);
            for (var i = start; i < end; i++) {
                var it = UI.list[i];
                var tail = [];
                if (it.size) tail.push(fmtSize(it.size));
                if (it.author) tail.push(it.author);
                items.push(row('§f' + it.name + (tail.length ? ' §7· ' + tail.join(' · ') : ''), 'dl:' + i, 13, '#FFFFFF'));
            }
            if (UI.page2 > 0) items.push(row(L('<< 上一页', '<< Prev'), 'prev', 11, '#9A9A9A'));
            if (end < UI.list.length) items.push(row(L('下一页 >>', 'Next >>'), 'next', 11, '#9A9A9A'));
            items.push(row(L('刷新', 'Refresh'), 'lib', 11, '#9A9A9A'));
            if (UI.msg) items.push(row(UI.msg, 'noop', 11, '#B9B9C2'));
            items.push(row(L('返回', 'Back'), 'home', 12, '#9A9A9A'));
        } else if (UI.page === 'about') {
            items.push(row('§l' + L('关于', 'About'), 'noop', 15, '#7CD8FF'));
            items.push(row(L('只负责下载，不解析、不发命令、不连服务器', 'Downloads only — no parsing, no commands, no server login'), 'noop', 11, '#8A8A94'));
            items.push(row(L('建筑最终由 BuilderMaster 放置', 'BuilderMaster does the actual placing'), 'noop', 11, '#8A8A94'));
            items.push(row(L('支持格式：BuilderMaster 的 JSON 蓝图', 'Format: BuilderMaster JSON blueprint'), 'noop', 11, '#8A8A94'));
            items.push(row(L('返回', 'Back'), 'home', 12, '#9A9A9A'));
        }
        return { title: L('CloudImporter', 'CloudImporter'), content: items };
    }

    /* 面板用 menu 模块：一行一个按钮 */
    function uiPayload() {
        var j = pageJson();
        var body = { type: 'form', title: j.title, content: [] };
        for (var i = 0; i < j.content.length; i++) {
            var c = j.content[i];
            body.content.push({ type: 'button', text: c.text });
        }
        return JSON.stringify(body);
    }

    function render() {
        if (!_menu || typeof _menu.load !== 'function') return;
        try { if (typeof _menu.regFun === 'function') _menu.regFun(UI.tag); } catch (e) {}
        try { _menu.remove(UI.id); } catch (e2) {}
        var ok = false;
        try { ok = _menu.load(UI.id, uiPayload()); } catch (e3) {
            msg('§c面板数据异常：' + (e3 && e3.message ? e3.message : e3));
        }
        if (ok) { try { _menu.show(UI.id); } catch (e4) {} }
        else if (!ok) { msg('§c面板创建失败（menu.load 返回 false）'); }
    }

    /* 回调：menu 会把点击的按钮下标传进来 */
    var _prevHook = global.onCallModuleEvent;
    var myHook = function (data, args) {
        try {
            if (!data) return;
            var tag = data.tag || data.name || '';
            if (tag && tag !== UI.tag && tag !== UI.id) {
                if (typeof _prevHook === 'function' && _prevHook !== myHook) { try { _prevHook(data, args); } catch (e) {} }
                return;
            }
            var idx = -1;
            if (typeof data.key === 'string' && /^\d+$/.test(data.key)) idx = +data.key;
            else if (typeof data.index === 'number') idx = data.index;
            else if (typeof args === 'number') idx = args;
            else if (args && typeof args.index === 'number') idx = args.index;
            if (idx < 0) return;
            var j = pageJson();
            var item = j.content[idx];
            if (!item) return;
            handle(item.key);
        } catch (e) { msg('§c界面回调异常：' + (e && e.message ? e.message : e)); }
    };
    global.onCallModuleEvent = myHook;

    function handle(key) {
        if (!key || key === 'noop') return;
        if (key === 'close') { try { _menu.hide(UI.id); } catch (e) {} return; }
        if (key === 'home') { UI.page = 'home'; render(); return; }
        if (key === 'lib') { fetchLib(true); return; }
        if (key === 'prev') { if (UI.page2 > 0) { UI.page2--; render(); } return; }
        if (key === 'next') { UI.page2++; render(); return; }
        if (key === 'lang') { CFG.lang = CFG.lang === 'zh' ? 'en' : 'zh'; saveCfg(); render(); return; }
        if (key === 'autoimp') { CFG.autoImport = !CFG.autoImport; saveCfg(); render(); return; }
        if (key === 'tosave') { CFG.saveToBuild = !CFG.saveToBuild; saveCfg(); render(); return; }
        if (key === 'setlib') { askLib(); return; }
        if (key === 'paste') { askUrl(); return; }
        if (key.indexOf('dl:') === 0) {
            var i = +key.substring(3);
            var it = UI.list[i];
            if (!it) return;
            try { _menu.hide(UI.id); } catch (e) {}
            download(it.url, it.name);
            return;
        }
    }

    /* 弹出输入框：用 gui 的 custom_form */
    function askInput(title, placeholder, def, cb) {
        try {
            var form = JSON.stringify({
                type: 'custom_form',
                title: title,
                content: [{ type: 'input', text: placeholder, placeholder: placeholder, default: def || '' }]
            });
            var addForm = null;
            try { addForm = require("gui").addForm; } catch (e) {}
            if (typeof addForm === 'function') {
                addForm(form, function () {
                    var a = Array.prototype.slice.call(arguments).filter(function (v) { return typeof v === 'string'; });
                    cb(String(a[0] || '').trim());
                }, function () {});
            } else if (typeof _mc !== 'undefined' && _mc && typeof _mc.addForm === 'function') {
                _mc.addForm(form, function () {
                    var a = Array.prototype.slice.call(arguments).filter(function (v) { return typeof v === 'string'; });
                    cb(String(a[0] || '').trim());
                });
            } else {
                msg(L('§e这个版本不支持输入框，用指令：', '§eNo form support, use command: ') + '!ci <链接>');
            }
        } catch (e) { msg('§c输入框异常：' + e.message); }
    }

    function askUrl() {
        askInput(L('§f下载建筑', '§fDownload build'), L('粘贴 JSON 直链', 'Paste JSON URL'), '', function (u) {
            if (!u) return;
            if (!/^https?:\/\//i.test(u)) { msg(L('§c要 http(s) 开头的直链', '§cNeed an http(s) URL')); return; }
            var nm = '';
            try { nm = decodeURIComponent(u.split('/').pop().split('?')[0]).replace(/\.json$/i, ''); } catch (e) {}
            download(u, nm);
        });
    }

    function askLib() {
        askInput(L('§f云端库地址', '§fLibrary URL'), L('library.json 的网址', 'URL of library.json'), CFG.lib, function (u) {
            if (!u) return;
            CFG.lib = u;
            saveCfg();
            msg(L('§7库地址已改为：', '§7Library set to: ') + u);
            render();
        });
    }

    /* ---------------- 聊天入口 ---------------- */
    function onChat(text) {
        var t = String(text || '').trim();
        if (t.indexOf('!ci') !== 0) return false;

        var rest = t.substring(3).trim();
        if (!rest) { UI.page = 'home'; render(); return true; }
        if (/^https?:\/\//i.test(rest)) {
            var nm = '';
            try { nm = decodeURIComponent(rest.split('/').pop().split('?')[0]).replace(/\.json$/i, ''); } catch (e) {}
            download(rest, nm);
            return true;
        }
        if (rest === 'lib') { fetchLib(true); return true; }
        if (rest === 'help') {
            msg('§f!ci §7开面板 §8| §f!ci <链接> §7直接下载 §8| §f!ci lib §7刷新云端库');
            return true;
        }
        msg(L('§7用法：§f!ci §7开面板，§f!ci <链接> §7直接下载', '§7Usage: !ci panel, !ci <url> download'));
        return true;
    }

    var _prevChat = global.onSendChatMessageEvent;
    global.onSendChatMessageEvent = function (text) {
        try { if (onChat(text)) return; } catch (e) {}
        if (typeof _prevChat === 'function') { try { _prevChat(text); } catch (e2) {} }
    };

    /* ---------------- 启动 ---------------- */
    function boot() {
        loadCfg();
        mkdirs(CLOUD_DIR);
        mkdirs(CACHE_DIR);
        if (CFG.saveToBuild) { mkdirs(BM_DIR); mkdirs(BUILD_DIR); }
        msg('§aCloudImporter v' + VERSION + L(' 已加载 §7｜发 §f!ci §7开面板', ' loaded §7| type §f!ci'));
        setTimeout(function () {
            msg(L('§7云端库：', '§7Library: ') + CFG.lib);
            msg(L('§7建筑会存到 ', '§7Saves to ') + (CFG.saveToBuild ? 'BuilderMaster/build' : 'CloudImporter') + L('，然后由 BuilderMaster 导入', ', imported by BuilderMaster'));
        }, 400);
    }

    boot();
})();