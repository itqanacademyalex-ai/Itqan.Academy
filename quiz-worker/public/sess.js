/* ===== نبض الجلسة (Session pulse) =====
   الصفحة (الكورة أو المطبخ) بتبعت حالتها كل ٥ ثواني على /q/sess،
   واللوحة بتعرض كل جلسة عدّى عليها أقل من ٣٠ ثانية من غير نبض وتشيل الباقي.
   النبض بيقرا الحالة من الصفحة نفسها (مفيش أي إدخال من المستخدم). */
(function () {
  var sid = 's' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  var started = Date.now();
  var last = 0, timer = null;

  function ev(name) { try { return eval(name) } catch (e) { return undefined } }
  function txt(id) { var el = document.getElementById(id); return el ? (el.textContent || '').trim() : '' }
  function arNum(s) {
    return String(s || '').replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d) }).replace(/[^0-9]/g, '');
  }
  function seen(id) { var el = document.getElementById(id); return !!(el && el.offsetParent !== null) }

  function snapshot() {
    var v;
    /* ===== المطبخ ===== */
    if (document.getElementById('qtext') || document.getElementById('s0c')) {
      var m = ev('mode'), S = ev('S');
      var mode = (m === 'host' || m === 'guest') ? 'online' : 'same';
      var names = [txt('s0n') || 'لاعب ١', txt('s1n') || 'لاعب ٢'];
      var bank = '', q = '', sc = [0, 0];
      if (S) {
        names = [String(S.names[0] || names[0]).slice(0, 18), String(S.names[1] || names[1]).slice(0, 18)];
        bank = S.bank || '';
        q = 'سؤال ' + ((S.qn | 0) + 1) + ' · ' + ((S.inv[0] || []).length) + '/' + ((S.inv[1] || []).length) + ' مكوّن';
        sc = [(S.inv[0] || []).length, (S.inv[1] || []).length];
      } else {
        bank = (location.search.match(/bank=([^&]+)/) || [])[1] || '';
        q = txt('qtext').slice(0, 60);
        sc = [arNum(txt('s0c')) | 0, arNum(txt('s1c')) | 0];
      }
      if (!seen('scGame') && !S) return null;
      return { page: 'kitchen', mode: mode, names: names, bank: bank, q: q, score: sc };
    }
    /* ===== الكورة ===== */
    if (document.getElementById('md') || document.getElementById('nm0')) {
      var online = ev('online'), md = ev('mode'), sc2 = ev('score'), nms = ev('nm');
      var bank2 = ev('topic') || (document.getElementById('tp') ? document.getElementById('tp').value : '');
      var qn = ev('qNo');
      var mode2 = online ? 'online' : (String(md) === '1' ? 'solo' : 'same');
      var names2 = Array.isArray(nms) && nms.length ? [nms[0], nms[1]] : [txt('nm0'), txt('nm1')];
      if (!names2[0] && !names2[1]) return null;
      var prog = (typeof qn === 'number' ? ('سؤال ' + (qn + 1)) : '');
      return {
        page: 'football', mode: mode2,
        names: [String(names2[0] || '').slice(0, 18), String(names2[1] || '').slice(0, 18)],
        bank: String(bank2 || ''),
        q: prog,
        score: Array.isArray(sc2) ? [sc2[0] | 0, sc2[1] | 0] : [0, 0]
      };
    }
    return null;
  }

  function pulse(force) {
    var now = Date.now();
    if (!force && now - last < 4500) return;
    var s = snapshot();
    if (!s) return;
    last = now;
    s.sid = sid; s.started = started;
    try {
      fetch('/q/sess', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(s), cache: 'no-store', keepalive: true
      }).catch(function () {});
    } catch (e) {}
  }

  function start() { if (!timer) { pulse(true); timer = setInterval(pulse, 5000) } }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) pulse(true) });
  if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(start, 900);
  else addEventListener('load', function () { setTimeout(start, 900) });
})();
