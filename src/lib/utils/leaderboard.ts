/** Text colour of a rank: gold, silver and bronze, then grey. */
export function getRankColor(rank: number): string {
	if (rank === 1) return 'text-yellow-400';
	if (rank === 2) return 'text-gray-100';
	if (rank === 3) return 'text-orange-400';
	return 'text-gray-400';
}

/** The number square in the corner of a top 3 card. */
export function getRankSquare(rank: number): string {
	if (rank === 1) return 'bg-[#FFD43B] text-black';
	if (rank === 2) return 'bg-[#E5E7EB] text-black';
	return 'bg-[#FDBA74] text-black';
}
