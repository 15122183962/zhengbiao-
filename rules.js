/* 来安麻将 · 规则引擎
   牌索引：0-8 万，9-17 筒，18-26 条，27-33 东南西北中发白 */
(function (global) {
  'use strict';

  var NUM_CN = ['一','二','三','四','五','六','七','八','九'];
  var SUIT_CN = ['万','筒','条'];
  var HONOR_CN = ['东','南','西','北','中','发','白'];
  var WIND_CN = { 27:'东', 28:'南', 29:'西', 30:'北' };

  function tileName(i) {
    if (i < 27) return NUM_CN[i % 9] + SUIT_CN[Math.floor(i / 9)];
    return HONOR_CN[i - 27];
  }
  function tileShort(i) {
    if (i < 27) return NUM_CN[i % 9];
    return HONOR_CN[i - 27];
  }
  function isHonor(i) { return i >= 27; }
  function isWind(i) { return i >= 27 && i <= 30; }
  function suitOf(i) { return i < 27 ? Math.floor(i / 9) : 3; }
  // 幺九：一、九的序数牌（万筒条各两张）。字牌不算，走风位规则。
  function isYaojiu(i) { return i < 27 && (i % 9 === 0 || i % 9 === 8); }

  function emptyCounts() { return new Array(34).fill(0); }
  function countsFromTiles(tiles) {
    var c = emptyCounts();
    for (var i = 0; i < tiles.length; i++) c[tiles[i]]++;
    return c;
  }
  function totalOf(counts) {
    var s = 0;
    for (var i = 0; i < 34; i++) s += counts[i];
    return s;
  }
  function uniqueTiles(counts) {
    var out = [];
    for (var i = 0; i < 34; i++) if (counts[i] > 0) out.push(i);
    return out;
  }

  /* ---------- 拆牌 ---------- */
  function findDecompositions(counts, needMelds) {
    var out = [];
    var cur = [];
    function rec(start, remaining) {
      var i = start;
      while (i < 34 && counts[i] === 0) i++;
      if (i === 34) {
        if (remaining === 0) out.push(cur.slice());
        return;
      }
      if (remaining === 0) return;

      if (counts[i] >= 3) {
        counts[i] -= 3;
        cur.push({ type: 'tri', tile: i });
        rec(i, remaining - 1);
        cur.pop();
        counts[i] += 3;
      }
      if (i < 27 && (i % 9) <= 6 && counts[i + 1] > 0 && counts[i + 2] > 0) {
        counts[i]--; counts[i + 1]--; counts[i + 2]--;
        cur.push({ type: 'seq', tile: i });
        rec(i, remaining - 1);
        cur.pop();
        counts[i]++; counts[i + 1]++; counts[i + 2]++;
      }
    }
    rec(0, needMelds);
    return out;
  }

  // counts 是手牌（不含副露），meldCount 是副露组数
  function winningDecompositions(counts, meldCount) {
    var needMelds = 4 - meldCount;
    if (needMelds < 0) return [];
    var results = [];
    for (var p = 0; p < 34; p++) {
      if (counts[p] >= 2) {
        counts[p] -= 2;
        if (totalOf(counts) === needMelds * 3) {
          var ds = findDecompositions(counts, needMelds);
          for (var k = 0; k < ds.length; k++) {
            results.push({ pair: p, melds: ds[k] });
          }
        }
        counts[p] += 2;
      }
    }
    return results;
  }

  function isWin(counts, meldCount) {
    return winningDecompositions(counts, meldCount).length > 0;
  }

  // 13 张手牌时，听哪些牌
  function waitingTiles(counts, meldCount) {
    var res = [];
    for (var t = 0; t < 34; t++) {
      if (counts[t] >= 4) continue;
      counts[t]++;
      if (isWin(counts, meldCount)) res.push(t);
      counts[t]--;
    }
    return res;
  }

  // 13 张手牌摸一张能听牌的张数（用于 AI 打牌评估）
  function effectiveDraws(counts, meldCount, remaining) {
    var total = 0;
    for (var t = 0; t < 34; t++) {
      if (counts[t] >= 4) continue;
      counts[t]++;
      if (waitingTiles(counts, meldCount).length > 0) {
        total += (remaining && remaining[t] != null) ? remaining[t] : 4;
      }
      counts[t]--;
    }
    return total;
  }

  /* ---------- 算分（胡子制） -----------------------------------
     胡子 = 成牌胡数 × 点炮系数 + 底胡 10
     取整：向上凑成 10 的倍数（不足 10 算 10，过 10 不到 20 算 20 …）
     最后再乘牌型倍数（碰碰胡 ×2 / 清一色 ×4 / 字一色 ×4）
     10 胡 = 5 元
  ------------------------------------------------------------- */

  var DI_HU = 10;             // 底胡
  var HU_PER_5YUAN = 10;      // 10 胡 = 5 元

  // 成牌胡数表：hi = 一/九/字，lo = 2~8 中张（正好是一半）
  var HU_TABLE = {
    peng: { hi: 4, lo: 2 },    // 碰（明刻）
    kan: { hi: 8, lo: 4 },     // 坎（三张都在手里）
    ming: { hi: 16, lo: 8 },   // 明杠
    an: { hi: 32, lo: 16 }     // 暗杠
  };

  var KIND_CN = { peng: '碰', kan: '坎', ming: '明杠', an: '暗杠', seq: '顺' };

  // 一副牌具体是哪几张（用于结算界面把牌面摆出来给人核对）
  function meldTilesOf(kind, tile) {
    if (kind === 'seq') return [tile, tile + 1, tile + 2];
    if (kind === 'ming' || kind === 'an') return [tile, tile, tile, tile];
    return [tile, tile, tile];
  }

  // 一/九/字 —— 这三类吃高档胡数
  function isYaoTile(i) { return isYaojiu(i) || isHonor(i); }

  function meldHu(kind, tile) {
    var row = HU_TABLE[kind];
    if (!row) return 0;              // 顺子不计胡
    return isYaoTile(tile) ? row.hi : row.lo;
  }

  // 风位只翻「那一副牌」：门风 ×2；圈风碰 ×2、圈风杠 ×4（两番）
  function meldWindMult(kind, tile, doorWind, roundWind) {
    var m = 1;
    var why = [];
    if (!isWind(tile)) return { mult: 1, why: why };
    if (tile === doorWind) { m *= 2; why.push('门风'); }
    if (tile === roundWind) {
      if (kind === 'ming' || kind === 'an') { m *= 4; why.push('圈风杠两番'); }
      else { m *= 2; why.push('圈风'); }
    }
    return { mult: m, why: why };
  }

  // 点炮系数：头家点闲家 6 / 闲家点头家 8 / 偏家点偏家 5
  function payCoef(payerIsDealer, winnerIsDealer) {
    if (winnerIsDealer) return 8;          // 闲家点庄家（头家）
    return payerIsDealer ? 6 : 5;          // 头家点闲家 / 闲家点闲家
  }

  // 同一个系数的成文说明，给结算界面核对用
  function payCoefText(payerIsDealer, winnerIsDealer) {
    if (winnerIsDealer) return '闲家点庄家';
    return payerIsDealer ? '庄家点闲家' : '闲家点闲家';
  }

  function roundUp10(n) { return Math.ceil(n / 10) * 10; }

  // 把所有副露 + 手牌拆法整理成「副」列表
  function collectMelds(melds, decomp) {
    var out = [];
    for (var i = 0; i < melds.length; i++) {
      var m = melds[i];
      var kind = m.type === 'peng' ? 'peng'
        : m.type === 'minggang' ? 'ming'
          : m.type === 'angang' ? 'an' : 'seq';
      out.push({ kind: kind, tile: m.tile, fromMeld: true });
    }
    for (var k = 0; k < decomp.melds.length; k++) {
      var d = decomp.melds[k];
      out.push({
        kind: d.type === 'tri' ? 'kan' : 'seq',
        tile: d.tile,
        fromMeld: false
      });
    }
    return out;
  }

  // 牌型倍数（最后乘在取整后的胡子上）
  function patternMult(hand, melds, decomp, flags) {
    var mult = 1;
    var tags = [];

    var allTri = decomp.melds.every(function (m) { return m.type === 'tri'; });
    if (allTri) { mult *= 2; tags.push('碰碰胡 ×2'); }

    var suits = {};
    var suitCount = 0;
    var hasHonor = false, hasNumber = false;
    function addTile(i) {
      if (i < 27) {
        var s = Math.floor(i / 9);
        if (!suits[s]) { suits[s] = 1; suitCount++; }
        hasNumber = true;
      } else {
        hasHonor = true;
      }
    }
    for (var i = 0; i < 34; i++) if (hand[i] > 0) addTile(i);
    for (var k = 0; k < melds.length; k++) addTile(melds[k].tile);

    if (!hasHonor && suitCount === 1) { mult *= 4; tags.push('清一色 ×4'); }
    if (!hasNumber && hasHonor) { mult *= 4; tags.push('字一色 ×4'); }

    flags = flags || {};
    if (flags.gangkai) { mult *= 2; tags.push('杠上开花 ×2'); }
    if (flags.haidi) { mult *= 2; tags.push('海底捞月 ×2'); }
    if (flags.qianggang) { mult *= 2; tags.push('抢杠胡 ×2'); }
    if (flags.gsg) { mult *= 4; tags.push('杠上杠 ×4'); }

    return { mult: mult, tags: tags };
  }

  /* opts: {
       hand,             // 胡牌时的手牌计数（含胡的那张，不含副露）
       melds,            // 副露：[{type:'peng'|'minggang'|'angang', tile}]
       roundWind, doorWind,
       winnerIsDealer,   // 胡牌的是不是庄
       payers,           // [{seat, isDealer}] 谁付钱
       flags             // {gangkai, haidi, qianggang, gsg}
     }
     return null 表示不能胡，否则返回逐家应付明细 */
  function calcScore(opts) {
    var hand = opts.hand;
    var melds = opts.melds || [];
    var decomps = winningDecompositions(hand, melds.length);
    if (!decomps.length) return null;

    var payers = opts.payers || [];
    var best = null;

    for (var i = 0; i < decomps.length; i++) {
      var d = decomps[i];
      var parts = collectMelds(melds, d);
      var chengHu = 0;
      var items = [];

      for (var k = 0; k < parts.length; k++) {
        var p = parts[k];
        var tilesOfMeld = meldTilesOf(p.kind, p.tile);
        if (p.kind === 'seq') {
          items.push({
            kind: 'seq', tile: p.tile, tiles: tilesOfMeld,
            hu: 0, mult: 1, sub: 0, why: [], fromMeld: p.fromMeld
          });
          continue;
        }
        var base = meldHu(p.kind, p.tile);
        var w = meldWindMult(p.kind, p.tile, opts.doorWind, opts.roundWind);
        var sub = base * w.mult;
        chengHu += sub;
        items.push({
          kind: p.kind, tile: p.tile, tiles: tilesOfMeld,
          hu: base, mult: w.mult, sub: sub, why: w.why, fromMeld: p.fromMeld
        });
      }

      var pat = patternMult(hand, melds, d, opts.flags);

      var perPayer = payers.map(function (py) {
        var coef = payCoef(!!py.isDealer, !!opts.winnerIsDealer);
        var raw = chengHu * coef + DI_HU;
        var rounded = roundUp10(raw);
        var hu = rounded * pat.mult;
        return {
          seat: py.seat,
          isDealer: !!py.isDealer,
          coef: coef,
          raw: raw,
          rounded: rounded,
          hu: hu,
          yuan: hu / HU_PER_5YUAN * 5
        };
      });

      var totalHu = perPayer.reduce(function (a, x) { return a + x.hu; }, 0);

      if (!best || totalHu > best.totalHu) {
        best = {
          chengHu: chengHu,
          items: items,
          pair: d.pair,
          pairTiles: [d.pair, d.pair],
          winTile: (opts.winTile != null ? opts.winTile : null),
          doorWind: opts.doorWind,
          roundWind: opts.roundWind,
          winnerIsDealer: !!opts.winnerIsDealer,
          patternMult: pat.mult,
          tags: pat.tags,
          perPayer: perPayer,
          totalHu: totalHu,
          totalYuan: totalHu / HU_PER_5YUAN * 5,
          decomp: d
        };
      }
    }
    return best;
  }

  /* ---------- 牌墙 ---------- */
  function buildWall() {
    var wall = [];
    for (var t = 0; t < 34; t++) {
      for (var k = 0; k < 4; k++) wall.push(t);
    }
    return wall;
  }
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  global.Rules = {
    NUM_CN: NUM_CN, SUIT_CN: SUIT_CN, HONOR_CN: HONOR_CN, WIND_CN: WIND_CN,
    tileName: tileName, tileShort: tileShort,
    isHonor: isHonor, isWind: isWind, suitOf: suitOf, isYaojiu: isYaojiu,
    emptyCounts: emptyCounts, countsFromTiles: countsFromTiles,
    totalOf: totalOf, uniqueTiles: uniqueTiles,
    findDecompositions: findDecompositions,
    winningDecompositions: winningDecompositions,
    isWin: isWin,
    waitingTiles: waitingTiles,
    effectiveDraws: effectiveDraws,
    calcScore: calcScore,
    meldHu: meldHu,
    meldTilesOf: meldTilesOf,
    meldWindMult: meldWindMult,
    payCoef: payCoef,
    payCoefText: payCoefText,
    roundUp10: roundUp10,
    isYaoTile: isYaoTile,
    HU_TABLE: HU_TABLE,
    KIND_CN: KIND_CN,
    DI_HU: DI_HU,
    buildWall: buildWall,
    shuffle: shuffle
  };
})(window);
