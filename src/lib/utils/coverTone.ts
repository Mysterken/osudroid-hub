/** How dark the layer over a profile cover is, so the card's text stays readable. */
export const NORMAL_DARKNESS = 0.5;
export const LIGHT_COVER_DARKNESS = 0.72;

/** A block brighter than this (0-255) would put small grey text under 4.5:1 at the normal layer. */
const LIGHT_LUMA = 160;

// Few enough blocks that each one averages an area about as wide as the background blur
const SAMPLE_WIDTH = 16;
const SAMPLE_HEIGHT = 6;

/** Darkness for RGBA pixels of a scaled-down cover: decided by its brightest block. */
export function darknessForPixels(pixels: ArrayLike<number>): number {
	for (let i = 0; i + 3 < pixels.length; i += 4) {
		// Transparent areas show the dark card behind
		const alpha = pixels[i + 3] / 255;
		const luma = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
		if (luma * alpha > LIGHT_LUMA) return LIGHT_COVER_DARKNESS;
	}
	return NORMAL_DARKNESS;
}

/**
 * Darkness for a loaded cover. Reading the pixels needs an image requested with CORS; when that
 * fails, the darker layer is readable over anything.
 */
export function measureCoverDarkness(image: HTMLImageElement): number {
	try {
		const canvas = document.createElement('canvas');
		canvas.width = SAMPLE_WIDTH;
		canvas.height = SAMPLE_HEIGHT;
		const context = canvas.getContext('2d', { willReadFrequently: true });
		if (!context) return LIGHT_COVER_DARKNESS;
		context.imageSmoothingQuality = 'high';
		context.drawImage(image, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
		return darknessForPixels(context.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT).data);
	} catch {
		return LIGHT_COVER_DARKNESS;
	}
}
