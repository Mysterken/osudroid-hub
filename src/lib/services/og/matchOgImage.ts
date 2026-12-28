import { getTournamentBanner } from '#lib/services/tournamentService.ts';
import fs from 'node:fs';
import { getMatchOgFingerprint } from './matchOgFingerprint.ts';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import sharp from 'sharp';
import { getMatchWinner, formatSideScore } from '#lib/utils/tournamentFlags.ts';
import type { Tournament, TournamentMatch, TournamentPlayer } from '#lib/models/tournament.ts';
import { httpGetBuffer } from '#lib/utils/httpClient.ts';
import logger from '#lib/utils/logger.ts';
import { getPlayerAvatarUrl } from '#lib/utils/user.ts';

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
const AVATAR_SIZE = 136;
const FETCH_TIMEOUT_MS = 2_200;

interface FontEntry {
	name: string;
	data: Buffer;
	weight: 400 | 600 | 700;
	style: 'normal';
}

type SatoriNode = {
	type: string;
	props: Record<string, unknown>;
};

let cachedFonts: FontEntry[] | null = null;
const inFlightRenders = new Map<string, Promise<Buffer>>();

function getOgCacheRoot(): string {
	return process.env.OG_CACHE_DIR
		? path.resolve(process.env.OG_CACHE_DIR)
		: path.resolve('data/cache/og');
}

function loadFonts(): FontEntry[] {
	if (cachedFonts) return cachedFonts;

	const fontsDir = path.resolve('node_modules/@fontsource/quicksand/files');
	cachedFonts = [
		{
			name: 'Quicksand',
			data: fs.readFileSync(path.join(fontsDir, 'quicksand-latin-400-normal.woff')),
			weight: 400,
			style: 'normal'
		},
		{
			name: 'Quicksand',
			data: fs.readFileSync(path.join(fontsDir, 'quicksand-latin-600-normal.woff')),
			weight: 600,
			style: 'normal'
		},
		{
			name: 'Quicksand',
			data: fs.readFileSync(path.join(fontsDir, 'quicksand-latin-700-normal.woff')),
			weight: 700,
			style: 'normal'
		}
	];
	return cachedFonts;
}

function loadCountryFlagDataUri(countryCode?: string): string | null {
	if (!countryCode) return null;
	const clean = countryCode.trim().toLowerCase();
	if (!/^[a-z]{2}$/.test(clean)) return null;

	const svgPath = path.resolve('node_modules/flag-icons/flags/4x3', `${clean}.svg`);
	try {
		const svg = fs.readFileSync(svgPath);
		return `data:image/svg+xml;base64,${svg.toString('base64')}`;
	} catch {
		return null;
	}
}

async function fetchImageBuffer(url: string): Promise<Buffer | null> {
	try {
		const { buffer } = await httpGetBuffer(url, { timeoutMs: FETCH_TIMEOUT_MS });
		return buffer;
	} catch {
		return null;
	}
}

async function buildBlurredBackgroundDataUri(
	slug: string,
	bannerUrl?: string
): Promise<string | null> {
	if (!bannerUrl) return null;
	const raw = bannerUrl.startsWith('/')
		? getTournamentBanner(slug)
		: await fetchImageBuffer(bannerUrl);
	if (!raw) return null;

	try {
		const processed = await sharp(raw)
			.resize(OG_WIDTH, OG_HEIGHT, { fit: 'cover', position: 'center' })
			.blur(6)
			.jpeg({ quality: 80 })
			.toBuffer();
		return `data:image/jpeg;base64,${processed.toString('base64')}`;
	} catch {
		return null;
	}
}

async function fetchAvatarPng(uid: number): Promise<Buffer | null> {
	const raw = await fetchImageBuffer(getPlayerAvatarUrl(uid, 256));
	if (!raw) return null;

	try {
		return await sharp(raw).resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover' }).png().toBuffer();
	} catch {
		return null;
	}
}

