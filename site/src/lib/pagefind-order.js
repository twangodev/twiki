export const pagefindOrder = 'twiki-order';

/** @param {() => Promise<{ results: { id: string; score: number }[] }>} loadOrder */
export function pagefindTiebreaker(loadOrder) {
	const positions = async () => {
		const { results } = await loadOrder();
		const hasExplicitOrder = results.some(({ score }) => score !== results[0].score);
		if (!hasExplicitOrder) return;
		return new Map(results.map(({ id }, position) => [id, position]));
	};
	/** @type {ReturnType<typeof positions> | undefined} */
	let order;

	/** @param {{ id: string; score: number }[]} results @param {number} limit */
	return async (results, limit) => {
		const tied = results.slice(0, limit).some(({ score }, i) => score === results[i + 1]?.score);
		if (!tied) return;
		const rank = await (order ??= positions());
		if (!rank) return;
		results.sort(
			(a, b) => b.score - a.score || (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size)
		);
	};
}
