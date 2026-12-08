/* 结算界面测试：把胡家的牌型 / 每副胡数 / 系数算式渲染出来核对
   A) 直接构造三手牌（点炮 / 自摸 / 一炮两响），打印纯文本结算卡
   B) 真跑几秒对局，确认没有运行时错误 */
global.window = global;

function El(tag) {
  var self = {
    tagName: tag, children: [], _html: '', className: '',
    textContent: '', style: {}, dataset: {}, onclick: null,
    classList: { add: function () {}, remove: function () {}, toggle: function () {}, contains: function () { return false; } },
    setAttribute: function (k, v) { self.dataset[k] = v; },
    getAttribute: function (k) { return self.dataset[k]; },
    appendChild: function (c) { self.children.push(c); return c; }
  };
  Object.defineProperty(self, 'innerHTML', {
    get: function () { return self._html; },
    set: function (v) { self._html = v; self.children = []; }
  });
  return self;
}

var store = {};
global.document = {
  getElementById: function (id) { if (!store[id]) store[id] = El('div'); return store[id]; },
  createElement: function (tag) { return El(tag); },
  querySelectorAll: function () { return []; }
};

var errors = [];
process.on('uncaughtException', function (e) {
  console.log('!! uncaught: ' + (e && e.stack ? e.stack.split('\n').slice(0, 6).join('\n') : e));
  errors.push(e.stack || e.message);
});
process.on('unhandledRejection', function (e) { errors.push('UnhandledRejection: ' + (e && e.message ? e.message : e)); });

require('./rules.js');
require('./ai.js');
require('./sound.js');
require('./game.js');

var R = window.Rules;
var G = window.MJ.G;

function plain(html) {
  return html
    .replace(/<div class="tile[^"]*">([\s\S]*?)<\/div>/g, function (m, inner) {
      return '「' + inner.replace(/<[^>]+>/g, '') + '」';
    })
    .replace(/<\/section>/g, '\n')
    .replace(/<div class="(hrow|pay-head|pay-line|wb-head|wb-meta)/g, '\n$&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .split('\n').map(function (s) { return s.trim(); })
    .filter(function (s) { return s; })
    .join('\n');
}

var fails = [];
function chk(cond, msg) { if (!cond) fails.push(msg); }

function hand(list) {
  var c = R.emptyCounts();
  list.forEach(function (t) { c[t]++; });
  return c;
}

/* ---------- A1：AI 点炮胡（带圈风杠 + 门风） ---------- */
// 手里：一一一万、四五六万、七八九筒、二二条；副露：东东东东 明杠
var h1 = hand([0, 0, 0, 3, 4, 5, 10, 11, 12, 19, 19]);
var r1 = R.calcScore({
  hand: h1, melds: [{ type: 'minggang', tile: 27 }],
  roundWind: 27, doorWind: 28,           // 东圈，下家门风南
  winnerIsDealer: false,
  payers: [{ seat: 0, isDealer: true }],  // 庄家（我）点炮
  winTile: 19
});
var b1 = window.MJ._buildWinBlock(1, r1, 'dianpao');

/* ---------- A2：AI 自摸（三家系数各不同） ---------- */
// 三万×3、四五六万、二三四筒、南×3、将 二条
var h2 = hand([2, 2, 2, 3, 4, 5, 10, 11, 12, 22, 22, 28, 28, 28]);
var r2 = R.calcScore({
  hand: h2, melds: [],
  roundWind: 29, doorWind: 28,
  winnerIsDealer: false,
  payers: [
    { seat: 0, isDealer: true },
    { seat: 2, isDealer: false },
    { seat: 3, isDealer: false }
  ],
  winTile: 28
});
var b2 = window.MJ._buildWinBlock(1, r2, 'zimo');

/* ---------- A3：一炮两响（庄家点炮，两个闲家胡） ---------- */
var h3 = hand([0, 0, 0, 9, 9, 9, 18, 18, 18, 5, 5, 5, 30, 30]);
var r3 = R.calcScore({
  hand: h3, melds: [],
  roundWind: 27, doorWind: 30,
  winnerIsDealer: false,
  payers: [{ seat: 0, isDealer: true }],
  winTile: 30
});
var b3 = window.MJ._buildWinBlock(2, r3, 'dianpao');