async function buildSideAvatarDataUri(players: TournamentPlayer[]): Promise<string | null> {
	const uids = players.map((p) => p.uid).filter((u): u is number => typeof u === 'number' && u > 0);
	if (uids.length === 0) return null;

	if (uids.length === 1) {
		const png = await fetchAvatarPng(uids[0]);
		return png ? `data:image/png;base64,${png.toString('base64')}` : null;
	}

	// Diagonal 50/50 split for 2v2+ teams (first two players with UIDs)
	const [bufA, bufB] = await Promise.all([fetchAvatarPng(uids[0]), fetchAvatarPng(uids[1])]);
	if (!bufA && !bufB) return null;
	if (bufA && !bufB) return `data:image/png;base64,${bufA.toString('base64')}`;
	if (!bufA && bufB) return `data:image/png;base64,${bufB.toString('base64')}`;

	try {
		const maskA = Buffer.from(
			`<svg width="${AVATAR_SIZE}" height="${AVATAR_SIZE}" xmlns="http://www.w3.org/2000/svg"><polygon points="0,0 ${AVATAR_SIZE},0 0,${AVATAR_SIZE}" fill="#fff"/></svg>`
		);
		const maskB = Buffer.from(
			`<svg width="${AVATAR_SIZE}" height="${AVATAR_SIZE}" xmlns="http://www.w3.org/2000/svg"><polygon points="${AVATAR_SIZE},0 ${AVATAR_SIZE},${AVATAR_SIZE} 0,${AVATAR_SIZE}" fill="#fff"/></svg>`
		);

		const [topLeft, bottomRight] = await Promise.all([
			sharp(bufA!)
				.composite([{ input: maskA, blend: 'dest-in' }])
				.png()
				.toBuffer(),
			sharp(bufB!)
				.composite([{ input: maskB, blend: 'dest-in' }])
				.png()
				.toBuffer()
		]);

		const combined = await sharp({
			create: {
				width: AVATAR_SIZE,
				height: AVATAR_SIZE,
				channels: 4,
				background: { r: 15, g: 17, b: 26, alpha: 1 }
			}
		})
			.composite([
				{ input: topLeft, top: 0, left: 0 },
				{ input: bottomRight, top: 0, left: 0 }
			])
			.png()
			.toBuffer();

		return `data:image/png;base64,${combined.toString('base64')}`;
	} catch {
		return bufA ? `data:image/png;base64,${bufA.toString('base64')}` : null;
	}
}

function resolveSidePlayers(
	players: TournamentPlayer[] | undefined,
	fallbackUid: number | undefined,
	teamName: string
): TournamentPlayer[] {
	if (players && players.length > 0) return players;
	return [{ username: teamName, ...(fallbackUid ? { uid: fallbackUid } : {}) }];
}

function detectMatchOutcome(match: TournamentMatch): {
	winnerSide: 'A' | 'B' | null;
	badgeLabel: 'WBD' | 'FF' | null;
	isUpcoming: boolean;
} {
	const note = (match.note ?? '').toLowerCase();
	const isForfeit = note.includes('forfeit') || note.includes('ff');
	const isWbd =
		note.includes('wbd') ||
		note.includes('win by default') ||
		note.includes('walkover') ||
		note.includes('default');

	const hasPlayed =
		match.scoresUnknown || match.scoreA > 0 || match.scoreB > 0 || (match.maps?.length ?? 0) > 0;
	const winnerSide: 'A' | 'B' | null = getMatchWinner(match) ?? null;

	let badgeLabel: 'WBD' | 'FF' | null = null;
	if (isForfeit && (match.scoreA === 0 || match.scoreB === 0)) badgeLabel = 'FF';
	else if (isWbd && (match.scoreA === 0 || match.scoreB === 0)) badgeLabel = 'WBD';

	return {
		winnerSide,
		badgeLabel,
		isUpcoming: !hasPlayed && !badgeLabel
	};
}

