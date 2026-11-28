// --- 1. LETTERBOXD (Title & Image) ---
const letterboxdRSS = 'https://letterboxd.com/Artuur_H/rss/';
const rss2jsonUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(letterboxdRSS)}`;

fetch(rss2jsonUrl)
    .then(response => response.json())
    .then(data => {
        if (data.items && data.items.length > 0) {
            const latestFilm = data.items[0];

            const titleEl = document.getElementById('letterboxd-title');
            titleEl.textContent = latestFilm.title;
            titleEl.classList.remove('is-loading');

            const imgMatch = latestFilm.description.match(/src="([^"]+)"/);
            if (imgMatch && imgMatch[1]) {
                const imgElement = document.getElementById('letterboxd-img');
                imgElement.src = imgMatch[1];
                imgElement.classList.remove('is-loading');
                imgElement.style.display = 'block';
            } else {
                document.getElementById('letterboxd-img').classList.remove('is-loading');
            }
        } else {
            const titleEl = document.getElementById('letterboxd-title');
            titleEl.textContent = 'Nothing recent';
            titleEl.classList.remove('is-loading');
            document.getElementById('letterboxd-img').classList.remove('is-loading');
        }
    })
    .catch(error => {
        console.error('Error fetching Letterboxd:', error);
        const titleEl = document.getElementById('letterboxd-title');
        titleEl.textContent = 'See on Letterboxd ↗';
        titleEl.classList.remove('is-loading');
        document.getElementById('letterboxd-img').classList.remove('is-loading');
    });


// --- 2. LAST.FM (Top artist this week) ---
const lastfmUsername = 'Artuur_-';
const lastfmApiKey = 'a9b87172fb563505996c4ba2dcbcbe73';
const lastfmUrl = `https://ws.audioscrobbler.com/2.0/?method=user.gettopalbums&user=${lastfmUsername}&period=7day&api_key=${lastfmApiKey}&format=json&limit=1`;

if (lastfmApiKey !== 'YOUR_API_KEY_HERE') {
    fetch(lastfmUrl)
        .then(response => response.json())
        .then(data => {
            const artistEl = document.getElementById('lastfm-artist');
            const imgElement = document.getElementById('lastfm-img');

            if (data.topalbums && data.topalbums.album.length > 0) {
                const topAlbum = data.topalbums.album[0];

                artistEl.textContent = `${topAlbum.name} by ${topAlbum.artist.name}`;
                artistEl.classList.remove('is-loading');

                const imgData = topAlbum.image.find(img => img.size === 'extralarge') || topAlbum.image[topAlbum.image.length - 1];

                if (imgData && imgData['#text']) {
                    imgElement.src = imgData['#text'];
                    imgElement.classList.remove('is-loading');
                    imgElement.style.display = 'block';
                } else {
                    imgElement.classList.remove('is-loading');
                }
            } else {
                artistEl.textContent = 'Nothing this week';
                artistEl.classList.remove('is-loading');
                imgElement.classList.remove('is-loading');
            }
        })
        .catch(error => {
            console.error('Error fetching Last.fm:', error);
            const artistEl = document.getElementById('lastfm-artist');
            artistEl.textContent = 'See on last.fm ↗';
            artistEl.classList.remove('is-loading');
            document.getElementById('lastfm-img').classList.remove('is-loading');
        });
} else {
    const artistEl = document.getElementById('lastfm-artist');
    artistEl.textContent = 'See on last.fm ↗';
    artistEl.classList.remove('is-loading');
    document.getElementById('lastfm-img').classList.remove('is-loading');
}

