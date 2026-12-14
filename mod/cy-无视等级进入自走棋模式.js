(() => {

	if (!window.Laya?.stage) return "当前上下文没有 Laya.stage";

	const queue = [Laya.stage];

	let visited = 0;

	while (queue.length && visited++ < 2000) {
		const node = queue.shift();
		if (typeof node.modeRuleTypeChoose === "function") {
			node.modeRuleTypeChoose(71, 401);
			return `已通过 ${node.constructor.name} 调用自走棋入口`;
		}
		for (let i = 0; i < (node.numChild || 0); i++) {
			queue.push(node.getChildAt(1));
		}
	}
	return "没有找到模式入口对象"
})()
