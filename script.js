/*
 * Artuur Heidbüchel: home page behaviour.
 *
 *   1. header and reveal-on-scroll
 *   2. F1 model: the race-by-race chart on the monitor
 *   3. live data: ListenBrainz, Letterboxd (via rss2json), Storygraph (JSON built by a GitHub Action)
 *   4. project video, copy address
 *
 * The room in the introduction is three still pictures: dusk, the globe lamp on, the desk lamp on as well.
 * Everything coming from a third party is written with textContent / attributes,
 * never innerHTML. No cookies, no storage, no analytics.
 */
(function () {
    'use strict';

    var $ = function (s, r) { return (r || document).querySelector(s); };
    var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* tiny DOM builder: h('a', {href: x, class: 'y'}, 'text', childNode) */
    function h(tag, attrs) {
        var node = document.createElement(tag);
        if (attrs) Object.keys(attrs).forEach(function (k) {
            var v = attrs[k];
            if (v === null || v === undefined || v === false) return;
            if (k === 'class') node.className = v;
            else if (k === 'text') node.textContent = v;
            else node.setAttribute(k, v);
        });
        for (var i = 2; i < arguments.length; i++) {
            var c = arguments[i];
            if (c === null || c === undefined) continue;
            node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
        }
        return node;
    }

    function setText(id, text) {
        var n = document.getElementById(id);
        if (!n) return;
        n.textContent = text;
        n.classList.remove('loading');
    }

    function fetchWithTimeout(url, ms) {
        var ctrl = 'AbortController' in window ? new AbortController() : null;
        var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, ms || 9000) : null;
        return fetch(url, ctrl ? { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' } : undefined)
            .then(function (res) {
                if (timer) clearTimeout(timer);
                if (!res.ok) throw new Error(url + ' → HTTP ' + res.status);
                return res;
            });
    }
    function getJSON(url) { return fetchWithTimeout(url).then(function (r) { return r.json(); }); }
    function getText(url) { return fetchWithTimeout(url).then(function (r) { return r.text(); }); }

    function daysAgo(date) {
        var d = Math.floor((Date.now() - date.getTime()) / 86400000);
        if (!(d >= 0)) return '';
        if (d === 0) return 'today';
        if (d === 1) return 'yesterday';
        if (d < 31) return d + ' days ago';
        return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    // feeds escape their text ("Pride &amp; Prejudice"); a parsed document is never attached to the page
    function plain(text) {
        return new DOMParser().parseFromString(String(text || ''), 'text/html').documentElement.textContent;
    }

    function message(list, text) {
        list.textContent = '';
        list.appendChild(h('li', { class: 'cards-msg', text: text }));
    }

    // one item on a shelf: cover, title, subtitle, and a short figure
    function card(link, src, title, sub, figure, figureLabel) {
        var img = src ? h('img', { src: src, alt: '', loading: 'lazy' }) : null;
        if (img) img.addEventListener('error', function () { img.remove(); });
        return h('li', null, h('a', { href: link, target: '_blank', rel: 'noopener noreferrer' },
            h('span', { class: 'cover' }, img),
            h('span', { class: 't', text: title }), h('span', { class: 's', text: sub }),
            figure ? h('span', { class: 'n', role: figureLabel ? 'img' : null, 'aria-label': figureLabel, text: figure }) : null));
    }

    /* =====================================================================
       1. header, reveal
       ===================================================================== */
    function seen(nodes, margin, fn) {
        if (!('IntersectionObserver' in window)) { nodes.forEach(fn); return; }
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); fn(e.target); } });
        }, { rootMargin: margin });
        nodes.forEach(function (n) { io.observe(n); });
    }
    function markIn(n) { n.classList.add('in'); }
    seen($$('.reveal'), '0px 0px -12% 0px', markIn);

    // canvases in the room are drawn at least at twice their size, so small type stays readable
    function fit(canvas) {
        var ratio = Math.max(2, window.devicePixelRatio || 1), w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
        if (w && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
        return w;
    }

    // The monitor on the right: an editor in which this very file is being typed.
    function editor(canvas) {
        var ROWS = 17, KINDS = [
            ['#71857a', /^\/\/.*/], ['#e9b46c', /^'(?:\\.|[^'\\])*'/], ['#ef7f63', /^(?:var|function|return|if|else|for|new|typeof|true|false|null)\b/],
            ['#8fc7a4', /^[A-Za-z_$][\w$]*(?=\()/], ['#e7dccb', /^[\w$]+/], ['#9fb0a5', /^[^\w$'\/]+|^./]
        ];
        var pen = canvas.getContext('2d'), lines = [], row = 0, col = 0, next = 0;
        function draw() {
            if (!fit(canvas)) return;
            var w = canvas.width, h = canvas.height;
            var step = h / (ROWS + 2), top = Math.max(0, row - ROWS + 4), size = step * 0.86, unit;
            pen.fillStyle = '#131a17'; pen.fillRect(0, 0, w, h);
            pen.font = size + 'px ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace'; pen.textBaseline = 'middle';
            unit = pen.measureText('0').width;
            for (var i = top; i <= row && i < lines.length; i++) {
                var y = (i - top + 1.5) * step, x = unit * 6, text = i === row ? lines[i].slice(0, col) : lines[i];
                if (i === row) { pen.fillStyle = '#1f2a25'; pen.fillRect(0, y - step / 2, w, step); }
                pen.fillStyle = '#4d5f55'; pen.fillText(String(i + 1), unit * 1.5, y);
                while (text) {
                    var kind = KINDS.find(function (k) { return k[1].test(text); }), part = text.match(kind[1])[0];
                    pen.fillStyle = kind[0]; pen.fillText(part, x, y); x += unit * part.length; text = text.slice(part.length);
                }
                if (i === row) { pen.fillStyle = '#f2cfae'; pen.fillRect(x, y - step * 0.42, Math.max(1, unit * 0.5), step * 0.84); }
            }
        }
        window.fetch('script.js').then(function (r) { return r.ok ? r.text() : ''; }).then(function (text) {
            lines = text.split('\n'); row = Math.min(lines.length - 1, 118); col = lines[row].length; draw();
        }).catch(function () {});
        window.addEventListener('resize', draw);
        return {
            type: function (now) {
                if (now < next || !lines.length) return;
                if (col < lines[row].length) { col = Math.max(col + 1, lines[row].search(/\S/)); next = now + 35 + Math.random() * 70; }
                else { row = row + 1 < lines.length ? row + 1 : 20; col = 0; next = now + 160 + Math.random() * 420; }
                draw();
            }
        };
    }

    // The monitor on the left: the F1 model's results, the same races as in the chart under "Selected work".
    function results(canvas) {
        var pen = canvas.getContext('2d'), races = [];
        function draw() {
            if (!fit(canvas)) return;
            var w = canvas.width, h = canvas.height, pad = w * 0.06, foot = h * 0.88, tall = h * 0.66;
            pen.fillStyle = '#131a17'; pen.fillRect(0, 0, w, h);
            pen.fillStyle = '#24312a';
            for (var i = 0; i < 4; i++) pen.fillRect(pad, foot - tall * i / 3, w - 2 * pad, Math.max(1, h / 240));
            if (!races.length) return;
            var worst = Math.max.apply(null, races.map(function (r) { return +r.mae_positions; })), step = (w - 2 * pad) / races.length;
            races.forEach(function (r, n) {
                var high = tall * r.mae_positions / worst;
                pen.fillStyle = r.winner_hit === '1' ? '#37a58a' : '#cf7f2a';
                pen.fillRect(pad + n * step, foot - high, Math.max(1, step * 0.62), high);
            });
            pen.fillStyle = '#e7dccb'; pen.textBaseline = 'middle'; pen.font = '500 ' + h * 0.072 + 'px "Mona Sans", sans-serif';
            pen.fillText('Average error per race', pad, h * 0.11);
        }
        window.addEventListener('resize', draw);
        draw();
        return { show: function (list) { races = list; draw(); } };
    }

    // The two needles on the amplifier. They lean and fall back the way a level meter does.
    function needles(canvas) {
        var pen = canvas.getContext('2d'), at = [0.3, 0.3], to = [0.5, 0.5], next = 0;
        function draw() {
            if (!fit(canvas)) return;
            var w = canvas.width, h = canvas.height, one = w * 0.4747;
            pen.clearRect(0, 0, w, h);
            at.forEach(function (v, i) {
                var left = i * (w - one), angle = -0.85 + 1.7 * v, x = left + one / 2, y = h * 1.12, r = h * 0.94;
                pen.save(); pen.beginPath(); pen.rect(left, 0, one, h); pen.clip();
                pen.fillStyle = 'rgba(255, 226, 170, .5)'; pen.fillRect(left, 0, one, h);
                pen.lineWidth = h * 0.035; pen.strokeStyle = 'rgba(40, 30, 24, .55)';
                pen.beginPath(); pen.arc(x, y, r * 0.86, -Math.PI / 2 - 0.85, -Math.PI / 2 + 0.45); pen.stroke();
                pen.strokeStyle = '#b22d22'; pen.beginPath(); pen.arc(x, y, r * 0.86, -Math.PI / 2 + 0.45, -Math.PI / 2 + 0.85); pen.stroke();
                pen.lineWidth = h * 0.05; pen.strokeStyle = '#1c1713';
                pen.beginPath(); pen.moveTo(x, y); pen.lineTo(x + Math.sin(angle) * r, y - Math.cos(angle) * r); pen.stroke();
                pen.restore();
            });
        }
        window.addEventListener('resize', draw);
        draw();
        return {
            move: function (now, dt) {
                if (now > next) { var beat = 0.3 + Math.random() * 0.45; to = [beat + Math.random() * 0.12, beat + Math.random() * 0.12]; next = now + 180 + Math.random() * 260; }
                at = at.map(function (v, i) { return v + (to[i] - v) * Math.min(1, dt * (to[i] > v ? 11 : 4)); });
                draw();
            }
        };
    }

    var desk = results($('#screen-f1'));

    // The evening starts at dusk. Once the pictures are ready the globe lamp goes on, then the desk lamp.
    (function room() {
        var room = $('#room'), button = $('#switch'), still = window.matchMedia('(prefers-reduced-motion: reduce)');
        var last = 0, seen = true, queued = false, code = editor($('#screen-code')), amp = needles($('#meters'));
        function frame(now) {
            queued = false;
            if (!seen || still.matches) return;
            var dt = Math.min(50, now - last) / 1000; last = now;
            code.type(now); amp.move(now, dt);
            go();
        }
        function go() { if (!queued) { queued = true; window.requestAnimationFrame(frame); } }
        function wake() { last = performance.now(); if (!still.matches) go(); }

        button.hidden = false;
        button.addEventListener('click', function () { button.setAttribute('aria-pressed', String(!room.classList.toggle('off'))); });
        still.addEventListener('change', wake);
        if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { seen = e[0].isIntersecting; if (seen) wake(); }).observe(room);
        Promise.all($$('.shot', room).map(function (i) { return i.decode().catch(function () {}); })).then(function () {
            window.setTimeout(function () { room.classList.add('ready'); wake(); }, 600);
        });
    }());

    // The words are cut out of the picture of the painted wall, so each needs to know where it stands on it.
    (function paint() {
        var walls = $$('.hero'), tall = window.matchMedia('(max-aspect-ratio: 1/1)'), coat = new Image();
        function place() {
            walls.forEach(function (hero) {
                var wall = $('.stage', hero).getBoundingClientRect();
                $$('.name, .statement, .mail, .actions > *', hero).forEach(function (n) {
                    var b = n.getBoundingClientRect();
                    n.style.setProperty('--px', (wall.left - b.left).toFixed(1) + 'px'); n.style.setProperty('--py', (wall.top - b.top).toFixed(1) + 'px');
                    n.style.setProperty('--pw', wall.width.toFixed(1) + 'px'); n.style.setProperty('--ph', wall.height.toFixed(1) + 'px');
                });
            });
        }
        coat.onload = function () { place(); walls.forEach(function (hero) { $('.hero-text', hero).classList.add('painted'); }); };
        coat.onerror = function () { if (/avif$/.test(coat.src)) coat.src = coat.src.replace(/avif$/, 'webp'); };
        coat.src = 'images/room/' + (tall.matches ? 'tall' : 'wide') + '-paint.avif';
        window.addEventListener('resize', place);
        if (document.fonts) document.fonts.ready.then(place);
    }());

    (function header() {
        var bar = $('#bar'), name = $('.name'), links = $$('.bar-nav a');
        var sections = links.map(function (a) { return $(a.getAttribute('href')); });
        var queued = false;
        function update() {
            queued = false;
            bar.classList.toggle('past-hero', $('#hero').getBoundingClientRect().bottom < bar.offsetHeight);
            bar.classList.toggle('past-name', name.getBoundingClientRect().bottom < bar.offsetHeight);
            var line = window.innerHeight * 0.4, current = -1;
            sections.forEach(function (s, i) { var b = s.getBoundingClientRect(); if (b.top < line && b.bottom > line) current = i; });
            if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = links.length - 1;
            links.forEach(function (a, i) {
                if (i === current) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
            });
        }
        function queue() { if (!queued) { queued = true; requestAnimationFrame(update); } }
        window.addEventListener('scroll', queue, { passive: true });
        window.addEventListener('resize', queue);
        update();
    })();

    /* =====================================================================
       2. F1 model
       ===================================================================== */
    var F1 = 'https://raw.githubusercontent.com/ArtuurHeidbuchel/F1-Prediction-Model/main/output/';

    function parseCSV(text) {
        var rows = [], row = [], f = '', q = false;
        for (var i = 0; i < text.length; i++) {
            var c = text[i];
            if (q) {
                if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
                else f += c;
            } else if (c === '"') q = true;
            else if (c === ',') { row.push(f); f = ''; }
            else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
            else if (c !== '\r') f += c;
        }
        if (f || row.length) { row.push(f); rows.push(row); }
        rows = rows.filter(function (r) { return r.length > 1 || r[0] !== ''; });
        if (!rows.length) return [];
        var head = rows.shift();
        return rows.map(function (r) {
            var o = {};
            head.forEach(function (k, j) { o[k] = r[j]; });
            return o;
        });
    }
    function xgboost(r) { return r.model === 'xgboost'; }

    // every race the model was scored on: height is its average error, a green line means it picked the winner.
    // For assistive technology and the keyboard the whole chart is one slider that steps through the races.
    function drawRaces(races) {
        var plot = $('#races-plot');
        var worst = Math.max.apply(null, races.map(function (r) { return +r.mae_positions; }));
        var rounds = Math.max.apply(null, races.map(function (r) { return +r.round; }));
        var seasons = races.map(function (r) { return r.season; }).filter(function (y, i, a) { return a.indexOf(y) === i; });
        var at = races.length - 1;

        plot.textContent = '';
        plot.style.setProperty('--ref', 3 / worst);      // the guide line at three places
        seasons.forEach(function (year) {
            var bars = h('div', { class: 'season-bars' });
            for (var n = 1; n <= rounds; n++) bars.appendChild(h('span', { class: 'race' }));
            races.forEach(function (r, i) {
                if (r.season !== year) return;
                var slot = bars.children[r.round - 1], mark = h('i');
                mark.style.setProperty('--e', +r.mae_positions / worst);
                mark.style.setProperty('--n', r.round);
                if (r.winner_hit === '1') slot.classList.add('hit');
                slot.appendChild(mark);
                slot.dataset.i = i;
                r.slot = slot;
            });
            bars.appendChild(h('span', { class: 'season-ref', text: '3' }));
            plot.appendChild(h('div', { class: 'season', 'aria-hidden': 'true' }, h('span', { class: 'season-y', text: year }), bars));
        });

        function show(i) {
            races[at].slot.classList.remove('on');
            at = Math.max(0, Math.min(races.length - 1, i));
            var r = races[at], err = (+r.mae_positions).toFixed(1) + ' places';
            r.slot.classList.add('on');
            $('#rr-name').textContent = r.race_name + ', ' + r.season;
            $('#rr-pred').textContent = r.predicted_winner;
            $('#rr-won').textContent = r.actual_winner;
            $('#rr-err').textContent = err;
            plot.setAttribute('aria-valuenow', at + 1);
            plot.setAttribute('aria-valuetext', r.race_name + ' ' + r.season + '. Predicted ' + r.predicted_winner +
                ', won by ' + r.actual_winner + '. Off by ' + err + ' on average.');
        }
        plot.tabIndex = 0;
        plot.setAttribute('role', 'slider');
        plot.setAttribute('aria-label', 'Race');
        plot.setAttribute('aria-valuemin', 1);
        plot.setAttribute('aria-valuemax', races.length);
        plot.addEventListener('keydown', function (e) {
            var to = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, Home: 0, End: races.length - 1 }[e.key];
            if (to === undefined) return;
            e.preventDefault();
            show(to);
        });
        function point(e) {
            var best = null, gap = Infinity;
            $$('.race[data-i]', plot).forEach(function (slot) {
                var b = slot.getBoundingClientRect();
                var dx = Math.abs(b.left + b.width / 2 - e.clientX), dy = Math.max(b.top - e.clientY, e.clientY - b.bottom - 16, 0);
                if (dx + dy * 10 < gap) { gap = dx + dy * 10; best = slot; }
            });
            if (best) show(+best.dataset.i);
        }
        plot.addEventListener('pointermove', point);
        plot.addEventListener('pointerdown', point);

        $('#races-read').hidden = false;
        show(at);
        void plot.offsetHeight;      // paint the lines at zero height once, so they can grow
        seen([$('#races')], '0px 0px -25% 0px', markIn);
    }

    // the screen in the room shows the results too, so they are loaded straight away
    (function () {
        function load(url) {
            return getText(url).then(function (csv) {
                var races = parseCSV(csv).filter(function (r) { return xgboost(r) && r.actual_winner && +r.mae_positions > 0; })
                    .sort(function (a, b) { return a.season - b.season || a.round - b.round; });
                if (!races.length) throw new Error('no races');
                desk.show(races);
                drawRaces(races);
            });
        }
        // backtest_races.csv next to this page is a saved copy, for when GitHub can't be reached
        load(F1 + 'backtest_races.csv')
            .catch(function (err) { console.warn('F1 races, using the saved copy:', err.message); return load('backtest_races.csv'); })
            .catch(function (err) {
                console.warn('F1 races:', err.message);
                $('#races-msg').textContent = 'The race results couldn’t be loaded. They are on the live predictions page.';
            });
    }());

    /* =====================================================================
       3. live data
       ===================================================================== */

    // --- ListenBrainz (public API, no key). Everything is counted from the raw listens of
    // the past seven days, because their own weekly statistics are only recalculated now and then
    var LB_USER = 'ArtuurHeidbuchel';
    var LB_LISTENS = 'https://api.listenbrainz.org/1/user/' + encodeURIComponent(LB_USER) + '/listens';
    var WEEK = 7 * 86400;

    // the data is ListenBrainz's, but the links go to last.fm
    function lastfmAlbum(artist, album) {
        var part = function (s) { return encodeURIComponent(s).replace(/%20/g, '+'); };
        return 'https://www.last.fm/music/' + part(artist) + '/' + part(album);
    }

    // sizes the Cover Art Archive offers: 250, 500, 1200
    function coverArt(art, size) {
        return art ? 'https://coverartarchive.org/release/' + art.release + '/' + art.id + '-' + size + '.jpg' : '';
    }

    function parseListen(l) {
        var t = l.track_metadata || {}, m = t.mbid_mapping || {};
        var first = m.artists && m.artists[0] && m.artists[0].artist_credit_name;
        return {
            at: l.listened_at,
            track: t.track_name || '',
            artist: t.artist_name || '',
            album: t.release_name || '',
            albumArtist: (t.additional_info && t.additional_info.release_artist_name) || first || t.artist_name || '',
            art: m.caa_id && m.caa_release_mbid ? { id: m.caa_id, release: m.caa_release_mbid } : null
        };
    }

    function getListens(query) {
        return getJSON(LB_LISTENS + query).then(function (data) {
            return ((data.payload && data.payload.listens) || []).map(parseListen)
                .sort(function (a, b) { return b.at - a.at; });
        });
    }

    // most played first; on a tie, whichever was played most recently
    function rank(listens, keyOf) {
        var groups = new Map();
        listens.forEach(function (l) {
            var key = keyOf(l).toLowerCase(), g = groups.get(key);
            if (!g) groups.set(key, g = { top: l, plays: 0, art: null });
            g.plays++;
            g.art = g.art || l.art;
        });
        return Array.from(groups.values()).sort(function (a, b) { return b.plays - a.plays || b.top.at - a.top.at; });
    }

    function playCount(n) { return n + (n === 1 ? ' play' : ' plays'); }

    function relTime(d) {
        var m = Math.round((Date.now() - d.getTime()) / 60000);
        if (m < 1) return 'just now';
        if (m < 60) return m + ' min ago';
        var hrs = Math.round(m / 60);
        if (hrs < 24) return hrs + (hrs === 1 ? ' hour ago' : ' hours ago');
        return daysAgo(d);
    }

    // grouped by title alone: the same album is often credited to slightly different artists
    // the most played album also leans against the wall in the room at the top
    function putOnLedge(src) {
        if (src) $$('.sleeve').forEach(function (sleeve) {
            sleeve.addEventListener('load', function () { sleeve.hidden = false; });
            sleeve.src = src;
        });
    }
    function showAlbums(listens) {
        var chart = $('#chart');
        var albums = rank(listens.filter(function (l) { return l.album; }), function (l) { return l.album; });
        if (!albums.length) return message(chart, 'No albums played this week.');
        chart.textContent = '';
        putOnLedge(coverArt(albums[0].art, 500));
        albums.slice(0, 3).forEach(function (a) {
            chart.appendChild(card(lastfmAlbum(a.top.albumArtist, a.top.album), coverArt(a.art, 500), a.top.album, a.top.albumArtist, playCount(a.plays)));
        });
    }

    // under the heading: the song of the week; if nothing was played twice, whatever was played last
    function lastPlayed(l) { setText('song', 'Last played, ' + relTime(new Date(l.at * 1000)) + ': ' + l.track); }

    getListens('?count=1000&min_ts=' + (Math.floor(Date.now() / 1000) - WEEK))
        .then(function (week) {
            showAlbums(week);
            var song = rank(week, function (l) { return l.track + '\n' + l.artist; })[0];
            if (song && song.plays > 1) return setText('song', 'Song of the week: ' + song.top.track);
            if (song) return lastPlayed(week[0]);
            return getListens('?count=1').then(function (l) { if (l.length) lastPlayed(l[0]); });
        })
        .catch(function (err) {
            console.warn('ListenBrainz:', err.message);
            if ($('#chart .cards-msg')) message($('#chart'), 'Nothing to show from ListenBrainz right now.');
        });

    // --- Letterboxd (RSS → JSON via rss2json)
    var LB_RSS = 'https://letterboxd.com/Artuur_H/rss/';
    getJSON('https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(LB_RSS))
        .then(function (data) {
            var films = (data.items || []).filter(function (it) { return /^https:\/\/letterboxd\.com\/.*\/film\//.test(it.link || ''); }).slice(0, 3);
            if (!films.length) throw new Error('no diary entries');
            var diary = $('#diary');
            diary.textContent = '';
            films.forEach(function (it) {
                // "Film Title, 2000 - ★★★★½"
                var title = plain(it.title);
                var m = /^(.*), (\d{4})(?: - ([★½]+))?\s*$/.exec(title) || [];
                var poster = /<img[^>]+src="([^"]+)"/.exec(it.description || '');
                var when = it.pubDate ? new Date(it.pubDate.replace(' ', 'T') + 'Z') : null;
                var sub = [m[2], when && !isNaN(when) ? 'seen ' + when.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''];
                diary.appendChild(card(it.link, poster ? poster[1] : '', m[1] || title, sub.filter(Boolean).join(', '), m[3], m[3] ? starsLabel(m[3]) : null));
            });
        })
        .catch(function (err) {
            console.warn('Letterboxd:', err.message);
            message($('#diary'), 'The diary couldn’t be loaded. It’s on Letterboxd.');
        });

    function starsLabel(s) {
        var n = (s.match(/★/g) || []).length + (s.indexOf('½') > -1 ? 0.5 : 0);
        return 'Rated ' + n + ' out of 5';
    }

    // --- Storygraph (storygraph.json is written by .github/workflows/storygraph.yml)
    getJSON('./storygraph.json')
        .then(function (book) {
            if (!book || !book.title) throw new Error('empty');
            var cut = book.title.lastIndexOf(' by ');
            var title = cut > 0 ? book.title.slice(0, cut) : book.title;
            var shelf = $('#book');
            shelf.textContent = '';
            shelf.appendChild(card('https://app.thestorygraph.com/profile/artuur_heidbuchel', book.image, title, cut > 0 ? book.title.slice(cut + 4) : ''));
        })
        .catch(function (err) {
            console.warn('Storygraph:', err.message);
            message($('#book'), 'The current book couldn’t be loaded. It’s on Storygraph.');
        });

    /* =====================================================================
       4. project video, copy address
       ===================================================================== */

    // plays while it is on screen, unless the visitor paused it or prefers less motion
    (function video() {
        var v = $('#cg-video'), btn = $('#cg-toggle');
        if (!v) return;
        var wanted = !reduceMotion;
        function label() { btn.textContent = v.paused ? 'Play' : 'Pause'; btn.setAttribute('aria-label', (v.paused ? 'Play' : 'Pause') + ' the recording'); }
        function play() { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
        btn.hidden = false;
        label();
        v.addEventListener('play', label);
        v.addEventListener('pause', label);
        btn.addEventListener('click', function () { wanted = v.paused; if (wanted) play(); else v.pause(); });
        if ('IntersectionObserver' in window) new IntersectionObserver(function (entries) {
            if (!entries[0].isIntersecting) v.pause(); else if (wanted) play();
        }, { threshold: 0.35 }).observe(v);
    })();

    // on a phone the desk shows one monitor at a time; the buttons under it slide to either one
    (function deskTabs() {
        var view = $('.desk-view'), tabs = $('#desk-tabs'), buttons = $$('button', tabs);
        function end() { return view.scrollWidth - view.clientWidth; }
        function mark() {
            var film = end() > 1 && view.scrollLeft > end() / 2;
            buttons.forEach(function (b, i) { b.setAttribute('aria-pressed', String(film === (i === 1))); });
            $('#work').classList.toggle('film-shown', film);
        }
        buttons.forEach(function (b, i) {
            b.addEventListener('click', function () { view.scrollTo({ left: i ? end() : 0, behavior: reduceMotion ? 'auto' : 'smooth' }); });
        });
        view.addEventListener('scroll', mark, { passive: true });
        window.addEventListener('resize', mark);
        tabs.hidden = false;
        mark();
    })();

    (function copyAddress() {
        var btn = $('#copy');
        if (!navigator.clipboard) return;
        btn.hidden = false;
        btn.addEventListener('click', function () {
            navigator.clipboard.writeText('artuur.heidbuchel@protonmail.com').then(function () {
                btn.textContent = 'Address copied';
                setTimeout(function () { btn.textContent = 'Copy address'; }, 2400);
            }).catch(function () {});
        });
    })();
})();
