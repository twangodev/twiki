import { createHash } from 'node:crypto';

export const inlineImageExtensions = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif']);
export const imageExtensions = new Set(
	[...inlineImageExtensions, 'svg', 'bmp'].map((ext) => `.${ext}`)
);
export const assetExtensions = new Set([...imageExtensions, '.pdf', '.html']);

export function courseFileBlobSuffix(extension: string) {
	return extension === 'pdf' || inlineImageExtensions.has(extension) ? extension : 'bin';
}

const blobPattern = `blobs/(?<sha256>[a-f0-9]{64})[.](?:bin|pdf|${[...inlineImageExtensions].join('|')})`;
const courseFileBlobName = new RegExp(`^${blobPattern}$`);
export const courseFileBlobDownload = new RegExp(`^/_files/${blobPattern}$`);

export function courseFileBlobHash(path: string) {
	return courseFileBlobName.exec(path)?.groups?.sha256;
}

const excludedDirectories = new Set([
	'node_modules',
	'vendor',
	'build',
	'dist',
	'target',
	'__pycache__'
]);
const excludedNames =
	/^(?:credentials?|secrets?|id_rsa|id_ed25519)(?:[._-]|$)|\.(?:pem|key|p12|pfx|keystore)$/i;

/** Shared path policy without loading course history or R preview rendering. */
export function browsablePath(file: string) {
	return (
		!file.includes('\\') &&
		!file.split('/').includes('publish.yaml') &&
		!/[\x00-\x1f\x7f]/.test(file) &&
		file
			.split('/')
			.every(
				(segment) =>
					segment.length > 0 &&
					!segment.startsWith('.') &&
					!excludedDirectories.has(segment.toLowerCase()) &&
					!excludedNames.test(segment)
			)
	);
}

export function fileHistoryPolicyKey() {
	return createHash('sha256')
		.update(browsablePath.toString())
		.update(JSON.stringify([...excludedDirectories].sort()))
		.update(excludedNames.source)
		.digest('hex');
}
