import { createHash } from 'node:crypto';

export function contentHash(bytes: string | Uint8Array) {
	return createHash('sha256').update(bytes).digest('hex');
}

function withoutSourceLocations(key: string, value: unknown) {
	if (!value || typeof value !== 'object') return value;
	if (key === 'position' && 'start' in value && 'end' in value) return;
	if (key === 'tikz' && 'location' in value && 'source' in value) {
		const { location: _location, ...diagram } = value;
		return diagram;
	}
	return value;
}

export function renderedContentHash(content: unknown) {
	return contentHash(JSON.stringify(content, withoutSourceLocations));
}
