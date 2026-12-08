/* 验证「一次打两张」已修：牌数守恒 + 并发启动不双打 */
global.window = global;

function El(tag) {
  var self = {
    tagName: tag, children: [], _html: '', className: '', textContent: '',
    style: {}, dataset: {}, onclick: null,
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
process.on('uncaughtException', function (e) { errors.push(e.message); });
process.on('unhandledRejection', function (e) { errors.push('Rejection: ' + (e && e.message)); });

require('./rules.js');
require('./ai.js');
require('./game.js');

var G = window.MJ.G;

function tileTotal() {
  var n = G.wall.length;
  G.players.forEach(function (p) {
    n += p.hand.length + (p.drawn != null ? 1 : 0) + p.discards.length;
    p.melds.forEach(function (m) { n += (m.type === 'peng' ? 3 : 4); });
  });
  return n;
}

var clicks = 0, violations = [], lastTotal = 136, maxSeen = 0;
var discardsBefore = 0, multiDiscard = 0;

var tick = setInterval(function () {
  if (!G.players || !G.players.length) return;

  // 牌数守恒：136 张永远在（牌墙 + 手牌 + 摸牌位 + 副露 + 牌河）
  var t = tileTotal();
  maxSeen = Math.max(maxSeen, t);
  if (t !== 136 && t !== 0) {
    if (violations.length < 8) violations.push('牌数 ' + t + '（应为 136）');
  }

  if (G.actionResolver) {
    var r = G.actionResolver; G.actionResolver = null; r('pass'); return;
  }

  if (G.discardable && G.discardResolver) {
    var hand0 = document.getElementById('hand0');
    var els = hand0.children.filter(function (c) { return typeof c.onclick === 'function'; });
    if (!els.length) return;

    var beforeD = G.players.reduce(function (a, p) { return a + p.discards.length; }, 0);
    var myClick = ++clicks;

    els[0].onclick(); // 走真实点击路径

    // resolve 之后主循环在微任务里继续，用 setTimeout(0) 等它跑完同步段
    setTimeout(function () {
      var afterD = G.players.reduce(function (a, p) { return a + p.discards.length; }, 0);
      if (afterD - beforeD !== 1 && violations.length < 8) {
        violations.push('点击#' + myClick + ' 牌河 +' + (afterD - beforeD) + '（应 +1）');
      }
      var p0 = G.players[0];
      var afterMy = p0.hand.length + (p0.drawn != null ? 1 : 0);
      // 出牌后：若轮到别人，我手牌应为 13；若我碰/杠了可能不同，只在 13 或 11 之外报错
      if (afterMy > 13 && violations.length < 8) {
        violations.push('点击#' + myClick + ' 我手牌变 ' + afterMy + ' 张（超过 13）');
      }
    }, 0);
  }
}, 12);

// 中途故意并发启动两次新局，验证旧循环会安静退出
setTimeout(function () {
  console.log('--- 并发测试：连点两次「新局」---');
  window.MJ.startRound();
  window.MJ.startRound();
}, 6000);

setTimeout(function () {
  clearInterval(tick);
  console.log('--- 结果 ---');
  console.log('手牌点击 ' + clicks + ' 次');
  console.log('观测到的最大牌数 ' + maxSeen);
  console.log('第 ' + G.roundNo + ' 局，牌墙 ' + G.wall.length + '，结束 ' + G.over);
  console.log('分数 ' + G.players.map(function (p) { return p.score; }).join(' / '));
  if (violations.length) {
    console.log('❌ 异常 ' + violations.length + ' 处:');
    violations.forEach(function (v) { console.log('  ' + v); });
  } else {
    console.log('✅ 每次点击只出 1 张，牌数全程守恒 136');
  }
  if (errors.length) {
    console.log('❌ 运行时错误 ' + errors.length + ' 个:');
    errors.slice(0, 5).forEach(function (e) { console.log('  ' + e); });
  }
  process.exit(violations.length || errors.length ? 1 : 0);
}, 26000);
