/* 来安麻将 · 游戏主流程 */
(function () {
  'use strict';

  var R = window.Rules;
  var AI = window.AI;
  // 音效模块缺失时（如无头测试）静默降级
  var SND = window.Sound || { cue: function () {}, play: function () {}, say: function () {} };

  var SEAT_NAME = ['我', '下家', '对家', '上家'];

  /* 报牌用的念法：字牌补成「东风 / 红中 / 白板」，语音念出来才顺 */
  var SPEECH_HONOR = ['东风', '南风', '西风', '北风', '红中', '发财', '白板'];
  function speechTile(t) {
    if (t < 27) return R.tileName(t);
    return SPEECH_HONOR[t - 27];
  }

  /* 报牌：谁打什么牌 —— 桌面上闪一个牌子 + 语音念一遍 */
  var calloutTimer = null;

  // 报牌 / 操作按钮出现时把信息盘压暗，避免两层字叠在一起
  function syncHubDim() {
    var hub = document.getElementById('hub');
    if (!hub) return;
    var c = document.getElementById('callout');
    var a = document.getElementById('actions');
    var btns = (a && a.querySelectorAll) ? a.querySelectorAll('.action-btn').length : 0;
    var dim = (c && c.classList.contains('show')) || btns > 0;
    hub.classList.toggle('dim', !!dim);
  }

  function showCallout(seat, tile) {
    var el = document.getElementById('callout');
    if (!el) return;
    el.innerHTML = '<span class="who">' + (SEAT_NAME[seat] || '') + '</span>' +
      '<span class="tile-name">' + speechTile(tile) + '</span>';
    el.classList.add('show');
    syncHubDim();
    if (calloutTimer) clearTimeout(calloutTimer);
    calloutTimer = setTimeout(function () {
      el.classList.remove('show');
      syncHubDim();
    }, 900);
  }

  function announceDiscard(seat, tile) {
    showCallout(seat, tile);
    var who = SEAT_NAME[seat] || '';
    SND.say(who + '打' + speechTile(tile));
  }

  var G = {
    players: [],
    wall: [],
    roundWind: 27,
    dealer: 0,
    roundNo: 1,
    dealerChanges: 0,
    turn: 0,
    lastDiscard: null,
    discarder: -1,
    over: false,
    discardable: false,
    discardResolver: null,
    actionResolver: null,
    statusText: '',
    lastWinner: null,
    lastWinType: null,
    afterGang: false,
    started: false,
    gen: 0
  };

  /* ---------- 工具 ---------- */
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function sortHand(p) { p.hand.sort(function (a, b) { return a - b; }); }

  function removeOne(arr, t) {
    var i = arr.indexOf(t);
    if (i >= 0) arr.splice(i, 1);
  }

  function removeTiles(p, t, n) {
    if (p.drawn === t && n > 0) { p.drawn = null; n--; }
    for (var k = 0; k < n; k++) removeOne(p.hand, t);
  }

  function handCounts(p) {
    var c = R.countsFromTiles(p.hand);
    if (p.drawn != null) c[p.drawn]++;
    return c;
  }

  function windOf(seat) {
    return 27 + ((seat - G.dealer + 4) % 4);
  }

  function countRemaining() {
    var rem = new Array(34).fill(0);
    for (var i = 0; i < G.wall.length; i++) rem[G.wall[i]]++;
    return rem;
  }

  function toast(msg) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 1400);
  }

  /* ---------- 牌面 ----------
     统一用 40×56 的 viewBox 画，牌不管多大都等比缩放；
     万＝汉字數 + 萬，筒＝蓝环红心，条＝竹节，一条＝幺鸡，字牌＝单字 / 白板双框 */
  var FACE_INK = '#1C1B19';
  var FACE_RED = '#A8432F';
  var FACE_BLUE = '#3C6086';
  var FACE_GREEN = '#2E6A4F';

  // 筒子点位 [x, y]
  var DOT_POS = {
    1: [[20, 28]],
    2: [[20, 16], [20, 40]],
    3: [[11.5, 14], [20, 28], [28.5, 42]],
    4: [[14, 16], [26, 16], [14, 40], [26, 40]],
    5: [[11, 14], [29, 14], [20, 28], [11, 42], [29, 42]],
    6: [[14, 12], [26, 12], [14, 28], [26, 28], [14, 44], [26, 44]],
    7: [[10, 14], [20, 14], [30, 14], [14, 35], [26, 35], [14, 47], [26, 47]],
    8: [[14, 9], [26, 9], [14, 22], [26, 22], [14, 35], [26, 35], [14, 48], [26, 48]],
    9: [[10, 12], [20, 12], [30, 12], [10, 28], [20, 28], [30, 28], [10, 44], [20, 44], [30, 44]]
  };
  var DOT_R = { 2: 6.6, 3: 6, 4: 6, 5: 5.6, 6: 5.4, 7: 4.8, 8: 4.5, 9: 5.2 };

  // 条子点位 [x, y, 条长]
  var BAM_POS = {
    2: [[14, 28, 20], [26, 28, 20]],
    3: [[10, 28, 22], [20, 28, 22], [30, 28, 22]],
    4: [[14, 17, 14], [26, 17, 14], [14, 39, 14], [26, 39, 14]],
    5: [[11, 14, 13], [29, 14, 13], [20, 28, 13], [11, 42, 13], [29, 42, 13]],
    6: [[14, 12, 11], [26, 12, 11], [14, 28, 11], [26, 28, 11], [14, 44, 11], [26, 44, 11]],
    7: [[10, 13, 13], [20, 13, 13], [30, 13, 13], [14, 34, 12], [26, 34, 12], [14, 47, 12], [26, 47, 12]],
    8: [[14, 9, 10], [26, 9, 10], [14, 22, 10], [26, 22, 10], [14, 35, 10], [26, 35, 10], [14, 48, 10], [26, 48, 10]],
    9: [[10, 12, 12], [20, 12, 12], [30, 12, 12], [10, 28, 12], [20, 28, 12], [30, 28, 12], [10, 44, 12], [20, 44, 12], [30, 44, 12]]
  };

  function wanFace(n) {
    return '<text class="fnum" x="20" y="25">' + R.NUM_CN[n - 1] + '</text>' +
      '<text class="fwan" x="20" y="44.5">萬</text>';
  }

  function dotFace(n) {
    if (n === 1) {
      return '<circle cx="20" cy="28" r="10.6" fill="none" stroke="' + FACE_BLUE + '" stroke-width="2"/>' +
        '<circle cx="20" cy="28" r="6.6" fill="none" stroke="' + FACE_RED + '" stroke-width="1.6"/>' +
        '<circle cx="20" cy="28" r="2.7" fill="' + FACE_RED + '"/>';
    }
    var pos = DOT_POS[n], r = DOT_R[n], s = '';
    for (var i = 0; i < pos.length; i++) {
      var x = pos[i][0], y = pos[i][1];
      s += '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="none" stroke="' + FACE_BLUE + '" stroke-width="1.5"/>';
      s += '<circle cx="' + x + '" cy="' + y + '" r="' + (r * 0.46).toFixed(2) + '" fill="' + FACE_RED + '"/>';
    }
    return s;
  }

  function birdFace() {
    return '<path d="M20 41 L13.5 51 L20 47.6 L26.5 51 Z" fill="' + FACE_GREEN + '"/>' +
      '<ellipse cx="20" cy="31" rx="6.2" ry="9.6" fill="' + FACE_GREEN + '"/>' +
      '<circle cx="20" cy="17.5" r="4.9" fill="' + FACE_GREEN + '"/>' +
      '<path d="M24.4 15.8 L30 13.9 L24.2 19.2 Z" fill="' + FACE_RED + '"/>' +
      '<circle cx="18.2" cy="16.1" r="1.45" fill="' + FACE_RED + '"/>' +
      '<path d="M16.6 27.4 Q20 30.8 16.9 36.4" stroke="#FFFFFF" stroke-width="1" fill="none" opacity="0.55"/>';
  }

  function bamFace(n) {
    if (n === 1) return birdFace();
    var pos = BAM_POS[n], w = 4, s = '';
    for (var i = 0; i < pos.length; i++) {
      var x = pos[i][0], y = pos[i][1], h = pos[i][2];
      s += '<rect x="' + (x - w / 2).toFixed(2) + '" y="' + (y - h / 2).toFixed(2) +
        '" width="' + w + '" height="' + h + '" rx="1.8" fill="' + FACE_GREEN + '"/>';
      s += '<rect x="' + (x - w / 2).toFixed(2) + '" y="' + (y - 0.6).toFixed(2) +
        '" width="' + w + '" height="1.2" fill="#FFFFFF" opacity="0.6"/>';
    }
    return s;
  }

  function honorFace(t) {
    if (t === 33) {   // 白板：双框
      return '<rect x="10" y="14.5" width="20" height="27" rx="2.2" fill="none" stroke="' + FACE_BLUE + '" stroke-width="2"/>' +
        '<rect x="14.6" y="19.1" width="10.8" height="17.8" rx="1.2" fill="none" stroke="' + FACE_BLUE + '" stroke-width="1.1"/>';
    }
    var color = t === 31 ? FACE_RED : t === 32 ? FACE_GREEN : FACE_INK;
    return '<text class="fhonor" x="20" y="38.5" fill="' + color + '">' + R.HONOR_CN[t - 27] + '</text>';
  }

  function tileSvg(t) {
    var body;
    if (t < 27) {
      var suit = Math.floor(t / 9), n = t % 9 + 1;
      body = suit === 0 ? wanFace(n) : suit === 1 ? dotFace(n) : bamFace(n);
    } else {
      body = honorFace(t);
    }
    return '<svg class="face" viewBox="0 0 40 56" preserveAspectRatio="xMidYMid meet">' + body + '</svg>';
  }

  // 真牌左上角那个小点数，扫一眼就知道是几
  function tileBadge(t) {
    if (t >= 27) return '';
    return '<span class="idx s' + Math.floor(t / 9) + '">' + (t % 9 + 1) + '</span>';
  }

  function makeTile(t, opts) {
    opts = opts || {};
    var el = document.createElement('div');
    el.className = 'tile' + (opts.small ? ' sm' : '') + (opts.river ? ' rv' : '') +
      (opts.last ? ' last' : '') + (opts.drawn ? ' drawn' : '');
    el.innerHTML = tileSvg(t) + tileBadge(t);
    if (opts.clickable) {
      el.classList.add('clickable');
      el.onclick = function () { opts.onClick(); };
    }
    return el;
  }

  // 结算界面用字符串拼牌，省得一个个建节点
  function tileHtml(t, cls) {
    return '<div class="tile xs' + (cls ? ' ' + cls : '') + '">' + tileSvg(t) + '</div>';
  }

  /* ---------- 渲染 ---------- */
  function renderStats() {
    var hwall = document.getElementById('hubWall');
    if (hwall) hwall.textContent = G.wall.length;
    var hr = document.getElementById('hubRound');
    if (hr) hr.textContent = R.WIND_CN[G.roundWind] + ' ' + G.roundNo;
    var bar = document.getElementById('hubBar');
    if (bar) bar.style.width = Math.max(0, Math.min(100, G.wall.length / 136 * 100)) + '%';

    // 信息盘四角：东 南 西 北，当前圈风点亮
    var hcs = document.querySelectorAll('.hc');
    for (var i = 0; i < hcs.length; i++) {
      hcs[i].classList.toggle('on', Number(hcs[i].getAttribute('data-w')) === G.roundWind);
    }
    renderWalls();
  }

  /* 牌墙：三面立着的牌，按剩余张数收缩 */
  var WALL_TOP_SLOTS = 17, WALL_SIDE_SLOTS = 13;
  var WALL_FULL = 84;   // 发完牌后牌墙剩 84 张，这时候看起来是满的
  function renderWalls() {
    var ratio = Math.max(0, Math.min(1, G.wall.length / WALL_FULL));
    [['wallTop', WALL_TOP_SLOTS], ['wallLeft', WALL_SIDE_SLOTS], ['wallRight', WALL_SIDE_SLOTS]]
      .forEach(function (s) {
        var el = document.getElementById(s[0]);
        if (!el) return;
        var n = Math.round(s[1] * ratio);
        if (el.childElementCount === n) return;
        el.innerHTML = '';
        for (var k = 0; k < n; k++) {
          var d = document.createElement('i');
          d.className = 'wt';
          el.appendChild(d);
        }
      });
  }

  function renderMeldsInto(id, p) {
    var el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = '';
    if (!p) return;
    p.melds.forEach(function (m) {
      var box = document.createElement('div');
      box.className = 'meld' + (m.type.indexOf('gang') >= 0 ? ' gang' : '');
      var n = (m.type === 'peng') ? 3 : 4;
      for (var k = 0; k < n; k++) box.appendChild(makeTile(m.tile, { small: true }));
      el.appendChild(box);
    });
  }

  function renderOthers() {
    for (var i = 1; i <= 3; i++) {
      var p = G.players[i];
      if (!p) continue;
      var on = (G.turn === i && !G.over);

      var av = document.getElementById('av' + i);
      if (av) {
        av.classList.toggle('active', on);
        av.classList.toggle('dealer', i === G.dealer);
      }
      var w = document.getElementById('wind' + i);
      if (w) w.textContent = R.WIND_CN[windOf(i)];

      var label = document.getElementById('label' + i);
      if (label) {
        label.textContent = SEAT_NAME[i];
        label.classList.toggle('active', on);
      }
      var sc = document.getElementById('score' + i);
      if (sc) sc.textContent = p.score;

      renderMeldsInto('melds' + i, p);
    }
  }

  function renderMyHand() {
    var p = G.players[0];
    var hand = document.getElementById('hand0');
    hand.innerHTML = '';
    if (!p) return;
    var clickable = G.discardable;
    p.hand.forEach(function (t) {
      hand.appendChild(makeTile(t, {
        clickable: clickable,
        onClick: function () { onTileClick(t, false); }
      }));
    });
    if (p.drawn != null) {
      var gap = document.createElement('div');
      gap.className = 'gap';
      hand.appendChild(gap);
      var drawnTile = p.drawn;
      hand.appendChild(makeTile(drawnTile, {
        clickable: clickable,
        onClick: function () { onTileClick(drawnTile, true); },
        drawn: true
      }));
    }
    renderMeldsInto('melds0', p);
  }

  function renderRivers() {
    // 容量按排布算：上下带 9 张 × 2 行，左右带 4 列 × 5 行
    var CAP = [18, 20, 18, 20];
    for (var i = 0; i < 4; i++) {
      var el = document.getElementById('river' + i);
      var p = G.players[i];
      if (!el) continue;
      if (!p) { el.innerHTML = ''; continue; }
      el.innerHTML = '';

      var all = p.discards;
      var cap = CAP[i];
      var start = all.length > cap ? all.length - cap : 0;

      for (var k = start; k < all.length; k++) {
        var t = all[k];
        var isLast = (i === G.discarder && k === all.length - 1 && G.lastDiscard === t);
        el.appendChild(makeTile(t, { river: true, last: isLast }));
      }
    }
  }

  function renderMe() {
    var on = (G.turn === 0 && !G.over);

    var av = document.getElementById('av0');
    if (av) {
      av.classList.toggle('active', on);
      av.classList.toggle('dealer', G.dealer === 0);
    }
    var w = document.getElementById('wind0');
    if (w) w.textContent = R.WIND_CN[windOf(0)];

    var label = document.getElementById('label0');
    if (label) {
      label.textContent = '我';
      label.classList.toggle('active', on);
    }
    var sc = document.getElementById('score0');
    if (sc) sc.textContent = G.players[0] ? G.players[0].score : 0;
  }

  function render() {
    renderStats();
    renderMe();
    renderOthers();
    renderMyHand();
    renderRivers();
  }

  /* ---------- 操作栏 ---------- */
  function clearActions() {
    document.getElementById('actions').innerHTML = '';
    syncHubDim();
  }

  function renderActions(opts) {
    var bar = document.getElementById('actions');
    bar.innerHTML = '';
    opts.forEach(function (a) {
      var btn = document.createElement('button');
      btn.className = 'action-btn ' + (a.cls || '');
      btn.textContent = a.label;
      btn.onclick = function () {
        clearActions();
        var r = G.actionResolver;
        G.actionResolver = null;
        if (r) r(a.type);
      };
      bar.appendChild(btn);
    });
    syncHubDim();
  }

  function showStatus(text) {
    var bar = document.getElementById('actions');
    bar.innerHTML = '<span class="hint-text">' + text + '</span>';
    syncHubDim();
  }

  function askAction(opts, gen) {
    return new Promise(function (resolve) {
      if (gen != null && gen !== G.gen) { resolve('pass'); return; }
      G.actionResolver = function (v) {
        resolve(gen != null && gen !== G.gen ? 'pass' : v);
      };
      renderActions(opts);
    });
  }

  /* ---------- 发牌 ---------- */
  function deal() {
    G.wall = R.shuffle(R.buildWall());
    G.players = [];
    for (var i = 0; i < 4; i++) {
      G.players.push({
        seat: i, hand: [], drawn: null, melds: [], discards: [],
        score: G.players[i] ? G.players[i].score : 0
      });
    }
    for (var k = 0; k < 13; k++) {
      for (var s = 0; s < 4; s++) G.players[s].hand.push(G.wall.pop());
    }
    for (var s2 = 0; s2 < 4; s2++) sortHand(G.players[s2]);
    G.players[G.dealer].drawn = G.wall.pop();
    SND.play('deal');
    G.turn = G.dealer;
    G.lastDiscard = null;
    G.discarder = -1;
    G.over = false;
    G.afterGang = false;
    // 清掉上一局残留的交互态，避免旧 resolver 影响新局
    G.discardable = false;
    G.discardResolver = null;
    G.actionResolver = null;
    onTileClick._last = 0;
  }

  /* ---------- 杠 ---------- */
  function findGangOptions(p) {
    var out = [];
    var c = handCounts(p);
    for (var t = 0; t < 34; t++) {
      if (c[t] >= 4) out.push({ tile: t, an: true });
    }
    var hc = R.countsFromTiles(p.hand);
    for (var i = 0; i < p.melds.length; i++) {
      var m = p.melds[i];
      if (m.type === 'peng' && (hc[m.tile] || 0) >= 1) out.push({ tile: m.tile, an: false });
    }
    return out;
  }

  function executeGang(seat, g) {
    var p = G.players[seat];
    if (g.an) {
      removeTiles(p, g.tile, 4);
      p.melds.push({ type: 'angang', tile: g.tile, from: seat });
    } else {
      removeTiles(p, g.tile, 1);
      for (var i = 0; i < p.melds.length; i++) {
        if (p.melds[i].type === 'peng' && p.melds[i].tile === g.tile) {
          p.melds[i].type = 'minggang';
          break;
        }
      }
    }
    G.afterGang = true;
    G.statusText = SEAT_NAME[seat] + ' 杠 ' + R.tileName(g.tile);
    toast(SEAT_NAME[seat] + ' 杠 ' + R.tileName(g.tile));
    SND.cue('gang');
  }

  /* ---------- 自摸 / 杠 阶段 ---------- */
  async function selfPhase(seat, gen) {
    var p = G.players[seat];
    var guard = 0;

    while (guard++ < 8) {
      if (gen !== G.gen) return 'stale';
      var counts = handCounts(p);

      if (R.isWin(counts, p.melds.length)) {
        var doWin = true;
        if (seat === 0) {
          G.statusText = '你可以自摸了';
          showStatus(G.statusText);
          var ans = await askAction([
            { type: 'hu', label: '自摸', cls: 'hu' },
            { type: 'pass', label: '过', cls: 'ghost' }
          ], gen);
          if (gen !== G.gen) return 'stale';
          doWin = (ans === 'hu');
        }
        if (doWin) {
          settleZimo(seat);
          return 'over';
        }
      }

      var gangs = findGangOptions(p);
      if (!gangs.length) break;

      var chosen = null;
      if (seat === 0) {
        var opts = [];
        gangs.forEach(function (g, i) {
          opts.push({
            type: 'g' + i,
            label: (g.an ? '暗杠 ' : '加杠 ') + R.tileName(g.tile)
          });
        });
        opts.push({ type: 'pass', label: '过', cls: 'ghost' });
        var ga = await askAction(opts, gen);
        if (gen !== G.gen) return 'stale';
        if (ga !== 'pass') chosen = gangs[parseInt(ga.slice(1), 10)];
      } else {
        for (var i = 0; i < gangs.length; i++) {
          if (AI.shouldGang(handCounts(p), p.melds.length, gangs[i].tile, gangs[i].an)) {
            chosen = gangs[i];
            break;
          }
        }
      }

      if (!chosen) break;
      executeGang(seat, chosen);
      render();
      await sleep(240);
      if (gen !== G.gen) return 'stale';

      if (G.wall.length === 0) { settleHuangzhuang(); return 'over'; }
      p.drawn = G.wall.pop();
      render();
      await sleep(180);
    }
    return 'continue';
  }

  /* ---------- 出牌 ---------- */
  function onTileClick(tile, fromDrawn) {
    if (!G.discardable || !G.discardResolver) return;
    // 去抖：防止一次点击/连点被当成两次出牌
    var now = Date.now();
    if (now - (onTileClick._last || 0) < 220) return;
    onTileClick._last = now;

    G.discardable = false;
    var r = G.discardResolver;
    G.discardResolver = null;
    r({ tile: tile, fromDrawn: !!fromDrawn });
  }

  async function discardPhase(seat) {
    var p = G.players[seat];

    if (seat === 0) {
      G.discardable = true;
      G.statusText = '轮到你出牌，点一张打出去';
      showStatus(G.statusText);
      render();
      return new Promise(function (resolve) {
        G.discardResolver = resolve;
      });
    }

    showStatus(SEAT_NAME[seat] + ' 思考中…');
    await sleep(360 + Math.random() * 320);

    var hand = p.hand.slice();
    if (p.drawn != null) hand.push(p.drawn);
    return { tile: AI.chooseDiscard(hand, p.melds.length, countRemaining()), fromDrawn: false };
  }

  /* ---------- 他家响应 ---------- */
  function doClaim(seat, type, tile, discarder) {
    var p = G.players[seat];
    var dp = G.players[discarder];
    var idx = dp.discards.lastIndexOf(tile);
    if (idx >= 0) dp.discards.splice(idx, 1);

    if (type === 'peng') {
      removeTiles(p, tile, 2);
      p.melds.push({ type: 'peng', tile: tile, from: discarder });
      toast(SEAT_NAME[seat] + ' 碰 ' + R.tileName(tile));
      SND.cue('peng');
    } else {
      removeTiles(p, tile, 3);
      p.melds.push({ type: 'minggang', tile: tile, from: discarder });
      toast(SEAT_NAME[seat] + ' 杠 ' + R.tileName(tile));
      SND.cue('gang');
      G.afterGang = true;
    }
    render();
    return { type: type, seat: seat };
  }

  async function claimPhase(discarder, tile, gen) {
    var cands = [];
    for (var i = 1; i <= 3; i++) {
      var seat = (discarder + i) % 4;
      var p = G.players[seat];
      var c = R.countsFromTiles(p.hand);
      var cnt = c[tile] || 0;
      var test = c.slice();
      test[tile]++;
      if (R.isWin(test, p.melds.length)) cands.push({ seat: seat, type: 'hu' });
      if (cnt >= 3) cands.push({ seat: seat, type: 'gang' });
      else if (cnt >= 2) cands.push({ seat: seat, type: 'peng' });
    }

    var huList = cands.filter(function (x) { return x.type === 'hu'; });
    var winners = [];
    for (var h = 0; h < huList.length; h++) {
      var hs = huList[h].seat;
      if (hs === 0) {
        showStatus('你可以胡 ' + R.tileName(tile));
        var ans = await askAction([
          { type: 'hu', label: '胡', cls: 'hu' },
          { type: 'pass', label: '过', cls: 'ghost' }
        ], gen);
        if (gen !== G.gen) return null;
        if (ans === 'hu') winners.push(hs);
      } else {
        winners.push(hs);
      }
    }
    if (winners.length) {
      settleDianpao(discarder, winners);
      return { type: 'hu' };
    }

    var pg = cands.filter(function (x) { return x.type === 'peng' || x.type === 'gang'; });
    if (!pg.length) return null;

    var c0 = pg[0];
    var p0 = G.players[c0.seat];
    var cnt0 = R.countsFromTiles(p0.hand)[tile] || 0;

    if (c0.seat === 0) {
      var opts = [];
      if (cnt0 >= 3) opts.push({ type: 'gang', label: '杠' });
      if (cnt0 >= 2) opts.push({ type: 'peng', label: '碰' });
      opts.push({ type: 'pass', label: '过', cls: 'ghost' });
      showStatus('你可以' + (cnt0 >= 3 ? '杠或碰 ' : '碰 ') + R.tileName(tile));
      var a = await askAction(opts, gen);
      if (gen !== G.gen) return null;
      if (a === 'pass') return null;
      return doClaim(c0.seat, a, tile, discarder);
    }

    var ctx = { doorWind: windOf(c0.seat), roundWind: G.roundWind };
    if (cnt0 >= 3 && AI.shouldGang(p0.hand, p0.melds.length, tile, false)) {
      return doClaim(c0.seat, 'gang', tile, discarder);
    }
    if (AI.shouldPeng(p0.hand, p0.melds.length, tile, ctx)) {
      return doClaim(c0.seat, 'peng', tile, discarder);
    }
    return null;
  }

  /* ---------- 主循环 ---------- */
  async function gameLoop(gen) {
    var seat = G.dealer;
    var needDraw = false;

    while (!G.over) {
      if (gen !== G.gen) return; // 已被新的一局取代，安静退出

      if (needDraw) {
        if (G.wall.length === 0) { settleHuangzhuang(); return; }
        G.players[seat].drawn = G.wall.pop();
        SND.play('draw');
        render();
        await sleep(130);
        if (gen !== G.gen) return;
      }
      needDraw = true;

      var r1 = await selfPhase(seat, gen);
      if (r1 === 'over' || gen !== G.gen) return;

      var d = await discardPhase(seat);
      if (gen !== G.gen) return;
      if (!d || d.tile == null) return;

      var tile = d.tile;
      var p = G.players[seat];
      if (d.fromDrawn && p.drawn === tile) {
        // 打的就是刚摸的那张：手牌不动，只清掉摸牌位
        p.drawn = null;
      } else {
        // 打的是手牌里的一张：精确删掉它，再把摸的牌补进手牌
        var idx = p.hand.indexOf(tile);
        if (idx >= 0) p.hand.splice(idx, 1);
        else if (p.drawn === tile) p.drawn = null;
        if (p.drawn != null) { p.hand.push(p.drawn); p.drawn = null; }
      }
      sortHand(p);
      p.discards.push(tile);
      G.lastDiscard = tile;
      G.discarder = seat;
      G.afterGang = false;
      SND.cue('discard');
      announceDiscard(seat, tile);
      render();
      await sleep(140);
      if (gen !== G.gen) return;

      var claim = await claimPhase(seat, tile, gen);
      if (gen !== G.gen) return;
      if (claim) {
        if (claim.type === 'hu') return;
        if (claim.type === 'peng') { seat = claim.seat; needDraw = false; continue; }
        if (claim.type === 'gang') { seat = claim.seat; needDraw = true; continue; }
      }

      seat = (seat + 1) % 4;
    }
  }

  /* ---------- 结算 ---------- */
  function seqName(t) {
    var suit = Math.floor(t / 9);
    return R.tileShort(t) + R.tileShort(t + 1) + R.tileShort(t + 2) +
      (R.SUIT_CN[suit] || '');
  }

  function huRow(name, mid, val, cls) {
    return '<div class="hrow' + (cls ? ' ' + cls : '') + '">' +
      '<span class="hk">' + name + '</span>' +
      '<span class="hm">' + (mid || '') + '</span>' +
      '<span class="hv">' + val + '</span></div>';
  }

  function seatTag(isDealer) {
    return isDealer ? '<i class="dtag">庄</i>' : '<i class="dtag x">闲</i>';
  }

  /* 一个胡家的完整牌型 + 胡子明细，供玩家自己核对 */
  function buildWinBlock(seat, res, winType) {
    var h = '<section class="win-block">';

    h += '<div class="wb-head">';
    h += '<span class="wb-who">' + SEAT_NAME[seat] + seatTag(res.winnerIsDealer) + '</span>';
    h += '<span class="wb-win">' + (winType === 'zimo' ? '自摸' : '胡') +
      (res.winTile != null ? tileHtml(res.winTile, 'wt') : '') + '</span>';
    h += '<span class="wb-cheng">成牌 ' + res.chengHu + ' 胡</span>';
    h += '</div>';

    h += '<div class="wb-meta">圈风 ' + R.WIND_CN[res.roundWind] +
      ' · 门风 ' + R.WIND_CN[res.doorWind] + '</div>';

    // 牌面：副露在前、手内拆牌在后、将牌收尾
    h += '<div class="wb-hand">';
    var prevFromMeld = null;
    res.items.forEach(function (it) {
      // 副露和手牌之间插一道分隔，方便看清哪几副是碰/杠来的
      if (prevFromMeld === true && it.fromMeld === false) {
        h += '<i class="vsep"></i>';
      }
      prevFromMeld = it.fromMeld;
      var isSeq = (it.kind === 'seq');
      var tag = R.KIND_CN[it.kind] + (isSeq ? '' : ' <b>' + it.sub + '</b>');
      var cls = 'grp' + (isSeq ? ' seq' : '') + (it.mult > 1 ? ' wind' : '');
      h += '<div class="' + cls + '" title="' + (isSeq ? '顺子不计胡' : it.hu + ' 胡 ×' + it.mult) + '">' +
        '<div class="gtiles">' + it.tiles.map(function (t) { return tileHtml(t); }).join('') + '</div>' +
        '<div class="gtag">' + tag + '</div></div>';
    });
    if (res.pair != null) {
      h += '<i class="vsep"></i>';
      h += '<div class="grp pair"><div class="gtiles">' +
        tileHtml(res.pair) + tileHtml(res.pair) + '</div>' +
        '<div class="gtag">将</div></div>';
    }
    h += '</div>';

    // 逐副胡数
    h += '<div class="wb-hus">';
    res.items.forEach(function (it) {
      if (it.kind === 'seq') {
        h += huRow('顺 ' + seqName(it.tile), '不计胡', '0', 'dim');
      } else {
        var mid = it.hu + ' 胡' +
          (it.why.length ? ' ×' + it.mult + '（' + it.why.join('，') + '）' : '');
        h += huRow(R.KIND_CN[it.kind] + ' ' + R.tileName(it.tile), mid,
          String(it.sub), it.mult > 1 ? 'hot' : '');
      }
    });
    if (res.pair != null) {
      h += huRow('将 ' + R.tileName(res.pair), '不计胡', '0', 'dim');
    }
    h += '<div class="hrow sum"><span class="hk">成牌胡数</span>' +
      '<span class="hm"></span><span class="hv">' + res.chengHu + '</span></div>';
    if (res.patternMult > 1) {
      // tag 自带「×N」，右边再给一个免得重复
      var patNames = res.tags.map(function (t) { return t.replace(/\s*×\d+$/, ''); });
      h += '<div class="hrow pat"><span class="hk">牌型倍数</span>' +
        '<span class="hm">' + patNames.join('，') + '</span>' +
        '<span class="hv">×' + res.patternMult + '</span></div>';
    }
    h += '</div>';

    // 谁付、怎么算
    res.perPayer.forEach(function (x) {
      h += '<div class="wb-pay">';
      h += '<div class="pay-head">' +
        '<span class="who">' + SEAT_NAME[x.seat] + ' 付' + seatTag(x.isDealer) + '</span>' +
        '<span class="pc">' + R.payCoefText(x.isDealer, res.winnerIsDealer) +
        ' ×' + x.coef + '</span>' +
        '<span class="pv">' + x.yuan + ' 元</span>' +
        '</div>';
      h += '<div class="pay-line">' + res.chengHu + ' 胡 × ' + x.coef +
        ' + 底胡 10 = ' + x.raw +
        '，取整到 ' + x.rounded + ' 胡' +
        (res.patternMult > 1 ? ' ×' + res.patternMult + ' = ' + x.hu + ' 胡' : '') +
        '　·　' + x.hu + ' ÷ 10 × 5 = ' + x.yuan + ' 元</div>';
      h += '</div>';
    });

    h += '</section>';
    return h;
  }

  function showResult(card) {
    var html = '<h2>' + card.title + '</h2><div class="sub">' + card.sub + '</div>';
    if (card.blocks) html += '<div class="winners">' + card.blocks + '</div>';
    (card.rows || []).forEach(function (r) {
      html += '<div class="row"><span class="k">' + r.k + '</span><span class="v">' + r.v + '</span></div>';
    });
    if (card.tags && card.tags.length) {
      html += '<div class="tags">' + card.tags.map(function (t) {
        return '<span class="tag">' + t + '</span>';
      }).join('') + '</div>';
    }
    html += '<div class="row total"><span class="k">' + card.totalK + '</span><span class="v">' + card.totalV + '</span></div>';
    html += '<button class="again" id="btnAgain">再来一局</button>';
    document.getElementById('resultCard').innerHTML = html;
    document.getElementById('overlay').classList.add('show');
    document.getElementById('btnAgain').onclick = nextRound;
  }

  function settleZimo(seat) {
    G.over = true;
    var p = G.players[seat];
    var isDealer = (seat === G.dealer);

    var payers = [];
    for (var i = 0; i < 4; i++) {
      if (i !== seat) payers.push({ seat: i, isDealer: i === G.dealer });
    }

    var res = R.calcScore({
      hand: handCounts(p),
      melds: p.melds,
      roundWind: G.roundWind,
      doorWind: windOf(seat),
      winnerIsDealer: isDealer,
      payers: payers,
      winTile: p.drawn,
      flags: { gangkai: G.afterGang }
    });
    if (!res) { settleHuangzhuang(); return; }

    res.perPayer.forEach(function (x) {
      G.players[x.seat].score -= x.yuan;
      p.score += x.yuan;
    });

    G.lastWinner = seat;
    G.lastWinType = 'zimo';
    SND.cue('zimo');
    render();

    showResult({
      title: SEAT_NAME[seat] + ' 自摸',
      sub: (isDealer ? '庄家自摸' : '闲家自摸') + ' · 三家各按自己身份算系数',
      blocks: buildWinBlock(seat, res, 'zimo'),
      totalK: '共收',
      totalV: res.totalHu + ' 胡 / ' + res.totalYuan + ' 元'
    });
  }

  function settleDianpao(discarder, winners) {
    G.over = true;
    var blocks = '';
    var totalYuan = 0;
    var totalHu = 0;
    var payerIsDealer = (discarder === G.dealer);

    winners.forEach(function (ws) {
      var p = G.players[ws];
      var c = R.countsFromTiles(p.hand);
      c[G.lastDiscard]++;
      var res = R.calcScore({
        hand: c,
        melds: p.melds,
        roundWind: G.roundWind,
        doorWind: windOf(ws),
        winnerIsDealer: ws === G.dealer,
        payers: [{ seat: discarder, isDealer: payerIsDealer }],
        winTile: G.lastDiscard,
        flags: {}
      });
      if (!res) return;
      var x = res.perPayer[0];
      G.players[discarder].score -= x.yuan;
      p.score += x.yuan;
      totalYuan += x.yuan;
      totalHu += x.hu;
      blocks += buildWinBlock(ws, res, 'dianpao');
    });

    G.lastWinner = winners[0];
    G.lastWinType = 'dianpao';
    SND.cue(winners.length > 1 ? 'duoxiang' : 'hu');
    render();

    showResult({
      title: SEAT_NAME[discarder] + ' 点炮' + (winners.length > 1 ? ' · 一炮' + winners.length + '响' : ''),
      sub: '放炮的付，每个胡家分别算',
      blocks: blocks,
      totalK: '放炮共付',
      totalV: totalHu + ' 胡 / ' + totalYuan + ' 元'
    });
  }

  function settleHuangzhuang() {
    G.over = true;
    G.lastWinner = null;
    G.lastWinType = 'huangzhuang';
    SND.cue('huang');
    render();
    showResult({
      title: '黄庄',
      sub: '牌墙摸完了，没人胡。庄家不动，重新发牌。',
      rows: [{ k: '剩余牌', v: G.wall.length }],
      tags: [],
      totalK: '结算',
      totalV: '0'
    });
  }

  /* ---------- 轮庄 / 换圈 ---------- */
  function nextRound() {
    if (!G.over) return; // 防连点：一局只结算一次
    G.over = false;
    document.getElementById('overlay').classList.remove('show');

    var newDealer = G.dealer;
    if (G.lastWinType === 'huangzhuang') {
      newDealer = G.dealer;
    } else if (G.lastWinner === G.dealer) {
      newDealer = G.dealer;
    } else {
      newDealer = (G.dealer + 1) % 4;
    }

    if (newDealer !== G.dealer) {
      G.dealerChanges++;
      if (G.dealerChanges >= 4) {
        G.roundWind = 27 + ((G.roundWind - 27 + 1) % 4);
        G.dealerChanges = 0;
      }
    }
    G.dealer = newDealer;
    G.roundNo++;
    startRound();
  }

  /* ---------- 启动 ---------- */
  async function startRound() {
    var gen = ++G.gen; // 新一局开工，之前所有循环立即失效
    deal();
    render();
    showStatus('发牌中…');
    await sleep(420);
    if (gen !== G.gen) return;
    await gameLoop(gen);
  }

  function fullRestart() {
    document.getElementById('overlay').classList.remove('show');
    G.roundWind = 27;
    G.dealer = 0;
    G.roundNo = 1;
    G.dealerChanges = 0;
    G.players = [];
    G.over = false;
    startRound();
  }

  /* ---------- 声音开关 ---------- */
  function syncSoundBtn() {
    var b = document.getElementById('btnSound');
    if (!b) return;
    var S = window.Sound;
    var icon = '🔊';
    var title = '音效 + 语音';
    if (S) {
      if (!S.sfxOn && !S.voiceOn) { icon = '🔇'; title = '已静音'; }
      else if (!S.voiceOn) { icon = '🔉'; title = '只有音效，语音已关'; }
      else if (!S.sfxOn) { icon = '🔉'; title = '只有语音，音效已关'; }
    }
    b.textContent = icon;
    b.title = title + '（点按切换）';
  }

  document.getElementById('btnSound').onclick = function () {
    var S = window.Sound;
    if (!S) return;
    if (S.sfxOn && S.voiceOn) { S.setVoice(false); }        // 全开 → 仅音效
    else if (S.sfxOn && !S.voiceOn) { S.setSfx(false); }    // 仅音效 → 全静
    else { S.setSfx(true); S.setVoice(true); }              // 全静 → 全开
    syncSoundBtn();
  };

  document.getElementById('btnNew').onclick = fullRestart;

  var btnSort = document.getElementById('btnSort');
  if (btnSort) btnSort.onclick = function () {
    var p = G.players[0];
    if (!p) return;
    sortHand(p);
    renderMyHand();
    toast('手牌已整理');
  };

  var btnRules = document.getElementById('btnRules');
  if (btnRules) btnRules.onclick = function () {
    window.open('../rules-v6.html', '_blank');
  };

  syncSoundBtn();

  window.MJ = {
    G: G, render: render, startRound: startRound,
    // 给测试用：直接构造一张结算卡 / 直接触发结算
    _buildWinBlock: buildWinBlock,
    _showResult: showResult,
    _settleDianpao: settleDianpao,
    _settleZimo: settleZimo
  };

  startRound();

  /* 开发预览：index.html?preview=1 直接弹一张示例结算卡，用来核对牌面版式；
     ?preview=tiles 弹一张 34 种牌的对照表；?preview=rivers 把四家牌河填满看版式 */
  var previewQ = (typeof location !== 'undefined' && location.search) || '';
  if (previewQ.indexOf('dbg') >= 0) {
    setTimeout(function () {
      var t = document.querySelector('.hand .tile');
      var f = t && t.querySelector('.face');
      if (!f) { document.title = 'noface'; return; }
      var r1 = t.getBoundingClientRect(), r2 = f.getBoundingClientRect();
      var cs = getComputedStyle(f);
      document.title = 'tile ' + Math.round(r1.width) + 'x' + Math.round(r1.height) +
        ' face ' + Math.round(r2.width) + 'x' + Math.round(r2.height) +
        ' w=' + cs.width + ' h=' + cs.height + ' disp=' + cs.display +
        ' pos=' + cs.position + ' box=' + f.getAttribute('viewBox');
    }, 1200);
  }
  if (previewQ.indexOf('preview=tiles') >= 0) {
    var wrap = document.createElement('div');
    wrap.style.cssText = 'display:grid;grid-template-columns:repeat(9,1fr);gap:12px 10px';
    for (var ti = 0; ti < 34; ti++) {
      var cell = document.createElement('div');
      cell.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:5px';
      cell.appendChild(makeTile(ti));
      var lab = document.createElement('span');
      lab.style.cssText = 'font-size:9.5px;color:#9A968E;white-space:nowrap';
      lab.textContent = R.tileName(ti);
      cell.appendChild(lab);
      wrap.appendChild(cell);
    }
    var sheet = document.getElementById('resultCard');
    sheet.innerHTML = '';
    sheet.style.width = '640px';
    sheet.appendChild(wrap);
    document.getElementById('overlay').classList.add('show');
  } else if (previewQ.indexOf('preview=1') >= 0) {
    var pc = R.emptyCounts();
    [0, 0, 0, 3, 4, 5, 10, 11, 12, 19, 19].forEach(function (t) { pc[t]++; });
    var pr = R.calcScore({
      hand: pc, melds: [{ type: 'minggang', tile: 27 }],
      roundWind: 27, doorWind: 28, winnerIsDealer: false,
      payers: [{ seat: 0, isDealer: true }], winTile: 19
    });
    setTimeout(function () {
      showResult({
        title: '我 点炮',
        sub: '放炮的付，每个胡家分别算',
        blocks: buildWinBlock(1, pr, 'dianpao'),
        totalK: '放炮共付',
        totalV: pr.totalHu + ' 胡 / ' + pr.totalYuan + ' 元'
      });
    }, 900);
  } else if (previewQ.indexOf('preview=rivers') >= 0) {
    setTimeout(function () {
      G.over = true;
      for (var pi = 0; pi < 4; pi++) {
        var pl = G.players[pi];
        pl.discards = [];
        for (var k = 0; k < 18; k++) pl.discards.push((pi * 7 + k * 3) % 34);
        if (pi === 1) pl.melds = [{ type: 'peng', tile: 4 }];
        if (pi === 2) pl.melds = [{ type: 'minggang', tile: 31 }];
      }
      G.discarder = 1;
      G.lastDiscard = G.players[1].discards[17];
      render();
      document.getElementById('actions').innerHTML = '';
      announceDiscard(1, G.lastDiscard);
    }, 700);
  }
})();