function verify(tagStr, res, html) {
  if (!res) { fails.push(tagStr + '：算分返回 null（这手牌不能胡）'); return; }
  if (!html) { fails.push(tagStr + '：结算卡是空的'); return; }
  var sum = res.items.reduce(function (a, it) { return a + it.sub; }, 0);
  chk(sum === res.chengHu, tagStr + '：逐副胡数之和 ' + sum + ' ≠ 成牌 ' + res.chengHu);
  res.perPayer.forEach(function (x) {
    chk(x.raw === res.chengHu * x.coef + 10, tagStr + '：' + res.chengHu + '×' + x.coef + '+10 ≠ ' + x.raw);
    chk(x.rounded === Math.ceil(x.raw / 10) * 10, tagStr + '：取整错 ' + x.rounded);
    chk(x.hu === x.rounded * res.patternMult, tagStr + '：牌型倍数错');
    chk(x.yuan === x.hu / 10 * 5, tagStr + '：金额错');
  });
  chk(html.indexOf('成牌胡数') >= 0, tagStr + '：卡片缺「成牌胡数」');
  chk(html.indexOf('取整到') >= 0, tagStr + '：卡片缺取整说明');
  chk(html.indexOf('÷ 10 × 5') >= 0, tagStr + '：卡片缺金额换算');
  chk(html.indexOf('class="gtag"') >= 0, tagStr + '：卡片缺牌面分组');
}

console.log('=== A1 我点炮 · 下家胡（东圈，下家门风南，明杠东） ===');
console.log(plain(b1));
verify('A1', r1, b1);

console.log('\n=== A2 下家自摸（西圈，门风南），三家系数不同 ===');
console.log(plain(b2));
verify('A2', r2, b2);

console.log('\n=== A3 我一炮两响：对家（字一色？）===');
console.log(plain(b3));
verify('A3', r3, b3);

/* ---------- C：走真实结算函数，确认端到端不炸 ---------- */
function newPlayer(seat) {
  return { seat: seat, hand: [], drawn: null, melds: [], discards: [], score: 0 };
}
G.players = [newPlayer(0), newPlayer(1), newPlayer(2), newPlayer(3)];
G.dealer = 0;
G.roundWind = 27;

// 下家：一一一万(坎) 四五六万(顺) 一筒二筒(等三筒) 二二条(将) —— 共 10 张，碰杠后手牌本就少 3 张
G.players[1].hand = [0, 0, 0, 3, 4, 5, 9, 10, 19, 19];
G.players[1].melds = [{ type: 'minggang', tile: 27, from: 3 }];
G.lastDiscard = 11;         // 三筒 → 一二三筒成顺
G.over = false;
document.getElementById('resultCard').innerHTML = '';

try {
  window.MJ._settleDianpao(0, [1]);
} catch (e) {
  errors.push('_settleDianpao 抛错: ' + e.message);
}
var cardC = document.getElementById('resultCard').innerHTML || '';
chk(cardC.indexOf('成牌胡数') >= 0, 'C：真实点炮结算卡没有牌型明细');
chk(cardC.indexOf('取整到') >= 0, 'C：真实点炮结算卡没有取整说明');
chk(G.players[1].score > 0, 'C：胡家没加分');
chk(G.players[0].score < 0, 'C：放炮的没扣分');
chk(-G.players[0].score === G.players[1].score, 'C：分数不守恒');
console.log('\n=== C 真实结算函数（下家 点炮胡，庄家我付） ===');
console.log(plain(cardC));
console.log('分数：' + G.players.map(function (p) { return p.score; }).join(' / '));

/* ---------- B：真跑几秒，看有没有运行时错误 ---------- */
window.MJ.startRound();   // C 里把状态改乱了，重新开一局再跑
var discards = 0;
var timer = setInterval(function () {
  if (!G.players || !G.players.length) return;
  if (G.actionResolver) { var r = G.actionResolver; G.actionResolver = null; r('pass'); return; }
  if (G.discardable && G.discardResolver) {
    var p = G.players[0];
    var all = p.hand.slice();
    if (p.drawn != null) all.push(p.drawn);
    if (!all.length) return;
    var t = window.AI.chooseDiscard(all, p.melds.length, null);
    if (t == null) return;
    G.discardable = false;
    var rd = G.discardResolver; G.discardResolver = null;
    rd({ tile: t, fromDrawn: p.drawn === t });
    discards++;
  }
}, 15);

setTimeout(function () {
  clearInterval(timer);
  console.log('\n--- 实跑 ' + discards + ' 张牌，牌墙剩 ' + G.wall.length + ' ---');
  chk(discards >= 3, '实跑出牌数过少，可能没动起来');
  if (errors.length) {
    console.log('❌ 运行时错误:');
    errors.slice(0, 4).forEach(function (e) { console.log('  ' + e.split('\n').slice(0, 5).join('\n  ')); });
  }
  if (fails.length) {
    console.log('❌ 校验失败 ' + fails.length + ' 项:');
    fails.forEach(function (f) { console.log('  ' + f); });
  } else {
    console.log('✅ 全部通过');
  }
  // 不能直接 process.exit：管道输出可能还没冲干净
  process.exitCode = (fails.length || errors.length) ? 1 : 0;
}, 8000);
