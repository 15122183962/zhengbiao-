/* 用最小 DOM 桩跑 game.js，抓运行时错误 */
global.window = global;

function El(tag) {
  var self = {
    tagName: tag,
    children: [],
    _html: '',
    className: '',
    textContent: '',
    style: {},
    dataset: {},
    onclick: null,
    classList: {
      add: function () {},
      remove: function () {},
      toggle: function () {},
      contains: function () { return false; }
    },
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
  getElementById: function (id) {
    if (!store[id]) store[id] = El('div');
    return store[id];
  },
  createElement: function (tag) { return El(tag); },
  querySelectorAll: function () { return []; }
};

var errors = [];
process.on('uncaughtException', function (e) {
  errors.push(e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n'));
});
process.on('unhandledRejection', function (e) {
  errors.push('UnhandledRejection: ' + (e && e.message ? e.message : e));
});

require('./rules.js');
require('./ai.js');
require('./sound.js');
require('./game.js');

var G = window.MJ.G;
var autoActions = 0, autoDiscards = 0, rounds = 0;

setInterval(function () {
  if (!G.players || !G.players.length) return;

  if (G.actionResolver) {
    var r = G.actionResolver;
    G.actionResolver = null;
    autoActions++;
    r('pass');
    return;
  }
  if (G.discardable && G.discardResolver) {
    var p = G.players[0];
    var all = p.hand.slice();
    if (p.drawn != null) all.push(p.drawn);
    if (!all.length) return;
    var tile = window.AI.chooseDiscard(all, p.melds.length, null);
    if (tile == null) return;
    G.discardable = false;
    var rd = G.discardResolver;
    G.discardResolver = null;
    autoDiscards++;
    rd({ tile: tile, fromDrawn: p.drawn === tile });
  }
}, 15);

setTimeout(function () {
  console.log('--- DOM 桩测试 ---');
  console.log('自动出牌 ' + autoDiscards + ' 次，自动应答 ' + autoActions + ' 次');
  console.log('局数 ' + G.roundNo + '，牌墙 ' + G.wall.length + '，结束 ' + G.over);
  console.log('玩家手牌张数: ' + G.players.map(function (p) { return p.hand.length + (p.drawn != null ? 1 : 0); }).join(' / '));
  console.log('分数: ' + G.players.map(function (p) { return p.score; }).join(' / '));
  if (errors.length) {
    console.log('❌ 捕获 ' + errors.length + ' 个错误:');
    errors.slice(0, 5).forEach(function (e) { console.log('  ' + e); });
    process.exit(1);
  } else {
    console.log('✅ 无运行时错误');
    process.exit(0);
  }
}, 30000);
