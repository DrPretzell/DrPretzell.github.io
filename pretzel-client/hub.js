// Pretzel Client - in-game hub (Right Shift).
//
// The launchpad, over the running game: a rail for home, friends, mods, emotes,
// settings and themes. Friends and chat are the same data the launchpad drawer
// uses (pretzel.accounts.v1 + messages.js), so adding someone here adds them
// there. Mods install straight from Modrinth into this account storage, and the
// theme is the same pretzel.hub.v1 value the launchpad theme picker writes.
(function () {
	'use strict';

	var EMOTE_KEY = 'pretzel.emotes.v1';
	var EMOTE_LEGACY = 'pretzel.cosmetics.v1';
	var SESSION = 'pretzel.session.v1';
	var ACCOUNTS = 'pretzel.accounts.v1';
	var CHAT = 'pretzel.chat.v1';
	var HUB_KEY = 'pretzel.hub.v1';
	var API = 'https://api.modrinth.com/v2';
	var GAME_VERSION = '1.21.11';

	var EMOTES = [
		{ id: 'wave', name: 'Wave', ico: 'person', color: '#f2b84b' },
		{ id: 'gg', name: 'GG', ico: 'check', color: '#38d47a' },
		{ id: 'heart', name: 'Heart', ico: 'heart', color: '#ff6b8b' },
		{ id: 'dance', name: 'Dance', ico: 'bolt', color: '#7a5ce0' },
		{ id: 'laugh', name: 'Laugh', ico: 'smile', color: '#f2c66a' },
		{ id: 'cry', name: 'Cry', ico: 'chat', color: '#7fd6ff' },
		{ id: 'flex', name: 'Flex', ico: 'star', color: '#e07a3f' },
		{ id: 'ggwp', name: 'Salute', ico: 'check', color: '#9aa4b1' }
	];

	var BUILD = [
		{ name: 'Minecraft 1.21.11', note: 'TeaVM runtime' },
		{ name: 'Multiplayer', note: 'WebSocket transport' },
		{ name: 'Launcher join', note: 'address + name handoff' },
		{ name: 'Mod storage', note: 'per-account, Modrinth' },
		{ name: 'Friends & chat', note: 'shared with launchpad' },
		{ name: 'Emotes', note: 'Pretzel emotes' }
	];

	var THEMES = [
		{ id: 'gold', name: 'Pretzel', color: '#f2b84b', ink: '#120d02', note: 'the house gold' },
		{ id: 'mint', name: 'Mint', color: '#4fdc82', ink: '#04140a', note: 'soft green' },
		{ id: 'ice', name: 'Ice', color: '#7fd6ff', ink: '#03121a', note: 'cool blue' },
		{ id: 'rose', name: 'Rose', color: '#ff6b8b', ink: '#1a0509', note: 'warm pink' },
		{ id: 'mono', name: 'Mono', color: '#e8e8ee', ink: '#0b0b0d', note: 'no colour' }
	];

	var VIEWS = [
		{ id: 'home', label: 'Home', icon: 'star' },
		{ id: 'friends', label: 'Friends', icon: 'people' },
		{ id: 'mods', label: 'Mods', icon: 'cube' },
		{ id: 'emotes', label: 'Emotes', icon: 'smile' },
		{ id: 'settings', label: 'Settings', icon: 'gear' },
		{ id: 'theme', label: 'Theme', icon: 'bolt' }
	];

	var DEFAULTS = { theme: 'gold', compact: false, chip: true, pill: true };

	var state = { view: 'home', query: '', addError: '', modError: '', modStatus: '' };

	function ico(name, size, color) {
		return window.PretzelPixels ? window.PretzelPixels.svg(name, size || 14, color) : '';
	}

	function esc(value) {
		return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
			return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
		});
	}

	function read(key, fallback) {
		try {
			var raw = localStorage.getItem(key);
			return raw ? JSON.parse(raw) : fallback;
		} catch (e) { return fallback; }
	}

	function write(key, value) {
		try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full */ }
	}

	function accountName() {
		var session = read(SESSION, null);
		if (session && session.username) return String(session.username);
		if (typeof session === 'string' && session) return session;
		return '';
	}

	function account() {
		var name = accountName().toLowerCase();
		if (!name) return null;
		var list = read(ACCOUNTS, []);
		return (Array.isArray(list) ? list : []).find(function (a) {
			return String(a.username || '').toLowerCase() === name;
		}) || null;
	}

	function saveAccount(mutator) {
		var name = accountName().toLowerCase();
		if (!name) return null;
		var list = read(ACCOUNTS, []);
		if (!Array.isArray(list)) return null;
		var index = list.findIndex(function (a) {
			return String(a.username || '').toLowerCase() === name;
		});
		if (index < 0) return null;
		mutator(list[index]);
		write(ACCOUNTS, list);
		return list[index];
	}

	function friends() {
		var acc = account();
		return acc && Array.isArray(acc.friends) ? acc.friends : [];
	}

	function modStorage() {
		return window.PretzelModStorage || null;
	}

	function installedMods() {
		var storage = modStorage();
		return storage ? storage.list() : [];
	}

	function human(bytes) {
		var value = Number(bytes) || 0;
		if (value >= 1048576) return (value / 1048576).toFixed(1) + ' MB';
		if (value >= 1024) return Math.round(value / 1024) + ' KB';
		return value + ' B';
	}

	function prefs() {
		var all = read(HUB_KEY, {}) || {};
		var key = (accountName() || 'local').toLowerCase();
		if (!all[key]) all[key] = Object.assign({}, DEFAULTS);
		return { all: all, key: key, mine: all[key] };
	}

	function themeObject() {
		var id = prefs().mine.theme;
		return THEMES.filter(function (t) { return t.id === id; })[0] || THEMES[0];
	}

	function setPref(key, value) {
		var p = prefs();
		p.mine[key] = value;
		write(HUB_KEY, p.all);
		applyChrome();
		render();
	}

	// The panel reads its colours from custom properties on #pzh-root. The chip
	// and the HUB pill live outside it, so the same values are mirrored onto body
	// and those rules read var(--acc) too instead of repeating the gold.
	function applyChrome() {
		var p = prefs().mine;
		var theme = themeObject();
		var root = document.getElementById('pzh-root');
		if (root) root.setAttribute('data-theme', theme.id);
		document.body.style.setProperty('--acc', theme.color);
		document.body.style.setProperty('--ink', theme.ink);
		document.body.classList.toggle('pzh-no-chip', p.chip === false);
		document.body.classList.toggle('pzh-no-pill', p.pill === false);
		if (root) root.classList.toggle('pzh-compact', Boolean(p.compact));
	}

	function emoteStore() {
		var all = read(EMOTE_KEY, null);
		if (!all) all = read(EMOTE_LEGACY, {}) || {};
		all = all || {};
		var key = (accountName() || 'local').toLowerCase();
		if (!all[key]) all[key] = { equipped: {}, emotes: [], owned: [] };
		return { all: all, mine: all[key] };
	}

	function activeEmotes() {
		return emoteStore().mine.emotes || [];
	}

	function toggleEmote(emote) {
		var s = emoteStore();
		var list = s.mine.emotes || [];
		var index = list.indexOf(emote.id);
		if (index >= 0) list.splice(index, 1);
		else if (list.length < 4) list.push(emote.id);
		else list[3] = emote.id;
		s.mine.emotes = list;
		write(EMOTE_KEY, s.all);
		render();
		playEmote(emote);
	}

	function conversations() {
		var map = read(CHAT, {}) || {};
		return Object.keys(map).filter(function (key) {
			return map[key] && Array.isArray(map[key].messages) && map[key].messages.length;
		}).length;
	}

	function threadCount(name) {
		var map = read(CHAT, {}) || {};
		var thread = map[String(name || '').toLowerCase()] || map[name];
		return thread && Array.isArray(thread.messages) ? thread.messages.length : 0;
	}

	// ------------------------------------------------------------------ style

	function style() {
		if (document.getElementById('pzh-style')) return;
		var css =
			'#pzh-root{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;' +
				'background:rgba(4,4,6,.82);padding:3vmin;box-sizing:border-box;font-family:"PretzelPixel",ui-monospace,monospace;' +
				'--acc:#f2b84b;--ink:#120d02;--bg:#0b0b0d;--panel:#0f0f13;--box:#15151a;--line:#26262c;--line2:#33333d;--text:#e9e9f0;' +
				'--muted:#8d8d99;--dim:#6a6a78;--good:#4fdc82;--bad:#ff6b6b}' +
			'#pzh-root[data-theme="mint"]{--acc:#4fdc82;--ink:#04140a}' +
			'#pzh-root[data-theme="ice"]{--acc:#7fd6ff;--ink:#03121a}' +
			'#pzh-root[data-theme="rose"]{--acc:#ff6b8b;--ink:#1a0509}' +
			'#pzh-root[data-theme="mono"]{--acc:#e8e8ee;--ink:#0b0b0d;--panel:#121216;--box:#18181d}' +
			'#pzh-root.on{display:flex}' +
			'#pzh-root.on .pzh-panel{animation:pzh-in .16s steps(3,end) both}' +
			'@keyframes pzh-in{from{transform:translateY(10px) scale(.985);opacity:.4}to{transform:none;opacity:1}}' +
			'#pzh-root *{box-sizing:border-box}' +
			'.pzh-panel{width:min(1080px,96vw);height:min(92vh,720px);display:grid;grid-template-columns:190px 1fr;' +
				'grid-template-rows:auto 1fr auto;background:var(--bg);border:2px solid var(--acc);' +
				'box-shadow:0 0 0 2px #000,0 18px 60px rgba(0,0,0,.8);color:var(--text);image-rendering:pixelated;overflow:hidden}' +
			'.pzh-head{grid-column:1/-1;display:flex;align-items:center;gap:9px;padding:9px 11px;background:var(--acc);' +
				'color:var(--ink);border-bottom:2px solid #000;font-size:11px;letter-spacing:.08em;text-transform:uppercase}' +
			'.pzh-head .sp{flex:1}' +
			'.pzh-head b{font-weight:400}' +
			'.pzh-head em{font-style:normal;font-size:8.5px;opacity:.72;letter-spacing:.1em}' +
			'.pzh-key{border:2px solid var(--ink);padding:2px 5px;font-size:8px;background:var(--ink);color:var(--acc)}' +
			'.pzh-x{border:2px solid var(--ink);background:transparent;color:var(--ink);width:21px;height:21px;line-height:1;' +
				'font:inherit;font-size:10px;cursor:pointer;display:grid;place-items:center}' +
			'.pzh-x:hover{background:var(--ink);color:var(--acc)}' +
			'.pzh-rail{border-right:2px solid var(--line);background:#0c0c10;padding:7px;display:flex;flex-direction:column;' +
				'gap:3px;overflow:auto;min-height:0}' +
			'.pzh-nav{display:flex;align-items:center;gap:7px;width:100%;border:2px solid transparent;background:transparent;' +
				'color:var(--muted);font:inherit;font-size:8.5px;letter-spacing:.09em;text-transform:uppercase;padding:8px 7px;' +
				'cursor:pointer;text-align:left}' +
			'.pzh-nav:hover{color:var(--text);border-color:var(--line2)}' +
			'.pzh-nav.on{color:var(--acc);border-color:var(--acc);background:var(--box)}' +
			'.pzh-nav .n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}' +
			'.pzh-nav em{font-style:normal;font-size:7.5px;color:var(--dim)}' +
			'.pzh-rail .sp{flex:1}' +
			'.pzh-rail-foot{display:flex;flex-direction:column;gap:3px;border-top:2px solid var(--line);padding-top:5px}' +
			'.pzh-main{padding:11px;overflow:auto;min-height:0;display:flex;flex-direction:column;gap:9px}' +
			'.pzh-h1{display:flex;align-items:center;gap:7px;font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:var(--acc)}' +
			'.pzh-h1 .sp{flex:1}' +
			'.pzh-h1 em{font-style:normal;color:var(--dim);font-size:8px;letter-spacing:.08em}' +
			'.pzh-card{border:2px solid var(--line);background:var(--panel)}' +
			'.pzh-card-h{display:flex;align-items:center;gap:7px;padding:7px 9px;border-bottom:2px solid var(--line);' +
				'background:var(--box);font-size:8.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--acc)}' +
			'.pzh-card-h .sp{flex:1}' +
			'.pzh-card-h em{font-style:normal;color:var(--dim);font-size:7.5px}' +
			'.pzh-card-b{padding:8px;display:flex;flex-direction:column;gap:6px}' +
			'.pzh-row{display:flex;align-items:center;gap:8px;padding:6px 7px;border:2px solid var(--line);background:var(--box);' +
				'font-size:9px;color:#d8d8e2}' +
			'#pzh-root.pzh-compact .pzh-row{padding:3px 6px}' +
			'.pzh-row .n{flex:1;line-height:1.45;min-width:0}' +
			'.pzh-row .n small{display:block;color:var(--dim);font-size:8px;letter-spacing:.03em;white-space:nowrap;' +
				'overflow:hidden;text-overflow:ellipsis}' +
			'.pzh-row img.av{width:20px;height:20px;display:block;image-rendering:pixelated;background:#0a0a0d}' +
			'.pzh-empty{border:2px dashed var(--line2);padding:10px;color:var(--muted);font-size:8.5px;line-height:1.75;letter-spacing:.03em}' +
			'.pzh-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}' +
			'.pzh-stat{border:2px solid var(--line);background:var(--box);padding:9px 7px;display:flex;flex-direction:column;gap:3px}' +
			'.pzh-stat b{font-weight:400;font-size:15px;color:var(--acc);line-height:1}' +
			'.pzh-stat span{font-size:7.5px;letter-spacing:.1em;color:var(--dim);text-transform:uppercase}' +
			'.pzh-me{border:2px solid var(--line);background:linear-gradient(160deg,#161620,#0e0e13);padding:10px;' +
				'display:flex;align-items:center;gap:10px}' +
			'.pzh-me img{width:46px;height:46px;image-rendering:pixelated;background:#08080b;border:2px solid var(--line2)}' +
			'.pzh-me .who{flex:1;min-width:0}' +
			'.pzh-me .who b{display:block;font-weight:400;font-size:12px;color:#fff;letter-spacing:.03em;overflow:hidden;' +
				'text-overflow:ellipsis;white-space:nowrap}' +
			'.pzh-me .who span{display:block;font-size:8px;color:var(--good);letter-spacing:.08em;margin-top:3px}' +
			'.pzh-me .who .meta{display:block;font-size:7.5px;color:var(--dim);margin-top:4px;letter-spacing:.04em}' +
			'.pzh-actions{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}' +
			'.pzh-actions.two{grid-template-columns:1fr 1fr}' +
			'.pzh-go{border:2px solid var(--acc);background:transparent;color:var(--acc);font:inherit;font-size:8.5px;' +
				'letter-spacing:.09em;padding:8px 6px;cursor:pointer;text-transform:uppercase;display:flex;align-items:center;' +
				'justify-content:center;gap:6px}' +
			'.pzh-go:hover{background:var(--acc);color:var(--ink)}' +
			'.pzh-go.ghost{border-color:var(--line2);color:#c9c9d6}' +
			'.pzh-go.ghost:hover{background:var(--box);color:#fff}' +
			'.pzh-go.tiny{padding:5px 8px;font-size:7.5px;border-width:2px}' +
			'.pzh-go.danger{border-color:#5a2a2a;color:#ff9a9a}' +
			'.pzh-go.danger:hover{background:#2a1414;color:#ffb4b4}' +
			'.pzh-add{display:flex;gap:5px}' +
			'.pzh-add input{flex:1;min-width:0;background:#0a0a0e;border:2px solid var(--line2);color:#eef2f7;' +
				'font-family:inherit;font-size:9px;padding:7px 8px;outline:none}' +
			'.pzh-add input:focus{border-color:var(--acc)}' +
			'.pzh-add button{border:2px solid var(--acc);background:var(--acc);color:var(--ink);font-family:inherit;' +
				'font-size:8px;letter-spacing:.08em;padding:0 10px;cursor:pointer}' +
			'.pzh-err{font-size:8px;color:var(--bad);letter-spacing:.04em;margin:0}' +
			'.pzh-note{font-size:7.5px;color:var(--dim);line-height:1.65;letter-spacing:.03em;margin:0}' +
			'.pzh-emotes{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}' +
			'.pzh-emote{border:2px solid var(--line2);background:var(--box);padding:8px 3px;display:flex;flex-direction:column;' +
				'align-items:center;gap:5px;cursor:pointer;font-size:7.5px;letter-spacing:.06em;color:#b9b9c6;text-transform:uppercase;' +
				'font-family:inherit}' +
			'.pzh-emote:hover{border-color:var(--acc);color:var(--acc)}' +
			'.pzh-emote.on{border-color:var(--acc);background:#241d09;color:var(--acc)}' +
			'.pzh-themes{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}' +
			'.pzh-theme{border:2px solid var(--line2);background:var(--box);padding:8px;display:flex;flex-direction:column;' +
				'gap:7px;cursor:pointer;font-family:inherit;color:#d8d8e2;text-align:left}' +
			'.pzh-theme:hover{border-color:#3d3d48}' +
			'.pzh-theme.on{border-color:var(--acc)}' +
			'.pzh-theme .swatch{display:flex;width:100%;align-self:stretch;height:22px;border:2px solid #000}' +
			'.pzh-theme .swatch i{flex:1 1 0;min-width:0;display:block;height:100%}' +
			'.pzh-theme b{font-weight:400;font-size:9px;letter-spacing:.06em}' +
			'.pzh-theme span{font-size:7px;color:var(--dim);letter-spacing:.06em;text-transform:uppercase}' +
			'.pzh-set-row{display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:2px solid var(--line)}' +
			'.pzh-set-row:last-child{border-bottom:0}' +
			'.pzh-set-row .lbl{flex:1;font-size:9px;color:#d3d3de;line-height:1.45}' +
			'.pzh-set-row .lbl small{display:block;font-size:7.5px;color:var(--dim);margin-top:2px;letter-spacing:.03em}' +
			'.pzh-seg{display:flex;gap:3px}' +
			'.pzh-seg button{background:var(--box);border:2px solid var(--line2);color:var(--muted);font-family:inherit;' +
				'font-size:7.5px;letter-spacing:.06em;padding:5px 8px;cursor:pointer;text-transform:uppercase}' +
			'.pzh-seg button.on{border-color:var(--acc);background:var(--acc);color:var(--ink)}' +
			'.pzh-foot{grid-column:1/-1;display:flex;align-items:center;gap:8px;padding:7px 10px;border-top:2px solid var(--line);' +
				'background:#0c0c10;font-size:7.5px;letter-spacing:.08em;color:var(--dim);text-transform:uppercase}' +
			'.pzh-foot .sp{flex:1}' +
			'#pzh-bar{position:fixed;top:10px;right:10px;z-index:45;display:none;align-items:center;gap:4px}' +
			'body.playing #pzh-bar{display:flex}' +
			'body.pzh-no-chip #pzh-bar{display:none!important}' +
			'#pzh-account{display:inline-flex;align-items:center;gap:5px;border:2px solid var(--acc,#f2b84b);background:#0b0b0dcc;' +
				'color:var(--acc,#f2b84b);font:inherit;font-size:8px;letter-spacing:.06em;padding:3px 6px 3px 3px;cursor:pointer;' +
				'font-family:"PretzelPixel",ui-monospace,monospace}' +
			'#pzh-account img{width:14px;height:14px;display:block;image-rendering:pixelated}' +
			'#pzh-account:hover{background:var(--acc,#f2b84b);color:var(--ink,#120d02)}' +
			'#pzh-chain{border:2px solid var(--acc,#f2b84b);background:#0b0b0dcc;color:var(--acc,#f2b84b);padding:3px 5px;' +
				'cursor:pointer;display:grid;place-items:center}' +
			'#pzh-chain:hover{background:var(--acc,#f2b84b);color:var(--ink,#120d02)}' +
			'#pzh-pill{position:fixed;right:12px;bottom:12px;z-index:40;display:none;gap:5px;align-items:center;' +
				'border:2px solid var(--acc,#f2b84b);background:#0b0b0dcc;color:var(--acc,#f2b84b);font:inherit;font-size:9px;' +
				'letter-spacing:.1em;padding:7px 10px;cursor:pointer;font-family:"PretzelPixel",ui-monospace,monospace}' +
			'body.playing #pzh-pill{display:inline-flex}' +
			'body.pzh-no-pill #pzh-pill{display:none!important}' +
			'#pzh-pill:hover{background:var(--acc,#f2b84b);color:var(--ink,#120d02)}' +
			'#pzh-toast{position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:70;padding:8px 13px;' +
				'border:2px solid var(--acc,#f2b84b);background:#0b0b0dee;color:var(--acc,#f2b84b);font:inherit;font-size:9px;' +
				'letter-spacing:.1em;opacity:0;transition:opacity .18s;pointer-events:none;' +
				'font-family:"PretzelPixel",ui-monospace,monospace}' +
			'#pzh-toast.on{opacity:1}' +
			'#pzh-emote-flash{position:fixed;inset:0;z-index:65;display:none;align-items:center;justify-content:center;pointer-events:none}' +
			'#pzh-emote-flash.on{display:flex}' +
			'#pzh-emote-flash .burst{display:flex;flex-direction:column;align-items:center;gap:9px;padding:20px 28px;' +
				'border:3px solid #f2b84b;background:#0b0b0dee;color:#f2b84b;font-size:13px;letter-spacing:.1em;' +
				'animation:pzh-pop .34s steps(3) both,pzh-fade 1.4s ease-in 1s forwards;font-family:"PretzelPixel",ui-monospace,monospace}' +
			'@keyframes pzh-pop{from{transform:scale(.6)}to{transform:scale(1)}}' +
			'@keyframes pzh-fade{to{opacity:0;transform:scale(1.06)}}';
		var tag = document.createElement('style');
		tag.id = 'pzh-style';
		tag.textContent = css;
		document.head.appendChild(tag);

		if (!document.getElementById('pzh-font')) {
			var font = document.createElement('style');
			font.id = 'pzh-font';
			font.textContent = '@font-face{font-family:"PretzelPixel";src:url("/launcher/assets/fonts/press-start-2p.woff2") format("woff2");font-display:swap}';
			document.head.appendChild(font);
		}
	}

	// ------------------------------------------------------------------- views

	function avatar(name) {
		var src = 'https://mc-heads.net/avatar/' + encodeURIComponent(name || 'MHF_Steve') + '/24';
		return '<img class="av" src="' + src + '" alt="" loading="lazy" onerror="this.remove()">';
	}

	function homeView() {
		var acc = account();
		var name = accountName() || 'Guest';
		var list = friends();
		var online = list.filter(function (f) { return f.state === 'online'; }).length;
		var mods = installedMods();
		var chats = conversations();
		return '' +
			'<div class="pzh-h1">' + ico('star', 12) + '<b>Home</b><span class="sp"></span><em>' +
				(acc ? 'SIGNED IN' : 'LOCAL PROFILE') + '</em></div>' +
			'<div class="pzh-me">' +
				'<img src="https://mc-heads.net/body/' + encodeURIComponent(name) + '/92" alt="" onerror="this.remove()">' +
				'<div class="who"><b>' + esc(name) + '</b><span>' + (acc ? 'LAUNCHER ACCOUNT' : 'NOT SIGNED IN') + '</span>' +
					'<small class="meta">' + list.length + ' friend' + (list.length === 1 ? '' : 's') + ' · ' +
					mods.length + ' mod' + (mods.length === 1 ? '' : 's') + ' · ' + chats + ' chat' +
					(chats === 1 ? '' : 's') + '</small>' +
				'</div>' +
				'<button class="pzh-go tiny" data-pzh="go" data-to="launcher">LAUNCHPAD</button>' +
			'</div>' +
			'<div class="pzh-stats">' +
				'<div class="pzh-stat"><b>' + list.length + '</b><span>Friends</span></div>' +
				'<div class="pzh-stat"><b>' + online + '</b><span>Online</span></div>' +
				'<div class="pzh-stat"><b>' + mods.length + '</b><span>Mods</span></div>' +
				'<div class="pzh-stat"><b>' + chats + '</b><span>Chats</span></div>' +
			'</div>' +
			'<div class="pzh-card"><div class="pzh-card-h">' + ico('bolt', 11) + '<b>Quick actions</b></div>' +
				'<div class="pzh-card-b"><div class="pzh-actions">' +
					'<button class="pzh-go" data-pzh="nav" data-view="friends">' + ico('people', 10) + ' Friends</button>' +
					'<button class="pzh-go" data-pzh="go" data-to="messages">' + ico('chat', 10) + ' Messages</button>' +
					'<button class="pzh-go" data-pzh="nav" data-view="mods">' + ico('cube', 10) + ' Mods</button>' +
				'</div></div></div>' +
			'<div class="pzh-card"><div class="pzh-card-h">' + ico('cube', 11) + '<b>This client build</b>' +
				'<span class="sp"></span><em>1.21.11</em></div>' +
				'<div class="pzh-card-b">' + BUILD.map(function (item) {
					return '<div class="pzh-row">' + ico('check', 10, 'var(--good)') +
						'<span class="n">' + esc(item.name) + '<small>' + esc(item.note) + '</small></span></div>';
				}).join('') + '</div></div>';
	}

	function friendRow(person) {
		var name = String(person.name || '');
		var online = person.state === 'online';
		var chats = threadCount(name);
		return '<div class="pzh-row">' + avatar(name) +
			'<span class="n">' + esc(name) + '<small>' + (online ? 'online' : 'offline') +
			(person.muted ? ' · muted' : '') + (person.blocked ? ' · blocked' : '') +
			(chats ? ' · ' + chats + ' message' + (chats === 1 ? '' : 's') : '') + '</small></span>' +
			'<button class="pzh-go tiny" data-pzh="chat" data-name="' + esc(name) + '" title="Message ' + esc(name) + '">' +
				ico('chat', 9) + '</button>' +
			'<button class="pzh-go tiny danger" data-pzh="unfriend" data-name="' + esc(name) + '" title="Remove ' + esc(name) + '">' +
				ico('trash', 9) + '</button>' +
			'</div>';
	}

	function friendsListHTML() {
		var query = state.query.trim().toLowerCase();
		var list = friends().filter(function (person) {
			return !query || String(person.name || '').toLowerCase().indexOf(query) >= 0;
		});
		if (!list.length) {
			return '<div class="pzh-empty">' + (friends().length
				? 'No friend matches that search.'
				: 'No friends yet. Type a username above and press ADD - the launchpad friends drawer shows the same list.') + '</div>';
		}
		return list.map(friendRow).join('');
	}

	function friendsView() {
		var acc = account();
		var list = friends();
		var online = list.filter(function (f) { return f.state === 'online'; }).length;
		return '' +
			'<div class="pzh-h1">' + ico('people', 12) + '<b>Friends</b><span class="sp"></span><em>' +
				online + '/' + list.length + ' ONLINE</em></div>' +
			(acc
				? '<form class="pzh-add" data-add>' +
					'<input name="name" placeholder="Add friend by username" maxlength="16" autocomplete="off" spellcheck="false">' +
					'<button type="submit">ADD</button></form>' +
					(state.addError ? '<p class="pzh-err">' + esc(state.addError) + '</p>' : '')
				: '<div class="pzh-empty">Sign in from the launchpad account chip first - friends live on the Pretzel account, ' +
					'so the game and the launchpad read one list.</div>') +
			'<div class="pzh-card"><div class="pzh-card-h">' + ico('chat', 11) + '<b>Your friends</b><span class="sp"></span>' +
				'<em>' + list.length + ' TOTAL</em></div>' +
				'<div class="pzh-card-b">' +
					'<div class="pzh-add"><input id="pzh-friend-q" placeholder="Search friends" autocomplete="off" ' +
						'value="' + esc(state.query) + '" spellcheck="false"></div>' +
					'<div id="pzh-friends-list">' + friendsListHTML() + '</div>' +
				'</div></div>' +
			'<div class="pzh-actions two">' +
				'<button class="pzh-go" data-pzh="go" data-to="messages">' + ico('chat', 10) + ' Messages</button>' +
				'<button class="pzh-go ghost" data-pzh="go" data-to="friends-drawer">' + ico('people', 10) + ' Requests</button>' +
			'</div>' +
			'<p class="pzh-note">The hub and the launchpad share pretzel.accounts.v1, so an add, mute or block here shows up there. ' +
				'Presence is whatever the account last stored - live online state needs a backend signal.</p>';
	}

	function modRow(item) {
		var off = item.enabled === false;
		return '<div class="pzh-row">' + ico('cube', 10, off ? '#666c76' : 'var(--acc)') +
			'<span class="n">' + esc(item.title) + '<small>' + esc(item.version) + ' · ' + human(item.size) +
			(off ? ' · disabled' : '') + (item.loadable === false ? ' · stored' : '') + '</small></span>' +
			'<button class="pzh-go tiny' + (off ? ' ghost' : '') + '" data-pzh="mod-toggle" data-id="' + esc(item.id) + '">' +
				(off ? 'OFF' : 'ON') + '</button>' +
			'<button class="pzh-go tiny danger" data-pzh="mod-remove" data-id="' + esc(item.id) + '" title="Remove">' +
				ico('trash', 9) + '</button>' +
			'</div>';
	}

	function modsView() {
		var mods = installedMods();
		var total = mods.reduce(function (sum, item) { return sum + (Number(item.size) || 0); }, 0);
		return '' +
			'<div class="pzh-h1">' + ico('cube', 12) + '<b>Mods</b><span class="sp"></span><em>' +
				mods.length + ' INSTALLED' + (total ? ' · ' + human(total) : '') + '</em></div>' +
			'<div class="pzh-card"><div class="pzh-card-h">' + ico('cart', 11) + '<b>Add from Modrinth</b></div>' +
				'<div class="pzh-card-b">' +
					'<form class="pzh-add" data-mod-add>' +
						'<input name="mod" placeholder="Slug or modrinth.com link" autocomplete="off" spellcheck="false">' +
						'<button type="submit">ADD</button></form>' +
					(state.modError ? '<p class="pzh-err">' + esc(state.modError) + '</p>' : '') +
					(state.modStatus ? '<p class="pzh-note">' + esc(state.modStatus) + '</p>' : '') +
				'</div></div>' +
			'<div class="pzh-card"><div class="pzh-card-h">' + ico('cube', 11) + '<b>Your account storage</b><span class="sp"></span>' +
				'<em>' + mods.length + ' FILES</em></div>' +
				'<div class="pzh-card-b">' + (mods.length
					? mods.slice(0, 24).map(modRow).join('')
					: '<div class="pzh-empty">Nothing installed yet. Paste a Modrinth slug above - the file lands in your ' +
						'account storage and the launchpad mods page shows the same list.</div>') + '</div></div>' +
			'<div class="pzh-actions two">' +
				'<button class="pzh-go" data-pzh="go" data-to="mods-page">' + ico('cart', 10) + ' Modrinth page</button>' +
				'<button class="pzh-go ghost" data-pzh="go" data-to="launcher">' + ico('rocket', 10) + ' Launchpad</button>' +
			'</div>' +
			'<p class="pzh-note">Files download from api.modrinth.com into this account storage. A Java jar cannot run in a ' +
				'browser tab, so an installed mod is stored and linked; the mods that actually run are the ones compiled into ' +
				'this build, listed under Build.</p>';
	}

	function emotesView() {
		var active = activeEmotes();
		return '' +
			'<div class="pzh-h1">' + ico('smile', 12) + '<b>Emotes</b><span class="sp"></span><em>' + active.length + '/4 SLOTS</em></div>' +
			'<div class="pzh-card"><div class="pzh-card-b"><div class="pzh-emotes">' + EMOTES.map(function (emote) {
				return '<button class="pzh-emote' + (active.indexOf(emote.id) >= 0 ? ' on' : '') + '"' +
					' data-pzh="emote" data-id="' + esc(emote.id) + '">' + ico(emote.ico, 15, emote.color) +
					'<span>' + esc(emote.name) + '</span></button>';
			}).join('') + '</div></div></div>' +
			'<p class="pzh-note">Pick up to four for the wheel. Clicking one plays the burst over the game and saves the wheel ' +
				'to this account; the player model animation needs an in-game hook.</p>';
	}

	function toggleRow(key, label, note, on) {
		return '<div class="pzh-set-row"><span class="lbl">' + esc(label) + (note ? '<small>' + esc(note) + '</small>' : '') +
			'</span><span class="pzh-seg"><button data-pzh="pref" data-key="' + key + '" data-value="' + (on ? 'off' : 'on') + '"' +
			' class="' + (on ? 'on' : '') + '">' + (on ? 'ON' : 'OFF') + '</button></span></div>';
	}

	function settingsView() {
		var p = prefs().mine;
		var acc = account();
		return '' +
			'<div class="pzh-h1">' + ico('gear', 12) + '<b>Settings</b><span class="sp"></span><em>' +
				(acc ? esc(acc.username) : 'LOCAL PROFILE') + '</em></div>' +
			'<div class="pzh-card"><div class="pzh-card-h">' + ico('star', 11) + '<b>Hub</b></div><div class="pzh-card-b">' +
				'<div class="pzh-set-row"><span class="lbl">Theme<small>' + esc(themeObject().name) + '</small></span>' +
					'<span class="pzh-seg"><button data-pzh="nav" data-view="theme">Open</button></span></div>' +
				toggleRow('compact', 'Compact rows', 'Fit more friends and mods on screen', Boolean(p.compact)) +
				toggleRow('chip', 'Account chip', 'The name and chain buttons in the top right', p.chip !== false) +
				toggleRow('pill', 'HUB button', 'The gold button in the bottom right', p.pill !== false) +
			'</div></div>' +
			'<div class="pzh-card"><div class="pzh-card-h">' + ico('person', 11) + '<b>Account</b></div><div class="pzh-card-b">' +
				'<div class="pzh-set-row"><span class="lbl">Signed in as<small>' +
					(acc ? esc(acc.username) + (acc.createdAt ? ' · since ' + new Date(acc.createdAt).toLocaleDateString() : '') : '') +
					'</small></span></div>' +
				'<div class="pzh-set-row"><span class="lbl">Profile, skin and password<small>In the launchpad account sheet</small></span>' +
					'<span class="pzh-seg"><button data-pzh="go" data-to="settings-page">Open</button></span></div>' +
				'<div class="pzh-set-row"><span class="lbl">Socials<small>Discord, Twitch, X, YouTube handles</small></span>' +
					'<span class="pzh-seg"><button data-pzh="go" data-to="socials">Open</button></span></div>' +
			'</div></div>' +
			'<div class="pzh-actions"><button class="pzh-go ghost" data-pzh="reset">' + ico('close', 10) + ' Reset hub settings</button></div>' +
			'<p class="pzh-note">These preferences are saved per account under pretzel.hub.v1 and follow you between sessions ' +
				'on this browser.</p>';
	}

	function themeView() {
		var active = prefs().mine.theme;
		return '' +
			'<div class="pzh-h1">' + ico('bolt', 12) + '<b>Theme</b><span class="sp"></span><em>' + esc(themeObject().name) + '</em></div>' +
			'<div class="pzh-card"><div class="pzh-card-b"><div class="pzh-themes">' + THEMES.map(function (theme) {
				return '<button class="pzh-theme' + (theme.id === active ? ' on' : '') + '" data-pzh="theme" data-id="' + theme.id + '">' +
					'<span class="swatch"><i style="background:' + theme.color + '"></i><i style="background:#101014"></i>' +
					'<i style="background:#1b1b22"></i></span>' +
					'<b>' + esc(theme.name) + '</b><span>' + esc(theme.note) + '</span></button>';
			}).join('') + '</div></div></div>' +
			'<p class="pzh-note">The theme recolours the hub and the in-game chip; the game keeps its own skin. Your pick is ' +
				'stored with the account and the launchpad theme picker reads the same value.</p>';
	}

	function viewHTML() {
		switch (state.view) {
			case 'friends': return friendsView();
			case 'mods': return modsView();
			case 'emotes': return emotesView();
			case 'settings': return settingsView();
			case 'theme': return themeView();
			default: return homeView();
		}
	}

	function render() {
		var root = document.getElementById('pzh-root');
		if (!root) return;
		var p = prefs().mine;
		root.setAttribute('data-theme', themeObject().id);
		root.classList.toggle('pzh-compact', Boolean(p.compact));
		var list = friends();
		var mods = installedMods();
		root.innerHTML = '<div class="pzh-panel" role="dialog" aria-label="Pretzel launchpad">' +
			'<div class="pzh-head">' + ico('star', 13) + '<b>Pretzel Hub</b><em>1.21.11</em><span class="sp"></span>' +
				'<span class="pzh-key">RIGHT SHIFT</span><button class="pzh-x" data-pzh="close" aria-label="Close">&times;</button></div>' +
			'<div class="pzh-rail">' + VIEWS.map(function (view) {
				var badge = '';
				if (view.id === 'friends' && list.length) badge = list.length;
				if (view.id === 'mods' && mods.length) badge = mods.length;
				return '<button class="pzh-nav' + (state.view === view.id ? ' on' : '') + '" data-pzh="nav" data-view="' +
					view.id + '">' + ico(view.icon, 11) + '<span class="n">' + view.label + '</span>' +
					(badge ? '<em>' + badge + '</em>' : '') + '</button>';
			}).join('') +
				'<span class="sp"></span>' +
				'<div class="pzh-rail-foot">' +
					'<button class="pzh-nav" data-pzh="go" data-to="launcher">' + ico('rocket', 11) + '<span class="n">Launchpad</span></button>' +
				'</div>' +
			'</div>' +
			'<div class="pzh-main" id="pzh-main">' + viewHTML() + '</div>' +
			'<div class="pzh-foot">' + ico('person', 9) + '<span>' + esc(accountName() || 'local profile') + '</span>' +
				'<span class="sp"></span><span>ESC closes · RIGHT SHIFT toggles</span></div>' +
			'</div>';
	}

	function renderFriendsList() {
		var list = document.getElementById('pzh-friends-list');
		if (list) list.innerHTML = friendsListHTML();
	}

	// ----------------------------------------------------------------- mods

	function modrinthSlug(input) {
		var text = String(input || '').trim();
		if (!text) return '';
		var match = /modrinth\.com\/(?:mod|project)\/([A-Za-z0-9_-]+)/i.exec(text);
		if (match) return match[1];
		return /^[A-Za-z0-9_-]{2,64}$/.test(text) ? text : '';
	}

	/** Newest version that lists this Minecraft version, else the newest one. */
	function pickVersion(versions) {
		var list = Array.isArray(versions) ? versions : [];
		var preferred = list.filter(function (version) {
			return (version.game_versions || []).indexOf(GAME_VERSION) >= 0;
		});
		return preferred[0] || list[0] || null;
	}

	function installMod(input) {
		var storage = modStorage();
		var slug = modrinthSlug(input);
		state.modError = '';
		if (!slug) { state.modError = 'Use a Modrinth slug or link, for example sodium.'; render(); return; }
		if (!storage) { state.modError = 'Mod storage did not load on this page.'; render(); return; }
		state.modStatus = 'Looking up ' + slug + ' on Modrinth…';
		render();

		fetch(API + '/project/' + encodeURIComponent(slug))
			.then(function (response) {
				if (!response.ok) throw new Error('Modrinth has no project called "' + slug + '".');
				return response.json();
			})
			.then(function (project) {
				return fetch(API + '/project/' + encodeURIComponent(project.id) + '/version')
					.then(function (response) {
						if (!response.ok) throw new Error('Modrinth would not list versions for that project.');
						return response.json();
					})
					.then(function (versions) {
						var version = pickVersion(versions);
						if (!version) throw new Error('That project has no published version.');
						var file = (version.files || []).filter(function (f) { return f.primary; })[0] || (version.files || [])[0];
						if (!file) throw new Error('That version has no downloadable file.');
						return storage.install(project, version, file, function (done, size) {
							state.modStatus = 'Downloading ' + (size ? Math.round((done / size) * 100) + '%' : human(done)) + '…';
							render();
						});
					});
			})
			.then(function (entry) {
				state.modStatus = 'Installed ' + entry.title + ' ' + entry.version + '.';
				state.modError = '';
				render();
				flashToast('ADDED ' + String(entry.title).toUpperCase());
			})
			.catch(function (error) {
				state.modStatus = '';
				state.modError = (error && error.message) || 'Install failed.';
				render();
			});
	}

	// --------------------------------------------------------------- behaviour

	function isPlaying() {
		return document.body.classList.contains('playing');
	}

	var lastFocus = null;

	function focusables() {
		var root = document.getElementById('pzh-root');
		if (!root) return [];
		return Array.prototype.slice.call(root.querySelectorAll('button, a[href], input'))
			.filter(function (el) { return !el.disabled && el.offsetParent !== null; });
	}

	function open() {
		var root = document.getElementById('pzh-root');
		if (!root) return;
		lastFocus = document.activeElement;
		applyChrome();
		render();
		root.classList.add('on');
		if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
		var first = focusables()[0];
		if (first) first.focus();
	}

	function close() {
		var root = document.getElementById('pzh-root');
		if (root) root.classList.remove('on');
		if (lastFocus && lastFocus.focus) {
			try { lastFocus.focus(); } catch (e) { /* element gone */ }
		}
		lastFocus = null;
		var canvas = document.getElementById('gameCanvas');
		if (canvas && isPlaying() && canvas.requestPointerLock) {
			try { canvas.requestPointerLock(); } catch (e) { /* not allowed here */ }
		}
	}

	var lastToggle = 0;

	function toggle() {
		var root = document.getElementById('pzh-root');
		if (!root) return;
		// A click that lands twice in the same beat (pointer-lock release emits a
		// second one) must not open and instantly close the hub.
		var now = Date.now();
		if (now - lastToggle < 300) return;
		lastToggle = now;
		if (root.classList.contains('on')) close();
		else open();
	}

	var toastTimer = null;
	function flashToast(text) {
		var el = document.getElementById('pzh-toast');
		if (!el) return;
		el.textContent = text;
		el.classList.add('on');
		clearTimeout(toastTimer);
		toastTimer = setTimeout(function () { el.classList.remove('on'); }, 1600);
	}

	function playEmote(emote) {
		var flash = document.getElementById('pzh-emote-flash');
		if (!flash) return;
		flash.innerHTML = '<div class="burst">' + ico(emote.ico, 46, emote.color) + esc(emote.name.toUpperCase()) + '</div>';
		flash.classList.remove('on');
		void flash.offsetWidth;
		flash.classList.add('on');
		setTimeout(function () { flash.classList.remove('on'); }, 2200);
	}

	function addFriend(raw) {
		var name = String(raw || '').trim().replace(/^@/, '');
		state.addError = '';
		if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) {
			state.addError = 'Usernames are 3-16 letters, numbers or underscores.';
			render();
			return;
		}
		if (accountName() && name.toLowerCase() === accountName().toLowerCase()) {
			state.addError = 'You cannot add yourself.';
			render();
			return;
		}
		if (friends().some(function (f) { return String(f.name).toLowerCase() === name.toLowerCase(); })) {
			state.addError = name + ' is already on your friends list.';
			render();
			return;
		}
		saveAccount(function (acc) {
			acc.friends = Array.isArray(acc.friends) ? acc.friends : [];
			acc.friends.push({ name: name, state: 'offline', skin: null, addedAt: Date.now() });
		});
		render();
		flashToast('ADDED ' + name.toUpperCase());
	}

	function removeFriend(name) {
		saveAccount(function (acc) {
			acc.friends = (acc.friends || []).filter(function (f) {
				return String(f.name).toLowerCase() !== String(name).toLowerCase();
			});
		});
		render();
		flashToast('REMOVED ' + String(name).toUpperCase());
	}

	function go(to) {
		if (to === 'launcher') { window.location.href = '/launcher/'; return; }
		if (to === 'mods-page') { window.location.href = '/launcher/#mods'; return; }
		if (to === 'settings-page') { close(); window.location.href = '/launcher/'; return; }
		if (to === 'socials') {
			close();
			if (window.PretzelSocials) window.PretzelSocials.open();
			else flashToast('SOCIALS LIVE IN THE LAUNCHPAD');
			return;
		}
		if (to === 'messages' || to === 'friends-drawer') {
			close();
			if (window.PretzelMessages) window.PretzelMessages.open(to === 'friends-drawer' ? 'friends' : 'messages');
			else flashToast('MESSAGES LIVE IN THE LAUNCHPAD');
		}
	}

	function renderBar() {
		var name = accountName() || 'Guest';
		return '<button id="pzh-account" type="button" title="Pretzel hub">' +
			'<img src="https://mc-heads.net/avatar/' + encodeURIComponent(name) + '/16" alt="" onerror="this.remove()">' +
			'<span>' + esc(name) + '</span></button>' +
			'<button id="pzh-chain" type="button" title="Link Socials">' + ico('link', 12) + '</button>';
	}

	function wire() {
		if (window.__pzhWired) return;
		window.__pzhWired = true;
		style();

		var root = document.createElement('div');
		root.id = 'pzh-root';
		root.setAttribute('data-theme', themeObject().id);
		document.body.appendChild(root);

		var pill = document.createElement('button');
		pill.id = 'pzh-pill';
		pill.type = 'button';
		pill.innerHTML = ico('star', 10) + ' HUB';
		pill.addEventListener('click', toggle);
		document.body.appendChild(pill);

		// Small account chip with the chain next to it, like the launchpad bar.
		var bar = document.createElement('div');
		bar.id = 'pzh-bar';
		bar.innerHTML = renderBar();
		bar.addEventListener('click', function (event) {
			if (event.target.closest('#pzh-chain')) {
				if (window.PretzelSocials) window.PretzelSocials.open();
				else flashToast('LINK SOCIALS IS IN THE LAUNCHPAD');
				return;
			}
			if (event.target.closest('#pzh-account')) toggle();
		});
		document.body.appendChild(bar);

		var toast = document.createElement('div');
		toast.id = 'pzh-toast';
		document.body.appendChild(toast);

		var flash = document.createElement('div');
		flash.id = 'pzh-emote-flash';
		document.body.appendChild(flash);

		applyChrome();

		root.addEventListener('submit', function (event) {
			event.preventDefault();
			if (event.target.closest('[data-add]')) {
				var friend = event.target.querySelector('input[name="name"]');
				addFriend(friend ? friend.value : '');
				return;
			}
			if (event.target.closest('[data-mod-add]')) {
				var mod = event.target.querySelector('input[name="mod"]');
				installMod(mod ? mod.value : '');
			}
		});

		root.addEventListener('input', function (event) {
			if (event.target && event.target.id === 'pzh-friend-q') {
				state.query = event.target.value;
				renderFriendsList();
			}
		});

		root.addEventListener('click', function (event) {
			if (event.target.closest('[data-pzh="close"]') || event.target === root) { close(); return; }

			var button = event.target.closest('[data-pzh]');
			if (!button) return;
			var action = button.getAttribute('data-pzh');
			var id = button.getAttribute('data-id');
			var view = button.getAttribute('data-view');

			if (action === 'nav') {
				state.view = view || 'home';
				state.addError = '';
				state.modError = '';
				render();
				return;
			}
			if (action === 'emote') {
				var emote = EMOTES.filter(function (e) { return e.id === id; })[0];
				if (emote) toggleEmote(emote);
				return;
			}
			if (action === 'chat') {
				var person = button.getAttribute('data-name');
				close();
				if (window.PretzelMessages && person) window.PretzelMessages.chat(person);
				else flashToast('MESSAGES LIVE IN THE LAUNCHPAD');
				return;
			}
			if (action === 'unfriend') { removeFriend(button.getAttribute('data-name')); return; }
			if (action === 'go') { go(button.getAttribute('data-to')); return; }
			if (action === 'theme') { setPref('theme', id); flashToast(String(id).toUpperCase() + ' THEME'); return; }
			if (action === 'pref') {
				setPref(button.getAttribute('data-key'), button.getAttribute('data-value') === 'on');
				return;
			}
			if (action === 'mod-toggle') {
				if (modStorage()) modStorage().toggle(id);
				render();
				return;
			}
			if (action === 'mod-remove') {
				if (modStorage()) modStorage().remove(id).then(render);
				return;
			}
			if (action === 'reset') {
				var p = prefs();
				p.all[p.key] = Object.assign({}, DEFAULTS);
				write(HUB_KEY, p.all);
				applyChrome();
				render();
				flashToast('HUB SETTINGS RESET');
			}
		});

		function moveFocus(step) {
			var list = focusables();
			if (!list.length) return;
			var index = list.indexOf(document.activeElement);
			if (index < 0) index = step > 0 ? -1 : 0;
			var next = (index + step + list.length) % list.length;
			list[next].focus();
		}

		function typing() {
			var el = document.activeElement;
			return Boolean(el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
		}

		// Right Shift is the hub key while a world or server is loaded, and the
		// event is consumed so the game does not read it as sneak. While the hub
		// is open the game gets no keys at all, so the player never walks off.
		window.addEventListener('keydown', function (event) {
			var open = root.classList.contains('on');
			if (event.code === 'ShiftRight' && (isPlaying() || open)) {
				event.preventDefault();
				event.stopPropagation();
				if (!event.repeat) toggle();
				return;
			}
			if (!open) return;
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				close();
				return;
			}
			if (typing()) {
				// Let the caret and normal editing keys work in a text field.
				event.stopPropagation();
				return;
			}
			if (event.key === 'Tab') {
				event.preventDefault();
				event.stopPropagation();
				moveFocus(event.shiftKey ? -1 : 1);
				return;
			}
			if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
				event.preventDefault();
				event.stopPropagation();
				moveFocus(1);
				return;
			}
			if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
				event.preventDefault();
				event.stopPropagation();
				moveFocus(-1);
				return;
			}
			event.stopPropagation();
		}, true);

		window.addEventListener('keyup', function (event) {
			if (event.code === 'ShiftRight' && (isPlaying() || root.classList.contains('on'))) {
				event.preventDefault();
				event.stopPropagation();
				return;
			}
			if (root.classList.contains('on')) event.stopPropagation();
		}, true);

		window.PretzelHub = {
			open: open,
			close: close,
			toggle: toggle,
			emotes: EMOTES,
			themes: THEMES,
			settings: function () { return prefs().mine; },
			installMod: installMod
		};
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
	else wire();
})();
