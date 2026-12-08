/* 无头模拟：验证一局能不能正常打完、算分会不会报错 */
global.window = global;
require('./rules.js');
require('./ai.js');

var R = window.Rules, AI = window.AI;

function removeOne(arr, t) { var i = arr.indexOf(t); if (i >= 0) arr.splice(i, 1); }
function removeTiles(p, t, n) {
  if (p.drawn === t && n > 0) { p.drawn = null; n--; }
  for (var k = 0; k < n; k++) removeOne(p.hand, t);
}
function handCounts(p) {
  var c = R.countsFromTiles(p.hand);
  if (p.drawn != null) c[p.drawn]++;
  return c;
}

function simulateOne(roundWind) {
  var wall = R.shuffle(R.buildWall());
  var players = [0, 1, 2, 3].map(function () {
    return { hand: [], drawn: null, melds: [] };
  });
  for (var k = 0; k < 13; k++) for (var s = 0; s < 4; s++) players[s].hand.push(wall.pop());
  players.forEach(function (p) { p.hand.sort(function (a, b) { return a - b; }); });
  players[0].drawn = wall.pop();

  var turn = 0, needDraw = false, steps = 0, pongs = 0, gangs = 0;

  while (true) {
    if (++steps > 400) return { type: 'stuck', steps: steps };
    var p = players[turn];

    if (needDraw) {
      if (!wall.length) return { type: 'huang', steps: steps, pongs: pongs, gangs: gangs };
      p.drawn = wall.pop();
    }
    needDraw = true;

    if (R.isWin(handCounts(p), p.melds.length)) {
      var payers = [];
      for (var ps = 0; ps < 4; ps++) if (ps !== turn) payers.push({ seat: ps, isDealer: ps === 0 });
      var res = R.calcScore({
        hand: handCounts(p), melds: p.melds,
        roundWind: roundWind, doorWind: 27 + turn,
        winnerIsDealer: turn === 0, payers: payers, flags: {}
      });
      if (!res) return { type: 'score-error', steps: steps, pongs: pongs, gangs: gangs };
      return { type: 'zimo', seat: turn, steps: steps, score: res.totalYuan, tags: res.tags, pongs: pongs, gangs: gangs };
    }

    var c = handCounts(p);
    var gangTile = -1;
    for (var t = 0; t < 34; t++) if (c[t] >= 4) { gangTile = t; break; }
    if (gangTile >= 0) {
      removeTiles(p, gangTile, 4);
      p.melds.push({ type: 'angang', tile: gangTile });
      gangs++;
      if (!wall.length) return { type: 'huang', steps: steps, pongs: pongs, gangs: gangs };
      p.drawn = wall.pop();
      continue;
    }

    var hand = p.hand.slice();
    if (p.drawn != null) hand.push(p.drawn);
    var tile = AI.chooseDiscard(hand, p.melds.length, null);
    if (tile == null) return { type: 'error', msg: 'no discard', steps: steps };

    if (p.drawn === tile) {
      p.drawn = null;
    } else {
      removeOne(p.hand, tile);
      if (p.drawn != null) { p.hand.push(p.drawn); p.drawn = null; }
    }
    p.hand.sort(function (a, b) { return a - b; });

    var claimed = null;
    for (var i = 1; i <= 3; i++) {
      var seat = (turn + i) % 4;
      var q = players[seat];
      var qc = R.countsFromTiles(q.hand);
      var test = qc.slice(); test[tile]++;
      if (R.isWin(test, q.melds.length)) { claimed = { seat: seat, type: 'hu' }; break; }
    }
    if (!claimed) {
      for (var i2 = 1; i2 <= 3; i2++) {
        var s2 = (turn + i2) % 4;
        var q2 = players[s2];
        var cnt2 = R.countsFromTiles(q2.hand)[tile] || 0;
        var ctx = { doorWind: 27 + ((s2 - 0 + 4) % 4), roundWind: roundWind };
        if (cnt2 >= 3 && AI.shouldGang(q2.hand, q2.melds.length, tile, false)) {
          claimed = { seat: s2, type: 'gang' }; break;
        }
        if (cnt2 >= 2 && AI.shouldPeng(q2.hand, q2.melds.length, tile, ctx)) {
          claimed = { seat: s2, type: 'peng' }; break;
        }
      }
    }

    if (claimed) {
      if (claimed.type === 'hu') {
        var w = players[claimed.seat];
        var wc = R.countsFromTiles(w.hand); wc[tile]++;
        var r2 = R.calcScore({
          hand: wc, melds: w.melds,
          roundWind: roundWind, doorWind: 27 + claimed.seat,
          winnerIsDealer: claimed.seat === 0,
          payers: [{ seat: turn, isDealer: turn === 0 }],
          flags: {}
        });
        if (!r2) return { type: 'score-error', steps: steps, pongs: pongs, gangs: gangs };
        return {
          type: 'dianpao', seat: claimed.seat, steps: steps,
          score: r2.totalYuan, tags: r2.tags, pongs: pongs, gangs: gangs
        };
      }
      var q2 = players[claimed.seat];
      if (claimed.type === 'peng') {
        removeTiles(q2, tile, 2);
        q2.melds.push({ type: 'peng', tile: tile });
        pongs++;
        turn = claimed.seat; needDraw = false; continue;
      } else {
        removeTiles(q2, tile, 3);
        q2.melds.push({ type: 'minggang', tile: tile });
        gangs++;
        turn = claimed.seat; needDraw = true; continue;
      }
    }

    turn = (turn + 1) % 4;
  }
}

var N = 200;
var stat = { zimo: 0, dianpao: 0, huang: 0, stuck: 0, error: 0 };
var totalSteps = 0, maxSteps = 0, totalPongs = 0, totalGangs = 0;
var tagCount = {};
var samples = [];

for (var i = 0; i < N; i++) {
  var r = simulateOne(27 + (i % 4));
  stat[r.type] = (stat[r.type] || 0) + 1;
  totalSteps += r.steps;
  if (r.steps > maxSteps) maxSteps = r.steps;
  totalPongs += (r.pongs || 0);
  totalGangs += (r.gangs || 0);
  if (r.tags) r.tags.forEach(function (t) {
    var key = t.split(' ×')[0];
    tagCount[key] = (tagCount[key] || 0) + 1;
  });
  if (samples.length < 3 && (r.type === 'zimo' || r.type === 'dianpao')) samples.push(r);
}

console.log('模拟 ' + N + ' 局');
console.log('  自摸 ' + stat.zimo + ' · 点炮 ' + stat.dianpao + ' · 黄庄 ' + stat.huang +
  ' · 卡死 ' + stat.stuck + ' · 错误 ' + stat.error);
console.log('  平均步数 ' + (totalSteps / N).toFixed(1) + '，最多 ' + maxSteps);
console.log('  平均碰 ' + (totalPongs / N).toFixed(1) + ' 次，平均杠 ' + (totalGangs / N).toFixed(1) + ' 次');
console.log('  牌型分布: ' + JSON.stringify(tagCount));
console.log('  样例: ' + JSON.stringify(samples));
