// ==UserScript==
// @name         自走棋测试 - Shift+5 调换手牌顺序
// @namespace    http://tampermonkey.net/
// @version      1.0.0
// @description  Shift+5 将手牌最右侧卡牌调到最左侧，并刷新手牌区 UI
// @match        https://game.4399iw2.com/yxxsgs/*
// @match        *://*.sanguosha.com/10/*
// @match        *://*.sanguosha.com/x/*
// @match        *://*.sanguosha.com/10th/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const PREFIX = '[Shift+5手牌测试]';

    function locateManager() {
        try {
            if (window.SceneManager &&
                typeof SceneManager.GetInstance === 'function') {
                const scene = SceneManager.GetInstance().CurrentScene;
                if (scene) {
                    const manager = scene.Manager || scene.manager;
                    if (manager && typeof manager.ReqShopBuyChess === 'function') {
                        return manager;
                    }
                }
            }
        } catch (e) {}

        try {
            if (window.Laya && Laya.stage) {
                const visited = new Set();

                function search(node) {
                    if (!node || visited.has(node)) return null;
                    visited.add(node);

                    if (node.ReqShopBuyChess &&
                        typeof node.ReqShopBuyChess === 'function') {
                        return node;
                    }
                    if (node.manager &&
                        typeof node.manager.ReqShopBuyChess === 'function') {
                        return node.manager;
                    }

                    const children = node._children || node.children || node.childList;
                    if (children) {
                        for (let i = 0; i < children.length; i++) {
                            const result = search(children[i]);
                            if (result) return result;
                        }
                    }

                    if (typeof node.numChildren === 'number' &&
                        typeof node.getChildAt === 'function') {
                        for (let i = 0; i < node.numChildren; i++) {
                            try {
                                const result = search(node.getChildAt(i));
                                if (result) return result;
                            } catch (e) {}
                        }
                    }
                    return null;
                }

                return search(Laya.stage);
            }
        } catch (e) {}

        return null;
    }

    function locateCardView(manager) {
        try {
            if (window.SceneManager &&
                typeof SceneManager.GetInstance === 'function') {
                const scene = SceneManager.GetInstance().CurrentScene;
                if (scene && scene.cardView) return scene.cardView;
                if (scene && scene.CardView) return scene.CardView;
            }
        } catch (e) {}

        if (manager && manager.cardView) return manager.cardView;
        if (manager && manager.CardView) return manager.CardView;

        try {
            if (window.Laya && Laya.stage) {
                const visited = new Set();

                function search(node) {
                    if (!node || visited.has(node)) return null;
                    visited.add(node);

                    if (node.constructor &&
                        node.constructor.name === 'TavernChessCardAreaView') {
                        return node;
                    }
                    if (node.cardView &&
                        node.cardView.constructor &&
                        node.cardView.constructor.name === 'TavernChessCardAreaView') {
                        return node.cardView;
                    }

                    const children = node._children || node.children || node.childList;
                    if (children) {
                        for (let i = 0; i < children.length; i++) {
                            const result = search(children[i]);
                            if (result) return result;
                        }
                    }

                    if (typeof node.numChildren === 'number' &&
                        typeof node.getChildAt === 'function') {
                        for (let i = 0; i < node.numChildren; i++) {
                            try {
                                const result = search(node.getChildAt(i));
                                if (result) return result;
                            } catch (e) {}
                        }
                    }
                    return null;
                }

                return search(Laya.stage);
            }
        } catch (e) {}

        return null;
    }

    function setHandChessFallback(manager, newHand) {
        const validHand = newHand.filter(function (card) {
            return card && (card.goodsID || card.GoodsID);
        });
        const selfInfo = manager.SelfInfo || manager.selfInfo;

        if (selfInfo) {
            // TavernChessPlayer.HandChess 是只 getter，
            // getter 返回 this.handChess，所以更新底层 handChess。
            selfInfo.handChess = validHand;
        }

        // manager.HandChess 在当前版本是只 getter，
        // getter 返回 this.selfInfo.HandChess，不能直接给 manager.HandChess 赋值。
        // 如果 manager 内部还有可写的 handChess，也同步更新。
        try {
            if (manager.handChess !== undefined) {
                manager.handChess = validHand;
            }
        } catch (e) {}

        if (typeof manager.SendEvent === 'function') {
            manager.SendEvent('UI_UPDATE_HAND_CARD_NUM');
            manager.SendEvent('UI_UPDATE_HAND_CARD');
        }
        if (typeof manager.event === 'function') {
            manager.event('UI_UPDATE_HAND_CARD_NUM');
            manager.event('UI_UPDATE_HAND_CARD');
        }
        return true;
    }

    function callSetHandChess(manager, newHand) {
        function propertyCanSet(obj, propertyName) {
            let current = obj;
            while (current) {
                const descriptor = Object.getOwnPropertyDescriptor(
                    current, propertyName);
                if (descriptor) {
                    if ('value' in descriptor) return descriptor.writable !== false;
                    return typeof descriptor.set === 'function';
                }
                current = Object.getPrototypeOf(current);
            }
            return true;
        }

        // 当前 manager.HandChess 是只 getter，原版 setHandChess 会在
        // manager.HandChess = validHand 处抛异常，所以直接走 fallback。
        if (typeof window.setHandChess === 'function' &&
            propertyCanSet(manager, 'HandChess')) {
            try {
                return window.setHandChess(newHand);
            } catch (e) {
                console.warn(PREFIX, 'window.setHandChess 失败，改用 fallback', e);
            }
        }
        return setHandChessFallback(manager, newHand);
    }

    function sortCardUIsByHand(cardView, hand) {
        if (!cardView || !Array.isArray(cardView.cardUIs)) return false;

        const rank = new Map();
        hand.forEach(function (card, index) {
            const goodsID = card && (card.goodsID || card.GoodsID);
            if (goodsID != null) rank.set(goodsID, index);
        });

        cardView.cardUIs.sort(function (a, b) {
            const aGoodsID = a && (a.GoodsID ||
                (a.ServerInfo && (a.ServerInfo.goodsID || a.ServerInfo.GoodsID)));
            const bGoodsID = b && (b.GoodsID ||
                (b.ServerInfo && (b.ServerInfo.goodsID || b.ServerInfo.GoodsID)));
            const aRank = rank.has(aGoodsID) ? rank.get(aGoodsID) : 999999;
            const bRank = rank.has(bGoodsID) ? rank.get(bGoodsID) : 999999;
            return aRank - bRank;
        });
        return true;
    }

    function refreshHandUI(cardView, manager, hand) {
        if (!cardView) return false;

        // updateCardsByServer(true, true)：
        // true  = 布局动画
        // true  = 强制执行，绕过 IsPlayCompositeAni 检查
        if (typeof cardView.updateCardsByServer === 'function') {
            cardView.updateCardsByServer(true, true);
        }

        // updateCardsByServer 只刷新数据，不会按 manager.HandChess 重新排序
        // cardUIs 数组，所以这里必须显式按新手牌顺序排序。
        sortCardUIsByHand(cardView, hand);

        if (typeof cardView.ReorderCardUIs === 'function') {
            cardView.ReorderCardUIs();
        } else if (typeof cardView.layoutsPos === 'function') {
            cardView.layoutsPos(true);
        } else if (typeof cardView.Calibration === 'function') {
            cardView.Calibration(true);
        } else {
            return false;
        }

        if (typeof manager.SendEvent === 'function') {
            manager.SendEvent('UI_UPDATE_HAND_CARD');
        }
        if (typeof manager.event === 'function') {
            manager.event('UI_UPDATE_HAND_CARD');
        }
        return true;
    }

    function moveRightmostToLeft() {
        const manager = locateManager();
        if (!manager) {
            console.warn(PREFIX, '未找到 manager');
            return;
        }

        const hand = manager.HandChess || manager.handChess || [];
        if (!Array.isArray(hand) || hand.length < 2) {
            console.warn(PREFIX, '手牌不足两张，无法调换');
            return;
        }

        const newHand = hand.slice();
        const rightmost = newHand.pop();
        newHand.unshift(rightmost);

        const setResult = callSetHandChess(manager, newHand);
        if (!setResult) {
            console.warn(PREFIX, 'setHandChess 失败');
            return;
        }

        const currentHand = manager.HandChess || manager.handChess || newHand;
        const cardView = locateCardView(manager);
        const refreshResult = refreshHandUI(cardView, manager, currentHand);

        console.log(PREFIX,
            '最右侧卡牌已调到最左侧',
            'goodsID=', rightmost && (rightmost.goodsID || rightmost.GoodsID),
            'UI刷新=', refreshResult,
            'newHand=', currentHand.map(function (card) {
                return card && (card.goodsID || card.GoodsID);
            }));
    }

    window.addEventListener('keydown', function (e) {
        if (e.code !== 'Digit5' || !e.shiftKey || e.repeat) return;
        e.preventDefault();
        moveRightmostToLeft();
    });

    console.log(PREFIX, '已启动，Shift+5 将最右侧卡牌调到最左侧');
})();
