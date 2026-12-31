/* Itqan lesson recorder — in-page recorder hook.
 *
 * Injected with page.evaluateOnNewDocument() BEFORE any of the app's scripts run.
 * It does not read or modify the app's recording code: it only taps the browser's
 * own WebRTC surface, so whatever the room sends us (teacher audio mix + screen
 * video + camera) is captured the same way a student device receives it.
 *
 * Exposed API (window.__REC):
 *   start()   -> start a MediaRecorder over the composite canvas + mixed audio
 *   stop()    -> stop and resolve when the last chunk is on disk
 *   status()  -> {on, state, bytes, chunks, tracks:{audio,video}, ac, error}
 */
(function () {
  if (window.__REC) return;

  /* ---------- 1. tap every inbound track ---------- */
  var T = { audio: new Map(), video: new Map() };
  function reg(t) {
    try {
      if (!t || (t.kind !== 'audio' && t.kind !== 'video')) return;
      var m = T[t.kind];
      if (!m.has(t.id)) {
        m.set(t.id, t);
        try { t.addEventListener('ended', function () { m.delete(t.id); }); } catch (e) {}
      }
    } catch (e) {}
  }

  var PCS = [];
  var RTC = window.RTCPeerConnection || window.webkitRTCPeerConnection;
  if (RTC) {
    function Wrapped() {
      var pc = new (Function.prototype.bind.apply(RTC, [null].concat([].slice.call(arguments))))();
      PCS.push(pc);
      var add = pc.addEventListener ? pc.addEventListener.bind(pc) : null;
      if (add) {
        pc.addEventListener = function (ev, fn, opt) {
          if (ev === 'track') {
            return add(ev, function (e) { reg(e && e.track); try { fn && fn(e); } catch (x) {} }, opt);
          }
          return add(ev, fn, opt);
        };
      }
      try {
        Object.defineProperty(pc, 'ontrack', {
          configurable: true,
          get: function () { return null; },
          set: function (fn) {
            if (add) add('track', function (e) { reg(e && e.track); try { fn && fn(e); } catch (x) {} });
          }
        });
      } catch (e) {}
      return pc;
    }
    Wrapped.prototype = RTC.prototype;
    try { Object.keys(RTC).forEach(function (k) { try { Wrapped[k] = RTC[k]; } catch (e) {} }); } catch (e) {}
    try { window.RTCPeerConnection = Wrapped; window.webkitRTCPeerConnection = Wrapped; } catch (e) {}
  }

  /* Cloudflare SFU pulls arrive as plain tracks added to a fresh MediaStream */
  try {
    var MS = window.MediaStream && window.MediaStream.prototype;
    if (MS && MS.addTrack) {
      var oAdd = MS.addTrack;
      MS.addTrack = function (t) { reg(t); return oAdd.apply(this, arguments); };
    }
  } catch (e) {}

  setInterval(function () {
    for (var i = 0; i < PCS.length; i++) {
      try { PCS[i].getReceivers().forEach(function (r) { reg(r && r.track); }); } catch (e) {}
    }
  }, 1500);

  /* ---------- 2. the recorder ---------- */
  var R = {
    on: 0, state: 'idle', rec: null, cv: null, g: null, ac: null, dest: null,
    nodes: new Map(), els: new Map(), chunks: 0, bytes: 0, sent: 0, error: '',
    startedAt: 0, stoppedAt: 0, idx: 0, queue: [], busy: 0, drawTimer: null, syncTimer: null
  };
  var W = 1280, H = 720, FPS = 8;
  var VB = 180000, AB = 24000;
  var MIME = '';

  function post(blob) {
    R.queue.push(blob);
    pump();
  }
  function pump() {
    if (R.busy || !R.queue.length) return;
    R.busy = 1;
    var b = R.queue.shift();
    fetch('/__rec/chunk?i=' + (R.idx++), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: b })
      .then(function (r) { if (!r.ok) throw new Error('sink ' + r.status); R.sent += b.size; })
      .catch(function (e) { R.error = String((e && e.message) || e); R.queue.unshift(b); })
      .then(function () { R.busy = 0; if (R.queue.length) setTimeout(pump, R.error ? 1500 : 0); });
  }

  function elFor(t) {
    var v = R.els.get(t.id);
    if (v) return v;
    v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.autoplay = true;
    v.style.cssText = 'position:fixed;left:-4px;top:-4px;width:2px;height:2px;opacity:.01;pointer-events:none';
    try { v.srcObject = new MediaStream([t]); } catch (e) {}
    try { v.play().catch(function () {}); } catch (e) {}
    document.body.appendChild(v);
    R.els.set(t.id, v);
    return v;
  }

  function sync() {
    /* audio: every inbound track into one MediaStreamDestination */
    T.audio.forEach(function (t, id) {
      if (R.nodes.has(id)) return;
      try {
        var n = R.ac.createMediaStreamSource(new MediaStream([t]));
        n.connect(R.mix || R.dest);
        R.nodes.set(id, n);
      } catch (e) {}
    });
    /* video: attach to a hidden element so the compositor can draw it */
    T.video.forEach(function (t) { elFor(t); });
    if (R.ac && R.ac.state !== 'running' && R.ac.state !== 'closed') { try { R.ac.resume().catch(function () {}); } catch (e) {} }
  }

  function fit(g, v, w, h, boxW, boxH, dx, dy) {
    var r = Math.min(boxW / w, boxH / h);
    var ww = Math.round(w * r), hh = Math.round(h * r);
    try { g.drawImage(v, dx + Math.round((boxW - ww) / 2), dy + Math.round((boxH - hh) / 2), ww, hh); } catch (e) {}
  }

  function draw() {
    var g = R.g;
    if (!g) return;
    g.fillStyle = '#0b1218'; g.fillRect(0, 0, W, H);
    /* 31 Dec: pick by shape, not by area. The board track starts small (simulcast
       ramps it up from 320x180), so "biggest wins" made the portrait camera the main
       picture for the first minute and pushed the board into the tiny inset. Landscape
       wins; area only breaks a tie between two tracks of the same shape. */
    var cands = [];
    T.video.forEach(function (t) {
      var v = R.els.get(t.id);
      if (!v || !v.videoWidth) return;
      var landscape = v.videoWidth >= v.videoHeight * 1.2 ? 1 : 0;
      cands.push({ v: v, score: landscape * 1e12 + v.videoWidth * v.videoHeight });
    });
    cands.sort(function (a, b) { return b.score - a.score; });
    var main = cands[0] ? cands[0].v : null, cam = cands[1] ? cands[1].v : null;
    if (main) fit(g, main, main.videoWidth, main.videoHeight, W, H, 0, 0);
    else {
      g.fillStyle = '#8f9cab'; g.font = '20px sans-serif'; g.textAlign = 'center';
      g.fillText('…', W / 2, H / 2);
      g.textAlign = 'start';
    }
    if (cam && main && cam.videoWidth) {
      var pw = 288, ph = Math.round(pw * cam.videoHeight / cam.videoWidth);
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(W - pw - 14, H - ph - 14, pw, ph);
      fit(g, cam, cam.videoWidth, cam.videoHeight, pw, ph, W - pw - 14, H - ph - 14);
    }
  }

  function pickMime() {
    var c = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < c.length; i++) {
      try { if (MediaRecorder.isTypeSupported(c[i])) return c[i]; } catch (e) {}
    }
    return 'video/webm';
  }

  window.__REC = {
    start: function (o) {
      o = o || {};
      if (R.on) return Promise.resolve({ ok: true, already: 1 });
      try {
        W = o.w || W; H = o.h || H; FPS = o.fps || FPS; VB = o.vb || VB; AB = o.ab || AB;
        R.cv = document.createElement('canvas'); R.cv.width = W; R.cv.height = H;
        R.g = R.cv.getContext('2d', { alpha: false });
        var AC = window.AudioContext || window.webkitAudioContext;
        R.ac = new AC({ sampleRate: 48000, latencyHint: 'interactive' });
        R.dest = R.ac.createMediaStreamDestination();
        /* 31 Dec: peaks were hitting 0 dBFS in the captured stream (no AGC on the page,
           no gain in ffmpeg), so trim 20% and limit before the destination. */
        try {
          R.mix = R.ac.createGain(); R.mix.gain.value = 0.8;
          R.lim = R.ac.createDynamicsCompressor();
          R.lim.threshold.value = -3; R.lim.knee.value = 0; R.lim.ratio.value = 20;
          R.lim.attack.value = 0.003; R.lim.release.value = 0.25;
          R.mix.connect(R.lim); R.lim.connect(R.dest);
        } catch (e) { R.mix = null; }

        try { R.ac.resume(); } catch (e) {}
        sync();
        MIME = pickMime();
        var vTrack = R.cv.captureStream(FPS).getVideoTracks()[0];
        var aTrack = R.dest.stream.getAudioTracks()[0];
        var ms = new MediaStream([vTrack, aTrack].filter(Boolean));
        R.rec = new MediaRecorder(ms, { mimeType: MIME, videoBitsPerSecond: VB, audioBitsPerSecond: AB });
        R.rec.ondataavailable = function (e) { if (e.data && e.data.size) { R.chunks++; R.bytes += e.data.size; post(e.data); } };
        R.rec.onerror = function (e) { R.error = 'rec ' + String((e && e.error && e.error.name) || e); };
        R.rec.start(2000);
        R.drawTimer = setInterval(draw, Math.round(1000 / FPS));
        R.syncTimer = setInterval(sync, 1500);
        /* 31 Dec: the teacher page closes the board/program call when recOwner flips to 't'
           (coMedia() closes _mc and nothing re-opens it), so the recording went black ~1 min
           in. While recording with no live video track, ask the page to re-open it. */
        clearInterval(R.coTimer);
        R.coTimer = setInterval(function () {
          if (!R.on) return;
          var live = 0;
          T.video.forEach(function (t) { if (t && t.readyState === 'live') live++; });
          if (live) return;
          try { if (typeof window.coMedia === 'function') window.coMedia(); } catch (e) {}
        }, 15000);

        draw();
        R.on = 1; R.state = 'recording'; R.startedAt = Date.now();
        return Promise.resolve({ ok: true, mime: MIME, w: W, h: H, fps: FPS, vb: VB, ab: AB });
      } catch (e) {
        R.error = 'start ' + String((e && e.message) || e);
        return Promise.resolve({ ok: false, error: R.error });
      }
    },
    stop: function () {
      return new Promise(function (res) {
        if (!R.on || !R.rec) return res(window.__REC.status());
        R.on = 0; try { clearInterval(R.coTimer); } catch (e) {}
        R.rec.onstop = function () {
          clearInterval(R.drawTimer); clearInterval(R.syncTimer);
          try { R.nodes.forEach(function (n) { try { n.disconnect(); } catch (e) {} }); } catch (e) {}
          try { R.els.forEach(function (v) { try { v.srcObject = null; v.remove(); } catch (e) {} }); } catch (e) {}
          try { R.ac && R.ac.close(); } catch (e) {}
          R.state = 'stopped'; R.stoppedAt = Date.now();
          var t0 = Date.now();
          (function wait() {
            if ((!R.queue.length && !R.busy) || Date.now() - t0 > 120000) return res(window.__REC.status());
            setTimeout(wait, 250);
          })();
        };
        try { R.rec.stop(); } catch (e) { R.state = 'stopped'; res(window.__REC.status()); }
      });
    },
    status: function () {
      return {
        on: R.on, state: R.state, mime: MIME, chunks: R.chunks, bytes: R.bytes, sent: R.sent,
        queued: R.queue.length, error: R.error, startedAt: R.startedAt, stoppedAt: R.stoppedAt,
        ac: R.ac ? R.ac.state : '', tracks: { audio: T.audio.size, video: T.video.size },
        audioLive: Array.from(T.audio.values()).filter(function (t) { return t.readyState === 'live'; }).length,
        videoLive: Array.from(T.video.values()).filter(function (t) { return t.readyState === 'live'; }).length,
        /* 31 Dec: per-track detail so a black picture can be traced to one track.
           For every video track: its own size, whether the hidden <video> that the
           composite draws from actually received frames, and whether it is live. */
        detail: (function () {
          var out = [];
          T.video.forEach(function (t) {
            var v = R.els.get(t.id);
            var frames = 0;
            try { frames = v && v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality().totalVideoFrames : (v ? (v.webkitDecodedFrameCount || 0) : 0); } catch (e) {}
            out.push('v' + (t.id || '?').toString().slice(-4) + ':' + (v ? v.videoWidth : 0) + 'x' + (v ? v.videoHeight : 0) + ' f=' + frames + ' ' + t.readyState);
          });
          return out;
        })()
      };
    }
  };
})();