// --- 3. STORYGRAPH (Fetched from local JSON built by GitHub Actions) ---
fetch('./storygraph.json')
    .then(response => {
        if (!response.ok) throw new Error('Data not found');
        return response.json();
    })
    .then(data => {
        const titleEl = document.getElementById('storygraph-title');
        titleEl.textContent = data.title;
        titleEl.classList.remove('is-loading');

        if (data.image) {
            const imgElement = document.getElementById('storygraph-img');
            imgElement.src = data.image;
            imgElement.classList.remove('is-loading');
            imgElement.style.display = 'block';
        } else {
            document.getElementById('storygraph-img').classList.remove('is-loading');
        }
    })
    .catch(error => {
        console.log('Storygraph scraper hasn\'t run yet:', error);
        const titleEl = document.getElementById('storygraph-title');
        titleEl.textContent = 'See on Storygraph ↗';
        titleEl.classList.remove('is-loading');
        document.getElementById('storygraph-img').classList.remove('is-loading');
    });

/*
 * Collage photo rotation.
 *
 * Every few seconds one of the photo frames in the hero (figure.photo) cross-fades to another
 * of my photographs that isn't currently on screen. Add photos to PHOTOS below; `place` is optional
 * and shows as a small caption chip on the frame.
 */
(function () {
    'use strict';

    var PHOTOS = [
        { src: 'images/GameBoyBrussel.png', place: 'Brussels · Game Boy Camera' },
        { src: 'images/MaltaChurch.jpg',    place: 'Malta' },
        { src: 'images/Sea.JPG' },
        { src: 'images/FloodFlower.JPG' },
        { src: 'images/FranceCat.jpg',      place: 'France' },
        { src: 'images/Diepenbeek.jpg',     place: 'Diepenbeek' },
        { src: 'images/ScaryBird.JPG' },
        { src: 'images/Flower.jpg' },
        { src: 'images/Bench.PNG' },
        { src: 'images/AlsoABird.JPG' },
        { src: 'images/DogSea.JPG' },
        { src: 'images/SeaDog.JPG' },
        { src: 'images/Bird.JPG' },
        { src: 'images/Poppy.jpg' }
    ];
    var INTERVAL = 3500; // ms between swaps
    var FADE = 1200;     // must match .photo img transition in style.css

    var frames = Array.prototype.slice.call(document.querySelectorAll('.hero .photo'));
    if (!frames.length) return;

    function byPath(src) {
        for (var i = 0; i < PHOTOS.length; i++) if (PHOTOS[i].src === src) return PHOTOS[i];
        return { src: src };
    }

    function setChip(frame, photo) {
        var chip = frame.querySelector('.chip');
        if (!photo.place) { if (chip) chip.remove(); return; }
        if (!chip) { chip = document.createElement('span'); chip.className = 'chip'; frame.appendChild(chip); }
        chip.textContent = photo.place;
    }

    frames.forEach(function (f) { setChip(f, byPath(f.dataset.photo)); });

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (PHOTOS.length <= frames.length) return;

    var last = null;
    var busy = false;

    function swap() {
        if (busy || document.hidden) return;
        var shown = frames.map(function (f) { return f.dataset.photo; });
        var pool = PHOTOS.filter(function (p) { return shown.indexOf(p.src) === -1; });
        var candidates = frames.filter(function (f) { return f !== last && !f.matches(':hover'); });
        if (!pool.length || !candidates.length) return;

        var frame = candidates[Math.floor(Math.random() * candidates.length)];
        var photo = pool[Math.floor(Math.random() * pool.length)];
        busy = true;

        var next = new Image();
        next.alt = '';
        next.className = 'incoming';
        next.onload = function () {
            var old = frame.querySelectorAll('img');
            setChip(frame, photo);
            frame.insertBefore(next, frame.querySelector('.chip'));
            frame.dataset.photo = photo.src;
            requestAnimationFrame(function () {
                requestAnimationFrame(function () { next.classList.remove('incoming'); });
            });
            setTimeout(function () {
                old.forEach(function (o) { o.remove(); });
                busy = false;
            }, FADE);
            last = frame;
        };
        next.onerror = function () { busy = false; };
        next.src = photo.src;
    }

    setInterval(swap, INTERVAL);
})();
