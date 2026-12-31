/*
 * Einmaleins – Reise ins All
 *
 * Endless climbing game for practising the multiplication tables.
 * A question is shown at the top, three answer platforms float one tile
 * up-left, straight up and up-right from the player. Swipe left / up /
 * right (or arrow keys, or tap an answer) to jump to the matching
 * platform. After every jump the camera re-centers the player horizontally;
 * the rows above stay visually fixed while the world below trails away.
 * The world constantly scrolls down, so slow answers make you sink.
 *
 * The climb leads through the real atmospheric layers with realistic
 * altitude readouts (Troposphäre 0-12 km, Stratosphäre 12-50 km,
 * Mesosphäre 50-85 km, Ionosphäre 85-600 km, Exosphäre 600-10.000 km),
 * then past the moon (384.400 km), the planets at their real distances,
 * into the Milky Way (light-years) and endlessly beyond. Each zone takes
 * about twice as many jumps as in the previous version.
 *
 * Questions are generated dynamically: plausible distractors, shuffled
 * answer positions, and a practice bag that repeats questions answered
 * wrongly more often.
 */
'use strict';

// Mode from URL: 1..10 = single table, anything else = all tables.
var urlParams = new URLSearchParams(window.location.search);
var MODE = parseInt(urlParams.get('data'), 10);
if (isNaN(MODE)) MODE = 0;
var DEBUG = urlParams.get('debug') === '1';

