/* 新胡子制算分测试
   胡子 = 成牌胡数 × 点炮系数 + 底胡10，向上取整到10的倍数，最后乘牌型倍数
   10 胡 = 5 元
*/
global.window = global;
require('./rules.js');
var R = window.Rules;

/* 牌索引：万 0-8，筒 9-17，条 18-26，字 27-33 */
var W1 = 0, W2 = 1, W3 = 2, W4 = 3, W5 = 4, W6 = 5, W7 = 6, W8 = 7, W9 = 8;
var T1 = 9, T4 = 12, T5 = 13, T6 = 14, T9 = 17;
var S1 = 18, S5 = 22, S6 = 23, S7 = 24, S9 = 26;
var E = 27, So = 28, We = 29, No = 30, Zh = 31;

var pass = 0, fail = 0;

function build(tiles) {
  var c = new Array(34).fill(0);
  for (var i = 0; i < tiles.length; i++) c[tiles[i]]++;
  return c;
}

function run(name, tiles, melds, opt, want) {
  var payers = [];
  if (opt.zimo) {
    for (var s = 0; s < 4; s++) if (s !== opt.winnerSeat) payers.push({ seat: s, isDealer: s === opt.dealer });
  } else {
    payers = [{ seat: opt.payerSeat, isDealer: opt.payerSeat === opt.dealer }];
  }

  var res = R.calcScore({
    hand: build(tiles),
    melds: melds || [],
    roundWind: opt.roundWind != null ? opt.roundWind : E,
    doorWind: opt.doorWind != null ? opt.doorWind : So,
    winnerIsDealer: opt.winnerSeat === opt.dealer,
    payers: payers,
    flags: opt.flags || {}
  });

  if (want === null) {
    if (res === null) { pass++; console.log('✅ ' + name + ' → 不胡'); }
    else { fail++; console.log('❌ ' + name + ' → 应该不胡，却算出 ' + res.totalHu); }
    return null;
  }
  if (!res) { fail++; console.log('❌ ' + name + ' → 应该能胡，却判不胡'); return null; }

  var x = res.perPayer[0];
  var ok = res.chengHu === want.chengHu && x.hu === want.hu && x.yuan === want.yuan;
  if (want.raw != null && x.raw !== want.raw) ok = false;

  if (ok) {
    pass++;
    console.log('✅ ' + name + ' → 成牌' + res.chengHu + '胡 ×' + x.coef +
      ' +10 = ' + x.raw + ' → 取整' + x.rounded + ' ×' + res.patternMult +
      ' = ' + x.hu + '胡 / ' + x.yuan + '元');
  } else {
    fail++;
    console.log('❌ ' + name + ' → 得 成牌' + res.chengHu + ' 系数' + x.coef + ' raw' + x.raw +
      ' 取整' + x.rounded + ' 牌型×' + res.patternMult + ' = ' + x.hu + '胡/' + x.yuan + '元' +
      '；期望 成牌' + want.chengHu + ' = ' + want.hu + '胡/' + want.yuan + '元');
  }
  return res;
}

console.log('--- 1. 底胡与取整 ---');
run('平胡（成牌0胡）闲点闲 ×5', [W1, W2, W3, W4, W5, W6, W7, W8, W9, T4, T5, T6, E, E], [],
  { dealer: 0, winnerSeat: 1, payerSeat: 2 },
  { chengHu: 0, raw: 10, hu: 10, yuan: 5 });

run('两个中张碰(2+2) 闲点闲', [W1, W2, W3, S1, S1 + 1, S1 + 2, E, E],
  [{ type: 'peng', tile: W4 }, { type: 'peng', tile: W5 }],
  { dealer: 0, winnerSeat: 1, payerSeat: 2 },
  { chengHu: 4, raw: 30, hu: 30, yuan: 15 });

run('取整 22 → 30（庄点闲 ×6）', [W1, W2, W3, W7, W8, W9, T4, T5, T6, E, E],
  [{ type: 'peng', tile: W5 }],
  { dealer: 0, winnerSeat: 1, payerSeat: 0 },
  { chengHu: 2, raw: 22, hu: 30, yuan: 15 });

console.log('\n--- 2. 碰 / 坎 / 杠 ---');
run('幺九碰 一万(4)', [W2, W3, W4, T4, T5, T6, S5, S6, S7, E, E],
  [{ type: 'peng', tile: W1 }],
  { dealer: 0, winnerSeat: 1, payerSeat: 2 },
  { chengHu: 4, hu: 30, yuan: 15 });

run('中张碰 五万(2)', [W1, W2, W3, W7, W8, W9, T4, T5, T6, E, E],
  [{ type: 'peng', tile: W5 }],
  { dealer: 0, winnerSeat: 1, payerSeat: 2 },
  { chengHu: 2, hu: 20, yuan: 10 });

run('幺九坎 一一一万(8)', [W1, W1, W1, W4, W5, W6, T4, T5, T6, S5, S6, S7, E, E], [],
  { dealer: 0, winnerSeat: 1, payerSeat: 2 },
  { chengHu: 8, hu: 50, yuan: 25 });

run('中张坎 五五五万(4)', [W5, W5, W5, W1, W2, W3, T4, T5, T6, S5, S6, S7, E, E], [],
  { dealer: 0, winnerSeat: 1, payerSeat: 2 },
  { chengHu: 4, hu: 30, yuan: 15 });

