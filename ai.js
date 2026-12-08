/* AI 决策
   - 能听牌就先听，听口越多越好
   - 没听牌就打「打完之后手牌结构最完整」的那张
     结构分 = 面子 ×3 + 对子（递减）+ 搭子
   - 碰：风牌必碰；其他牌只有碰完能听才碰
   - 杠：不破坏听牌就杠 */
(function (global) {
  'use strict';
  var R = global.Rules;

  // 手牌结构完整度：面子最值钱，对子只用得上一个，搭子次之
  function structureScore(counts) {
    var c = counts.slice();
    var score = 0;
    var t;

    for (t = 0; t < 34; t++) {
      while (c[t] >= 3) { c[t] -= 3; score += 3; }
    }
    for (t = 0; t < 27; t++) {
      while ((t % 9) <= 6 && c[t] > 0 && c[t + 1] > 0 && c[t + 2] > 0) {
        c[t]--; c[t + 1]--; c[t + 2]--; score += 3;
      }
    }

    var pairs = 0;
    for (t = 0; t < 34; t++) {
      if (c[t] >= 2) {
        pairs++;
        score += pairs === 1 ? 1.2 : (pairs === 2 ? 0.6 : 0.2);
        c[t] -= 2;
      }
    }
    for (t = 0; t < 27; t++) {
      if ((t % 9) <= 7 && c[t] > 0 && c[t + 1] > 0) {
        score += 1; c[t]--; c[t + 1]--;
      } else if ((t % 9) <= 6 && c[t] > 0 && c[t + 2] > 0) {
        score += 0.6; c[t]--; c[t + 2]--;
      }
    }
    return score;
  }

  function chooseDiscard(hand, meldCount, remaining) {
    var counts = R.countsFromTiles(hand);
    var cands = R.uniqueTiles(counts);
    if (!cands.length) return -1;

    var bestTenpai = null;
    for (var i = 0; i < cands.length; i++) {
      var t = cands[i];
      counts[t]--;
      var w = R.waitingTiles(counts, meldCount);
      counts[t]++;
      if (w.length > 0) {
        var n = 0;
        for (var k = 0; k < w.length; k++) {
          n += (remaining && remaining[w[k]] != null) ? remaining[w[k]] : 4;
        }
        if (!bestTenpai || n > bestTenpai.n) bestTenpai = { tile: t, n: n };
      }
    }
    if (bestTenpai) return bestTenpai.tile;

    var bestTile = cands[0];
    var bestScore = -Infinity;
    for (var j = 0; j < cands.length; j++) {
      var t2 = cands[j];
      counts[t2]--;
      var s = structureScore(counts);
      if (remaining && remaining[t2] != null) s -= remaining[t2] * 0.02;
      counts[t2]++;
      if (s > bestScore) { bestScore = s; bestTile = t2; }
    }
    return bestTile;
  }

  function tenpaiAfterPeng(hand, meldCount, tile) {
    var counts = R.countsFromTiles(hand);
    counts[tile] -= 2;
    var cands = R.uniqueTiles(counts);
    for (var i = 0; i < cands.length; i++) {
      counts[cands[i]]--;
      var ok = R.waitingTiles(counts, meldCount + 1).length > 0;
      counts[cands[i]]++;
      if (ok) return true;
    }
    return false;
  }

  function shouldPeng(hand, meldCount, tile, ctx) {
    if (meldCount >= 3) return false;
    // 门风 / 圈风：碰上就翻倍，必碰
    if (R.isWind(tile) && (tile === ctx.doorWind || tile === ctx.roundWind)) return true;
    // 碰完就听牌，必碰
    if (tenpaiAfterPeng(hand, meldCount, tile)) return true;
    // 新胡子制里碰是主要得分来源：一/九/字 碰 4 胡，中张 2 胡
    if (R.isYaoTile(tile)) return true;
    // 手里对子多，朝碰碰胡（×2）走
    var c = R.countsFromTiles(hand);
    var pairs = 0;
    for (var i = 0; i < 34; i++) if (c[i] >= 2) pairs++;
    if (pairs >= 3) return true;
    return false;
  }

  function shouldGang(hand, meldCount, tile, isAn) {
    var counts = R.countsFromTiles(hand);
    counts[tile] -= isAn ? 4 : 3;
    // 暗杠 16~32 胡，胡数很高，杠了不亏
    if (isAn) return true;
    // 明杠一/九/字 8~16 胡，也值得
    if (R.isYaoTile(tile)) return true;
    var cands = R.uniqueTiles(counts);
    if (!cands.length) return true;
    for (var i = 0; i < cands.length; i++) {
      counts[cands[i]]--;
      var ok = R.waitingTiles(counts, meldCount + 1).length > 0;
      counts[cands[i]]++;
      if (ok) return true;
    }
    return false;
  }

  global.AI = {
    chooseDiscard: chooseDiscard,
    shouldPeng: shouldPeng,
    shouldGang: shouldGang,
    tenpaiAfterPeng: tenpaiAfterPeng,
    structureScore: structureScore
  };
})(window);