window.addEventListener('load', function () {

    // ---------------------------------------------------------------- utils
    var PI2 = Math.PI * 2;
    var LY = 9.461e15; // metres per light-year

    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function mod(n, m) { return ((n % m) + m) % m; }
    function randInt(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
    function smooth01(t) { return t * t * (3 - 2 * t); }
    function smoothstep(a, b, x) { return smooth01(clamp((x - a) / (b - a), 0, 1)); }

    function shuffle(arr) {
        for (var i = arr.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
        }
        return arr;
    }

    // German number format: dot thousands, comma decimals, no trailing ",0".
    function deNum(v, dec) {
        var s = Math.abs(v).toFixed(dec);
        var parts = s.split('.');
        if (dec > 0 && /^0+$/.test(parts[1])) dec = 0;
        var intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
        return (v < 0 ? '-' : '') + (dec > 0 ? intPart + ',' + parts[1] : intPart);
    }

    // Realistic altitude readout with automatic units (German).
    function formatAlt(m) {
        if (m < 1000) return deNum(Math.round(m), 0) + ' m';
        var km = m / 1000;
        if (km < 1e6) {
            return (km < 100 ? deNum(Math.round(km * 10) / 10, 1) : deNum(Math.round(km), 0)) + ' km';
        }
        if (km < 1e9) {
            var v = km / 1e6;
            return deNum(v, v < 10 ? 2 : (v < 100 ? 1 : 0)) + ' Mio. km';
        }
        if (km < 5e12) {
            var v2 = km / 1e9;
            return deNum(v2, v2 < 10 ? 2 : (v2 < 100 ? 1 : 0)) + ' Mrd. km';
        }
        var ly = m / LY;
        return deNum(ly, ly < 100 ? 1 : 0) + ' Lichtjahre';
    }

    function parseColor(c) {
        if (c.charAt(0) === '#') {
            return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)];
        }
        var m = c.match(/(\d+)\D+(\d+)\D+(\d+)/);
        return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)];
    }

    function lerpColor(c1, c2, t) {
        var a = parseColor(c1), b = parseColor(c2);
        return 'rgb(' + Math.round(lerp(a[0], b[0], t)) + ',' +
            Math.round(lerp(a[1], b[1], t)) + ',' +
            Math.round(lerp(a[2], b[2], t)) + ')';
    }

    function rgbToHsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        var max = Math.max(r, g, b), min = Math.min(r, g, b);
        var h = 0, s = 0, l = (max + min) / 2;
        if (max !== min) {
            var d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
            else if (max === g) h = (b - r) / d + 2;
            else h = (r - g) / d + 4;
            h /= 6;
        }
        return [h, s, l];
    }

    function hslToRgb(h, s, l) {
        if (s === 0) { var v = Math.round(l * 255); return [v, v, v]; }
        var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        var p = 2 * l - q;
        function hue2rgb(t) {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1 / 6) return p + (q - p) * 6 * t;
            if (t < 1 / 2) return q;
            if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
            return p;
        }
        return [Math.round(hue2rgb(h + 1 / 3) * 255), Math.round(hue2rgb(h) * 255), Math.round(hue2rgb(h - 1 / 3) * 255)];
    }

    function hueRotate(color, deg) {
        var rgb = parseColor(color);
        var hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
        var h = (hsl[0] + deg / 360) % 1;
        if (h < 0) h += 1;
        var out = hslToRgb(h, hsl[1], hsl[2]);
        return 'rgb(' + out[0] + ',' + out[1] + ',' + out[2] + ')';
    }

    function loadNum(key, def) {
        try {
            var v = parseInt(window.localStorage.getItem(key), 10);
            return isNaN(v) ? def : v;
        } catch (e) { return def; }
    }
    function saveNum(key, v) {
        try { window.localStorage.setItem(key, String(v)); } catch (e) {}
    }
    function loadStr(key, def) {
        try {
            var v = window.localStorage.getItem(key);
            return v === null ? def : v;
        } catch (e) { return def; }
    }
    function saveStr(key, v) {
        try { window.localStorage.setItem(key, v); } catch (e) {}
    }

    // ---------------------------------------------------------------- dom
    var canvas, ctx;
    var hudEl, questionEl, scoreEl, altitudeEl, zoneNameEl, comboEl, comboStatEl;
    var zoneProgressFill, zoneBanner, zoneBannerName, zoneBannerSub, hintEl;
    var overlayStart, overlayPause, overlayOver;
    var modeLabel, bestStart, bestOver;
    var overTitle, overMessage, overScore, overAltitude, overCombo;
    var btnMute, playerImg, music1, music2;
    var levelButtons = [];

    function cacheDom() {
        canvas = document.getElementById('game');
        ctx = canvas.getContext('2d');
        hudEl = document.getElementById('hud');
        questionEl = document.getElementById('question');
        scoreEl = document.getElementById('score');
        altitudeEl = document.getElementById('altitude');
        zoneNameEl = document.getElementById('zoneName');
        comboEl = document.getElementById('combo');
        comboStatEl = document.getElementById('comboStat');
        zoneProgressFill = document.getElementById('zoneProgressFill');
        zoneBanner = document.getElementById('zoneBanner');
        zoneBannerName = document.getElementById('zoneBannerName');
        zoneBannerSub = document.getElementById('zoneBannerSub');
        hintEl = document.getElementById('hint');
        overlayStart = document.getElementById('overlayStart');
        overlayPause = document.getElementById('overlayPause');
        overlayOver = document.getElementById('overlayOver');
        modeLabel = document.getElementById('modeLabel');
        bestStart = document.getElementById('bestStart');
        bestOver = document.getElementById('bestOver');
        overTitle = document.getElementById('overTitle');
        overMessage = document.getElementById('overMessage');
        overScore = document.getElementById('overScore');
        overAltitude = document.getElementById('overAltitude');
        overCombo = document.getElementById('overCombo');
        btnMute = document.getElementById('btnMute');
        playerImg = document.getElementById('einstein');
        music1 = document.getElementById('music1');
        music2 = document.getElementById('music2');
        levelButtons = document.querySelectorAll('.level-btn');
    }

    function show(el) { el.classList.remove('hidden'); }
    function hide(el) { el.classList.add('hidden'); }

    // ---------------------------------------------------------------- audio
    var audioCtx = null, masterGain = null;
    var muted = false;

    function ensureAudio() {
        try {
            if (!audioCtx) {
                var AC = window.AudioContext || window.webkitAudioContext;
                if (!AC) return;
                audioCtx = new AC();
                masterGain = audioCtx.createGain();
                masterGain.gain.value = 0.5;
                masterGain.connect(audioCtx.destination);
            }
            if (audioCtx.state === 'suspended') audioCtx.resume();
        } catch (e) {}
    }

    function beep(freq, dur, type, vol, slideTo, delay) {
        if (!audioCtx || muted) return;
        try {
            var t0 = audioCtx.currentTime + (delay || 0);
            var osc = audioCtx.createOscillator();
            var g = audioCtx.createGain();
            osc.type = type || 'sine';
            osc.frequency.setValueAtTime(freq, t0);
            if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            osc.connect(g);
            g.connect(masterGain);
            osc.start(t0);
            osc.stop(t0 + dur + 0.05);
        } catch (e) {}
    }

    var sfx = {
        click: function () { beep(520, 0.06, 'square', 0.05); },
        jump: function () { beep(300, 0.14, 'sine', 0.06, 640); },
        correct: function (combo) {
            var f = 620 * Math.pow(2, Math.min(combo, 12) / 12);
            beep(f, 0.09, 'triangle', 0.12);
            beep(f * 1.5, 0.12, 'triangle', 0.1, null, 0.07);
        },
        wrong: function () { beep(200, 0.28, 'sawtooth', 0.09, 110); },
        zone: function () {
            var notes = [523, 659, 784, 1047];
            for (var i = 0; i < notes.length; i++) beep(notes[i], 0.12, 'triangle', 0.1, null, i * 0.09);
        },
        over: function () { beep(392, 0.5, 'sawtooth', 0.09, 130); }
    };

    var musicSwitched = false;

    function currentTrack() { return musicSwitched ? music2 : music1; }

    function playMusic() {
        var m = currentTrack();
        try {
            m.volume = muted ? 0 : 0.35;
            var p = m.play();
            if (p && typeof p.catch === 'function') p.catch(function () {});
        } catch (e) {}
    }
    function pauseMusic() {
        try { music1.pause(); music2.pause(); } catch (e) {}
    }
    function switchMusic() {
        // At 100 jumps: move to the second track (if not already there).
        if (musicSwitched) return;
        musicSwitched = true;
        try {
            music1.pause();
            music2.currentTime = 0;
        } catch (e) {}
        playMusic();
    }
    // When a track has played through completely, alternate to the other one
    // so the music never stops (track 1 -> track 2 -> track 1 -> ...).
    function onTrackEnded() {
        musicSwitched = !musicSwitched;
        var m = currentTrack();
        var other = musicSwitched ? music1 : music2;
        try {
            other.pause();
            m.currentTime = 0;
        } catch (e) {}
        if (state === State.PLAYING) playMusic();
    }
    function applyMute() {
        try {
            music1.volume = muted ? 0 : 0.35;
            music2.volume = muted ? 0 : 0.35;
        } catch (e) {}
        btnMute.classList.toggle('muted', muted);
    }
    function toggleMute() {
        muted = !muted;
        saveStr('einmaleins_muted', muted ? '1' : '0');
        applyMute();
        if (!muted) ensureAudio();
    }

    // ---------------------------------------------------------------- questions
    // Weighted question pool. Every question has weight 1 (normal chance).
    // A wrong answer raises its weight slightly (to WRONG_WEIGHT); a later
    // correct answer resets it to 1. Selection is proportional to weight,
    // so the extra chance is small and the cost is one O(n) walk per
    // question (n <= 100) - negligible.
    var questions = [];
    var totalWeight = 0;
    var lastQuestionKey = null;
    var WRONG_WEIGHT = 1.5;

    function buildBag() {
        questions = [];
        var a, b;
        if (MODE >= 1 && MODE <= 10) {
            for (b = 1; b <= 10; b++) questions.push({ key: MODE + 'x' + b, a: MODE, b: b, weight: 1 });
        } else {
            for (a = 1; a <= 10; a++) {
                for (b = 1; b <= 10; b++) questions.push({ key: a + 'x' + b, a: a, b: b, weight: 1 });
            }
        }
        totalWeight = questions.length;
    }

    function findQuestion(key) {
        for (var i = 0; i < questions.length; i++) {
            if (questions[i].key === key) return questions[i];
        }
        return null;
    }

    // Wrong answer: slightly higher chance to reappear (capped at WRONG_WEIGHT).
    function punish(key) {
        var q = findQuestion(key);
        if (q && q.weight < WRONG_WEIGHT) {
            totalWeight += WRONG_WEIGHT - q.weight;
            q.weight = WRONG_WEIGHT;
        }
    }

    // Correct answer: back to normal probability.
    function reward(key) {
        var q = findQuestion(key);
        if (q && q.weight !== 1) {
            totalWeight -= q.weight - 1;
            q.weight = 1;
        }
    }

    function pickQuestion() {
        var r = Math.random() * totalWeight;
        for (var i = 0; i < questions.length; i++) {
            r -= questions[i].weight;
            if (r < 0) return questions[i];
        }
        return questions[questions.length - 1];
    }

    function makeDistractors(a, b, correct) {
        var cands = shuffle([
            a * (b + 1), a * (b - 1),
            (a + 1) * b, (a - 1) * b,
            a + b,
            a * b + a, a * b - a,
            a * b + b, a * b - b,
            a * b + 10, a * b - 10,
            a * b + 1, a * b - 1,
            a * b + 2, a * b - 2,
            (a + 1) * (b + 1), (a - 1) * (b - 1),
            a * 10 + b, b * 10 + a
        ]);
        var out = [];
        for (var i = 0; i < cands.length && out.length < 2; i++) {
            var c = cands[i];
            if (c > 0 && c !== correct && out.indexOf(c) === -1) out.push(c);
        }
        while (out.length < 2) {
            var c2 = correct + (Math.random() < 0.5 ? -1 : 1) * randInt(3, 9);
            if (c2 > 0 && c2 !== correct && out.indexOf(c2) === -1) out.push(c2);
        }
        return out;
    }

    function nextQuestion(prevKey) {
        var q = pickQuestion();
        if (q.key === prevKey && questions.length > 1) q = pickQuestion(); // avoid immediate repeat
        var correct = q.a * q.b;
        var d = makeDistractors(q.a, q.b, correct);
        var answers = shuffle([correct, d[0], d[1]]);
        return {
            key: q.key,
            text: q.a + ' x ' + q.b,
            answers: answers,
            correctIndex: answers.indexOf(correct),
            a: q.a,
            b: q.b
        };
    }

    // ---------------------------------------------------------------- zones
    // Zones are measured in jumps (correct answers). Each zone maps its jump
    // range onto a realistic altitude range; wide ranges use logarithmic
    // interpolation so the readout stays plausible. Zone spans are about
    // double the previous version.
    var ZONES = [
        { name: 'Troposphäre',  jumps: 16,  alt0: 0,             alt1: 12000,        sky: ['#4fa8f7', '#dff3ff'] },
        { name: 'Stratosphäre', jumps: 14,  alt0: 12000,         alt1: 50000,        sky: ['#1b4fa0', '#7cc4ff'] },
        { name: 'Mesosphäre',   jumps: 20,  alt0: 50000,         alt1: 85000,        sky: ['#050a1f', '#1b4fa0'] },
        { name: 'Ionosphäre',   jumps: 30,  alt0: 85000,         alt1: 600000,       sky: ['#02030c', '#0b1230'] },
        { name: 'Exosphäre',    jumps: 50,  alt0: 600000,        alt1: 10000000,     sky: ['#010208', '#060a1c'] },
        { name: 'Weltraum',     jumps: 40,  alt0: 10000000,      alt1: 300000000,    sky: ['#000004', '#0a0f24'] },
        { name: 'Mond',         jumps: 70,  alt0: 300000000,     alt1: 470000000,    sky: ['#000003', '#0d0f1e'] },
        { name: 'Planeten',     jumps: 60,  alt0: 470000000,     alt1: 2000000000000, sky: ['#020110', '#1c0f3a'] },
        { name: 'Milchstraße',  jumps: 80,  alt0: 4.2 * LY,      alt1: 26000 * LY,   sky: ['#0b0620', '#3a1d5e'] },
        { name: 'Tiefes All',   jumps: 100, alt0: 26000 * LY,    alt1: 100000 * LY,  sky: ['#04020e', '#241045'], cycle: true }
    ];

    // Cumulative jump starts for the base zones.
    var ZONE_STARTS = [];
    (function () {
        var acc = 0;
        for (var i = 0; i < ZONES.length; i++) {
            ZONE_STARTS.push(acc);
            acc += ZONES[i].jumps;
        }
    })();
    var BASE_JUMPS_TOTAL = ZONE_STARTS[ZONES.length - 1] + ZONES[ZONES.length - 1].jumps;
    var DEEP = ZONES.length - 1; // index of the cycling "Tiefes All" zone

    function zoneLog(z) {
        return z.alt0 > 0 && (z.alt1 / z.alt0) >= 10;
    }

    // Zone descriptor for a (possibly fractional) jump count.
    function zoneInfoAt(j) {
        var i;
        if (j < BASE_JUMPS_TOTAL) {
            for (i = 0; i < ZONES.length - 1; i++) {
                if (j < ZONE_STARTS[i + 1]) break;
            }
            var z = ZONES[i];
            return {
                index: i,
                name: z.name,
                j0: ZONE_STARTS[i],
                j1: ZONE_STARTS[i] + z.jumps,
                alt0: z.alt0,
                alt1: z.alt1,
                log: zoneLog(z),
                sky: z.sky,
                nextSky: ZONES[i + 1] ? ZONES[i + 1].sky : z.sky,
                cycle: 0
            };
        }
        // Endless deep-space cycles beyond the last base zone.
        var base = ZONES[DEEP];
        var cycle = Math.floor((j - ZONE_STARTS[DEEP]) / base.jumps);
        var j0 = ZONE_STARTS[DEEP] + cycle * base.jumps;
        var factor = Math.pow(4, cycle);
        var hue = (cycle * 42) % 360;
        var nextHue = ((cycle + 1) * 42) % 360;
        return {
            index: DEEP + cycle,
            name: cycle === 0 ? base.name : base.name + ' ' + (cycle + 1),
            j0: j0,
            j1: j0 + base.jumps,
            alt0: base.alt0 * factor,
            alt1: base.alt1 * factor,
            log: true,
            sky: [hueRotate(base.sky[0], hue), hueRotate(base.sky[1], hue)],
            nextSky: [hueRotate(base.sky[0], nextHue), hueRotate(base.sky[1], nextHue)],
            cycle: cycle
        };
    }

    // Realistic altitude (metres) for a jump count, interpolated within the zone.
    function displayAltAt(j) {
        var zi = zoneInfoAt(j);
        var t = clamp((j - zi.j0) / (zi.j1 - zi.j0), 0, 1);
        if (zi.log) {
            return Math.exp(lerp(Math.log(zi.alt0), Math.log(zi.alt1), t));
        }
        return lerp(zi.alt0, zi.alt1, t);
    }

    // Inverse: jump count at which a given realistic altitude is reached.
    function jumpsForDisplayAlt(alt) {
        var i;
        for (i = 0; i < ZONES.length; i++) {
            var z = ZONES[i];
            if (alt >= z.alt0 && alt <= z.alt1) {
                var t;
                if (zoneLog(z)) {
                    t = (Math.log(alt) - Math.log(z.alt0)) / (Math.log(z.alt1) - Math.log(z.alt0));
                } else {
                    t = (alt - z.alt0) / (z.alt1 - z.alt0);
                }
                return ZONE_STARTS[i] + clamp(t, 0, 1) * z.jumps;
            }
        }
        return 0;
    }

    function skyColors(j) {
        var zi = zoneInfoAt(j);
        var t = smooth01(clamp((j - zi.j0) / (zi.j1 - zi.j0), 0, 1));
        return {
            top: lerpColor(zi.sky[0], zi.nextSky[0], t),
            bottom: lerpColor(zi.sky[1], zi.nextSky[1], t)
        };
    }

    // ---------------------------------------------------------------- layout
    var W = 0, H = 0;
    var TW = 120;        // tile width in px (locked per session)
    var PW = 100;        // platform width
    var PH = 50;         // platform height
    var PS = 50;         // player size

    function computeLayout() {
        PW = Math.min(W * 0.27, 190);
        var tileGap = clamp(W * 0.045, 14, 34);
        TW = PW + tileGap;
        PH = clamp(H * 0.072, 42, 60);
        PS = clamp(H * 0.075, 44, 60);
    }

    function gap() { return H * 0.20; }        // vertical distance between rows
    function arcH() { return gap() * 0.5; }
    function columnX(c) { return c * TW; }     // world x of a column centre
    function scrollPx() { return visJumps * gap(); }

    var LEVELS = {
        gemuetlich: { k: 0.035 },
        mittel: { k: 0.06 },
        schwer: { k: 0.11 },
        endgegner: { k: 0.17 }
    };
    var currentLevel = 'gemuetlich';

    function speedNow() {
        var ramp = Math.min(1 + jumps / 240, 2);
        return H * LEVELS[currentLevel].k * ramp;
    }

    // ---------------------------------------------------------------- state
    var State = { START: 'start', PLAYING: 'playing', PAUSED: 'paused', OVER: 'over' };
    var state = State.START;

    var score = 0, combo = 0, bestCombo = 0, jumps = 0;
    var visJumps = 0;               // animated towards jumps (smooth readout + backgrounds)
    var cameraY = 0;                // world y at screen top (vertical camera)
    var camX = 0;                   // animated horizontal camera (world x at screen left)
    var camTargetX = 0;             // discrete target; rows render relative to this
    var panT = 1;                   // 0..1 progress of the re-centering pan
    var panFrom = 0;
    var home = null;                // { col, worldY }
    var player = null;              // { x (screen), worldY, mode, jump, tilt }
    var rows = [];                  // { worldY, q, baseCol }
    var trail = [];                 // old home platforms { col, worldY, born }
    var particles = [];
    var texts = [];
    var shootStars = [];
    var nextShoot = 0;
    var shake = 0, flashA = 0;
    var time = 0;
    var currentZoneIndex = 0;
    var lastAltText = '';
    var buildCount = 0;             // debug: background/sprite rebuilds

    // Points multiplier: grows every 5 streak, capped at x5.
    function multiplier(c) {
        return 1 + Math.min(Math.floor(c / 5), 4);
    }

    // Zone progress per correct answer grows with the streak and is capped
    // at 2.5x, so zones pass at most 2.5x faster than without a streak.
    function streakProgress(c) {
        return 1 + Math.min(Math.floor(c / 10) * 0.5, 1.5);
    }

    // ---------------------------------------------------------------- background data
    var STAR_LAYERS = [
        { count: 90, p: 0.05, minR: 0.6, maxR: 1.4, alpha: 0.55, sway: 0.15 },
        { count: 60, p: 0.11, minR: 1.0, maxR: 2.0, alpha: 0.75, sway: 0.3 },
        { count: 34, p: 0.20, minR: 1.6, maxR: 2.8, alpha: 0.95, sway: 0.5 }
    ];
    var starLayers = [];   // pre-rendered { canvas, cfg, lh }
    var twinkleStars = []; // few individually twinkling stars drawn per frame
    var clouds = [];
    var birds = [];
    var nebulas = [];

    var cloudSprites = [];
    var sunSprite = null, earthSprite = null, moonSprite = null;
    var venusSprite = null, marsSprite = null, jupiterSprite = null, saturnSprite = null, neptuneSprite = null;
    var issSprite = null, satSprite = null;
    var glowSprite = null, flameSprite = null;
    var galaxySprite = null, nebulaSprites = [];
    var platformBodies = {};  // style -> { normal: {canvas,ox,oy}, home: {...} }
    var decoSprites = {};     // style -> canvas

    // Set pieces positioned by realistic display altitude (metres).
    var SET_PIECES = [
        { key: 'iss',     alt: 400000,      p: 0.10, xf: 0.70, sizef: 0.10, baseY: 0.30, drift: true },
        { key: 'sat1',    alt: 2000000,     p: 0.08, xf: 0.25, sizef: 0.05, baseY: 0.22, drift: true },
        { key: 'sat2',    alt: 8000000,     p: 0.06, xf: 0.80, sizef: 0.05, baseY: 0.38, drift: true },
        { key: 'moon',    alt: 384400000,   p: 0.10, xf: 0.72, sizef: 0.16, baseY: 0.30 },
        { key: 'venus',   alt: 40000000000, p: 0.09, xf: 0.24, sizef: 0.085, baseY: 0.24 },
        { key: 'mars',    alt: 75000000000, p: 0.10, xf: 0.76, sizef: 0.09, baseY: 0.32 },
        { key: 'jupiter', alt: 630000000000, p: 0.08, xf: 0.26, sizef: 0.15, baseY: 0.28 },
        { key: 'saturn',  alt: 1350000000000, p: 0.12, xf: 0.74, sizef: 0.11, baseY: 0.36, wide: 2.2 }
    ];
    // Resolved to jump positions at init.
    function resolveSetPieces() {
        for (var i = 0; i < SET_PIECES.length; i++) {
            SET_PIECES[i].jumps = jumpsForDisplayAlt(SET_PIECES[i].alt);
        }
    }

    function makeSprite(w, h, fn) {
        var c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        var x = c.getContext('2d');
        fn(x, w, h);
        return c;
    }

    function buildCloudSprite(variant) {
        return makeSprite(220, 220, function (x, s) {
            x.fillStyle = '#ffffff';
            x.shadowColor = 'rgba(120,150,200,0.35)';
            x.shadowBlur = 14;
            var puffs = [
                [0.32, 0.60, 0.20], [0.50, 0.46, 0.26], [0.68, 0.60, 0.19],
                [0.42, 0.68, 0.17], [0.60, 0.70, 0.15]
            ];
            for (var i = 0; i < puffs.length; i++) {
                var p = puffs[i];
                var jx = (variant - 1) * 0.035 * (i % 2 === 0 ? 1 : -1);
                var jy = (variant - 1) * 0.02 * (i % 3 === 0 ? 1 : -1);
                x.beginPath();
                x.arc(s * (p[0] + jx), s * (p[1] + jy), s * p[2], 0, PI2);
                x.fill();
            }
        });
    }

    function buildSprites() {
        var v;
        cloudSprites = [];
        for (v = 0; v < 3; v++) cloudSprites.push(buildCloudSprite(v));

        sunSprite = makeSprite(256, 256, function (x, s) {
            var g = x.createRadialGradient(s / 2, s / 2, s * 0.05, s / 2, s / 2, s * 0.5);
            g.addColorStop(0, 'rgba(255,255,240,1)');
            g.addColorStop(0.25, 'rgba(255,236,160,0.95)');
            g.addColorStop(0.55, 'rgba(255,210,100,0.35)');
            g.addColorStop(1, 'rgba(255,200,80,0)');
            x.fillStyle = g;
            x.fillRect(0, 0, s, s);
        });

        earthSprite = makeSprite(384, 384, function (x, s) {
            var c = s / 2, r = s * 0.42;
            var atm = x.createRadialGradient(c, c, r * 0.9, c, c, r * 1.18);
            atm.addColorStop(0, 'rgba(120,180,255,0.55)');
            atm.addColorStop(1, 'rgba(120,180,255,0)');
            x.fillStyle = atm;
            x.beginPath(); x.arc(c, c, r * 1.18, 0, PI2); x.fill();
            x.save();
            x.beginPath(); x.arc(c, c, r, 0, PI2); x.clip();
            var og = x.createRadialGradient(c - r * 0.3, c - r * 0.3, r * 0.1, c, c, r);
            og.addColorStop(0, '#2f86e0');
            og.addColorStop(0.7, '#1a5fc4');
            og.addColorStop(1, '#0d3a86');
            x.fillStyle = og;
            x.fillRect(0, 0, s, s);
            var greens = ['#3e9b4f', '#57b45f', '#c8b078', '#2f7d3f'];
            for (var i = 0; i < 9; i++) {
                x.fillStyle = greens[i % greens.length];
                x.beginPath();
                x.ellipse(c + (Math.random() - 0.5) * r * 1.5, c + (Math.random() - 0.5) * r * 1.5,
                    r * (0.12 + Math.random() * 0.22), r * (0.08 + Math.random() * 0.18),
                    Math.random() * Math.PI, 0, PI2);
                x.fill();
            }
            x.fillStyle = 'rgba(255,255,255,0.9)';
            x.beginPath(); x.ellipse(c, c - r * 0.92, r * 0.55, r * 0.16, 0, 0, PI2); x.fill();
            x.beginPath(); x.ellipse(c, c + r * 0.92, r * 0.55, r * 0.16, 0, 0, PI2); x.fill();
            var sh = x.createRadialGradient(c + r * 0.55, c + r * 0.35, r * 0.2, c + r * 0.55, c + r * 0.35, r * 1.1);
            sh.addColorStop(0, 'rgba(2,6,23,0.55)');
            sh.addColorStop(1, 'rgba(2,6,23,0)');
            x.fillStyle = sh;
            x.fillRect(0, 0, s, s);
            x.restore();
        });

        moonSprite = makeSprite(256, 256, function (x, s) {
            var c = s / 2, r = s * 0.44;
            var g = x.createRadialGradient(c - r * 0.3, c - r * 0.3, r * 0.1, c, c, r);
            g.addColorStop(0, '#f4f4f4');
            g.addColorStop(0.6, '#cfcfcf');
            g.addColorStop(1, '#9a9a9a');
            x.fillStyle = g;
            x.beginPath(); x.arc(c, c, r, 0, PI2); x.fill();
            x.save();
            x.beginPath(); x.arc(c, c, r, 0, PI2); x.clip();
            for (var i = 0; i < 12; i++) {
                var cx = c + (Math.random() - 0.5) * r * 1.7;
                var cy = c + (Math.random() - 0.5) * r * 1.7;
                var cr = r * (0.04 + Math.random() * 0.12);
                x.fillStyle = 'rgba(90,90,100,0.35)';
                x.beginPath(); x.arc(cx, cy, cr, 0, PI2); x.fill();
                x.strokeStyle = 'rgba(255,255,255,0.25)';
                x.lineWidth = 1.5;
                x.beginPath(); x.arc(cx - cr * 0.15, cy - cr * 0.15, cr * 0.85, Math.PI * 0.9, Math.PI * 1.9); x.stroke();
            }
            x.restore();
        });

        venusSprite = makeSprite(256, 256, function (x, s) {
            var c = s / 2, r = s * 0.42;
            x.save();
            x.beginPath(); x.arc(c, c, r, 0, PI2); x.clip();
            var g = x.createRadialGradient(c - r * 0.35, c - r * 0.35, r * 0.1, c, c, r);
            g.addColorStop(0, '#f7e7c0');
            g.addColorStop(0.6, '#e8cf9a');
            g.addColorStop(1, '#b89a62');
            x.fillStyle = g;
            x.fillRect(0, 0, s, s);
            x.strokeStyle = 'rgba(255,250,230,0.35)';
            x.lineWidth = r * 0.06;
            for (var i = 0; i < 5; i++) {
                x.beginPath();
                x.arc(c, c + r * (i - 2) * 0.28, r * (0.9 - Math.abs(i - 2) * 0.12), Math.PI * 1.15, Math.PI * 1.85);
                x.stroke();
            }
            var sh = x.createRadialGradient(c + r * 0.5, c + r * 0.4, r * 0.2, c + r * 0.5, c + r * 0.4, r * 1.1);
            sh.addColorStop(0, 'rgba(40,25,5,0.4)');
            sh.addColorStop(1, 'rgba(40,25,5,0)');
            x.fillStyle = sh;
            x.fillRect(0, 0, s, s);
            x.restore();
        });

        marsSprite = makeSprite(256, 256, function (x, s) {
            var c = s / 2, r = s * 0.42;
            x.save();
            x.beginPath(); x.arc(c, c, r, 0, PI2); x.clip();
            var g = x.createRadialGradient(c - r * 0.35, c - r * 0.35, r * 0.1, c, c, r);
            g.addColorStop(0, '#e8936d');
            g.addColorStop(0.65, '#c96a45');
            g.addColorStop(1, '#8f3d22');
            x.fillStyle = g;
            x.fillRect(0, 0, s, s);
            x.fillStyle = 'rgba(120,50,30,0.35)';
            for (var i = 0; i < 6; i++) {
                x.beginPath();
                x.ellipse(c + (Math.random() - 0.5) * r * 1.6, c + (Math.random() - 0.5) * r * 1.6,
                    r * (0.08 + Math.random() * 0.2), r * (0.05 + Math.random() * 0.12),
                    Math.random() * Math.PI, 0, PI2);
                x.fill();
            }
            x.fillStyle = 'rgba(255,255,255,0.85)';
            x.beginPath(); x.ellipse(c, c - r * 0.88, r * 0.4, r * 0.12, 0, 0, PI2); x.fill();
            var sh = x.createRadialGradient(c + r * 0.5, c + r * 0.4, r * 0.2, c + r * 0.5, c + r * 0.4, r * 1.1);
            sh.addColorStop(0, 'rgba(20,5,10,0.4)');
            sh.addColorStop(1, 'rgba(20,5,10,0)');
            x.fillStyle = sh;
            x.fillRect(0, 0, s, s);
            x.restore();
        });

        jupiterSprite = makeSprite(384, 384, function (x, s) {
            var c = s / 2, r = s * 0.44;
            x.save();
            x.beginPath(); x.arc(c, c, r, 0, PI2); x.clip();
            var bands = ['#d9b48c', '#c49a6c', '#e8d3b0', '#b98d5f', '#e3c9a0', '#caa272', '#eddcc0'];
            var y = c - r, i = 0;
            while (y < c + r) {
                var h = r * 0.10 + Math.random() * r * 0.10;
                x.fillStyle = bands[i % bands.length];
                x.fillRect(c - r, y, r * 2, h);
                y += h;
                i++;
            }
            x.fillStyle = 'rgba(178,74,52,0.85)';
            x.beginPath(); x.ellipse(c + r * 0.35, c + r * 0.30, r * 0.20, r * 0.12, 0, 0, PI2); x.fill();
            var sh = x.createRadialGradient(c - r * 0.4, c - r * 0.4, r * 0.2, c, c, r * 1.05);
            sh.addColorStop(0, 'rgba(255,255,255,0.25)');
            sh.addColorStop(0.6, 'rgba(255,255,255,0)');
            sh.addColorStop(1, 'rgba(20,10,30,0.45)');
            x.fillStyle = sh;
            x.fillRect(0, 0, s, s);
            x.restore();
        });

        saturnSprite = makeSprite(384, 384, function (x, s) {
            var c = s / 2, r = s * 0.27;
            x.save();
            x.translate(c, c);
            x.rotate(-0.35);
            x.strokeStyle = 'rgba(216,196,154,0.85)';
            x.lineWidth = s * 0.045;
            x.beginPath(); x.ellipse(0, 0, r * 1.85, r * 0.62, 0, 0, PI2); x.stroke();
            x.strokeStyle = 'rgba(180,158,120,0.6)';
            x.lineWidth = s * 0.018;
            x.beginPath(); x.ellipse(0, 0, r * 2.05, r * 0.70, 0, 0, PI2); x.stroke();
            var g = x.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
            g.addColorStop(0, '#f0e2b6');
            g.addColorStop(0.7, '#d9c28c');
            g.addColorStop(1, '#a88f5e');
            x.fillStyle = g;
            x.beginPath(); x.arc(0, 0, r, 0, PI2); x.fill();
            x.save();
            x.beginPath(); x.arc(0, 0, r, 0, PI2); x.clip();
            x.fillStyle = 'rgba(160,130,80,0.25)';
            x.fillRect(-r, -r * 0.35, r * 2, r * 0.16);
            x.fillRect(-r, r * 0.15, r * 2, r * 0.12);
            x.restore();
            x.strokeStyle = 'rgba(216,196,154,0.95)';
            x.lineWidth = s * 0.045;
            x.beginPath(); x.ellipse(0, 0, r * 1.85, r * 0.62, 0, 0, Math.PI); x.stroke();
            x.restore();
        });

        neptuneSprite = makeSprite(256, 256, function (x, s) {
            var c = s / 2, r = s * 0.42;
            x.save();
            x.beginPath(); x.arc(c, c, r, 0, PI2); x.clip();
            var g = x.createRadialGradient(c - r * 0.35, c - r * 0.35, r * 0.1, c, c, r);
            g.addColorStop(0, '#8fb4ff');
            g.addColorStop(0.6, '#4a7de0');
            g.addColorStop(1, '#23408f');
            x.fillStyle = g;
            x.fillRect(0, 0, s, s);
            x.fillStyle = 'rgba(255,255,255,0.18)';
            x.fillRect(c - r, c - r * 0.3, r * 2, r * 0.08);
            x.fillRect(c - r, c + r * 0.15, r * 2, r * 0.06);
            x.fillStyle = 'rgba(10,20,60,0.5)';
            x.beginPath(); x.ellipse(c + r * 0.3, c + r * 0.25, r * 0.16, r * 0.09, 0, 0, PI2); x.fill();
            var sh = x.createRadialGradient(c + r * 0.5, c + r * 0.4, r * 0.2, c + r * 0.5, c + r * 0.4, r * 1.1);
            sh.addColorStop(0, 'rgba(5,10,30,0.4)');
            sh.addColorStop(1, 'rgba(5,10,30,0)');
            x.fillStyle = sh;
            x.fillRect(0, 0, s, s);
            x.restore();
        });

        issSprite = makeSprite(160, 80, function (x, w, h) {
            // solar panel wings
            x.fillStyle = '#1e3a5f';
            x.fillRect(4, h * 0.30, w * 0.30, h * 0.40);
            x.fillRect(w * 0.66, h * 0.30, w * 0.30, h * 0.40);
            x.strokeStyle = 'rgba(125,211,252,0.6)';
            x.lineWidth = 1;
            for (var i = 1; i < 4; i++) {
                x.beginPath();
                x.moveTo(4 + w * 0.30 * i / 4, h * 0.30);
                x.lineTo(4 + w * 0.30 * i / 4, h * 0.70);
                x.moveTo(w * 0.66 + w * 0.30 * i / 4, h * 0.30);
                x.lineTo(w * 0.66 + w * 0.30 * i / 4, h * 0.70);
                x.stroke();
            }
            // body
            x.fillStyle = '#e2e8f0';
            x.fillRect(w * 0.36, h * 0.38, w * 0.28, h * 0.24);
            x.fillStyle = '#94a3b8';
            x.fillRect(w * 0.42, h * 0.30, w * 0.16, h * 0.40);
            x.fillStyle = '#f8fafc';
            x.beginPath(); x.arc(w * 0.5, h * 0.5, h * 0.10, 0, PI2); x.fill();
        });

        satSprite = makeSprite(96, 96, function (x, w, h) {
            x.fillStyle = '#1e3a5f';
            x.fillRect(2, h * 0.38, w * 0.28, h * 0.24);
            x.fillRect(w * 0.70, h * 0.38, w * 0.28, h * 0.24);
            x.fillStyle = '#d4af37';
            x.fillRect(w * 0.36, h * 0.36, w * 0.28, h * 0.28);
            x.fillStyle = '#f8fafc';
            x.beginPath(); x.arc(w * 0.5, h * 0.30, h * 0.07, 0, PI2); x.fill();
            x.strokeStyle = '#94a3b8';
            x.lineWidth = 2;
            x.beginPath(); x.moveTo(w * 0.5, h * 0.64); x.lineTo(w * 0.5, h * 0.85); x.stroke();
        });

        galaxySprite = makeSprite(512, 512, function (x, s) {
            var c = s / 2;
            var g = x.createRadialGradient(c, c, 0, c, c, s * 0.22);
            g.addColorStop(0, 'rgba(255,244,214,0.95)');
            g.addColorStop(0.4, 'rgba(253,230,180,0.45)');
            g.addColorStop(1, 'rgba(253,230,180,0)');
            x.fillStyle = g;
            x.fillRect(0, 0, s, s);
            for (var arm = 0; arm < 2; arm++) {
                for (var i = 0; i < 420; i++) {
                    var t = i / 420;
                    var ang = t * 4.2 * Math.PI + arm * Math.PI + (Math.random() - 0.5) * 0.5;
                    var rad = t * s * 0.46 * (0.85 + Math.random() * 0.3);
                    var px = c + Math.cos(ang) * rad;
                    var py = c + Math.sin(ang) * rad * 0.55;
                    var hue = 210 + Math.random() * 70;
                    var light = 65 + Math.random() * 30;
                    x.fillStyle = 'hsla(' + hue + ',85%,' + light + '%,' + (0.25 + (1 - t) * 0.55) + ')';
                    x.beginPath();
                    x.arc(px, py, 0.6 + Math.random() * 1.8, 0, PI2);
                    x.fill();
                }
            }
            for (var j = 0; j < 260; j++) {
                var a2 = Math.random() * PI2, r2 = Math.random() * s * 0.5;
                x.fillStyle = 'rgba(255,255,255,' + (0.15 + Math.random() * 0.5) + ')';
                x.beginPath();
                x.arc(c + Math.cos(a2) * r2, c + Math.sin(a2) * r2 * 0.6, 0.5 + Math.random() * 1.2, 0, PI2);
                x.fill();
            }
        });

        function makeNebulaSprite(hue) {
            return makeSprite(256, 256, function (x, s) {
                var g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
                g.addColorStop(0, 'hsla(' + hue + ',80%,65%,0.5)');
                g.addColorStop(0.5, 'hsla(' + hue + ',80%,55%,0.18)');
                g.addColorStop(1, 'hsla(' + hue + ',80%,50%,0)');
                x.fillStyle = g;
                x.fillRect(0, 0, s, s);
                for (var i = 0; i < 5; i++) {
                    var bx = s * (0.3 + Math.random() * 0.4);
                    var by = s * (0.3 + Math.random() * 0.4);
                    var br = s * (0.08 + Math.random() * 0.14);
                    var g2 = x.createRadialGradient(bx, by, 0, bx, by, br);
                    g2.addColorStop(0, 'hsla(' + (hue + 20) + ',90%,75%,0.35)');
                    g2.addColorStop(1, 'hsla(' + hue + ',90%,65%,0)');
                    x.fillStyle = g2;
                    x.fillRect(bx - br, by - br, br * 2, br * 2);
                }
            });
        }
        nebulaSprites = [makeNebulaSprite(265), makeNebulaSprite(215), makeNebulaSprite(180)];

        // Player glow and flame pre-rendered (no per-frame gradient creation).
        var gr = PS * 0.95;
        glowSprite = makeSprite(Math.ceil(gr * 2) + 4, Math.ceil(gr * 2) + 4, function (x, s) {
            var c = s / 2;
            var g = x.createRadialGradient(c, c, PS * 0.2, c, c, gr);
            g.addColorStop(0, 'rgba(125,211,252,0.35)');
            g.addColorStop(1, 'rgba(125,211,252,0)');
            x.fillStyle = g;
            x.fillRect(0, 0, s, s);
        });
        var fw = Math.ceil(PS * 0.28) + 4;
        var fh = Math.ceil(22 * 1.3) + 6;
        flameSprite = makeSprite(fw, fh, function (x, w, h) {
            var fg = x.createLinearGradient(0, 2, 0, h);
            fg.addColorStop(0, 'rgba(253,224,71,0.95)');
            fg.addColorStop(0.5, 'rgba(249,115,22,0.8)');
            fg.addColorStop(1, 'rgba(249,115,22,0)');
            x.fillStyle = fg;
            x.beginPath();
            x.moveTo(w / 2 - PS * 0.14, 2);
            x.lineTo(w / 2 + PS * 0.14, 2);
            x.lineTo(w / 2, h);
            x.closePath();
            x.fill();
        });
    }

    // Pre-rendered platform bodies (no per-frame shadows/gradients on mobile).
    function roundRectOn(x, px, py, w, h, r) {
        x.beginPath();
        x.moveTo(px + r, py);
        x.arcTo(px + w, py, px + w, py + h, r);
        x.arcTo(px + w, py + h, px, py + h, r);
        x.arcTo(px, py + h, px, py, r);
        x.arcTo(px, py, px + w, py, r);
        x.closePath();
    }

    function buildPlatformBody(style, isHome) {
        var mx = 24, myTop = 48, myBot = 24;
        var w = PW, h = PH;
        var cw = Math.ceil(w + mx * 2), ch = Math.ceil(h + myTop + myBot);
        var canvas = makeSprite(cw, ch, function (x) {
            var cx = cw / 2;
            var top = myTop;
            var left = cx - w / 2;
            if (isHome) {
                x.shadowColor = 'rgba(251,191,36,0.9)';
                x.shadowBlur = 18;
            }
            if (style === 'cloud') {
                x.fillStyle = 'rgba(140,170,220,0.45)';
                roundRectOn(x, left + 2, top + 5, w, h, h / 2);
                x.fill();
                x.fillStyle = '#ffffff';
                roundRectOn(x, left, top, w, h, h / 2);
                x.fill();
                x.beginPath();
                x.arc(cx - w * 0.22, top + 3, h * 0.40, Math.PI, 0);
                x.arc(cx + w * 0.04, top - h * 0.10, h * 0.48, Math.PI, 0);
                x.arc(cx + w * 0.27, top + 3, h * 0.34, Math.PI, 0);
                x.fill();
            } else if (style === 'rock') {
                var g = x.createLinearGradient(0, top, 0, top + h);
                g.addColorStop(0, '#aab4c4');
                g.addColorStop(1, '#6b7280');
                x.fillStyle = g;
                roundRectOn(x, left, top, w, h, h / 2);
                x.fill();
                x.fillStyle = 'rgba(0,0,0,0.14)';
                x.beginPath();
                x.ellipse(cx - w * 0.20, top + h * 0.62, w * 0.09, h * 0.15, 0, 0, PI2);
                x.fill();
                x.beginPath();
                x.ellipse(cx + w * 0.18, top + h * 0.38, w * 0.07, h * 0.11, 0, 0, PI2);
                x.fill();
                x.fillStyle = 'rgba(255,255,255,0.25)';
                roundRectOn(x, left + 5, top + 4, w - 10, h * 0.18, h * 0.09);
                x.fill();
            } else if (style === 'crystal') {
                var g2 = x.createLinearGradient(0, top, 0, top + h);
                g2.addColorStop(0, '#8b5cf6');
                g2.addColorStop(1, '#2563eb');
                x.fillStyle = g2;
                roundRectOn(x, left, top, w, h, h / 2);
                x.fill();
                x.fillStyle = 'rgba(255,255,255,0.22)';
                x.beginPath();
                x.moveTo(left + 8, top + 5);
                x.lineTo(left + w - 8, top + 5);
                x.lineTo(cx, top + h * 0.45);
                x.closePath();
                x.fill();
                x.fillStyle = 'rgba(255,255,255,0.85)';
                var sparks = [[-0.28, 0.30], [0.22, 0.62], [0.05, 0.25]];
                for (var i = 0; i < sparks.length; i++) {
                    var sx = cx + w * sparks[i][0];
                    var sy = top + h * sparks[i][1];
                    x.beginPath();
                    x.moveTo(sx, sy - 3);
                    x.lineTo(sx + 2, sy);
                    x.lineTo(sx, sy + 3);
                    x.lineTo(sx - 2, sy);
                    x.closePath();
                    x.fill();
                }
            } else if (style === 'meteor') {
                // Charred meteor rock with glowing hot cracks: meteors burn
                // up in the mesosphere, so these tiles glow from entry heat.
                var g3 = x.createLinearGradient(0, top, 0, top + h);
                g3.addColorStop(0, '#7c6a5c');
                g3.addColorStop(1, '#2e2622');
                x.fillStyle = g3;
                roundRectOn(x, left, top, w, h, h / 2);
                x.fill();
                x.fillStyle = 'rgba(0,0,0,0.22)';
                x.beginPath();
                x.ellipse(cx - w * 0.22, top + h * 0.66, w * 0.08, h * 0.14, 0, 0, PI2);
                x.fill();
                x.beginPath();
                x.ellipse(cx + w * 0.24, top + h * 0.34, w * 0.06, h * 0.10, 0, 0, PI2);
                x.fill();
                x.strokeStyle = 'rgba(251,146,60,0.95)';
                x.lineWidth = 2;
                x.shadowColor = 'rgba(249,115,22,0.9)';
                x.shadowBlur = 8;
                x.beginPath();
                x.moveTo(left + w * 0.16, top + h * 0.28);
                x.lineTo(left + w * 0.36, top + h * 0.52);
                x.lineTo(left + w * 0.28, top + h * 0.82);
                x.moveTo(left + w * 0.36, top + h * 0.52);
                x.lineTo(left + w * 0.60, top + h * 0.38);
                x.lineTo(left + w * 0.82, top + h * 0.60);
                x.stroke();
                x.shadowBlur = 0;
                if (isHome) {
                    x.shadowColor = 'rgba(251,191,36,0.9)';
                    x.shadowBlur = 18;
                }
                x.fillStyle = 'rgba(253,186,116,0.5)';
                roundRectOn(x, left + 5, top + 3, w - 10, h * 0.16, h * 0.08);
                x.fill();
            } else {
                x.fillStyle = 'rgba(13,8,32,0.88)';
                roundRectOn(x, left, top, w, h, h / 2);
                x.fill();
                x.strokeStyle = '#22d3ee';
                x.lineWidth = 2;
                x.shadowColor = '#22d3ee';
                x.shadowBlur = 14;
                roundRectOn(x, left, top, w, h, h / 2);
                x.stroke();
                x.shadowBlur = 0;
                x.fillStyle = 'rgba(255,255,255,0.9)';
                var dots = [[-0.30, 0.30], [0.26, 0.28], [0.02, 0.70]];
                for (var d = 0; d < dots.length; d++) {
                    x.beginPath();
                    x.arc(cx + w * dots[d][0], top + h * dots[d][1], 1.6, 0, PI2);
                    x.fill();
                }
            }
            x.shadowBlur = 0;
            if (isHome) {
                // pennant
                x.strokeStyle = '#fbbf24';
                x.lineWidth = 2.5;
                x.beginPath();
                x.moveTo(left + 10, top);
                x.lineTo(left + 10, top - 22);
                x.stroke();
                x.fillStyle = '#fbbf24';
                x.beginPath();
                x.moveTo(left + 10, top - 22);
                x.lineTo(left + 26, top - 17);
                x.lineTo(left + 10, top - 12);
                x.closePath();
                x.fill();
            }
        });
        return { canvas: canvas, ox: cw / 2, oy: myTop };
    }

    function buildDecoSprite(style) {
        return makeSprite(64, 64, function (x, s) {
            var c = s / 2;
            if (style === 'cloud') {
                x.fillStyle = 'rgba(255,255,255,0.9)';
                x.beginPath();
                x.arc(c - 8, c + 4, 10, 0, PI2);
                x.arc(c + 6, c, 12, 0, PI2);
                x.arc(c + 16, c + 6, 8, 0, PI2);
                x.fill();
            } else if (style === 'rock') {
                x.fillStyle = 'rgba(154,163,178,0.9)';
                x.beginPath();
                x.ellipse(c, c, 16, 11, 0.3, 0, PI2);
                x.fill();
                x.fillStyle = 'rgba(0,0,0,0.15)';
                x.beginPath();
                x.arc(c - 4, c - 2, 4, 0, PI2);
                x.fill();
            } else if (style === 'crystal') {
                x.fillStyle = 'rgba(139,92,246,0.9)';
                x.beginPath();
                x.moveTo(c, c - 16);
                x.lineTo(c + 11, c);
                x.lineTo(c, c + 16);
                x.lineTo(c - 11, c);
                x.closePath();
                x.fill();
                x.fillStyle = 'rgba(255,255,255,0.5)';
                x.beginPath();
                x.moveTo(c, c - 16);
                x.lineTo(c + 11, c);
                x.lineTo(c, c);
                x.closePath();
                x.fill();
            } else if (style === 'meteor') {
                // small meteor with a glowing entry trail
                var tg = x.createLinearGradient(c - 20, c - 14, c + 4, c + 4);
                tg.addColorStop(0, 'rgba(251,146,60,0)');
                tg.addColorStop(1, 'rgba(253,186,116,0.9)');
                x.strokeStyle = tg;
                x.lineWidth = 5;
                x.lineCap = 'round';
                x.beginPath();
                x.moveTo(c - 20, c - 14);
                x.lineTo(c + 2, c + 2);
                x.stroke();
                x.fillStyle = 'rgba(70,58,50,0.95)';
                x.beginPath();
                x.arc(c + 6, c + 6, 8, 0, PI2);
                x.fill();
                x.fillStyle = 'rgba(251,146,60,0.95)';
                x.beginPath();
                x.arc(c + 8, c + 3, 3, 0, PI2);
                x.fill();
            } else {
                x.fillStyle = 'rgba(34,211,238,0.5)';
                x.beginPath();
                x.arc(c, c, 10, 0, PI2);
                x.fill();
                x.fillStyle = 'rgba(255,255,255,0.8)';
                x.beginPath();
                x.arc(c - 3, c - 3, 2, 0, PI2);
                x.fill();
            }
        });
    }

    function buildPlatformSprites() {
        var styles = ['cloud', 'meteor', 'rock', 'crystal', 'nebula'];
        platformBodies = {};
        decoSprites = {};
        for (var i = 0; i < styles.length; i++) {
            var st = styles[i];
            platformBodies[st] = {
                normal: buildPlatformBody(st, false),
                home: buildPlatformBody(st, true)
            };
            decoSprites[st] = buildDecoSprite(st);
        }
    }

    // Pre-rendered star layers (drawn once per resize, blitted per frame).
    function buildStarLayers() {
        starLayers = [];
        twinkleStars = [];
        var lw = Math.ceil(W + 160);
        var lh = Math.ceil(H + 40);
        for (var li = 0; li < STAR_LAYERS.length; li++) {
            var cfg = STAR_LAYERS[li];
            var canvas = makeSprite(lw, lh, function (x, w, h) {
                for (var i = 0; i < cfg.count; i++) {
                    var sx = Math.random() * w;
                    var sy = Math.random() * h;
                    var r = cfg.minR + Math.random() * (cfg.maxR - cfg.minR);
                    x.fillStyle = 'rgba(255,255,255,' + cfg.alpha + ')';
                    x.beginPath();
                    x.arc(sx, sy, r, 0, PI2);
                    x.fill();
                    if (r > 2.2) {
                        x.strokeStyle = 'rgba(255,255,255,' + (cfg.alpha * 0.5) + ')';
                        x.lineWidth = 1;
                        x.beginPath();
                        x.moveTo(sx - r * 2.4, sy);
                        x.lineTo(sx + r * 2.4, sy);
                        x.moveTo(sx, sy - r * 2.4);
                        x.lineTo(sx, sy + r * 2.4);
                        x.stroke();
                    }
                }
            });
            starLayers.push({ canvas: canvas, cfg: cfg, lh: lh, phase: Math.random() * PI2 });
        }
        for (var t = 0; t < 16; t++) {
            twinkleStars.push({
                x: Math.random() * W,
                y: Math.random() * (H + 40),
                r: 1.6 + Math.random() * 1.4,
                phase: Math.random() * PI2,
                tw: 0.8 + Math.random() * 2.2,
                p: 0.16 + Math.random() * 0.1
            });
        }
    }

    function buildBackground() {
        var i;
        buildStarLayers();
        clouds = [];
        var cloudCount = W < 600 ? 10 : 16;
        for (i = 0; i < cloudCount; i++) {
            clouds.push({
                x: Math.random() * (W + 200),
                y: Math.random() * (H + 80),
                s: 0.45 + Math.random() * 1.0,
                p: 0.22 + Math.random() * 0.3,
                vx: (Math.random() - 0.5) * 16,
                sprite: randInt(0, 2),
                alpha: 0.5 + Math.random() * 0.5
            });
        }
        birds = [];
        for (i = 0; i < 6; i++) {
            birds.push({
                x: Math.random() * (W + 140),
                y: Math.random() * (H * 0.6),
                p: 0.25 + Math.random() * 0.25,
                phase: Math.random() * PI2,
                vx: 18 + Math.random() * 26,
                dir: Math.random() < 0.5 ? -1 : 1
            });
        }
        nebulas = [];
        var nebCount = W < 600 ? 6 : 9;
        for (i = 0; i < nebCount; i++) {
            nebulas.push({
                x: Math.random() * W,
                y: Math.random() * (H + 220),
                s: 0.30 + Math.random() * 0.45,
                p: 0.03 + Math.random() * 0.05,
                sprite: randInt(0, 2),
                alpha: 0.22 + Math.random() * 0.3,
                ph: Math.random() * PI2
            });
        }
        shootStars = [];
        nextShoot = time + 3;
        buildCount++;
    }

    // ---------------------------------------------------------------- world
    function makeRow(worldY, baseCol) {
        var q = nextQuestion(lastQuestionKey);
        lastQuestionKey = q.key;
        return { worldY: worldY, q: q, baseCol: baseCol, phase: Math.random() * PI2 };
    }

    function spawnAhead() {
        while (rows.length < 4) {
            var topY = rows.length ? rows[rows.length - 1].worldY : home.worldY;
            rows.push(makeRow(topY - gap(), home.col));
        }
    }

    function resetGame() {
        score = 0;
        combo = 0;
        bestCombo = 0;
        jumps = 0;
        visJumps = 0;
        cameraY = 0;
        shake = 0;
        flashA = 0;
        musicSwitched = false;
        lastAltText = '';
        buildBag();
        lastQuestionKey = null;
        computeLayout();
        home = { col: 0, worldY: H * 0.55 };
        camTargetX = columnX(home.col) - W / 2;
        camX = camTargetX;
        panT = 1;
        player = { x: W / 2, worldY: home.worldY, mode: 'idle', jump: null, tilt: 0 };
        rows = [];
        spawnAhead();
        trail = [];
        particles = [];
        texts = [];
        shootStars = [];
        currentZoneIndex = zoneInfoAt(0).index;
        updateHud();
        updateProgress();
        updateAltitudeText(true);
    }

    // ---------------------------------------------------------------- hud
    function updateHud() {
        questionEl.textContent = rows.length ? rows[0].q.text + ' = ?' : '';
        scoreEl.textContent = String(score);
        var zi = zoneInfoAt(jumps);
        zoneNameEl.textContent = zi.name;
        comboEl.textContent = String(combo);
        comboStatEl.classList.toggle('hot', combo >= 5);
    }

    // Animated realistic altitude readout (follows visJumps).
    function updateAltitudeText(force) {
        var txt = formatAlt(displayAltAt(visJumps));
        if (force || txt !== lastAltText) {
            lastAltText = txt;
            altitudeEl.textContent = txt;
        }
    }

    function updateProgress() {
        var zi = zoneInfoAt(visJumps);
        var prog = clamp((visJumps - zi.j0) / (zi.j1 - zi.j0), 0, 1);
        zoneProgressFill.style.transform = 'scaleX(' + prog.toFixed(3) + ')';
    }

    function showBanner(name, sub) {
        zoneBannerName.textContent = name;
        zoneBannerSub.textContent = sub;
        zoneBanner.classList.remove('show');
        void zoneBanner.offsetWidth;
        zoneBanner.classList.add('show');
    }

    function showHint() {
        hintEl.classList.remove('hidden');
        hintEl.style.animation = 'none';
        void hintEl.offsetWidth;
        hintEl.style.animation = '';
    }
    function hideHint() {
        hintEl.classList.add('hidden');
    }

    function checkZone() {
        var zi = zoneInfoAt(jumps);
        if (zi.index !== currentZoneIndex) {
            currentZoneIndex = zi.index;
            showBanner(zi.name, formatAlt(displayAltAt(jumps)) + ' erreicht');
            sfx.zone();
            if (particles.length < particleCap()) {
                for (var i = 0; i < 26; i++) {
                    spawnParticle(randInt(0, W), randInt(0, H * 0.4), {
                        vx: (Math.random() - 0.5) * 60,
                        vy: 40 + Math.random() * 80,
                        grav: 30,
                        max: 1.2 + Math.random() * 0.8,
                        size: 2 + Math.random() * 3,
                        color: ['#fbbf24', '#7dd3fc', '#a78bfa', '#34d399', '#ffffff'][randInt(0, 4)]
                    });
                }
            }
            updateHud();
        }
    }

    // ---------------------------------------------------------------- effects
    function particleCap() { return quality >= 1 ? 70 : 140; }

    function spawnParticle(x, y, opts) {
        if (particles.length >= particleCap()) return; // mobile: cap particle count
        particles.push({
            x: x, y: y,
            vx: opts.vx || 0,
            vy: opts.vy || 0,
            grav: opts.grav || 0,
            life: 0,
            max: opts.max || 0.6,
            size: opts.size || 3,
            color: opts.color || '#ffffff'
        });
    }

    function burst(x, y, n, colors, speed) {
        for (var i = 0; i < n; i++) {
            var ang = Math.random() * PI2;
            var sp = (speed || 160) * (0.3 + Math.random() * 0.7);
            spawnParticle(x, y, {
                vx: Math.cos(ang) * sp,
                vy: Math.sin(ang) * sp - 40,
                grav: 220,
                max: 0.5 + Math.random() * 0.5,
                size: 2 + Math.random() * 3.5,
                color: colors[randInt(0, colors.length - 1)]
            });
        }
    }

    function floatText(text, x, y, color, size, max) {
        texts.push({
            text: text, x: x, y: y,
            vy: -46,
            life: 0,
            max: max || 1.1,
            color: color || '#fbbf24',
            size: size || 26
        });
    }

    function updateEffects(dt) {
        var i, p;
        shake = Math.max(0, shake - dt * 26);
        flashA = Math.max(0, flashA - dt * 2.2);

        for (i = particles.length - 1; i >= 0; i--) {
            p = particles[i];
            p.life += dt;
            if (p.life >= p.max) { particles.splice(i, 1); continue; }
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vy += p.grav * dt;
        }
        for (i = texts.length - 1; i >= 0; i--) {
            p = texts[i];
            p.life += dt;
            if (p.life >= p.max) { texts.splice(i, 1); continue; }
            p.y += p.vy * dt;
        }
        // Meteors: frequent in the Mesosphäre, occasional elsewhere in space.
        var zi = zoneInfoAt(visJumps);
        if (state === State.PLAYING && zi.index >= 2 && time > nextShoot) {
            shootStars.push({
                x: W * 0.1 + Math.random() * W * 0.8,
                y: Math.random() * H * 0.3,
                vx: -(240 + Math.random() * 160),
                vy: 120 + Math.random() * 80,
                life: 0,
                max: 0.9 + Math.random() * 0.5
            });
            nextShoot = time + (zi.index === 2 ? 0.8 + Math.random() * 1.6 : 3 + Math.random() * 4);
        }
        for (i = shootStars.length - 1; i >= 0; i--) {
            p = shootStars[i];
            p.life += dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (p.life >= p.max || p.x < -80 || p.y > H + 80) shootStars.splice(i, 1);
        }
    }

    // ---------------------------------------------------------------- gameplay
    // lane: 0 = left answer (one tile up-left), 1 = middle (straight up),
    // 2 = right answer (one tile up-right).
    function chooseLane(lane) {
        if (state !== State.PLAYING || player.mode !== 'idle') return;
        if (panT < 1) return; // wait until the re-centering pan has finished
        if (!rows.length) return;
        hideHint();
        ensureAudio();
        var row = rows[0];
        var targetCol = row.baseCol - 1 + lane;
        var correct = (lane === row.q.correctIndex);
        player.mode = 'jump';
        player.jump = {
            t: 0,
            dur: 0.34,
            phase: 'out',
            fromX: player.x,
            fromWorldY: player.worldY,
            targetCol: targetCol,
            lane: lane,
            row: row,
            correct: correct,
            apexX: 0,
            apexWorldY: 0
        };
        sfx.jump();
        if (correct) {
            sfx.correct(combo);
            if (navigator.vibrate) navigator.vibrate(20);
        } else {
            sfx.wrong();
            punish(row.q.key);
            combo = 0;
            shake = 7;
            flashA = 0.5;
            if (navigator.vibrate) navigator.vibrate(90);
            updateHud();
        }
    }

    function updateJump(dt) {
        var j = player.jump;
        if (!j) { player.mode = 'idle'; return; }
        j.t += dt;
        // Rows render relative to camTargetX, which is static during a jump.
        var targetX = columnX(j.targetCol) - camTargetX;

        if (j.correct) {
            var e = smooth01(clamp(j.t / j.dur, 0, 1));
            var fromSY = j.fromWorldY - cameraY;
            var toSY = j.row.worldY - cameraY;
            player.x = lerp(j.fromX, targetX, e);
            var sy = lerp(fromSY, toSY, e) - Math.sin(Math.PI * e) * arcH();
            player.worldY = sy + cameraY;
            player.tilt = clamp((targetX - j.fromX) * 0.0012, -0.3, 0.3) * Math.sin(Math.PI * e);
            if (j.t >= j.dur) landCorrect(j);
        } else if (j.phase === 'out') {
            var e2 = smooth01(clamp(j.t / 0.18, 0, 1));
            var fromSY2 = j.fromWorldY - cameraY;
            var toSY2 = j.row.worldY - cameraY;
            player.x = lerp(j.fromX, lerp(j.fromX, targetX, 0.85), e2);
            var sy2 = lerp(fromSY2, lerp(fromSY2, toSY2, 0.85), e2) - Math.sin(Math.PI * e2) * arcH() * 0.7;
            player.worldY = sy2 + cameraY;
            player.tilt = clamp((targetX - j.fromX) * 0.0012, -0.3, 0.3) * Math.sin(Math.PI * e2);
            if (j.t >= 0.18) {
                j.phase = 'back';
                j.t = 0;
                j.apexX = player.x;
                j.apexWorldY = player.worldY;
            }
        } else {
            var e3 = smooth01(clamp(j.t / 0.32, 0, 1));
            var homeX = columnX(home.col) - camX;
            var apexSY = j.apexWorldY - cameraY;
            var homeSY = home.worldY - cameraY;
            player.x = lerp(j.apexX, homeX, e3);
            var sy3 = lerp(apexSY, homeSY, e3) - Math.sin(Math.PI * e3) * arcH() * 0.45;
            player.worldY = sy3 + cameraY;
            player.tilt = 0;
            if (j.t >= 0.32) {
                player.mode = 'idle';
                player.jump = null;
                player.x = homeX;
                player.worldY = home.worldY;
                onWrongLanded(j);
            }
        }
    }

    function landCorrect(j) {
        var row = j.row;
        var oldHome = home;
        var delta = j.targetCol - home.col; // -1, 0 or +1
        var oldCombo = combo;
        combo += 1;
        var pts = 10 * multiplier(combo);
        var prog = streakProgress(combo);

        home = { col: j.targetCol, worldY: row.worldY };
        player.mode = 'idle';
        player.jump = null;
        player.tilt = 0;
        player.worldY = row.worldY;

        var idx = rows.indexOf(row);
        if (idx >= 0) rows.splice(idx, 1);
        // Re-base all rows above onto the new home column. Together with the
        // camera target moving by the same amount this keeps every row above
        // visually fixed while the player slides back to the screen centre.
        for (var i = 0; i < rows.length; i++) rows[i].baseCol += delta;
        spawnAhead();

        camTargetX = columnX(home.col) - W / 2;
        panFrom = camX;
        panT = 0;

        trail.push({ col: oldHome.col, worldY: oldHome.worldY, born: time });
        if (trail.length > 10) trail.shift();

        jumps += prog;
        score += pts;
        if (combo > bestCombo) bestCombo = combo;
        reward(row.q.key); // correctly answered: back to normal probability

        var px = columnX(j.targetCol) - camX;
        var py = row.worldY - cameraY;
        burst(px, py, 16, ['#fbbf24', '#34d399', '#7dd3fc', '#a78bfa', '#ffffff'], 200);
        floatText('+' + pts, px, py - PH - 12, '#fbbf24', 28, 1.0);
        if (combo % 5 === 0) {
            floatText('Serie x' + multiplier(combo) + '!', W / 2, H * 0.30, '#fdba74', 30, 1.3);
        }
        if (prog > streakProgress(oldCombo)) {
            floatText('Höhe x' + deNum(prog, 1) + '!', W / 2, H * 0.37, '#7dd3fc', 26, 1.3);
        }
        burst(columnX(oldHome.col) - camX, oldHome.worldY - cameraY, 8, ['#ffffff', '#cbd5e1'], 90);

        if (!musicSwitched && jumps >= 100) switchMusic();
        checkZone();
        updateHud();
    }

    function onWrongLanded(j) {
        var q = j.row.q;
        floatText(q.text + ' = ' + q.answers[q.correctIndex], W / 2, H * 0.17, '#fca5a5', 26, 1.8);
    }

    function gameOver() {
        state = State.OVER;
        sfx.over();
        pauseMusic();
        // The loop freezes on the game-over overlay; clear transients so
        // nothing hangs mid-air in the frozen frame.
        particles = [];
        texts = [];
        shootStars = [];
        var best = loadNum('einmaleins_best', 0);
        var isRecord = score > best;
        if (isRecord) saveNum('einmaleins_best', score);
        var zi = zoneInfoAt(jumps);
        var altTxt = formatAlt(displayAltAt(jumps));
        var msg;
        if (zi.index <= 1) msg = 'Weiter üben – jeder Flug wird besser!';
        else if (zi.index === 2) msg = 'Stark! Du bist durch die Mesosphäre geflogen.';
        else if (zi.index === 3) msg = 'Polarlicht gesehen? Du warst in der Ionosphäre!';
        else if (zi.index === 4) msg = 'Du hast die Exosphäre erreicht – fast im All!';
        else if (zi.index === 5) msg = 'Du warst schon im tiefen Weltraum!';
        else if (zi.index === 6) msg = 'Du bist am Mond vorbeigeflogen – respekt!';
        else if (zi.index === 7) msg = 'Bei den Planeten angekommen. Weiter so!';
        else if (zi.index === 8) msg = 'Mitten in der Milchstraße! Unglaublich!';
        else msg = 'Unaufhaltsam – du fliegst bis ins tiefe All!';

        overTitle.textContent = isRecord ? 'Neuer Rekord!' : 'Flug beendet';
        overMessage.textContent = 'Zone "' + zi.name + '" bei ' + altTxt + '. ' + msg;
        overScore.textContent = String(score);
        overAltitude.textContent = altTxt;
        overCombo.textContent = String(bestCombo);
        bestOver.textContent = String(Math.max(best, score));
        show(overlayOver);
        updateHud();
    }

    // ---------------------------------------------------------------- flow
    function startGame() {
        ensureAudio();
        sfx.click();
        resetGame();
        state = State.PLAYING;
        hide(overlayStart);
        hide(overlayPause);
        hide(overlayOver);
        show(hudEl);
        showHint();
        playMusic();
    }

    function pauseGame() {
        if (state !== State.PLAYING) return;
        state = State.PAUSED;
        pauseMusic();
        show(overlayPause);
    }

    function resumeGame() {
        if (state !== State.PAUSED) return;
        ensureAudio();
        sfx.click();
        state = State.PLAYING;
        hide(overlayPause);
        playMusic();
    }

    function restartGame() {
        ensureAudio();
        sfx.click();
        try {
            music1.currentTime = 0;
            music2.currentTime = 0;
        } catch (e) {}
        resetGame();
        state = State.PLAYING;
        hide(overlayStart);
        hide(overlayPause);
        hide(overlayOver);
        show(hudEl);
        showHint();
        playMusic();
    }

    function goMenu() {
        window.location.href = 'index.html';
    }

    function setLevel(lvl) {
        if (!LEVELS[lvl]) return;
        currentLevel = lvl;
        saveStr('einmaleins_level', lvl);
        for (var i = 0; i < levelButtons.length; i++) {
            var btn = levelButtons[i];
            btn.classList.toggle('active', btn.getAttribute('data-level') === lvl);
        }
    }

    // ---------------------------------------------------------------- input
    function handleSwipe(x0, y0, x1, y1) {
        if (state !== State.PLAYING) return;
        var dx = x1 - x0, dy = y1 - y0;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) {
            // tap: hit-test the platforms of the current row
            var row = rows[0];
            if (!row || player.mode !== 'idle') return;
            var sy = row.worldY - cameraY;
            for (var i = 0; i < 3; i++) {
                var px = columnX(row.baseCol - 1 + i) - camTargetX;
                if (x1 >= px - PW / 2 - 14 && x1 <= px + PW / 2 + 14 &&
                    y1 >= sy - PH - 30 && y1 <= sy + PH + 14) {
                    chooseLane(i);
                    return;
                }
            }
            return;
        }
        hideHint();
        if (Math.abs(dx) >= Math.abs(dy)) {
            chooseLane(dx < 0 ? 0 : 2);
        } else if (dy < 0) {
            chooseLane(1);
        }
        // swipe down is ignored
    }

    function wireInput() {
        var touchStart = null;
        var touchActive = false;
        var lastTouchEnd = -10;

        canvas.addEventListener('touchstart', function (e) {
            e.preventDefault();
            ensureAudio();
            touchActive = true;
            var t0 = e.changedTouches[0];
            touchStart = { x: t0.clientX, y: t0.clientY };
        }, { passive: false });
        canvas.addEventListener('touchend', function (e) {
            e.preventDefault();
            touchActive = false;
            lastTouchEnd = time;
            if (!touchStart) return;
            var t1 = e.changedTouches[0];
            handleSwipe(touchStart.x, touchStart.y, t1.clientX, t1.clientY);
            touchStart = null;
        }, { passive: false });
        canvas.addEventListener('touchcancel', function () {
            touchActive = false;
            lastTouchEnd = time;
            touchStart = null;
        }, { passive: false });

        // Some mobile browsers fire synthetic mouse events after touch events;
        // ignore mouse input right after a touch so one swipe never jumps twice.
        function mouseBlocked() {
            return touchActive || (time - lastTouchEnd) < 0.7;
        }

        var mouseStart = null;
        canvas.addEventListener('mousedown', function (e) {
            if (mouseBlocked()) return;
            ensureAudio();
            mouseStart = { x: e.clientX, y: e.clientY };
        });
        canvas.addEventListener('mouseup', function (e) {
            if (mouseBlocked()) { mouseStart = null; return; }
            if (!mouseStart) return;
            handleSwipe(mouseStart.x, mouseStart.y, e.clientX, e.clientY);
            mouseStart = null;
        });
        canvas.addEventListener('mouseleave', function () {
            mouseStart = null;
        });
        canvas.addEventListener('contextmenu', function (e) {
            e.preventDefault();
        });

        document.addEventListener('keydown', function (e) {
            var k = e.key;
            var code = e.keyCode;
            if (state === State.START && (k === 'Enter' || k === ' ' || code === 13 || code === 32)) {
                e.preventDefault();
                startGame();
                return;
            }
            if (k === 'Escape' || k === 'p' || k === 'P' || code === 27) {
                if (state === State.PLAYING) pauseGame();
                else if (state === State.PAUSED) resumeGame();
                return;
            }
            if (state !== State.PLAYING) return;
            if (k === 'ArrowLeft' || code === 37 || k === 'a' || k === 'A') {
                e.preventDefault();
                chooseLane(0);
            } else if (k === 'ArrowUp' || code === 38 || k === 'w' || k === 'W') {
                e.preventDefault();
                chooseLane(1);
            } else if (k === 'ArrowRight' || code === 39 || k === 'd' || k === 'D') {
                e.preventDefault();
                chooseLane(2);
            }
        });

        document.addEventListener('visibilitychange', function () {
            if (document.hidden && state === State.PLAYING) pauseGame();
        });
    }

    function wireButtons() {
        function on(id, fn) {
            var el = document.getElementById(id);
            el.addEventListener('click', function () {
                ensureAudio();
                fn();
            });
        }
        on('btnStart', startGame);
        on('btnPause', function () { sfx.click(); pauseGame(); });
        on('btnResume', resumeGame);
        on('btnRestartPause', restartGame);
        on('btnRestartOver', restartGame);
        on('btnMenuStart', goMenu);
        on('btnMenuPause', goMenu);
        on('btnMenuOver', goMenu);
        on('btnMute', toggleMute);

        // Alternate tracks when one has played through completely.
        music1.addEventListener('ended', onTrackEnded);
        music2.addEventListener('ended', onTrackEnded);

        for (var i = 0; i < levelButtons.length; i++) {
            (function (btn) {
                btn.addEventListener('click', function () {
                    ensureAudio();
                    sfx.click();
                    setLevel(btn.getAttribute('data-level'));
                });
            })(levelButtons[i]);
        }
    }

    // ---------------------------------------------------------------- update
    function update(dt) {
        // Smoothly animate the readout and background progress towards jumps.
        if (visJumps !== jumps) {
            visJumps += (jumps - visJumps) * Math.min(1, dt * 5);
            if (Math.abs(jumps - visJumps) < 0.01) visJumps = jumps;
        }

        if (state === State.PLAYING) {
            // Horizontal camera pan back to centre after a jump (fixed duration).
            if (panT < 1) {
                panT = Math.min(1, panT + dt / 0.22);
                camX = lerp(panFrom, camTargetX, smooth01(panT));
                if (panT >= 1) camX = camTargetX;
            }

            // Vertical camera constantly moves up in world space, so the world
            // scrolls down on screen and an idle player sinks towards the bottom.
            cameraY -= speedNow() * dt;

            if (player.mode === 'idle') {
                player.x = columnX(home.col) - camX;
                player.worldY = home.worldY;
                var sy = player.worldY - cameraY;
                var target = H * 0.45;
                if (sy < target) cameraY -= (target - sy) * Math.min(1, dt * 7);
            } else {
                updateJump(dt);
                if (Math.random() < 0.6) {
                    spawnParticle(player.x + (Math.random() - 0.5) * 10, player.worldY - cameraY, {
                        vx: (Math.random() - 0.5) * 30,
                        vy: 60 + Math.random() * 60,
                        grav: 0,
                        max: 0.3 + Math.random() * 0.2,
                        size: 2 + Math.random() * 2.5,
                        color: Math.random() < 0.5 ? '#fbbf24' : '#f97316'
                    });
                }
            }

            updateProgress();
            updateAltitudeText(false);

            if (player.mode === 'idle' && home.worldY - cameraY > H + PS + 30) {
                gameOver();
            }
        }
        if (state !== State.PAUSED) updateEffects(dt);
    }

    // ---------------------------------------------------------------- draw helpers
    function roundRectPath(x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    function platformStyle(j) {
        var idx = zoneInfoAt(j === undefined ? visJumps : j).index;
        if (idx <= 1) return 'cloud';       // Troposphäre, Stratosphäre
        if (idx === 2) return 'meteor';     // Mesosphäre (meteors burn up here)
        if (idx <= 5) return 'crystal';     // Ionosphäre, Exosphäre, Weltraum
        if (idx === 6) return 'rock';       // Mond
        if (idx === 7) return 'crystal';    // Planeten
        return 'nebula';                    // Milchstraße, Tiefes All
    }

    function drawPlatform(cx, topY, style, opts) {
        var bob = Math.sin(time * 2 + opts.phase) * 3;
        var y = topY + bob;
        var body = platformBodies[style][opts.home ? 'home' : 'normal'];
        ctx.drawImage(body.canvas, cx - body.ox, y - body.oy);

        if (opts.current) {
            var pulse = 0.30 + 0.25 * Math.sin(time * 4 + opts.phase);
            ctx.strokeStyle = 'rgba(255,255,255,' + pulse.toFixed(3) + ')';
            ctx.lineWidth = 2.5;
            roundRectPath(cx - PW / 2 - 4, y - 4, PW + 8, PH + 8, (PH + 8) / 2);
            ctx.stroke();
        }

        if (opts.text !== null && opts.text !== undefined) {
            ctx.fillStyle = style === 'cloud' ? '#1e3a5f' : '#ffffff';
            ctx.font = '800 ' + Math.round(PH * 0.52) + 'px "Segoe UI", system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(opts.text), cx, y + PH * 0.56);
        }
    }

    // ---------------------------------------------------------------- draw background
    function zoneIdx() { return zoneInfoAt(visJumps).index; }

    function drawSun() {
        var zS = ZONE_STARTS[1];
        var vis = 1 - smoothstep(zS - 4, zS + 8, visJumps);
        if (vis <= 0.01) return;
        var sy = H * 0.16 + scrollPx() * 0.01;
        var sway = (camX - camTargetX) * 0.1;
        ctx.globalAlpha = vis;
        ctx.drawImage(sunSprite, W * 0.82 - 80 + sway, sy - 80, 160, 160);
        ctx.globalAlpha = 1;
    }

    function starVisibility() {
        var zS = ZONE_STARTS[1];
        return smoothstep(zS + 4, zS + 14, visJumps);
    }

    function drawStars() {
        var vis = starVisibility();
        if (vis <= 0.01) return;
        var swayBase = camX - camTargetX;
        var sp = scrollPx();
        for (var li = 0; li < starLayers.length; li++) {
            var layer = starLayers[li];
            var cfg = layer.cfg;
            var lh = layer.lh;
            var shift = mod(sp * cfg.p + time * 1.5, lh);
            var sway = swayBase * cfg.sway - 80;
            var tw = 0.8 + 0.2 * Math.sin(time * 0.8 + layer.phase);
            ctx.globalAlpha = clamp(cfg.alpha * vis * tw * 1.4, 0, 1);
            ctx.drawImage(layer.canvas, sway, shift - lh);
            ctx.drawImage(layer.canvas, sway, shift);
        }
        // a few individually twinkling stars (skipped at reduced quality)
        if (quality < 1) {
            for (var i = 0; i < twinkleStars.length; i++) {
                var s = twinkleStars[i];
                var sy = mod(s.y + sp * s.p + time * 1.5, H + 40) - 20;
                var sx = s.x + swayBase * 0.4 + Math.sin(time * 0.2 + s.phase) * 6;
                var a = 0.5 + 0.5 * Math.sin(time * s.tw + s.phase);
                ctx.globalAlpha = clamp(vis * a, 0, 1);
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(sx, sy, s.r, 0, PI2);
                ctx.fill();
            }
        }
        ctx.globalAlpha = 1;
    }

    function drawShootingStars() {
        if (quality >= 2) return;
        for (var i = 0; i < shootStars.length; i++) {
            var s = shootStars[i];
            var a = Math.sin(Math.PI * clamp(s.life / s.max, 0, 1));
            if (a <= 0.02) continue;
            var tx = s.x - s.vx * 0.14;
            var ty = s.y - s.vy * 0.14;
            var g = ctx.createLinearGradient(s.x, s.y, tx, ty);
            g.addColorStop(0, 'rgba(255,255,255,' + (0.9 * a).toFixed(3) + ')');
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.strokeStyle = g;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(tx, ty);
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
            ctx.beginPath();
            ctx.arc(s.x, s.y, 1.8, 0, PI2);
            ctx.fill();
        }
    }

    function drawAurora() {
        // Polarlicht in der Ionosphäre (ca. 100-300 km).
        var j0 = ZONE_STARTS[3], j1 = ZONE_STARTS[3] + ZONES[3].jumps;
        var vis = smoothstep(j0, j0 + 6, visJumps) * (1 - smoothstep(j1 - 8, j1, visJumps));
        if (vis <= 0.01 || quality >= 1) return;
        var sway = (camX - camTargetX) * 0.2;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        var bands = [
            { y: H * 0.18, amp: 26, freq: 0.006, speed: 0.5, color: '52,211,153', h: H * 0.22, phase: 0 },
            { y: H * 0.34, amp: 34, freq: 0.004, speed: 0.35, color: '167,139,250', h: H * 0.18, phase: 2.1 }
        ];
        for (var b = 0; b < bands.length; b++) {
            var bd = bands[b];
            var g = ctx.createLinearGradient(0, bd.y - bd.amp, 0, bd.y + bd.h);
            g.addColorStop(0, 'rgba(' + bd.color + ',0)');
            g.addColorStop(0.35, 'rgba(' + bd.color + ',' + (0.20 * vis).toFixed(3) + ')');
            g.addColorStop(1, 'rgba(' + bd.color + ',0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(-20, bd.y + bd.h);
            for (var x = -20; x <= W + 20; x += 24) {
                var y = bd.y + Math.sin(x * bd.freq + time * bd.speed + bd.phase) * bd.amp
                    + Math.sin(x * bd.freq * 2.7 + time * bd.speed * 1.7) * bd.amp * 0.3;
                ctx.lineTo(x + sway, y);
            }
            ctx.lineTo(W + 20, bd.y + bd.h);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
    }

    function drawNebulas() {
        var jM = ZONE_STARTS[8]; // Milchstraße
        var vis = smoothstep(jM - 14, jM + 6, visJumps);
        if (vis <= 0.01 || quality >= 2) return;
        var maxDim = Math.max(W, H);
        var swayBase = camX - camTargetX;
        var sp = scrollPx();
        for (var i = 0; i < nebulas.length; i++) {
            var n = nebulas[i];
            var size = n.s * maxDim;
            var sy = mod(n.y + sp * n.p, H + 220) - 110;
            var sx = n.x + Math.sin(time * 0.05 + n.ph) * 24 + swayBase * 0.1;
            ctx.globalAlpha = clamp(n.alpha * vis, 0, 1);
            ctx.drawImage(nebulaSprites[n.sprite], sx - size / 2, sy - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
    }

    function drawGalaxy() {
        var jM = ZONE_STARTS[8];
        var vis = smoothstep(jM - 10, jM + 10, visJumps) * 0.95;
        if (vis <= 0.01) return;
        var galJumps = jM + ZONES[8].jumps * 0.5;
        var sy = H * 0.35 + (visJumps - galJumps) * gap() * 0.05;
        var size = Math.max(W, H) * 1.1;
        if (sy < -size / 2 || sy > H + size / 2) return;
        ctx.save();
        ctx.globalAlpha = vis;
        ctx.translate(W * 0.5 + (camX - camTargetX) * 0.05, sy);
        ctx.rotate(-0.45);
        ctx.drawImage(galaxySprite, -size / 2, -size / 2, size, size);
        ctx.restore();
    }

    function spriteForKey(key) {
        if (key === 'iss') return issSprite;
        if (key === 'sat1' || key === 'sat2') return satSprite;
        if (key === 'moon') return moonSprite;
        if (key === 'venus') return venusSprite;
        if (key === 'mars') return marsSprite;
        if (key === 'jupiter') return jupiterSprite;
        if (key === 'saturn') return saturnSprite;
        return neptuneSprite;
    }

    function drawSetPieces() {
        var m = Math.min(W, H);
        var swayBase = camX - camTargetX;
        for (var i = 0; i < SET_PIECES.length; i++) {
            var p = SET_PIECES[i];
            var sy = H * p.baseY + (visJumps - p.jumps) * gap() * p.p;
            var size = m * p.sizef * (p.wide || 1) * 2;
            if (sy < -size || sy > H + size) continue;
            var sx = W * p.xf + swayBase * p.p;
            if (p.drift) sx += Math.sin(time * 0.1 + i * 2) * W * 0.08;
            ctx.drawImage(spriteForKey(p.key), sx - size / 2, sy - size / 2, size, size);
        }
    }

    function drawEarth() {
        var zT = ZONE_STARTS[0], zS = ZONE_STARTS[1], zW = ZONE_STARTS[5], zM = ZONE_STARTS[6];
        var j = visJumps;
        var vis;
        if (j < zT + 10) vis = 0;
        else if (j < zS) vis = smoothstep(zT + 10, zS, j);
        else if (j < zW) vis = 1;
        else if (j < zM) vis = 1 - smoothstep(zW, zM, j);
        else vis = 0;
        if (vis <= 0.01) return;
        var er = Math.min(W * 0.75, H * 0.85);
        var ey = H * 1.15 + Math.max(0, j - zS) * gap() * 0.02;
        if (ey - er > H) return;
        ctx.globalAlpha = vis;
        ctx.drawImage(earthSprite, W * 0.5 - er + (camX - camTargetX) * 0.05, ey - er, er * 2, er * 2);
        ctx.globalAlpha = 1;
    }

    function drawHills() {
        var zS = ZONE_STARTS[1];
        var vis = 1 - smoothstep(zS - 6, zS + 4, visJumps);
        if (vis <= 0.01) return;
        var i;
        var baseY = H + 12 + scrollPx() * 0.05;
        ctx.globalAlpha = vis * 0.85;
        ctx.fillStyle = '#86c98a';
        for (i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.ellipse(W * (0.18 + i * 0.34), baseY, W * 0.42, H * 0.15, 0, Math.PI, PI2);
            ctx.fill();
        }
        var baseY2 = H + 40 + scrollPx() * 0.09;
        ctx.globalAlpha = vis;
        ctx.fillStyle = '#4e9b57';
        for (i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.ellipse(W * (0.02 + i * 0.36), baseY2, W * 0.40, H * 0.13, 0, Math.PI, PI2);
            ctx.fill();
        }
        ctx.fillStyle = '#2f6b3a';
        for (i = 0; i < 5; i++) {
            var tx = W * (0.08 + i * 0.21);
            var ty = baseY2 - H * 0.045;
            ctx.fillRect(tx - 2, ty - 14, 4, 16);
            ctx.beginPath();
            ctx.moveTo(tx, ty - 36);
            ctx.lineTo(tx - 9, ty - 12);
            ctx.lineTo(tx + 9, ty - 12);
            ctx.closePath();
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    function drawClouds() {
        var zS = ZONE_STARTS[1];
        var vis = 1 - smoothstep(zS + 2, zS + 12, visJumps);
        if (vis <= 0.01) return;
        var swayBase = camX - camTargetX;
        var sp = scrollPx();
        for (var i = 0; i < clouds.length; i++) {
            var c = clouds[i];
            var sy = mod(c.y + sp * c.p, H + 80) - 40;
            var sx = mod(c.x + time * c.vx + swayBase * c.p * 2, W + 200) - 100;
            var size = 120 * c.s;
            ctx.globalAlpha = clamp(c.alpha * vis, 0, 1);
            ctx.drawImage(cloudSprites[c.sprite], sx, sy, size, size);
        }
        ctx.globalAlpha = 1;
    }

    function drawBirds() {
        var zS = ZONE_STARTS[1];
        var vis = smoothstep(2, 5, visJumps) * (1 - smoothstep(zS - 8, zS - 2, visJumps));
        if (vis <= 0.01) return;
        ctx.strokeStyle = 'rgba(30,41,59,' + (0.75 * vis).toFixed(3) + ')';
        ctx.lineWidth = 2;
        var sp = scrollPx();
        for (var i = 0; i < birds.length; i++) {
            var b = birds[i];
            var sy = mod(b.y + sp * b.p, H * 0.6) + H * 0.08;
            var sx = mod(b.x + time * b.vx * b.dir, W + 140) - 70;
            var flap = Math.sin(time * 7 + b.phase);
            ctx.beginPath();
            ctx.moveTo(sx - 10, sy + flap * 4);
            ctx.quadraticCurveTo(sx - 5, sy - 4 - flap * 3, sx, sy);
            ctx.quadraticCurveTo(sx + 5, sy - 4 - flap * 3, sx + 10, sy + flap * 4);
            ctx.stroke();
        }
    }

    // ---------------------------------------------------------------- draw world
    function drawDeco(style) {
        // Dim scenery tiles up to 5 columns beyond both screen edges so the
        // world never shows void when the camera pans.
        var leftCol = Math.floor(camTargetX / TW) - 5;
        var rightCol = Math.ceil((camTargetX + W) / TW) + 5;
        var sprite = decoSprites[style];
        var size = TW * 0.34;
        ctx.globalAlpha = 0.16;
        for (var r = 0; r < rows.length; r++) {
            var row = rows[r];
            var sy = row.worldY - cameraY - gap() * 0.35;
            if (sy < -60 || sy > H + 60) continue;
            for (var c = leftCol; c <= rightCol; c++) {
                if (c >= row.baseCol - 1 && c <= row.baseCol + 1) continue;
                var cx = columnX(c) - camTargetX;
                ctx.drawImage(sprite, cx - size / 2, sy - size / 2, size, size);
            }
        }
        ctx.globalAlpha = 1;
    }

    function drawRows() {
        var style = platformStyle();
        drawDeco(style);
        for (var i = rows.length - 1; i >= 0; i--) {
            var row = rows[i];
            var sy = row.worldY - cameraY;
            if (sy < -160 || sy > H + 160) continue;
            for (var l = 0; l < 3; l++) {
                var cx = columnX(row.baseCol - 1 + l) - camTargetX;
                if (cx < -TW || cx > W + TW) continue;
                drawPlatform(cx, sy, style, {
                    text: row.q.answers[l],
                    phase: row.phase + l * 1.7,
                    current: i === 0 && state === State.PLAYING && player.mode === 'idle',
                    home: false
                });
            }
        }
    }

    function drawTrail() {
        var style = platformStyle();
        var body = platformBodies[style].normal;
        for (var i = 0; i < trail.length; i++) {
            var t = trail[i];
            var sy = t.worldY - cameraY;
            if (sy < -120 || sy > H + 120) continue;
            var cx = columnX(t.col) - camX;
            if (cx < -TW || cx > W + TW) continue;
            var age = clamp(1 - (time - t.born) / 6, 0.15, 1);
            ctx.globalAlpha = 0.35 * age;
            ctx.drawImage(body.canvas, cx - body.ox, sy - body.oy);
        }
        ctx.globalAlpha = 1;
    }

    function drawHome() {
        var sy = home.worldY - cameraY;
        if (sy < -160 || sy > H + 160) return;
        var cx = columnX(home.col) - camX;
        drawPlatform(cx, sy, platformStyle(), {
            text: null,
            phase: 0.5,
            current: false,
            home: true
        });
    }

    function drawParticles() {
        for (var i = 0; i < particles.length; i++) {
            var p = particles[i];
            var a = 1 - p.life / p.max;
            ctx.globalAlpha = clamp(a, 0, 1);
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, PI2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    function drawTexts() {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (var i = 0; i < texts.length; i++) {
            var t = texts[i];
            var a = 1 - t.life / t.max;
            ctx.globalAlpha = clamp(a, 0, 1);
            ctx.font = '800 ' + t.size + 'px "Segoe UI", system-ui, sans-serif';
            ctx.fillStyle = t.color;
            ctx.fillText(t.text, t.x, t.y);
        }
        ctx.globalAlpha = 1;
    }

    function drawPlayer() {
        var s = PS;
        var feetSY = player.worldY - cameraY;
        var bob = player.mode === 'idle' ? Math.sin(time * 3) * 2 : 0;
        var cx = player.x;
        var cy = feetSY - s / 2 + bob;

        // Glow and flame are pre-rendered sprites (no per-frame gradients).
        if (glowSprite) {
            var gr = s * 0.95 + 2;
            ctx.drawImage(glowSprite, cx - gr, cy - gr, gr * 2, gr * 2);
        }
        var flick = 0.7 + Math.random() * 0.6;
        var flameLen = (player.mode === 'idle' ? 10 : 22) * flick;
        if (flameSprite) {
            ctx.drawImage(flameSprite, cx - flameSprite.width / 2, feetSY - 2,
                flameSprite.width, flameLen + 2);
        }

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(player.tilt + (player.mode === 'idle' ? Math.sin(time * 1.6) * 0.04 : 0));
        if (playerImg && playerImg.complete && playerImg.naturalWidth > 0) {
            ctx.drawImage(playerImg, -s / 2, -s / 2, s, s);
        } else {
            ctx.fillStyle = '#fbbf24';
            ctx.beginPath();
            ctx.arc(0, 0, s / 2, 0, PI2);
            ctx.fill();
            ctx.fillStyle = '#78350f';
            ctx.font = '800 ' + Math.round(s * 0.5) + 'px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('E', 0, 1);
        }
        ctx.restore();
    }

    var dangerGradCache = { key: '', grad: null };

    function drawDanger() {
        if (state !== State.PLAYING || player.mode !== 'idle') return;
        var sy = home.worldY - cameraY;
        if (sy <= H * 0.66) return;
        var a = clamp((sy - H * 0.66) / (H * 0.34), 0, 1);
        var pulse = 0.65 + 0.35 * Math.sin(time * 7);
        var dkey = W + 'x' + H;
        if (dangerGradCache.key !== dkey) {
            var g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
            g.addColorStop(0, 'rgba(239,68,68,0)');
            g.addColorStop(1, 'rgba(239,68,68,0.5)');
            dangerGradCache.key = dkey;
            dangerGradCache.grad = g;
        }
        ctx.globalAlpha = clamp(a * pulse, 0, 1);
        ctx.fillStyle = dangerGradCache.grad;
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
    }

    var skyGradCache = { key: '', grad: null };

    function draw() {
        var sky = skyColors(visJumps);
        var key = sky.top + sky.bottom;
        if (key !== skyGradCache.key) {
            var grad = ctx.createLinearGradient(0, 0, 0, H);
            grad.addColorStop(0, sky.top);
            grad.addColorStop(1, sky.bottom);
            skyGradCache.key = key;
            skyGradCache.grad = grad;
        }
        ctx.fillStyle = skyGradCache.grad;
        ctx.fillRect(0, 0, W, H);

        ctx.save();
        if (shake > 0.3) {
            ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
        }

        drawSun();
        drawStars();
        drawShootingStars();
        drawAurora();
        drawNebulas();
        drawGalaxy();
        drawSetPieces();
        drawEarth();
        drawHills();
        drawClouds();
        drawBirds();
        drawRows();
        drawTrail();
        drawHome();
        drawParticles();
        drawPlayer();
        drawTexts();

        ctx.restore();

        drawDanger();
        if (flashA > 0.01) {
            ctx.fillStyle = 'rgba(239,68,68,' + (flashA * 0.3).toFixed(3) + ')';
            ctx.fillRect(0, 0, W, H);
        }
        drawCount++;
    }

    // ---------------------------------------------------------------- resize
    // Small resizes (mobile URL bar) only resize the canvas buffer; full
    // rebuilds happen only on big changes (orientation change) to avoid jank.
    function resize() {
        var oldW = W, oldH = H;
        W = window.innerWidth;
        H = window.innerHeight;
        var dpr = Math.min(window.devicePixelRatio || 1, dprCap);
        // cap total pixels for very large screens
        var maxPixels = 4200000;
        if (W * H * dpr * dpr > maxPixels) {
            dpr = Math.max(1, Math.sqrt(maxPixels / (W * H)));
        }
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        canvas.style.width = W + 'px';
        canvas.style.height = H + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        var bigChange = oldW === 0 || Math.abs(W - oldW) > oldW * 0.08 || Math.abs(H - oldH) > oldH * 0.08;
        if (bigChange) {
            computeLayout();
            if (home) {
                // keep the world consistent after layout changes
                var ratioY = oldH > 0 ? H / oldH : 1;
                cameraY *= ratioY;
                home.worldY *= ratioY;
                player.worldY *= ratioY;
                if (player.jump) {
                    player.jump.fromWorldY *= ratioY;
                    player.jump.apexWorldY *= ratioY;
                }
                for (var i = 0; i < rows.length; i++) rows[i].worldY *= ratioY;
                for (var t = 0; t < trail.length; t++) trail[t].worldY *= ratioY;
                camTargetX = columnX(home.col) - W / 2;
                camX = camTargetX;
                panT = 1;
                player.x = columnX(home.col) - camX;
            }
            buildBackground();
            buildSprites();
            buildPlatformSprites();
            skyGradCache.key = '';
        } else if (home) {
            camTargetX = columnX(home.col) - W / 2;
            if (panT >= 1) camX = camTargetX;
        }
        // Loop is frozen (pause/game over): redraw once so the resized
        // canvas is not left blank behind the overlay.
        if (state === State.PAUSED || state === State.OVER) draw();
    }

    // ---------------------------------------------------------------- loop
    var lastTs = 0;
    var menuAcc = 0;
    var drawCount = 0;
    // Adaptive quality: 0 = full, 1 = reduced, 2 = low. Steps down only
    // (never back up within a session, so it cannot oscillate).
    var quality = 0;
    var dprCap = 2;
    var fpsAcc = 0, fpsFrames = 0, fpsCooldown = 0;

    function applyQuality() {
        dprCap = quality >= 2 ? 1 : (quality >= 1 ? 1.25 : 2);
        resize();
    }

    function frame(ts) {
        requestAnimationFrame(frame);
        if (!lastTs) lastTs = ts;
        var rawDt = (ts - lastTs) / 1000;
        lastTs = ts;
        var dt = rawDt;
        if (dt > 0.05) dt = 0.05;
        if (dt < 0) dt = 0;
        // Frozen behind the pause/game-over overlays: no redraws at all.
        if (state === State.PAUSED || state === State.OVER) return;
        // Start screen animates behind its overlay at half frame rate.
        if (state === State.START) {
            menuAcc += dt;
            if (menuAcc < 1 / 30 && drawCount > 0) return;
            dt = Math.min(menuAcc, 0.05);
            menuAcc = 0;
        }
        time += dt;
        update(dt);
        draw();
        // Adaptive quality: measure the real frame rate while playing.
        if (state === State.PLAYING && rawDt > 0 && rawDt < 0.25) {
            if (fpsCooldown > 0) {
                fpsCooldown -= rawDt;
            } else {
                fpsAcc += rawDt;
                fpsFrames++;
                if (fpsAcc >= 2) {
                    var fps = fpsFrames / fpsAcc;
                    fpsAcc = 0;
                    fpsFrames = 0;
                    if (fps < 45 && quality < 2) {
                        quality++;
                        applyQuality();
                        fpsCooldown = 3;
                    }
                }
            }
        }
    }

    // ---------------------------------------------------------------- init
    function init() {
        cacheDom();
        muted = loadStr('einmaleins_muted', '0') === '1';
        var lvl = loadStr('einmaleins_level', 'gemuetlich');
        currentLevel = LEVELS[lvl] ? lvl : 'gemuetlich';

        W = 0;
        H = 0;
        resolveSetPieces();
        resize(); // first call: oldW === 0 forces the full build
        buildBag();
        resetGame();
        state = State.START;

        modeLabel.textContent = (MODE >= 1 && MODE <= 10) ?
            ('Reihe: ' + MODE + 'er') : 'Alle Reihen von 1 bis 10';
        bestStart.textContent = String(loadNum('einmaleins_best', 0));
        setLevel(currentLevel);
        applyMute();

        wireButtons();
        wireInput();
        window.addEventListener('resize', resize);
        window.addEventListener('orientationchange', resize);

        hide(hudEl);
        requestAnimationFrame(frame);

        if (DEBUG) {
            window.__game = {
                getState: function () { return state; },
                getScore: function () { return score; },
                getJumps: function () { return jumps; },
                getVisJumps: function () { return visJumps; },
                getCombo: function () { return combo; },
                getRows: function () { return rows; },
                getHome: function () { return home; },
                getPlayer: function () { return player; },
                getCameraY: function () { return cameraY; },
                getCamX: function () { return camX; },
                getCamTargetX: function () { return camTargetX; },
                getPanT: function () { return panT; },
                getTrail: function () { return trail; },
                getQuestions: function () { return questions; },
                getTotalWeight: function () { return totalWeight; },
                getMusicSwitched: function () { return musicSwitched; },
                getQuality: function () { return quality; },
                getDrawCount: function () { return drawCount; },
                setQuality: function (q) { quality = clamp(q | 0, 0, 2); applyQuality(); },
                getMode: function () { return MODE; },
                getTime: function () { return time; },
                getBuildCount: function () { return buildCount; },
                getTW: function () { return TW; },
                getAltitudeText: function () { return altitudeEl.textContent; },
                playerScreenX: function () { return columnX(home.col) - camX; },
                rowScreenX: function (i, lane) {
                    var row = rows[i];
                    return columnX(row.baseCol - 1 + lane) - camTargetX;
                },
                chooseLane: chooseLane,
                handleSwipe: handleSwipe,
                startGame: startGame,
                pauseGame: pauseGame,
                resumeGame: resumeGame,
                restartGame: restartGame,
                setLevel: setLevel,
                zoneInfoAt: zoneInfoAt,
                displayAltAt: displayAltAt,
                jumpsForDisplayAlt: jumpsForDisplayAlt,
                formatAlt: formatAlt,
                skyColors: skyColors,
                platformStyle: platformStyle,
                nextQuestion: nextQuestion,
                multiplier: multiplier,
                streakProgress: streakProgress,
                punish: punish,
                reward: reward,
                columnX: columnX,
                gap: gap,
                speedNow: speedNow
            };
        }
    }

    init();
});