run('中张明杠 五万(8)', [W1, W2, W3, W7, W8, W9, T4, T5, T6, E, E],
  [{ type: 'minggang', tile: W5 }],
  { dealer: 0, winnerSeat: 1, payerSeat: 2 },
  { chengHu: 8, hu: 50, yuan: 25 });

run('幺九暗杠 一万(32)', [W2, W3, W4, T4, T5, T6, S5, S6, S7, E, E],
  [{ type: 'angang', tile: W1 }],
  { dealer: 0, winnerSeat: 1, payerSeat: 2 },
  { chengHu: 32, hu: 170, yuan: 85 });

console.log('\n--- 3. 点炮系数 ---');
run('头家点闲家 ×6', [W1, W2, W3, W7, W8, W9, T4, T5, T6, E, E],
  [{ type: 'peng', tile: W5 }],
  { dealer: 0, winnerSeat: 1, payerSeat: 0 },
  { chengHu: 2, raw: 22, hu: 30, yuan: 15 });

run('闲家点头家 ×8', [W1, W2, W3, W7, W8, W9, T4, T5, T6, E, E],
  [{ type: 'peng', tile: W5 }],
  { dealer: 0, winnerSeat: 0, payerSeat: 1 },
  { chengHu: 2, raw: 26, hu: 30, yuan: 15 });

run('偏家点偏家 ×5', [W1, W2, W3, W7, W8, W9, T4, T5, T6, E, E],
  [{ type: 'peng', tile: W5 }],
  { dealer: 0, winnerSeat: 1, payerSeat: 2 },
  { chengHu: 2, raw: 20, hu: 20, yuan: 10 });

console.log('\n--- 4. 风位只翻那一副 ---');
run('门风碰 南 ×2', [W1, W2, W3, W4, W5, W6, T4, T5, T6, E, E],
  [{ type: 'peng', tile: So }],
  { dealer: 0, winnerSeat: 1, payerSeat: 2, doorWind: So, roundWind: E },
  { chengHu: 8, hu: 50, yuan: 25 });

run('圈风碰 东 ×2', [W1, W2, W3, W4, W5, W6, T4, T5, T6, T1, T1],
  [{ type: 'peng', tile: E }],
  { dealer: 0, winnerSeat: 1, payerSeat: 2, doorWind: So, roundWind: E },
  { chengHu: 8, hu: 50, yuan: 25 });

run('圈风明杠 东 ×4（两番）', [W1, W2, W3, W4, W5, W6, T4, T5, T6, T1, T1],
  [{ type: 'minggang', tile: E }],
  { dealer: 0, winnerSeat: 1, payerSeat: 2, doorWind: So, roundWind: E },
  { chengHu: 64, hu: 330, yuan: 165 });

run('门风=圈风 碰东 ×4', [W1, W2, W3, W4, W5, W6, T4, T5, T6, T1, T1],
  [{ type: 'peng', tile: E }],
  { dealer: 0, winnerSeat: 1, payerSeat: 2, doorWind: E, roundWind: E },
  { chengHu: 16, hu: 90, yuan: 45 });

run('非门非圈 碰西 不翻', [W1, W2, W3, W4, W5, W6, T4, T5, T6, E, E],
  [{ type: 'peng', tile: We }],
  { dealer: 0, winnerSeat: 1, payerSeat: 2, doorWind: So, roundWind: E },
  { chengHu: 4, hu: 30, yuan: 15 });

console.log('\n--- 5. 牌型倍数（最后乘） ---');
run('清一色 ×4（成牌0胡）', [W1, W2, W3, W2, W3, W4, W5, W6, W7, W7, W8, W9, W9, W9], [],
  { dealer: 0, winnerSeat: 1, payerSeat: 2 },
  { chengHu: 0, hu: 40, yuan: 20 });

run('碰碰胡 ×2', [W1, W1, W1, W5, W5, W5, T9, T9, T9, S5, S5, S5, E, E], [],
  { dealer: 0, winnerSeat: 1, payerSeat: 2 },
  { chengHu: 24, hu: 260, yuan: 130 });

run('字一色 ×8', [E, E, E, So, So, So, We, We, We, No, No, No, Zh, Zh], [],
  { dealer: 0, winnerSeat: 1, payerSeat: 2, doorWind: So, roundWind: E },
  { chengHu: 48, hu: 2000, yuan: 1000 });

console.log('\n--- 6. 自摸：三家各按自己身份算 ---');
var r6 = run('闲家自摸（庄×6 / 闲×5）', [W1, W2, W3, W7, W8, W9, T4, T5, T6, E, E],
  [{ type: 'peng', tile: W5 }],
  { zimo: true, dealer: 0, winnerSeat: 1 },
  { chengHu: 2, raw: 22, hu: 30, yuan: 15 });
if (r6) {
  console.log('   逐家明细 → ' + r6.perPayer.map(function (x) {
    return '座位' + x.seat + ' 系数' + x.coef + '：' + x.hu + '胡/' + x.yuan + '元';
  }).join('   ') + '   共 ' + r6.totalYuan + ' 元');
}

console.log('\n--- 7. 不认七对 ---');
run('七对不算胡', [W1, W1, W2, W2, T4, T4, T5, T5, S5, S5, S6, S6, E, E], [],
  { dealer: 0, winnerSeat: 1, payerSeat: 2 }, null);

console.log('\n========== ' + pass + ' 过 / ' + fail + ' 败 ==========');
if (fail) process.exitCode = 1;
