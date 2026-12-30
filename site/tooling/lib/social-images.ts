import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { stageFingerprint } from '../fingerprint';
import { renderConcurrency, runConcurrently } from './concurrency';
import { runJsonWorker } from './json-worker';
import { staticDirectory } from './edition-paths.js';
import type { ContentManifest, ManifestPage } from '../../src/lib/types';
import { site } from '../../src/lib/config';
import { socialImagePath, socialImageSize } from '../../src/lib/social-image';
import { copyChanged, pruneOutputs, writeChanged } from './output';
import type { SocialImage, SocialImageJob } from './social-image-worker';

const host = new URL(site.url).host;
const rendererKey = await stageFingerprint('social');

interface SocialCard {
	title: string;
	subtitle?: string;
	label: string;
}

function shorten(text: string, length: number) {
	const normalized = text.replace(/\s+/g, ' ').trim();
	return normalized.length <= length ? normalized : normalized.slice(0, length - 1).trimEnd() + '…';
}

function imageFor(card: SocialCard): SocialImage {
	return {
		title: shorten(card.title, 200),
		subtitle: shorten(card.subtitle ?? '', 90),
		label: shorten(card.label, 70),
		siteName: site.name,
		host,
		size: socialImageSize
	};
}

export async function renderSocialImage(card: SocialCard) {
	const { renderImage } = await import('./social-image-worker');
	return renderImage(imageFor(card));
}

function courseLabel(slug: string) {
	const course = slug.split('/')[0];
	const match = /^(sp|su|fa|wi)(\d{2})-(.+)$/.exec(course);
	if (!match) return course === 'des-inv' ? 'Design Innovation Lab' : 'Course notes';
	const term = { sp: 'Spring', su: 'Summer', fa: 'Fall', wi: 'Winter' }[match[1]];
	const code = match[3].replace(/([a-z])(\d)/, '$1 $2').toUpperCase();
	return `${code} · ${term} 20${match[2]}`;
}

export function socialCard(
	page: Pick<ManifestPage, 'slug' | 'title' | 'heading' | 'relativePath'>
) {
	return {
		slug: page.slug,
		title: page.heading?.trim() || page.title,
		subtitle: path.posix.basename(page.relativePath),
		label: courseLabel(page.slug)
	};
}

export const defaultSocialCard = {
	slug: undefined,
	title: site.title,
	label: 'Notes'
};

function imageJob(siteDir: string, card: SocialCard): SocialImageJob {
	const image = imageFor(card);
	const key = createHash('sha256').update(rendererKey).update(JSON.stringify(image)).digest('hex');
	return { image, cached: path.join(siteDir, 'build/generated/cache/social-titles', key + '.png') };
}

const pngHeader = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const pngEnd = Buffer.from('0000000049454e44ae426082', 'hex');

function readCachedCard(file: string) {
	if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) return;
	const bytes = readFileSync(file);
	if (
		bytes.length >= 45 &&
		bytes.subarray(0, pngHeader.length).equals(pngHeader) &&
		bytes.readUInt32BE(16) === socialImageSize.width &&
		bytes.readUInt32BE(20) === socialImageSize.height &&
		bytes.subarray(-pngEnd.length).equals(pngEnd)
	)
		return bytes;
}

async function renderBatch(jobs: SocialImageJob[], signal: AbortSignal) {
	const flags = process.versions.bun
		? ['--no-install', '--no-env-file']
		: ['--experimental-strip-types'];
	await runJsonWorker(
		{
			binary: process.execPath,
			args: [...flags, path.join(import.meta.dirname, 'social-image-worker.ts')],
			env: { PATH: process.env.PATH },
			signal
		},
		jobs
	);
}

async function renderMissing(jobs: SocialImageJob[]) {
	if (!jobs.length) return;
	const count = Math.min(renderConcurrency, jobs.length);
	if (count === 1) {
		const { renderImages } = await import('./social-image-worker');
		return renderImages(jobs);
	}
	const batches = Array.from({ length: count }, (): SocialImageJob[] => []);
	jobs.forEach((job, index) => batches[index % count].push(job));
	await runConcurrently(batches, renderBatch);
}

export async function cachedSocialImage(siteDir: string, card: SocialCard & { slug?: string }) {
	const job = imageJob(siteDir, card);
	const rendered = !readCachedCard(job.cached);
	if (rendered) await renderMissing([job]);
	return { cached: job.cached, rendered };
}

export async function buildSocialImages(siteDir: string, manifest: Pick<ContentManifest, 'pages'>) {
	const output = staticDirectory(siteDir);
	const wanted = new Set<string>();
	const destinations = new Map<string, { job: SocialImageJob; files: string[] }>();
	const cards = [defaultSocialCard, ...Object.values(manifest.pages).map(socialCard)];
	for (const card of cards) {
		const job = imageJob(siteDir, card);
		const destination = path.join(output, decodeURIComponent(socialImagePath(card.slug)));
		wanted.add(destination);
		const group = destinations.get(job.cached);
		if (group) group.files.push(destination);
		else destinations.set(job.cached, { job, files: [destination] });
	}

	const missing = [...destinations.values()].filter(
		({ job, files }) => copyChanged(job.cached, files, false, readCachedCard) === undefined
	);
	await renderMissing(missing.map(({ job }) => job));
	for (const { job, files } of missing) copyChanged(job.cached, files);
	pruneOutputs(path.join(output, '_og'), wanted);
	const edition = process.env.VITE_PUBLIC_EDITION === 'true' ? 'public' : 'full';
	const current = [...destinations.keys()].map((file) => 'social-titles/' + path.basename(file));
	writeChanged(
		path.join(siteDir, `build/generated/cache/social-titles-current-${edition}.json`),
		JSON.stringify(current.sort())
	);
	console.log(
		`social images: ${cards.length} title-only cards (${missing.length} rendered, ${cards.length - missing.length} cached)`
	);
}
