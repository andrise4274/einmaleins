/*
 * Einmaleins – Reise ins All
 *
 * Endless climbing game for practising the multiplication tables.
 * A question is shown at the top, three answer platforms float above the
 * player. Swipe left / up / right (or arrow keys, or tap an answer) to jump
 * to the matching platform. Correct answers climb one row higher and add
 * altitude; the world slowly scrolls down, so slow answers make you sink.
 * The parallax background travels from the meadow through the atmosphere,
 * past the moon and the planets into the Milky Way and beyond.
 *
 * Questions are generated dynamically: distractors are plausible wrong
 * results and the correct answer position is shuffled every time. Questions
 * answered wrongly are pushed back into the practice bag so they reappear
 * more often.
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

    function playMusic() {
        var m = musicSwitched ? music2 : music1;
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
        musicSwitched = true;
        try {
            music1.pause();
            music2.currentTime = 0;
        } catch (e) {}
        playMusic();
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
    var bag = [];
    var lastQuestionKey = null;

    function buildBag() {
        bag = [];
        var a, b;
        if (MODE >= 1 && MODE <= 10) {
            for (b = 1; b <= 10; b++) bag.push(MODE + 'x' + b);
        } else {
            for (a = 1; a <= 10; a++) {
                for (b = 1; b <= 10; b++) bag.push(a + 'x' + b);
            }
        }
    }

    // Wrong answers push the question back into the bag so it reappears more often.
    function punish(key) {
        bag.push(key);
        bag.push(key);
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
        var key = bag[randInt(0, bag.length - 1)];
        if (key === prevKey && bag.length > 1) key = bag[randInt(0, bag.length - 1)];
        var parts = key.split('x');
        var a = parseInt(parts[0], 10), b = parseInt(parts[1], 10);
        var correct = a * b;
        var d = makeDistractors(a, b, correct);
        var answers = shuffle([correct, d[0], d[1]]);
        return {
            key: key,
            text: a + ' x ' + b,
            answers: answers,
            correctIndex: answers.indexOf(correct),
            a: a,
            b: b
        };
    }

    // ---------------------------------------------------------------- zones
    var ALT_PER_CORRECT = 10; // metres gained per correct answer
    var DEEP_CYCLE = 500;     // metres per deep-space section beyond the last zone

    var ZONES = [
        { name: 'Grüne Wiese',  alt: 0,    top: '#4fa8f7', bottom: '#dff3ff' },
        { name: 'Wolkenmeer',   alt: 30,   top: '#3d9bff', bottom: '#bfe6ff' },
        { name: 'Stratosphäre', alt: 80,   top: '#1b4fa0', bottom: '#7cc4ff' },
        { name: 'Weltraum',     alt: 150,  top: '#050a1f', bottom: '#1b4fa0' },
        { name: 'Mond',         alt: 250,  top: '#02030c', bottom: '#0b1230' },
        { name: 'Planeten',     alt: 400,  top: '#030214', bottom: '#1c0f3a' },
        { name: 'Milchstraße',  alt: 650,  top: '#0b0620', bottom: '#3a1d5e' },
        { name: 'Tiefes All',   alt: 1000, top: '#04020e', bottom: '#241045' }
    ];

    function zoneInfo(alt) {
        var last = ZONES.length - 1;
        var i;
        if (alt < ZONES[last].alt) {
            for (i = 0; i < last; i++) {
                if (alt < ZONES[i + 1].alt) {
                    return {
                        index: i,
                        name: ZONES[i].name,
                        alt: ZONES[i].alt,
                        nextAlt: ZONES[i + 1].alt,
                        top: ZONES[i].top,
                        bottom: ZONES[i].bottom,
                        nextTop: ZONES[i + 1].top,
                        nextBottom: ZONES[i + 1].bottom
                    };
                }
            }
        }
        var base = ZONES[last];
        var cycle = Math.floor((alt - base.alt) / DEEP_CYCLE);
        var hue = (cycle * 42) % 360;
        var nextHue = ((cycle + 1) * 42) % 360;
        return {
            index: last + cycle,
            name: cycle === 0 ? base.name : base.name + ' ' + (cycle + 1),
            alt: base.alt + cycle * DEEP_CYCLE,
            nextAlt: base.alt + (cycle + 1) * DEEP_CYCLE,
            top: hueRotate(base.top, hue),
            bottom: hueRotate(base.bottom, hue),
            nextTop: hueRotate(base.top, nextHue),
            nextBottom: hueRotate(base.bottom, nextHue)
        };
    }

    function skyColors(alt) {
        var zi = zoneInfo(alt);
        var t = smooth01(clamp((alt - zi.alt) / (zi.nextAlt - zi.alt), 0, 1));
        return {
            top: lerpColor(zi.top, zi.nextTop, t),
            bottom: lerpColor(zi.bottom, zi.nextBottom, t)
        };
    }

    // ---------------------------------------------------------------- layout
    var W = 0, H = 0;

    function gap() { return H * 0.20; }
    function ppm() { return gap() / ALT_PER_CORRECT; }
    function laneSpread() { return Math.min(W * 0.30, 280); }
    function laneX(i) {
        if (i === 0) return W / 2 - laneSpread();
        if (i === 2) return W / 2 + laneSpread();
        return W / 2;
    }
    function platformW() { return Math.min(W * 0.27, 190); }
    function platformH() { return clamp(H * 0.072, 42, 60); }
    function playerSize() { return clamp(H * 0.075, 44, 60); }
    function arcH() { return gap() * 0.5; }

    var LEVELS = {
        gemuetlich: { k: 0.035 },
        mittel: { k: 0.06 },
        schwer: { k: 0.11 },
        endgegner: { k: 0.17 }
    };
    var currentLevel = 'gemuetlich';

    function speedNow() {
        var ramp = Math.min(1 + altitude / 1200, 2);
        return H * LEVELS[currentLevel].k * ramp;
    }

    // ---------------------------------------------------------------- state
    var State = { START: 'start', PLAYING: 'playing', PAUSED: 'paused', OVER: 'over' };
    var state = State.START;

    var score = 0, combo = 0, bestCombo = 0, correctCount = 0, altitude = 0;
    var cameraY = 0;
    var home = null;
    var player = null;
    var rows = [];
    var particles = [];
    var texts = [];
    var shootStars = [];
    var nextShoot = 0;
    var shake = 0, flashA = 0;
    var time = 0;
    var currentZoneIndex = 0;

    function multiplier() {
        return 1 + Math.min(Math.floor(combo / 5), 4);
    }

    // ---------------------------------------------------------------- background data
    var STAR_LAYERS = [
        { count: 90, p: 0.05, minR: 0.6, maxR: 1.4, alpha: 0.55 },
        { count: 60, p: 0.11, minR: 1.0, maxR: 2.0, alpha: 0.75 },
        { count: 34, p: 0.20, minR: 1.6, maxR: 2.8, alpha: 0.95 }
    ];
    var stars = [];
    var clouds = [];
    var birds = [];
    var nebulas = [];

    var cloudSprites = [];
    var sunSprite = null, earthSprite = null, moonSprite = null;
    var marsSprite = null, jupiterSprite = null, saturnSprite = null, neptuneSprite = null;
    var galaxySprite = null, nebulaSprites = [];

    var PLANETS = [
        { key: 'mars',    alt: 430, p: 0.10, xf: 0.22, rf: 0.09, baseY: 0.25, wide: 1 },
        { key: 'jupiter', alt: 480, p: 0.08, xf: 0.78, rf: 0.15, baseY: 0.30, wide: 1 },
        { key: 'saturn',  alt: 540, p: 0.12, xf: 0.28, rf: 0.11, baseY: 0.28, wide: 2.2 },
        { key: 'neptune', alt: 600, p: 0.07, xf: 0.75, rf: 0.08, baseY: 0.22, wide: 1 }
    ];

    function makeSprite(size, fn) {
        var c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        var x = c.getContext('2d');
        fn(x, size);
        return c;
    }

    function buildCloudSprite(variant) {
        return makeSprite(220, function (x, s) {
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

        sunSprite = makeSprite(256, function (x, s) {
            var g = x.createRadialGradient(s / 2, s / 2, s * 0.05, s / 2, s / 2, s * 0.5);
            g.addColorStop(0, 'rgba(255,255,240,1)');
            g.addColorStop(0.25, 'rgba(255,236,160,0.95)');
            g.addColorStop(0.55, 'rgba(255,210,100,0.35)');
            g.addColorStop(1, 'rgba(255,200,80,0)');
            x.fillStyle = g;
            x.fillRect(0, 0, s, s);
        });

        earthSprite = makeSprite(384, function (x, s) {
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

        moonSprite = makeSprite(256, function (x, s) {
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

        marsSprite = makeSprite(256, function (x, s) {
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

        jupiterSprite = makeSprite(384, function (x, s) {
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

        saturnSprite = makeSprite(384, function (x, s) {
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

        neptuneSprite = makeSprite(256, function (x, s) {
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

        galaxySprite = makeSprite(512, function (x, s) {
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
            return makeSprite(256, function (x, s) {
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
    }

    function buildBackground() {
        var i, li;
        stars = [];
        for (li = 0; li < STAR_LAYERS.length; li++) {
            var L = STAR_LAYERS[li];
            var arr = [];
            for (i = 0; i < L.count; i++) {
                arr.push({
                    x: Math.random() * W,
                    y: Math.random() * (H + 40),
                    r: L.minR + Math.random() * (L.maxR - L.minR),
                    phase: Math.random() * PI2,
                    tw: 0.6 + Math.random() * 1.8
                });
            }
            stars.push({ cfg: L, items: arr });
        }
        clouds = [];
        for (i = 0; i < 16; i++) {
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
        for (i = 0; i < 9; i++) {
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
    }

    // ---------------------------------------------------------------- world
    function makeRow(worldY) {
        var q = nextQuestion(lastQuestionKey);
        lastQuestionKey = q.key;
        return { worldY: worldY, q: q, phase: Math.random() * PI2 };
    }

    function spawnAhead() {
        while (rows.length < 4) {
            var topY = rows.length ? rows[rows.length - 1].worldY : home.worldY;
            rows.push(makeRow(topY - gap()));
        }
    }

    function resetGame() {
        score = 0;
        combo = 0;
        bestCombo = 0;
        correctCount = 0;
        altitude = 0;
        cameraY = 0;
        shake = 0;
        flashA = 0;
        musicSwitched = false;
        buildBag();
        lastQuestionKey = null;
        home = { lane: 1, worldY: H * 0.55 };
        player = { x: laneX(1), worldY: home.worldY, mode: 'idle', jump: null, tilt: 0 };
        rows = [];
        spawnAhead();
        particles = [];
        texts = [];
        shootStars = [];
        currentZoneIndex = zoneInfo(0).index;
        updateHud();
        updateProgress();
    }

    // ---------------------------------------------------------------- hud
    function updateHud() {
        questionEl.textContent = rows.length ? rows[0].q.text + ' = ?' : '';
        scoreEl.textContent = String(score);
        altitudeEl.textContent = altitude + ' m';
        var zi = zoneInfo(altitude);
        zoneNameEl.textContent = zi.name;
        comboEl.textContent = String(combo);
        comboStatEl.classList.toggle('hot', combo >= 5);
    }

    function updateProgress() {
        var zi = zoneInfo(altitude);
        var prog = clamp((altitude - zi.alt) / (zi.nextAlt - zi.alt), 0, 1);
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
        var zi = zoneInfo(altitude);
        if (zi.index !== currentZoneIndex) {
            currentZoneIndex = zi.index;
            showBanner(zi.name, altitude + ' m erreicht');
            sfx.zone();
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
            updateHud();
        }
    }

    // ---------------------------------------------------------------- effects
    function spawnParticle(x, y, opts) {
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
        if (state === State.PLAYING && altitude > 140 && time > nextShoot) {
            shootStars.push({
                x: W * 0.1 + Math.random() * W * 0.8,
                y: Math.random() * H * 0.3,
                vx: -(240 + Math.random() * 160),
                vy: 120 + Math.random() * 80,
                life: 0,
                max: 0.9 + Math.random() * 0.5
            });
            nextShoot = time + 2.5 + Math.random() * 5;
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
    function chooseLane(lane) {
        if (state !== State.PLAYING || player.mode !== 'idle') return;
        if (!rows.length) return;
        hideHint();
        ensureAudio();
        var row = rows[0];
        var correct = (lane === row.q.correctIndex);
        player.mode = 'jump';
        player.jump = {
            t: 0,
            dur: 0.34,
            phase: 'out',
            fromX: player.x,
            fromWorldY: player.worldY,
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
        var targetX = laneX(j.lane);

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
            var homeX = laneX(home.lane);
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
        var pts = 10 * multiplier();

        home = { lane: j.lane, worldY: row.worldY };
        player.mode = 'idle';
        player.jump = null;
        player.tilt = 0;
        player.x = laneX(j.lane);
        player.worldY = row.worldY;

        var idx = rows.indexOf(row);
        if (idx >= 0) rows.splice(idx, 1);
        spawnAhead();

        score += pts;
        combo += 1;
        if (combo > bestCombo) bestCombo = combo;
        correctCount += 1;
        altitude += ALT_PER_CORRECT;

        var px = laneX(j.lane);
        var py = row.worldY - cameraY;
        burst(px, py, 16, ['#fbbf24', '#34d399', '#7dd3fc', '#a78bfa', '#ffffff'], 200);
        floatText('+' + pts, px, py - platformH() - 12, '#fbbf24', 28, 1.0);
        if (combo > 0 && combo % 5 === 0) {
            floatText('Serie x' + multiplier() + '!', W / 2, H * 0.30, '#fdba74', 30, 1.3);
        }
        // poof at the platform we left behind
        burst(laneX(oldHome.lane), oldHome.worldY - cameraY, 8, ['#ffffff', '#cbd5e1'], 90);

        if (!musicSwitched && correctCount >= 100) switchMusic();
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
        var best = loadNum('einmaleins_best', 0);
        var isRecord = score > best;
        if (isRecord) saveNum('einmaleins_best', score);
        var zi = zoneInfo(altitude);
        var msg;
        if (zi.index <= 1) msg = 'Weiter üben – jeder Flug wird besser!';
        else if (zi.index === 2) msg = 'Stark! Du bist durch die Stratosphäre geflogen.';
        else if (zi.index === 3) msg = 'Du warst schon im Weltraum!';
        else if (zi.index === 4) msg = 'Du bist bis zum Mond gekommen – respekt!';
        else if (zi.index === 5) msg = 'Bei den Planeten angekommen. Weiter so!';
        else if (zi.index === 6) msg = 'Mitten in der Milchstraße! Unglaublich!';
        else msg = 'Unaufhaltsam – du fliegst bis ins tiefe All!';

        overTitle.textContent = isRecord ? 'Neuer Rekord!' : 'Flug beendet';
        overMessage.textContent = 'Du hast die Zone "' + zi.name + '" erreicht. ' + msg;
        overScore.textContent = String(score);
        overAltitude.textContent = altitude + ' m';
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
            var w = platformW(), h = platformH();
            for (var i = 0; i < 3; i++) {
                var px = laneX(i);
                if (x1 >= px - w / 2 - 14 && x1 <= px + w / 2 + 14 &&
                    y1 >= sy - h - 30 && y1 <= sy + h + 14) {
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
        canvas.addEventListener('touchstart', function (e) {
            e.preventDefault();
            ensureAudio();
            var t0 = e.changedTouches[0];
            touchStart = { x: t0.clientX, y: t0.clientY };
        }, { passive: false });
        canvas.addEventListener('touchend', function (e) {
            e.preventDefault();
            if (!touchStart) return;
            var t1 = e.changedTouches[0];
            handleSwipe(touchStart.x, touchStart.y, t1.clientX, t1.clientY);
            touchStart = null;
        }, { passive: false });
        canvas.addEventListener('touchcancel', function () {
            touchStart = null;
        }, { passive: false });

        var mouseStart = null;
        canvas.addEventListener('mousedown', function (e) {
            ensureAudio();
            mouseStart = { x: e.clientX, y: e.clientY };
        });
        canvas.addEventListener('mouseup', function (e) {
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
        if (state === State.PLAYING) {
            // camera constantly moves up in world space, so the world scrolls
            // down on screen and an idle player sinks towards the bottom
            cameraY -= speedNow() * dt;

            if (player.mode === 'idle') {
                player.x = laneX(home.lane);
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

            if (player.mode === 'idle' && home.worldY - cameraY > H + playerSize() + 30) {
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

    function platformStyle() {
        if (altitude < 150) return 'cloud';
        if (altitude < 400) return 'rock';
        if (altitude < 650) return 'crystal';
        return 'nebula';
    }

    function drawPlatform(cx, topY, style, opts) {
        var w = platformW(), h = platformH();
        var bob = Math.sin(time * 2 + opts.phase) * 3;
        var y = topY + bob;
        var x = cx - w / 2;

        ctx.save();
        if (opts.home) {
            ctx.shadowColor = 'rgba(251,191,36,0.9)';
            ctx.shadowBlur = 18;
        }

        if (style === 'cloud') {
            ctx.fillStyle = 'rgba(140,170,220,0.45)';
            roundRectPath(x + 2, y + 5, w, h, h / 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            roundRectPath(x, y, w, h, h / 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(cx - w * 0.22, y + 3, h * 0.40, Math.PI, 0);
            ctx.arc(cx + w * 0.04, y - h * 0.10, h * 0.48, Math.PI, 0);
            ctx.arc(cx + w * 0.27, y + 3, h * 0.34, Math.PI, 0);
            ctx.fill();
        } else if (style === 'rock') {
            var g = ctx.createLinearGradient(0, y, 0, y + h);
            g.addColorStop(0, '#aab4c4');
            g.addColorStop(1, '#6b7280');
            ctx.fillStyle = g;
            roundRectPath(x, y, w, h, h / 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(0,0,0,0.14)';
            ctx.beginPath();
            ctx.ellipse(cx - w * 0.20, y + h * 0.62, w * 0.09, h * 0.15, 0, 0, PI2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(cx + w * 0.18, y + h * 0.38, w * 0.07, h * 0.11, 0, 0, PI2);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.25)';
            roundRectPath(x + 5, y + 4, w - 10, h * 0.18, h * 0.09);
            ctx.fill();
        } else if (style === 'crystal') {
            var g2 = ctx.createLinearGradient(0, y, 0, y + h);
            g2.addColorStop(0, '#8b5cf6');
            g2.addColorStop(1, '#2563eb');
            ctx.fillStyle = g2;
            roundRectPath(x, y, w, h, h / 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.22)';
            ctx.beginPath();
            ctx.moveTo(x + 8, y + 5);
            ctx.lineTo(x + w - 8, y + 5);
            ctx.lineTo(cx, y + h * 0.45);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.85)';
            var sparks = [[-0.28, 0.30], [0.22, 0.62], [0.05, 0.25]];
            for (var i = 0; i < sparks.length; i++) {
                var sx = cx + w * sparks[i][0];
                var sy = y + h * sparks[i][1];
                ctx.beginPath();
                ctx.moveTo(sx, sy - 3);
                ctx.lineTo(sx + 2, sy);
                ctx.lineTo(sx, sy + 3);
                ctx.lineTo(sx - 2, sy);
                ctx.closePath();
                ctx.fill();
            }
        } else {
            ctx.fillStyle = 'rgba(13,8,32,0.88)';
            roundRectPath(x, y, w, h, h / 2);
            ctx.fill();
            ctx.strokeStyle = '#22d3ee';
            ctx.lineWidth = 2;
            ctx.shadowColor = '#22d3ee';
            ctx.shadowBlur = 14;
            roundRectPath(x, y, w, h, h / 2);
            ctx.stroke();
            ctx.shadowBlur = 0;
            ctx.fillStyle = 'rgba(255,255,255,0.9)';
            var dots = [[-0.30, 0.30], [0.26, 0.28], [0.02, 0.70]];
            for (var d = 0; d < dots.length; d++) {
                ctx.beginPath();
                ctx.arc(cx + w * dots[d][0], y + h * dots[d][1], 1.6, 0, PI2);
                ctx.fill();
            }
        }
        ctx.restore();

        if (opts.current) {
            var pulse = 0.30 + 0.25 * Math.sin(time * 4 + opts.phase);
            ctx.strokeStyle = 'rgba(255,255,255,' + pulse.toFixed(3) + ')';
            ctx.lineWidth = 2.5;
            roundRectPath(x - 4, y - 4, w + 8, h + 8, (h + 8) / 2);
            ctx.stroke();
        }

        if (opts.home) {
            // small pennant so the home platform is easy to spot
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(x + 10, y);
            ctx.lineTo(x + 10, y - 22);
            ctx.stroke();
            ctx.fillStyle = '#fbbf24';
            ctx.beginPath();
            ctx.moveTo(x + 10, y - 22);
            ctx.lineTo(x + 26, y - 17);
            ctx.lineTo(x + 10, y - 12);
            ctx.closePath();
            ctx.fill();
        }

        if (opts.text !== null && opts.text !== undefined) {
            ctx.fillStyle = style === 'cloud' ? '#1e3a5f' : '#ffffff';
            ctx.font = '800 ' + Math.round(h * 0.52) + 'px "Segoe UI", system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            if (style !== 'cloud') {
                ctx.shadowColor = 'rgba(0,0,0,0.45)';
                ctx.shadowBlur = 4;
            }
            ctx.fillText(String(opts.text), cx, y + h * 0.56);
            ctx.shadowBlur = 0;
        }
    }

    // ---------------------------------------------------------------- draw background
    function drawSun() {
        var vis = 1 - smoothstep(50, 130, altitude);
        if (vis <= 0.01) return;
        var sy = H * 0.16 + altitude * ppm() * 0.03;
        ctx.globalAlpha = vis;
        ctx.drawImage(sunSprite, W * 0.82 - 80, sy - 80, 160, 160);
        ctx.globalAlpha = 1;
    }

    function drawStars() {
        var vis = smoothstep(90, 200, altitude);
        if (vis <= 0.01) return;
        for (var li = 0; li < stars.length; li++) {
            var layer = stars[li];
            var cfg = layer.cfg;
            for (var i = 0; i < layer.items.length; i++) {
                var s = layer.items[i];
                var sy = mod(s.y + altitude * ppm() * cfg.p + time * 1.5, H + 40) - 20;
                var sx = s.x + Math.sin(time * 0.2 + s.phase) * 6;
                var tw = 0.72 + 0.28 * Math.sin(time * s.tw + s.phase);
                ctx.globalAlpha = clamp(cfg.alpha * vis * tw, 0, 1);
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(sx, sy, s.r, 0, PI2);
                ctx.fill();
                if (s.r > 2.2) {
                    ctx.strokeStyle = 'rgba(255,255,255,' + (0.5 * tw).toFixed(3) + ')';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(sx - s.r * 2.4, sy);
                    ctx.lineTo(sx + s.r * 2.4, sy);
                    ctx.moveTo(sx, sy - s.r * 2.4);
                    ctx.lineTo(sx, sy + s.r * 2.4);
                    ctx.stroke();
                }
            }
        }
        ctx.globalAlpha = 1;
    }

    function drawShootingStars() {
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

    function drawNebulas() {
        var vis = smoothstep(500, 680, altitude);
        if (vis <= 0.01) return;
        var maxDim = Math.max(W, H);
        for (var i = 0; i < nebulas.length; i++) {
            var n = nebulas[i];
            var size = n.s * maxDim;
            var sy = mod(n.y + altitude * ppm() * n.p, H + 220) - 110;
            var sx = n.x + Math.sin(time * 0.05 + n.ph) * 24;
            ctx.globalAlpha = clamp(n.alpha * vis, 0, 1);
            ctx.drawImage(nebulaSprites[n.sprite], sx - size / 2, sy - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
    }

    function drawGalaxy() {
        var vis = smoothstep(540, 680, altitude) * 0.95;
        if (vis <= 0.01) return;
        var sy = H * 0.35 + (altitude - 700) * ppm() * 0.05;
        var size = Math.max(W, H) * 1.25;
        if (sy < -size / 2 || sy > H + size / 2) return;
        ctx.save();
        ctx.globalAlpha = vis;
        ctx.translate(W * 0.5, sy);
        ctx.rotate(-0.45);
        ctx.drawImage(galaxySprite, -size / 2, -size / 2, size, size);
        ctx.restore();
    }

    function drawPlanets() {
        var m = Math.min(W, H);
        for (var i = 0; i < PLANETS.length; i++) {
            var p = PLANETS[i];
            var sy = H * p.baseY + (altitude - p.alt) * ppm() * p.p;
            var r = m * p.rf;
            var size = r * 2 * p.wide;
            if (sy < -size || sy > H + size) continue;
            var sprite = p.key === 'mars' ? marsSprite :
                p.key === 'jupiter' ? jupiterSprite :
                p.key === 'saturn' ? saturnSprite : neptuneSprite;
            ctx.drawImage(sprite, W * p.xf - size / 2, sy - size / 2, size, size);
        }
    }

    function drawMoon() {
        var sy = H * 0.30 + (altitude - 250) * ppm() * 0.10;
        var r = Math.min(W, H) * 0.16;
        if (sy < -r || sy > H + r) return;
        ctx.drawImage(moonSprite, W * 0.72 - r, sy - r, r * 2, r * 2);
    }

    function drawEarth() {
        var vis = smoothstep(15, 55, altitude) * (1 - smoothstep(240, 360, altitude));
        if (vis <= 0.01) return;
        var er = Math.min(W * 0.75, H * 0.85);
        var ey = H * 1.15 + altitude * ppm() * 0.12;
        if (ey - er > H) return;
        ctx.globalAlpha = vis;
        ctx.drawImage(earthSprite, W * 0.5 - er, ey - er, er * 2, er * 2);
        ctx.globalAlpha = 1;
    }

    function drawHills() {
        var vis = 1 - smoothstep(35, 85, altitude);
        if (vis <= 0.01) return;
        var i;
        var baseY = H + 12 + altitude * ppm() * 0.05;
        ctx.globalAlpha = vis * 0.85;
        ctx.fillStyle = '#86c98a';
        for (i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.ellipse(W * (0.18 + i * 0.34), baseY, W * 0.42, H * 0.15, 0, Math.PI, PI2);
            ctx.fill();
        }
        var baseY2 = H + 40 + altitude * ppm() * 0.09;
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
        var vis = 1 - smoothstep(70, 170, altitude);
        if (vis <= 0.01) return;
        for (var i = 0; i < clouds.length; i++) {
            var c = clouds[i];
            var sy = mod(c.y + altitude * ppm() * c.p, H + 80) - 40;
            var sx = mod(c.x + time * c.vx, W + 200) - 100;
            var size = 120 * c.s;
            ctx.globalAlpha = clamp(c.alpha * vis, 0, 1);
            ctx.drawImage(cloudSprites[c.sprite], sx, sy, size, size);
        }
        ctx.globalAlpha = 1;
    }

    function drawBirds() {
        var vis = smoothstep(8, 20, altitude) * (1 - smoothstep(70, 110, altitude));
        if (vis <= 0.01) return;
        ctx.strokeStyle = 'rgba(30,41,59,' + (0.75 * vis).toFixed(3) + ')';
        ctx.lineWidth = 2;
        for (var i = 0; i < birds.length; i++) {
            var b = birds[i];
            var sy = mod(b.y + altitude * ppm() * b.p, H * 0.6) + H * 0.08;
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
    function drawRows() {
        var style = platformStyle();
        for (var i = rows.length - 1; i >= 0; i--) {
            var row = rows[i];
            var sy = row.worldY - cameraY;
            if (sy < -160 || sy > H + 160) continue;
            for (var l = 0; l < 3; l++) {
                drawPlatform(laneX(l), sy, style, {
                    text: row.q.answers[l],
                    phase: row.phase + l * 1.7,
                    current: i === 0 && state === State.PLAYING && player.mode === 'idle',
                    home: false
                });
            }
        }
    }

    function drawHome() {
        var sy = home.worldY - cameraY;
        if (sy < -160 || sy > H + 160) return;
        drawPlatform(laneX(home.lane), sy, platformStyle(), {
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
            ctx.shadowColor = 'rgba(0,0,0,0.5)';
            ctx.shadowBlur = 6;
            ctx.fillText(t.text, t.x, t.y);
        }
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
    }

    function drawPlayer() {
        var s = playerSize();
        var feetSY = player.worldY - cameraY;
        var bob = player.mode === 'idle' ? Math.sin(time * 3) * 2 : 0;
        var cx = player.x;
        var cy = feetSY - s / 2 + bob;

        var g = ctx.createRadialGradient(cx, cy, s * 0.2, cx, cy, s * 0.95);
        g.addColorStop(0, 'rgba(125,211,252,0.35)');
        g.addColorStop(1, 'rgba(125,211,252,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.95, 0, PI2);
        ctx.fill();

        var flick = 0.7 + Math.random() * 0.6;
        var flameLen = (player.mode === 'idle' ? 10 : 22) * flick;
        var fg = ctx.createLinearGradient(cx, feetSY, cx, feetSY + flameLen);
        fg.addColorStop(0, 'rgba(253,224,71,0.95)');
        fg.addColorStop(0.5, 'rgba(249,115,22,0.8)');
        fg.addColorStop(1, 'rgba(249,115,22,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(cx - s * 0.14, feetSY - 2);
        ctx.lineTo(cx + s * 0.14, feetSY - 2);
        ctx.lineTo(cx, feetSY + flameLen);
        ctx.closePath();
        ctx.fill();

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

    function drawDanger() {
        if (state !== State.PLAYING || player.mode !== 'idle') return;
        var sy = home.worldY - cameraY;
        if (sy <= H * 0.66) return;
        var a = clamp((sy - H * 0.66) / (H * 0.34), 0, 1);
        var pulse = 0.65 + 0.35 * Math.sin(time * 7);
        var g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
        g.addColorStop(0, 'rgba(239,68,68,0)');
        g.addColorStop(1, 'rgba(239,68,68,' + (a * 0.5 * pulse).toFixed(3) + ')');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
    }

    function draw() {
        var sky = skyColors(altitude);
        var grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, sky.top);
        grad.addColorStop(1, sky.bottom);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        ctx.save();
        if (shake > 0.3) {
            ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
        }

        drawSun();
        drawStars();
        drawShootingStars();
        drawNebulas();
        drawGalaxy();
        drawPlanets();
        drawMoon();
        drawEarth();
        drawHills();
        drawClouds();
        drawBirds();
        drawRows();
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
    }

    // ---------------------------------------------------------------- resize
    function resize() {
        var oldH = H;
        W = window.innerWidth;
        H = window.innerHeight;
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        canvas.style.width = W + 'px';
        canvas.style.height = H + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        if (oldH > 0 && home && Math.abs(H / oldH - 1) > 0.08) {
            var ratio = H / oldH;
            cameraY *= ratio;
            home.worldY *= ratio;
            player.worldY *= ratio;
            if (player.jump) {
                player.jump.fromWorldY *= ratio;
                player.jump.apexWorldY *= ratio;
            }
            for (var i = 0; i < rows.length; i++) rows[i].worldY *= ratio;
        }
        buildBackground();
        buildSprites();
    }

    // ---------------------------------------------------------------- loop
    var lastTs = 0;

    function frame(ts) {
        requestAnimationFrame(frame);
        if (!lastTs) lastTs = ts;
        var dt = (ts - lastTs) / 1000;
        lastTs = ts;
        if (dt > 0.05) dt = 0.05;
        if (dt < 0) dt = 0;
        if (state !== State.PAUSED) time += dt;
        update(dt);
        draw();
    }

    // ---------------------------------------------------------------- init
    function init() {
        cacheDom();
        muted = loadStr('einmaleins_muted', '0') === '1';
        var lvl = loadStr('einmaleins_level', 'gemuetlich');
        currentLevel = LEVELS[lvl] ? lvl : 'gemuetlich';

        resize();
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
                getAltitude: function () { return altitude; },
                getCombo: function () { return combo; },
                getRows: function () { return rows; },
                getHome: function () { return home; },
                getPlayer: function () { return player; },
                getCameraY: function () { return cameraY; },
                getBag: function () { return bag; },
                getMode: function () { return MODE; },
                getTime: function () { return time; },
                chooseLane: chooseLane,
                handleSwipe: handleSwipe,
                startGame: startGame,
                pauseGame: pauseGame,
                resumeGame: resumeGame,
                restartGame: restartGame,
                setLevel: setLevel,
                zoneInfo: zoneInfo,
                skyColors: skyColors,
                nextQuestion: nextQuestion,
                multiplier: multiplier,
                laneX: laneX,
                gap: gap,
                speedNow: speedNow
            };
        }
    }

    init();
});