function truncateName(name: string, max = 18): string {
	return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

function el(type: string, props: Record<string, unknown>, ...children: unknown[]): SatoriNode {
	const flat = children.flat().filter((c) => c !== null && c !== undefined && c !== false);
	return {
		type,
		props: flat.length > 0 ? { ...props, children: flat.length === 1 ? flat[0] : flat } : props
	};
}

function buildSideColumn(options: {
	name: string;
	players: TournamentPlayer[];
	avatarUri: string | null;
	flagUri: string | null;
	isWinner: boolean;
	isDimmed: boolean;
	accentColor: string;
}): SatoriNode {
	const { name, players, avatarUri, flagUri, isWinner, isDimmed, accentColor } = options;
	const initials = name.trim().slice(0, 2).toUpperCase() || '?';
	const rosterNames =
		players.length > 1 ? truncateName(players.map((p) => p.username).join(' · '), 28) : null;

	const avatarBox = avatarUri
		? el('img', {
				src: avatarUri,
				width: AVATAR_SIZE,
				height: AVATAR_SIZE,
				style: {
					width: `${AVATAR_SIZE}px`,
					height: `${AVATAR_SIZE}px`,
					borderRadius: '22px',
					objectFit: 'cover',
					border: isWinner ? '4px solid #fbbf24' : '3px solid rgba(148, 163, 184, 0.3)',
					boxShadow: isWinner ? '0 0 28px rgba(251, 191, 36, 0.35)' : 'none'
				}
			})
		: el(
				'div',
				{
					style: {
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'center',
						width: `${AVATAR_SIZE}px`,
						height: `${AVATAR_SIZE}px`,
						borderRadius: '22px',
						backgroundColor: '#1e293b',
						border: isWinner ? '4px solid #fbbf24' : '3px solid rgba(148, 163, 184, 0.3)',
						color: '#e2e8f0',
						fontSize: '42px',
						fontWeight: 700
					}
				},
				initials
			);

	return el(
		'div',
		{
			style: {
				display: 'flex',
				flexDirection: 'column',
				alignItems: 'center',
				width: '360px',
				opacity: isDimmed ? 0.65 : 1
			}
		},
		avatarBox,
		el(
			'div',
			{
				style: {
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center',
					gap: '10px',
					marginTop: '18px'
				}
			},
			flagUri
				? el('img', {
						src: flagUri,
						width: 28,
						height: 21,
						style: {
							width: '28px',
							height: '21px',
							borderRadius: '4px',
							objectFit: 'cover'
						}
					})
				: null,
			el(
				'div',
				{
					style: {
						fontSize: '30px',
						fontWeight: 700,
						color: isWinner ? '#ffffff' : '#cbd5e1',
						letterSpacing: '-0.02em'
					}
				},
				truncateName(name, 17)
			)
		),
		rosterNames
			? el(
					'div',
					{
						style: {
							marginTop: '6px',
							fontSize: '17px',
							fontWeight: 600,
							color: '#94a3b8'
						}
					},
					rosterNames
				)
			: null,
		isWinner
			? el(
					'div',
					{
						style: {
							marginTop: '10px',
							padding: '4px 12px',
							borderRadius: '999px',
							backgroundColor: 'rgba(251, 191, 36, 0.16)',
							border: '1px solid rgba(251, 191, 36, 0.45)',
							color: '#fbbf24',
							fontSize: '13px',
							fontWeight: 700,
							letterSpacing: '0.08em'
						}
					},
					'WINNER'
				)
			: el(
					'div',
					{
						style: {
							marginTop: '10px',
							padding: '4px 12px',
							borderRadius: '999px',
							backgroundColor: `${accentColor}15`,
							border: '1px solid transparent',
							color: 'transparent',
							fontSize: '13px',
							fontWeight: 700
						}
					},
					'·'
				)
	);
}

function buildCenterScore(
	match: TournamentMatch,
	outcome: ReturnType<typeof detectMatchOutcome>
): SatoriNode {
	if (outcome.badgeLabel) {
		return el(
			'div',
			{
				style: {
					display: 'flex',
					flexDirection: 'column',
					alignItems: 'center',
					justifyContent: 'center',
					width: '280px'
				}
			},
			el(
				'div',
				{
					style: {
						fontSize: '15px',
						fontWeight: 700,
						color: '#94a3b8',
						letterSpacing: '0.14em',
						marginBottom: '10px'
					}
				},
				outcome.badgeLabel === 'FF' ? 'FORFEIT' : 'WALKOVER'
			),
			el(
				'div',
				{
					style: {
						padding: '12px 28px',
						borderRadius: '16px',
						backgroundColor: 'rgba(251, 191, 36, 0.14)',
						border: '2px solid rgba(251, 191, 36, 0.45)',
						color: '#fbbf24',
						fontSize: '46px',
						fontWeight: 700,
						letterSpacing: '0.08em'
					}
				},
				outcome.badgeLabel
			)
		);
	}

	if (outcome.isUpcoming) {
		return el(
			'div',
			{
				style: {
					display: 'flex',
					flexDirection: 'column',
					alignItems: 'center',
					justifyContent: 'center',
					width: '280px'
				}
			},
			el(
				'div',
				{
					style: {
						fontSize: '15px',
						fontWeight: 700,
						color: '#94a3b8',
						letterSpacing: '0.14em',
						marginBottom: '8px'
					}
				},
				'MATCHUP'
			),
			el(
				'div',
				{
					style: {
						fontSize: '64px',
						fontWeight: 700,
						color: '#e2e8f0',
						letterSpacing: '0.06em'
					}
				},
				'VS'
			)
		);
	}

	return el(
		'div',
		{
			style: {
				display: 'flex',
				flexDirection: 'column',
				alignItems: 'center',
				justifyContent: 'center',
				width: '280px'
			}
		},
		el(
			'div',
			{
				style: {
					fontSize: '15px',
					fontWeight: 700,
					color: '#94a3b8',
					letterSpacing: '0.14em',
					marginBottom: '6px'
				}
			},
			'FINAL SCORE'
		),
		el(
			'div',
			{
				style: {
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center',
					gap: '22px',
					fontSize: '86px',
					fontWeight: 700,
					lineHeight: 1
				}
			},
			el(
				'span',
				{ style: { color: outcome.winnerSide === 'A' ? '#fbbf24' : '#94a3b8' } },
				formatSideScore(match, 'A')
			),
			el('span', { style: { color: '#475569', fontSize: '56px' } }, '-'),
			el(
				'span',
				{ style: { color: outcome.winnerSide === 'B' ? '#fbbf24' : '#94a3b8' } },
				formatSideScore(match, 'B')
			)
		)
	);
}

function buildMatchCardTree(params: {
	tournament: Tournament;
	match: TournamentMatch;
	playersA: TournamentPlayer[];
	playersB: TournamentPlayer[];
	avatarA: string | null;
	avatarB: string | null;
	flagA: string | null;
	flagB: string | null;
	bgUri: string | null;
}): SatoriNode {
	const { tournament, match, playersA, playersB, avatarA, avatarB, flagA, flagB, bgUri } = params;
	const accentColor = tournament.accentColor || '#ec4899';
	const outcome = detectMatchOutcome(match);
	const mapCount = match.maps?.length ?? 0;
	const hasTiebreaker = (match.maps ?? []).some((m) => m.slot?.toUpperCase() === 'TB');
	const matchLabel = match.id
		? `${match.round.toUpperCase()} • ${match.id}`
		: match.round.toUpperCase();

	const footerParts: string[] = [];
	if (match.date) footerParts.push(match.date);
	else if (tournament.year) footerParts.push(String(tournament.year));
	if (mapCount > 0) footerParts.push(`${mapCount} maps played`);

	return el(
		'div',
		{
			style: {
				display: 'flex',
				position: 'relative',
				width: `${OG_WIDTH}px`,
				height: `${OG_HEIGHT}px`,
				backgroundColor: '#0f111a',
				color: '#f8fafc',
				fontFamily: 'Quicksand',
				overflow: 'hidden'
			}
		},
		// Blurred beatmap cover backdrop
		bgUri
			? el('img', {
					src: bgUri,
					width: OG_WIDTH,
					height: OG_HEIGHT,
					style: {
						position: 'absolute',
						top: 0,
						left: 0,
						width: `${OG_WIDTH}px`,
						height: `${OG_HEIGHT}px`,
						objectFit: 'cover'
					}
				})
			: null,
		// Dark contrast scrim
		el('div', {
			style: {
				position: 'absolute',
				top: 0,
				left: 0,
				width: `${OG_WIDTH}px`,
				height: `${OG_HEIGHT}px`,
				background:
					'linear-gradient(180deg, rgba(15, 17, 26, 0.80) 0%, rgba(15, 17, 26, 0.88) 55%, rgba(15, 17, 26, 0.95) 100%)'
			}
		}),
		// Subtle top accent bar
		el('div', {
			style: {
				position: 'absolute',
				top: 0,
				left: 0,
				width: `${OG_WIDTH}px`,
				height: '5px',
				backgroundColor: accentColor
			}
		}),
		// Content frame (explicitly sized inside 1200x630 to avoid Yoga padding overflow)
		el(
			'div',
			{
				style: {
					display: 'flex',
					flexDirection: 'column',
					justifyContent: 'space-between',
					position: 'absolute',
					top: '40px',
					left: '52px',
					width: `${OG_WIDTH - 104}px`,
					height: `${OG_HEIGHT - 80}px`
				}
			},
			// Header row
			el(
				'div',
				{
					style: {
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'space-between',
						width: '100%'
					}
				},
				el(
					'div',
					{
						style: {
							display: 'flex',
							alignItems: 'center',
							gap: '14px'
						}
					},
					el(
						'div',
						{
							style: {
								padding: '7px 16px',
								borderRadius: '10px',
								backgroundColor: accentColor,
								color: '#ffffff',
								fontSize: '20px',
								fontWeight: 700,
								letterSpacing: '0.03em'
							}
						},
						tournament.shortName
					),
					el(
						'div',
						{
							style: {
								fontSize: '20px',
								fontWeight: 700,
								color: '#e2e8f0',
								letterSpacing: '0.06em'
							}
						},
						matchLabel
					)
				),
				el(
					'div',
					{
						style: {
							display: 'flex',
							alignItems: 'center',
							gap: '10px'
						}
					},
					hasTiebreaker
						? el(
								'div',
								{
									style: {
										padding: '6px 14px',
										borderRadius: '999px',
										backgroundColor: 'rgba(251, 191, 36, 0.16)',
										border: '1px solid rgba(251, 191, 36, 0.45)',
										color: '#fbbf24',
										fontSize: '16px',
										fontWeight: 700
									}
								},
								'TIEBREAKER'
							)
						: null,
					el(
						'div',
						{
							style: {
								padding: '6px 16px',
								borderRadius: '999px',
								backgroundColor: 'rgba(255, 255, 255, 0.08)',
								border: '1px solid rgba(255, 255, 255, 0.16)',
								color: '#e2e8f0',
								fontSize: '17px',
								fontWeight: 700
							}
						},
						tournament.format
					)
				)
			),
			// Center matchup row
			el(
				'div',
				{
					style: {
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'space-between',
						width: '100%'
					}
				},
				buildSideColumn({
					name: match.teamA,
					players: playersA,
					avatarUri: avatarA,
					flagUri: flagA,
					isWinner: outcome.winnerSide === 'A',
					isDimmed: outcome.winnerSide === 'B',
					accentColor
				}),
				buildCenterScore(match, outcome),
				buildSideColumn({
					name: match.teamB,
					players: playersB,
					avatarUri: avatarB,
					flagUri: flagB,
					isWinner: outcome.winnerSide === 'B',
					isDimmed: outcome.winnerSide === 'A',
					accentColor
				})
			),
			// Footer bar
			el(
				'div',
				{
					style: {
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'space-between',
						width: '100%',
						paddingTop: '18px',
						borderTop: '1px solid rgba(255, 255, 255, 0.12)',
						fontSize: '18px',
						fontWeight: 600,
						color: '#94a3b8'
					}
				},
				el('div', {}, footerParts.join('  •  ') || tournament.name),
				el(
					'div',
					{
						style: {
							display: 'flex',
							alignItems: 'center',
							gap: '8px',
							color: '#cbd5e1',
							fontWeight: 700
						}
					},
					'osu!droid Hub  •  odp.mysterken.com'
				)
			)
		)
	);
}

function buildMatchCacheKey(
	tournament: Tournament,
	match: TournamentMatch
): {
	dir: string;
	safeMatchId: string;
	filePath: string;
} {
	const safeSlug = tournament.slug.replace(/[^a-zA-Z0-9_-]/g, '_');
	const safeMatchId = (match.id || `${match.teamA}-vs-${match.teamB}`).replace(
		/[^a-zA-Z0-9_-]/g,
		'_'
	);
	const fingerprint = getMatchOgFingerprint(tournament, match);

	const dir = path.join(getOgCacheRoot(), 'tournaments', safeSlug);
	return {
		dir,
		safeMatchId,
		filePath: path.join(dir, `${safeMatchId}-${fingerprint}.png`)
	};
}

async function pruneStaleMatchCache(
	dir: string,
	safeMatchId: string,
	currentFilePath: string
): Promise<void> {
	try {
		const currentBase = path.basename(currentFilePath);
		const prefix = `${safeMatchId}-`;
		const entries = await fs.promises.readdir(dir);
		await Promise.all(
			entries
				.filter((name) => name.startsWith(prefix) && name.endsWith('.png') && name !== currentBase)
				.map((name) => fs.promises.unlink(path.join(dir, name)).catch(() => undefined))
		);
	} catch {
		// Ignore pruning failures
	}
}

/**
 * Render (or return disk-cached) 1200x630 PNG Open Graph banner for a tournament match.
 */
export async function getOrRenderMatchOgImage(
	tournament: Tournament,
	match: TournamentMatch
): Promise<Buffer> {
	const { dir, safeMatchId, filePath } = buildMatchCacheKey(tournament, match);

	try {
		return await fs.promises.readFile(filePath);
	} catch {
		// Cache miss: render below
	}

	const existing = inFlightRenders.get(filePath);
	if (existing) return existing;

	const renderPromise = (async () => {
		const playersA = resolveSidePlayers(match.playersA, match.uidA, match.teamA);
		const playersB = resolveSidePlayers(match.playersB, match.uidB, match.teamB);

		const flagA = loadCountryFlagDataUri(match.countryA ?? playersA[0]?.countryCode);
		const flagB = loadCountryFlagDataUri(match.countryB ?? playersB[0]?.countryCode);

		const [bgUri, avatarA, avatarB] = await Promise.all([
			buildBlurredBackgroundDataUri(tournament.slug, tournament.bannerUrl),
			buildSideAvatarDataUri(playersA),
			buildSideAvatarDataUri(playersB)
		]);

		const tree = buildMatchCardTree({
			tournament,
			match,
			playersA,
			playersB,
			avatarA,
			avatarB,
			flagA,
			flagB,
			bgUri
		});

		const svg = await satori(tree as Parameters<typeof satori>[0], {
			width: OG_WIDTH,
			height: OG_HEIGHT,
			fonts: loadFonts()
		});

		const png = Buffer.from(new Resvg(svg).render().asPng());

		try {
			await fs.promises.mkdir(dir, { recursive: true });
			await fs.promises.writeFile(filePath, png);
			await pruneStaleMatchCache(dir, safeMatchId, filePath);
		} catch (err) {
			logger.warn({ err, filePath }, 'Failed to persist match OG image cache');
		}

		return png;
	})();

	inFlightRenders.set(filePath, renderPromise);
	try {
		return await renderPromise;
	} finally {
		inFlightRenders.delete(filePath);
	}
}
