// ==UserScript==
// @name         三国杀 · 7级直进自走棋（简化版）
// @namespace    workbuddy.sgs.lv7autochess
// @version      2.0.0
// @description  悬浮窗一键直进自走棋：未到 20 级解锁冒险场时，直接调用游戏入口函数 modeRuleTypeChoose(71, 401) 跳进自走棋大厅
// @author       WorkBuddy
// @match        *://*.4399iw2.com/*
// @match        *://*.4399.com/*
// @match        *://4399.com/*
// @match        *://*.sanguosha.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  /* ============== 入口参数 ============== */
  const MODE_ID = 71;                   // modeRuleTypeChoose 第一个参数
  const RULE_TYPE = 401;                // 第二个参数
  const FRAME_HINT = '4399_index.php';  // 游戏 iframe 的 URL 特征
  const PANEL_ATTR = 'data-yj-lv7-autochess';

  // 防止同一页面重复注入
  if (document.querySelector('[' + PANEL_ATTR + ']')) return;

  const isHintFrame = location.href.indexOf(FRAME_HINT) !== -1;

  const state = {
    ready: false,    // 入口函数是否可用
    pending: false,  // 未就绪时已点击，就绪后自动执行
    called: false,   // 本次页面加载中是否已成功调用过
  };
  let manualMsg = null; // { text, type }
  let host = null;
  let ui = null;

  /* ---------------- 访问页面上下文里的入口函数 ---------------- */

  // Laya 场景树兜底：入口对象可能是 Laya.stage 下的场景节点而非全局变量
  let layaNodeCache = null;
  let lastLayaScan = 0;

  function findSceneByLaya() {
    if (layaNodeCache && !layaNodeCache.destroyed && typeof layaNodeCache.modeRuleTypeChoose === 'function') {
      return layaNodeCache;
    }
    layaNodeCache = null;
    const now = Date.now();
    if (now - lastLayaScan < 1200) return null; // 限制遍历频率
    lastLayaScan = now;
    try {
      const Laya = window.Laya;
      if (!Laya || !Laya.stage) return null;
      const queue = [Laya.stage];
      const seen = new Set();
      let visited = 0;
      while (queue.length && visited < 4000) {
        const node = queue.shift();
        visited++;
        if (!node || seen.has(node)) continue;
        seen.add(node);
        if (typeof node.modeRuleTypeChoose === 'function') {
          layaNodeCache = node;
          return node;
        }
        const n = (typeof node.numChildren === 'number') ? node.numChildren : (node.numChild || 0);
        for (let i = 0; i < n; i++) {
          let child = null;
          try { child = node.getChildAt(i); } catch (e) { /* ignore */ }
          if (child) queue.push(child);
        }
      }
    } catch (e) { /* ignore */ }
    return null;
  }

  // YJModeScene 可能是 let / const 声明的全局词法绑定，不一定挂在 window 上，
  // 所以优先按标识符直接取；取不到再扫 Laya 场景树。
  function getScene() {
    try {
      if (typeof YJModeScene !== 'undefined' && YJModeScene &&
          typeof YJModeScene.modeRuleTypeChoose === 'function') {
        return YJModeScene;
      }
    } catch (e) { /* 处于暂时性死区或尚未定义 */ }
    try {
      const w = window.YJModeScene;
      if (w && typeof w.modeRuleTypeChoose === 'function') return w;
    } catch (e) { /* ignore */ }
    return findSceneByLaya();
  }

  function isReady() {
    return !!getScene();
  }

  function doEnter() {
    const scene = getScene();
    if (!scene) {
      state.pending = false;
      manualMsg = { text: '调用失败：入口函数尚未就绪', type: 'err' };
      render();
      return;
    }
    try {
      // 以 scene 作为 this 调用，等价于控制台执行 YJModeScene.modeRuleTypeChoose(71, 401)
      scene.modeRuleTypeChoose(MODE_ID, RULE_TYPE);
      state.called = true;
      state.pending = false;
      manualMsg = { text: '已调用入口，正在进入自走棋…', type: 'ok' };
      setCollapsed(true); // 进入后收起面板，避免遮挡游戏界面
    } catch (err) {
      state.pending = false;
      manualMsg = {
        text: '调用失败：' + ((err && err.message) ? err.message : String(err)),
        type: 'err',
      };
    }
    render();
  }

  /* ---------------- 轮询检测入口函数 ---------------- */

  function tick() {
    const ready = isReady();

    // 游戏 iframe 里立即挂面板；其他页面等入口函数出现再挂
    if (!host && (isHintFrame || ready)) mount();

    if (ready !== state.ready) {
      state.ready = ready;
      if (ready) manualMsg = null;
      render();
    }

    if (ready && state.pending && !state.called) {
      state.pending = false;
      doEnter();
    }
  }

  /* ---------------- 界面 ---------------- */

  function render() {
    if (!ui) return;
    let text;
    let type;
    if (manualMsg) {
      text = manualMsg.text;
      type = manualMsg.type;
    } else if (state.ready) {
      text = '入口已就绪（7 级也可直接进）';
      type = 'ready';
    } else {
      text = '等待游戏加载…';
      type = 'wait';
    }
    ui.status.textContent = text;
    ui.status.dataset.type = type;
    ui.dot.dataset.type = type;
    ui.go.textContent = state.called ? '再次进入自走棋' : '7级进入自走棋';
  }

  function setCollapsed(v) {
    if (!ui) return;
    ui.panel.classList.toggle('collapsed', v);
    ui.fold.textContent = v ? '+' : '–';
    ui.fold.title = v ? '展开' : '收起';
  }

  function mount() {
    if (host) return;

    host = document.createElement('div');
    host.setAttribute(PANEL_ATTR, '1');
    // 内联 all:initial + 定位，隔离游戏页面样式
    host.style.cssText = 'all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647;';

    const root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    root.innerHTML = `
      <style>
        .yj7-panel {
          width: 224px;
          color: #f3ead9;
          font-family: "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif;
          font-size: 12px;
          line-height: 1.5;
          background: linear-gradient(180deg, rgba(31, 27, 35, .96), rgba(20, 18, 24, .96));
          border: 1px solid rgba(226, 184, 105, .38);
          border-radius: 10px;
          box-shadow: 0 8px 24px rgba(0, 0, 0, .5);
          overflow: hidden;
          user-select: none;
          -webkit-user-select: none;
        }
        .yj7-panel.collapsed { width: auto; }
        .yj7-panel.collapsed .yj7-body { display: none; }
        .yj7-head {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 7px 8px 7px 10px;
          cursor: move;
          background: rgba(255, 255, 255, .04);
        }
        .yj7-dot {
          flex: 0 0 auto;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #d99a2b;
          box-shadow: 0 0 6px rgba(217, 154, 43, .8);
        }
        .yj7-dot[data-type="ready"] { background: #57c97a; box-shadow: 0 0 6px rgba(87, 201, 122, .8); }
        .yj7-dot[data-type="ok"] { background: #e8b04b; box-shadow: 0 0 6px rgba(232, 176, 75, .8); }
        .yj7-dot[data-type="err"] { background: #e45b5b; box-shadow: 0 0 6px rgba(228, 91, 91, .8); }
        .yj7-title {
          flex: 1 1 auto;
          font-weight: 600;
          letter-spacing: .5px;
          color: #f0dfbd;
          white-space: nowrap;
        }
        .yj7-fold {
          all: unset;
          flex: 0 0 auto;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 18px;
          height: 18px;
          border-radius: 4px;
          cursor: pointer;
          color: #cbb98f;
          font-size: 14px;
          line-height: 1;
        }
        .yj7-fold:hover { background: rgba(255, 255, 255, .12); color: #fff; }
        .yj7-body {
          display: flex;
          flex-direction: column;
          gap: 8px;
          padding: 9px 10px 10px;
        }
        .yj7-status {
          min-height: 18px;
          font-size: 11px;
          color: #b9ad97;
          word-break: break-all;
        }
        .yj7-status[data-type="ready"] { color: #8fd6a2; }
        .yj7-status[data-type="ok"] { color: #e8c27a; }
        .yj7-status[data-type="err"] { color: #ee8c8c; }
        .yj7-go {
          all: unset;
          display: block;
          box-sizing: border-box;
          padding: 8px 10px;
          border-radius: 7px;
          text-align: center;
          cursor: pointer;
          font-size: 13px;
          font-weight: 700;
          letter-spacing: 1px;
          color: #2a1d0c;
          background: linear-gradient(180deg, #f2cf87, #d9a64c);
          box-shadow: 0 2px 0 rgba(120, 80, 20, .9), 0 4px 10px rgba(0, 0, 0, .35);
        }
        .yj7-go:hover { filter: brightness(1.07); }
        .yj7-go:active { transform: translateY(1px); box-shadow: 0 1px 0 rgba(120, 80, 20, .9); }
      </style>
      <div class="yj7-panel">
        <div class="yj7-head">
          <span class="yj7-dot" data-type="wait"></span>
          <span class="yj7-title">7级直进自走棋</span>
          <button class="yj7-fold" type="button" title="收起">–</button>
        </div>
        <div class="yj7-body">
          <div class="yj7-status" data-type="wait">等待游戏加载…</div>
          <button class="yj7-go" type="button">7级进入自走棋</button>
        </div>
      </div>
    `;

    ui = {
      panel: root.querySelector('.yj7-panel'),
      head: root.querySelector('.yj7-head'),
      fold: root.querySelector('.yj7-fold'),
      status: root.querySelector('.yj7-status'),
      dot: root.querySelector('.yj7-dot'),
      go: root.querySelector('.yj7-go'),
    };

    // 点击主按钮
    ui.go.addEventListener('click', function () {
      if (isReady()) {
        state.ready = true;
        manualMsg = null;
        doEnter();
      } else {
        state.pending = true;
        manualMsg = { text: '尚未就绪，就绪后自动进入', type: 'wait' };
        render();
      }
    });

    // 收起 / 展开
    ui.fold.addEventListener('click', function (e) {
      e.stopPropagation();
      setCollapsed(!ui.panel.classList.contains('collapsed'));
    });

    // 拖拽标题栏移动面板
    ui.head.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('.yj7-fold')) return;
      e.preventDefault();
      const rect = host.getBoundingClientRect();
      const offX = e.clientX - rect.left;
      const offY = e.clientY - rect.top;
      host.style.left = rect.left + 'px';
      host.style.top = rect.top + 'px';
      host.style.right = 'auto';
      host.style.bottom = 'auto';

      function onMove(ev) {
        let x = ev.clientX - offX;
        let y = ev.clientY - offY;
        const maxX = Math.max(0, window.innerWidth - rect.width);
        const maxY = Math.max(0, window.innerHeight - rect.height);
        x = Math.min(Math.max(0, x), maxX);
        y = Math.min(Math.max(0, y), maxY);
        host.style.left = x + 'px';
        host.style.top = y + 'px';
      }
      function onUp() {
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
      }
      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
    });

    (document.body || document.documentElement).appendChild(host);
    render();
  }

  /* ---------------- 启动 ---------------- */

  tick();
  setInterval(tick, 400);
})();