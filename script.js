/*
 * Artuur Heidbüchel: home page behaviour.
 *
 *   1. reveal-on-scroll
 *   2. the hero wall: photographs (from the #photos list), live posters, photo rotation
 *   3. live data: ListenBrainz, Letterboxd (via rss2json), Storygraph (JSON built by a
 *      GitHub Action), GitHub (last push), F1 model backtest and next race
 *   4. project video play/pause, photo viewer
 *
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

    // hello, devtools
    if (window.console && console.log) {
        console.log('%cArtuur Heidbüchel%c\nCurious how this page works? It is plain HTML, CSS and JavaScript:\nhttps://github.com/ArtuurHeidbuchel/artuurheidbuchel.github.io',
            'font: 600 22px "Literata", Georgia, serif; color: #1c1713', 'font: 12px "DM Mono", monospace; color: #5b4f46');
    }

    /* =====================================================================
       1. reveal
       ===================================================================== */
    var reveals = $$('.reveal');
    if ('IntersectionObserver' in window && !reduceMotion) {
        var rio = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) {
                if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); }
            });
        }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
        reveals.forEach(function (n) { rio.observe(n); });
    } else {
        reveals.forEach(function (n) { n.classList.add('in'); });
    }

    /* =====================================================================
       2. the wall
       ===================================================================== */
    var PHOTOS = [];
    try { PHOTOS = JSON.parse($('#photos').textContent); } catch (e) { console.warn('photo list:', e.message); }
    var byId = {};
    PHOTOS.forEach(function (p, i) {
        p.index = i;
        p.pixel = !!p.src;                       // the Game Boy picture: shown as-is, never resampled
        p.full = p.src || 'images/web/' + p.id + '-lg.webp';
        byId[p.id] = p;
    });

    function photoImg(photo, post) {
        var img = new Image();
        img.decoding = 'async';
        img.alt = photo.alt || '';
        if (photo.pixel) {
            img.src = photo.src;
        } else {
            img.sizes = Math.max(160, Math.round(post.getBoundingClientRect().width || 240)) + 'px';
            img.srcset = 'images/web/' + photo.id + '-480.webp 480w, images/web/' + photo.id + '-960.webp 960w';
            img.src = 'images/web/' + photo.id + '-480.webp';
        }
        return img;
    }

    function setTag(post, text) {
        var tag = $('.tag', post);
        if (!text) { if (tag) post.removeChild(tag); return; }
        if (!tag) { tag = h('span', { class: 'tag' }); post.appendChild(tag); }
        tag.textContent = text;
    }

    function labelPhoto(post, photo) {
        post.dataset.photo = photo.id;
        post.setAttribute('aria-label', 'View photograph: ' + photo.alt + (photo.place ? ', ' + photo.place : ''));
        setTag(post, photo.place);
    }

    $$('.wall .photo').forEach(function (post) {
        var p = byId[post.dataset.photo];
        if (!p) { post.hidden = true; return; }
        post.appendChild(photoImg(p, post));
        labelPhoto(post, p);
    });

    function paintLive(id, src, alt, fallbackSrc) {
        var img = document.getElementById(id);
        if (!img || !src) return;
        var post = img.closest('.post');
        var probe = new Image();
        probe.onload = function () {
            img.alt = alt || '';
            img.src = src;
            img.hidden = false;
        };
        probe.onerror = function () {
            if (fallbackSrc && fallbackSrc !== src) return paintLive(id, fallbackSrc, alt);
            liveFailed(id, post.getAttribute('aria-label').split(', on ')[1] || 'Open');
        };
        probe.src = src;
    }

    // a live poster whose feed failed (or has no image) becomes a small typographic card instead
    function liveFailed(id, label) {
        var img = document.getElementById(id);
        if (!img || !img.hidden) return;
        var post = img.closest('.post');
        post.classList.add('failed');
        post.setAttribute('data-fallback', label + ' ↗');
    }

    // --- photo rotation: every few seconds one photo post cross-fades to another photograph
    (function rotate() {
        if (reduceMotion) return;
        var posts = $$('.wall .photo:not(.gb)');
        var pool = PHOTOS.filter(function (p) { return p.wall !== false; });
        if (pool.length <= posts.length) return;
        var last = null, busy = false;

        setInterval(function () {
            if (busy || document.hidden) return;
            var shown = posts.map(function (f) { return f.dataset.photo; });
            var free = pool.filter(function (p) { return shown.indexOf(p.id) === -1; });
            var candidates = posts.filter(function (f) { return f !== last && !f.matches(':hover') && f !== document.activeElement; });
            if (!free.length || !candidates.length) return;
            var post = candidates[Math.floor(Math.random() * candidates.length)];
            var photo = free[Math.floor(Math.random() * free.length)];
            busy = true;

            var img = photoImg(photo, post);
            img.className = 'incoming';
            img.onload = function () {
                var old = $$('img', post);
                post.insertBefore(img, $('.tag', post));
                labelPhoto(post, photo);
                requestAnimationFrame(function () {
                    requestAnimationFrame(function () { img.classList.remove('incoming'); });
                });
                setTimeout(function () {
                    old.forEach(function (o) { if (o.parentNode) o.parentNode.removeChild(o); });
                    busy = false;
                }, 1150);
                last = post;
            };
            img.onerror = function () { busy = false; };
        }, 4500);
    })();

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

    function chartMessage(text) {
        var chart = $('#chart');
        chart.textContent = '';
        chart.appendChild(h('li', { class: 'chart-empty', text: text }));
    }

    function showAlbums(listens) {
        var albums = rank(listens.filter(function (l) { return l.album; }), function (l) { return l.album + '\n' + l.albumArtist; });
        if (!albums.length) {
            setText('cap-album', 'See on last.fm ↗');
            liveFailed('wall-album', 'last.fm');
            chartMessage('No albums played this week.');
            return;
        }
        var top = albums[0];
        setText('cap-album', top.top.album + ' · ' + top.top.albumArtist);
        if (top.art) paintLive('wall-album', coverArt(top.art, 500), 'Album art: ' + top.top.album + ', ' + top.top.albumArtist);
        else liveFailed('wall-album', 'last.fm');

        var chart = $('#chart');
        chart.textContent = '';
        albums.slice(0, 5).forEach(function (a) {
            var thumb = a.art ? h('img', { src: coverArt(a.art, 250), alt: '', loading: 'lazy', width: 44, height: 44 }) : null;
            if (thumb) thumb.addEventListener('error', function () { thumb.hidden = true; });
            chart.appendChild(h('li', null,
                h('a', { href: lastfmAlbum(a.top.albumArtist, a.top.album), target: '_blank', rel: 'noopener noreferrer' },
                    h('span', { class: 'th' }, thumb),
                    h('span', { class: 'al' }, h('b', { text: a.top.album }), h('span', { text: a.top.albumArtist })),
                    h('span', { class: 'pc', text: playCount(a.plays) }))));
        });
    }

    function deck(state, title, artist, art) {
        var pic = $('#sleeve-img');
        setText('playing-state', state);
        setText('playing-track', title);
        setText('playing-artist', artist);
        $('#sleeve-txt').textContent = title;
        if (art) {
            pic.addEventListener('error', function () { pic.hidden = true; }, { once: true });
            pic.src = coverArt(art, 500); pic.alt = 'Artwork: ' + title + ', ' + artist; pic.hidden = false;
        }
        $('#sleeve').setAttribute('aria-label', state + ': ' + title + ' by ' + artist + ', on last.fm');
    }

    function deckEmpty() {
        setText('playing-state', 'Listening');
        setText('playing-track', 'See on last.fm');
    }

    function lastPlayed(l) {
        deck('Last played, ' + relTime(new Date(l.at * 1000)), l.track, l.artist, l.art);
    }

    // the record on the deck is the song of the week; if nothing was played twice
    // (or at all) this week, it is whatever was played last
    getListens('?count=1000&min_ts=' + (Math.floor(Date.now() / 1000) - WEEK))
        .then(function (week) {
            showAlbums(week);
            var song = rank(week, function (l) { return l.track + '\n' + l.artist; })[0];
            if (song && song.plays > 1) return deck('Song of the week, ' + playCount(song.plays), song.top.track, song.top.artist, song.art);
            if (song) return lastPlayed(week[0]);
            return getListens('?count=1').then(function (l) { if (l.length) lastPlayed(l[0]); else deckEmpty(); });
        })
        .catch(function (err) {
            console.warn('ListenBrainz:', err.message);
            if ($('#cap-album').classList.contains('loading')) {
                setText('cap-album', 'See on last.fm ↗');
                liveFailed('wall-album', 'last.fm');
                chartMessage('Nothing to show from ListenBrainz right now.');
            }
            deckEmpty();
        });

    function relTime(d) {
        var m = Math.round((Date.now() - d.getTime()) / 60000);
        if (m < 1) return 'just now';
        if (m < 60) return m + ' min ago';
        var hrs = Math.round(m / 60);
        if (hrs < 24) return hrs + (hrs === 1 ? ' hour ago' : ' hours ago');
        return daysAgo(d);
    }

    // --- Letterboxd (RSS → JSON via rss2json)
    var LB_RSS = 'https://letterboxd.com/Artuur_H/rss/';
    getJSON('https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(LB_RSS))
        .then(function (data) {
            var films = (data.items || []).filter(function (it) { return /\/film\//.test(it.link || ''); }).map(function (it) {
                // "Film Title, 2000 - ★★★★½"
                var m = /^(.*), (\d{4})(?: - ([★½]+))?\s*$/.exec(it.title || '');
                var poster = /<img[^>]+src="([^"]+)"/.exec(it.description || '');
                var when = it.pubDate ? new Date(it.pubDate.replace(' ', 'T') + 'Z') : null;
                return {
                    title: m ? m[1] : it.title,
                    year: m ? m[2] : '',
                    stars: m && m[3] ? m[3] : '',
                    link: it.link,
                    poster: poster ? poster[1] : '',
                    when: when && !isNaN(when) ? when : null
                };
            });
            if (!films.length) throw new Error('no diary entries');
            var f = films[0];
            setText('cap-film', f.title + (f.year ? ' (' + f.year + ')' : ''));
            if (f.poster) paintLive('wall-film', f.poster, 'Poster: ' + f.title);
            else liveFailed('wall-film', 'Letterboxd');

            var diary = $('#diary');
            diary.textContent = '';
            films.slice(0, 4).forEach(function (film) {
                var img = film.poster ? h('img', { src: film.poster, alt: 'Poster: ' + film.title, loading: 'lazy' }) : null;
                if (img) img.addEventListener('error', function () { img.remove(); });
                diary.appendChild(h('li', null,
                    h('a', { href: film.link, target: '_blank', rel: 'noopener noreferrer' },
                        h('span', { class: 'poster' }, img),
                        h('span', { class: 'film-t', text: film.title }),
                        h('span', { class: 'film-m' },
                            h('span', { text: [film.year, film.when ? film.when.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''].filter(Boolean).join(' · ') }),
                            film.stars ? h('span', { class: 'stars', 'aria-label': starsLabel(film.stars), text: film.stars }) : null))));
            });
        })
        .catch(function (err) {
            console.warn('Letterboxd:', err.message);
            setText('cap-film', 'See on Letterboxd ↗');
            liveFailed('wall-film', 'Letterboxd');
            var diary = $('#diary');
            diary.textContent = '';
            diary.appendChild(h('li', { class: 'diary-empty', text: 'Couldn\'t load the diary. It\'s on Letterboxd.' }));
        });

    function starsLabel(s) {
        var n = (s.match(/★/g) || []).length + (s.indexOf('½') > -1 ? 0.5 : 0);
        return 'Rated ' + n + ' out of 5';
    }

    // --- Storygraph (storygraph.json is written by .github/workflows/storygraph.yml)
    fetchWithTimeout('./storygraph.json').then(function (r) { return r.json(); })
        .then(function (book) {
            if (!book || !book.title) throw new Error('empty');
            var cut = book.title.lastIndexOf(' by ');
            var title = cut > 0 ? book.title.slice(0, cut) : book.title;
            var author = cut > 0 ? book.title.slice(cut + 4) : '';
            setText('cap-book', title + (author ? ' · ' + author : ''));
            setText('book-title', title);
            setText('book-author', author);
            if (!book.image) liveFailed('wall-book', 'Storygraph');
            if (book.image) {
                paintLive('wall-book', book.image, 'Cover: ' + title);
                var b = $('#book-img');
                b.src = book.image; b.alt = 'Cover: ' + title; b.hidden = false;
            }
        })
        .catch(function (err) {
            console.warn('Storygraph:', err.message);
            setText('cap-book', 'See on Storygraph ↗');
            setText('book-title', 'See on Storygraph');
            liveFailed('wall-book', 'Storygraph');
        });

    // --- GitHub: when this site was last pushed
    getJSON('https://api.github.com/repos/ArtuurHeidbuchel/artuurheidbuchel.github.io')
        .then(function (site) {
            if (!site.pushed_at) return;
            var upd = $('#updated');
            upd.textContent = '';
            upd.append(new Date(site.pushed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + '. ',
                h('a', { class: 'ln', href: site.html_url, target: '_blank', rel: 'noopener noreferrer', text: 'Source' }));
        })
        .catch(function (err) { console.warn('GitHub:', err.message); });

    // --- F1 model: backtest numbers from the model repo's published output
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
    getText('https://raw.githubusercontent.com/ArtuurHeidbuchel/F1-Prediction-Model/main/output/backtest_summary.csv')
        .then(function (csv) {
            var x = parseCSV(csv).filter(function (r) { return r.model === 'xgboost' && r.scope === 'all'; })[0];
            if (!x || !x.races) return;
            var val = function (v, suffix) { return (v === undefined || v === '') ? '—' : v + (suffix || ''); };
            setText('f1-win', val(x.winner_hit_rate, '%'));
            setText('f1-pod', val(x.podium_hit_rate, '%'));
            setText('f1-mae', val(x.mae_positions));
            setText('f1-races', val(x.races));
            if (x.generated_at) setText('f1-age', ', updated ' + daysAgo(new Date(x.generated_at)));
            $('#f1-stats').hidden = false;
            $('#f1-src').hidden = false;
        })
        .catch(function (err) { console.warn('F1 backtest:', err.message); });

    // --- F1 model: the next race, its circuit (dot-matrix, from the F1 page's own renderer) and the predicted podium
    function loadScript(src) {
        return new Promise(function (resolve, reject) {
            var sc = document.createElement('script');
            sc.src = src; sc.onload = resolve; sc.onerror = function () { reject(new Error(src + ' failed')); };
            document.head.appendChild(sc);
        });
    }
    (function f1Screen() {
        var screen = $('#f1-screen');
        if (!screen || !('IntersectionObserver' in window)) return;
        var BASE = 'https://raw.githubusercontent.com/ArtuurHeidbuchel/F1-Prediction-Model/main/output/';

        function showScreen(race) {
            screen.hidden = false;
            screen.closest('.media').classList.add('has-screen');
            // the circuit renderer is the F1 page's; only load it when it's needed
            return (window.F1_CIRCUITS ? Promise.resolve() : loadScript('circuits.js'))
                .then(function () { return window.TrackDisplay ? null : loadScript('track-display.js'); })
                .then(function () { if (window.TrackDisplay) TrackDisplay.show(race); });
        }

        // no upcoming race: show the last one that was run, with its real podium
        function offSeason() {
            return getText(BASE + 'backtest_races.csv').then(function (csv) {
                var last = parseCSV(csv).filter(function (r) { return r.model === 'xgboost' && r.actual_podium; })
                    .sort(function (a, b) { return b.season - a.season || b.round - a.round; })[0];
                if (!last) return;   // nothing to show: keep the screenshot
                $('#f1-race-lbl').textContent = 'Last race';
                $('#f1-race').textContent = last.race_name;
                $('#f1-when').textContent = last.season + ' season, round ' + last.round;
                $('#f1-pick-lbl').textContent = 'Podium';
                last.actual_podium.split('|').forEach(function (name, i) {
                    $('#f1-podium').appendChild(h('span', { class: 'f1-p' }, h('b', { text: 'P' + (i + 1) }), ' ' + name));
                });
                // this file has no circuit column, but the race name identifies the usual finale (Abu Dhabi)
                return showScreen({ circuit_name: last.race_name });
            });
        }

        var io = new IntersectionObserver(function (entries) {
            if (!entries[0].isIntersecting) return;
            io.disconnect();
            getText(BASE + 'next_race.csv').then(function (csv) {
                var next = parseCSV(csv)[0];
                if (!next || !next.race_name) return offSeason();
                $('#f1-race').textContent = next.race_name;
                var date = new Date(next.race_date + 'T' + (next.race_time_utc || '12:00:00Z'));
                var place = [next.circuit_name, next.country].filter(Boolean).join(', ');
                var days = Math.ceil((date - Date.now()) / 86400000);
                $('#f1-when').textContent = place + (isNaN(date) ? '' : ' · ' + date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) +
                    (days > 1 ? ' · in ' + days + ' days' : days === 1 ? ' · tomorrow' : ''));
                var podium = $('#f1-podium');
                var podiumDone = next.status === 'predicted'
                    ? getText(BASE + 'predictions.csv').then(function (pcsv) {
                        var rows = parseCSV(pcsv).filter(function (r) { return r.model === 'xgboost'; })
                            .sort(function (a, b) { return a.predicted_position - b.predicted_position; }).slice(0, 3);
                        rows.forEach(function (r, i) {
                            podium.appendChild(h('span', { class: 'f1-p' }, h('b', { text: 'P' + (i + 1) }), ' ' + r.driver_name));
                        });
                        if (!rows.length) throw new Error('no prediction rows');
                    })
                    : Promise.resolve().then(function () {
                        $('#f1-pick-lbl').textContent = 'Prediction';
                        podium.appendChild(h('span', { class: 'f1-p', text: next.status === 'awaiting_qualifying' ? 'Waiting for qualifying to set the grid.' : 'No prediction yet.' }));
                    });
                return podiumDone.then(function () {
                    return showScreen(next);
                });
            }).catch(function (err) { console.warn('F1 next race:', err.message); });
        }, { rootMargin: '300px 0px' });
        io.observe(screen.closest('.media'));
    })();

    /* =====================================================================
       4. project video + photo viewer
       ===================================================================== */
    (function video() {
        var v = $('#cg-video');
        if (!v || reduceMotion || !('IntersectionObserver' in window)) return;
        new IntersectionObserver(function (entries) {
            if (entries[0].isIntersecting) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
            else v.pause();
        }, { threshold: 0.35 }).observe(v);
    })();

    (function lightbox() {
        var dlg = $('#lightbox');
        if (!dlg || typeof dlg.showModal !== 'function' || !PHOTOS.length) return;
        var img = $('#lb-img'), cap = $('#lb-cap'), num = $('#lb-num');
        var idx = 0, opener = null;

        function show(i) {
            idx = (i + PHOTOS.length) % PHOTOS.length;
            var p = PHOTOS[idx];
            img.removeAttribute('srcset');
            img.classList.toggle('pix', p.pixel);
            if (!p.pixel) {
                img.sizes = '92vw';
                img.srcset = 'images/web/' + p.id + '-960.webp 960w, ' + p.full + ' ' + p.w + 'w';
            }
            img.src = p.pixel ? p.full : 'images/web/' + p.id + '-960.webp';
            img.alt = p.alt;
            cap.textContent = p.alt + (p.place ? ', ' + p.place : '');
            num.textContent = (idx + 1) + ' / ' + PHOTOS.length;
        }

        $$('.wall .photo').forEach(function (post) {
            post.addEventListener('click', function () {
                var p = byId[post.dataset.photo];
                if (!p) return;
                opener = post;
                show(p.index);
                dlg.showModal();
            });
        });
        dlg.addEventListener('close', function () { if (opener && opener.isConnected) opener.focus(); });
        $('#lb-prev').addEventListener('click', function () { show(idx - 1); });
        $('#lb-next').addEventListener('click', function () { show(idx + 1); });
        $('#lb-close').addEventListener('click', function () { dlg.close(); });
        dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
        dlg.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowLeft') { e.preventDefault(); show(idx - 1); }
            if (e.key === 'ArrowRight') { e.preventDefault(); show(idx + 1); }
        });
        var x0 = null;
        dlg.addEventListener('pointerdown', function (e) { x0 = e.clientX; });
        dlg.addEventListener('pointerup', function (e) {
            if (x0 === null || e.pointerType === 'mouse') return;
            var dx = e.clientX - x0; x0 = null;
            if (Math.abs(dx) > 50) show(idx + (dx < 0 ? 1 : -1));
        });
    })();
})();
