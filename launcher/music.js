// Pretzel Client - launchpad background music.
//
// YouTube does not expose a plain audio URL, so this is the official embedded
// player, opened as a compact card in the corner. Nothing starts until the user
// presses the note button (browsers block autoplay), and the choice to play is
// remembered in pretzel.music.v1 for the next visit. The game's own music is a
// separate Java sound system and is not affected by this control.
(function () {
	'use strict';

	var KEY = 'pretzel.music.v1';
	var VIDEO = 'K3gTsUzt3fA';
	var LIST = 'PLKaYZpRTqkNiA5vLz3s7mWDAOEjF8TCCW';

	var button = null;
	var card = null;
	var playing = false;

	function read() {
		try {
			return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
		} catch (e) { return {}; }
	}

	function write(on) {
		try { localStorage.setItem(KEY, JSON.stringify({ on: Boolean(on) })); } catch (e) { /* quota */ }
	}

	function style() {
		if (document.getElementById('music-style')) return;
		var css = '' +
			'#musicBtn.on{color:var(--gold-soft);border-color:rgba(var(--gold-rgb),.55);background:rgba(var(--gold-rgb),.12)}' +
			'.music-card{position:fixed;right:16px;bottom:16px;z-index:140;display:none;width:min(300px,calc(100vw - 32px));' +
				'background:#0d1016;border:1px solid rgba(var(--gold-rgb),.35);border-radius:12px;box-shadow:0 18px 50px rgba(0,0,0,.65);overflow:hidden}' +
			'.music-card.on{display:block}' +
			'.music-head{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #1e232e;' +
				'font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:var(--gold-soft)}' +
			'.music-head span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
			'.music-head button{background:none;border:0;color:#8b93a0;font-size:15px;line-height:1;padding:0 2px;cursor:pointer}' +
			'.music-head button:hover{color:#fff}' +
			'.music-frame{position:relative;aspect-ratio:16/9;background:#000}' +
			'.music-frame iframe{position:absolute;inset:0;width:100%;height:100%;border:0}' +
			'.music-note{margin:0;padding:7px 10px 9px;color:#6d7683;font-size:9.5px;line-height:1.5}' +
			'@media (max-width:620px){.music-card{right:10px;bottom:10px;width:240px}}';
		var tag = document.createElement('style');
		tag.id = 'music-style';
		tag.textContent = css;
		document.head.appendChild(tag);
	}

	function ensureCard() {
		if (card) return;
		style();
		card = document.createElement('div');
		card.className = 'music-card';
		card.id = 'music-card';
		card.innerHTML =
			'<div class="music-head">' +
				'<span>Pretzel radio</span>' +
				'<button type="button" data-music="close" aria-label="Stop music">&times;</button>' +
			'</div>' +
			'<div class="music-frame"><iframe title="Pretzel background music" allow="autoplay; encrypted-media" ' +
				'referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>' +
			'<p class="music-note">YouTube playlist in the background. The game\'s built-in music is separate.</p>';
		document.body.appendChild(card);
		card.addEventListener('click', function (event) {
			if (event.target.closest('[data-music="close"]')) stop();
		});
	}

	function start() {
		ensureCard();
		var frame = card.querySelector('iframe');
		frame.src = 'https://www.youtube.com/embed/' + VIDEO +
			'?autoplay=1&loop=1&playlist=' + VIDEO + '&list=' + LIST + '&index=1&rel=0';
		card.classList.add('on');
		playing = true;
		setButton(true);
		write(true);
	}

	function stop() {
		if (card) {
			card.classList.remove('on');
			var frame = card.querySelector('iframe');
			if (frame) frame.src = 'about:blank';
		}
		playing = false;
		setButton(false);
		write(false);
	}

	function setButton(on) {
		if (!button) return;
		button.classList.toggle('on', on);
		button.setAttribute('aria-pressed', on ? 'true' : 'false');
		button.title = on
			? 'Background music on - click to stop'
			: 'Background music (YouTube playlist) - click to play';
	}

	function wire() {
		button = document.getElementById('musicBtn');
		if (!button) return;
		button.innerHTML = '&#9834;';
		button.addEventListener('click', function () {
			if (playing) stop();
			else start();
		});
		// Remember the intent, but never autoplay: browsers require a gesture. The
		// button stays off until an iframe actually exists, so it never claims to be
		// playing when nothing is loaded.
		setButton(false);
		if (read().on) button.title = 'Resume background music (YouTube playlist) - click to play';
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
	else wire();
})();
