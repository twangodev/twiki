import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { writeChanged, pruneOutputs, pruneOutputFiles } from './output';
import type { CourseFile } from '../../src/lib/files';
import {
	resolveProject,
	declaredContentCourses,
	discoverSourceFiles,
	sourceRepository
} from './project-config';
import { slugifyFilePath, type FilePath } from './slug';
import { buildFileIcons } from './file-icons';
import { buildHistories, type HistoryJob } from './history-pool';
import { courseFilesDirectory } from './edition-paths.js';
import { stageFingerprint } from '../fingerprint';
import { courseFingerprint, readCourseCache, saveCourseCache } from './course-cache';
import { publicationFilter, courseLicenseResolver } from './publishing';
import { buildRmdPreviews } from './rmd-previews';
import { setDevRmdPreviews } from './rmd-preview-cache';
import { browsablePath } from './file-policy';
import { courseFileState, courseNoteKey } from './course-file-state';
export { browsablePath, fileHistoryPolicyKey } from './file-policy';
const inlineImages = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif']);
export const assetLimit = 25 * 1024 * 1024;

export function previewText(bytes: Uint8Array): { text: string } | undefined {
	if (Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).includes(0)) return;
	try {
		const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
		if (/[\x00-\x08\x0e-\x1f]/.test(text)) return;
		return { text };
	} catch {
		return;
	}
}

/** Deferred validation requires unchanged file names and a final full-output check. */
export async function buildCourseFiles(
	siteDir: string,
	noteSlugs: Set<string>,
	changedInputs?: Set<string>,
	development = false,
	deferOutputValidation = false
) {
	const project = resolveProject(siteDir);
	const repo = project.root;
	const publicEdition = process.env.VITE_PUBLIC_EDITION === 'true';
	const omitLockedFiles = publicEdition && !project.showLockedOutlines;
	const isPublished = publicationFilter(repo, project);
	const licenseFor = courseLicenseResolver(repo, project);
	const contentRoot = project.contentDir;
	const output = courseFilesDirectory(siteDir);
	const wanted = new Set<string>();
	for (const dir of ['index', 'blobs']) mkdirSync(path.join(output, dir), { recursive: true });
	const paths = discoverSourceFiles(project);
	const declared = new Set(declaredContentCourses(project).map((course) => course.name));
	const folders = paths.filter((file) => file.includes('/')).map((file) => file.split('/')[0]);
	const courses = new Map(
		[...new Set([...declared, ...folders])].map((course) => [course, [] as CourseFile[]])
	);
	const state = courseFileState(siteDir, project, publicEdition, development);
	const previous = state.get();
	const active = new Set(courses.keys());
	const outputByCourse = new Map<string, Set<string>>();
	const noteKeys = new Map(
		[...courses.keys()].map((course) => [course, courseNoteKey(course, noteSlugs)])
	);
	const fingerprints = new Map<string, string>();
	const cacheFile = (course: string) =>
		path.join(
			siteDir,
			'build/generated/cache/course-files',
			publicEdition ? 'public' : 'full',
			`${course}.json`
		);
	const cacheRoot = path.join(siteDir, 'build/generated/cache');
	const cacheContext = (course: string) => ({
		repo,
		contentRoot,
		course,
		output,
		cache: cacheRoot
	});
	if (!development) {
		const version = [
			await stageFingerprint('files'),
			publicEdition ? 'public' : 'full',
			project.publication,
			project.discovery,
			omitLockedFiles
		].join('\0');
		for (const course of courses.keys()) {
			if (!/^[\w-]+$/.test(course)) continue;
			const tracked = paths.filter((file) => file.startsWith(`${course}/`));
			// Let the R renderer validate its installed runtime and worksheet dependencies.
			if (tracked.some((file) => /\.rmd$/i.test(file))) continue;
			const fingerprint = courseFingerprint(
				repo,
				course,
				tracked,
				version,
				noteKeys.get(course)!,
				contentRoot
			);
			fingerprints.set(course, fingerprint);
			const cached = readCourseCache(cacheFile(course), fingerprint, cacheContext(course));
			if (!cached) continue;
			courses.set(course, cached.files);
			outputByCourse.set(course, cached.outputs);
			for (const file of cached.outputs) wanted.add(file);
			active.delete(course);
		}
	}
	if (
		development &&
		previous &&
		changedInputs?.size &&
		[...changedInputs].every((file) => file.startsWith(contentRoot + path.sep))
	) {
		for (const course of courses.keys()) {
			const cached = previous.get(course);
			if (
				!cached ||
				cached.notes !== noteKeys.get(course) ||
				[...changedInputs].some(
					(file) =>
						file === path.join(contentRoot, course) ||
						file.startsWith(path.join(contentRoot, course) + path.sep)
				)
			)
				continue;
			// The narrowed pipeline verifies all outputs independently and retries a full pass on mismatch.
			if (!deferOutputValidation && ![...cached.outputs].every(existsSync)) continue;
			courses.set(course, cached.files);
			outputByCourse.set(course, cached.outputs);
			for (const file of cached.outputs) wanted.add(file);
			active.delete(course);
		}
	}
	for (const course of active) outputByCourse.set(course, new Set());
	const retain = (course: string, file: string) => {
		wanted.add(file);
		outputByCourse.get(course)!.add(file);
	};
	let count = 0;
	const historyJobs = new Map<string, HistoryJob>(
		(publicEdition || development ? [] : [...active].filter((course) => declared.has(course))).map(
			(course) => [
				course,
				{
					repo: path.join(contentRoot, course),
					output,
					cache: path.join(siteDir, 'build/generated/cache/file-history', course),
					files: []
				}
			]
		)
	);
	const revisions = new Map(
		(development && !publicEdition ? [...active].filter((course) => declared.has(course)) : []).map(
			(course) => {
				const directory = path.join(contentRoot, course);
				const captured = sourceRepository(project, directory);
				const revision =
					captured && captured.head !== 'unborn'
						? captured.head
						: execFileSync('git', ['-C', directory, 'rev-parse', 'HEAD'], {
								encoding: 'utf8'
							}).trim();
				return [course, revision] as const;
			}
		)
	);
	for (const tracked of paths) {
		const relative = tracked;
		const [course, ...segments] = relative.split('/');
		const files = courses.get(course);
		if (!files || !active.has(course) || !browsablePath(segments.join('/'))) continue;
		const source = path.join(contentRoot, tracked);
		if (!existsSync(source) || !lstatSync(source).isFile()) continue;
		if (realpathSync(source) !== path.join(contentRoot, relative)) continue;
		const size = lstatSync(source).size;
		const file: CourseFile = {
			path: segments.join('/'),
			size,
			kind: 'binary',
			license: licenseFor(relative)
		};
		const extension = path.extname(source).slice(1).toLowerCase();
		const slug = slugifyFilePath(relative as FilePath);
		if (extension === 'md' && noteSlugs.has(slug))
			file.note = '/' + (slug.endsWith('/index') ? slug.slice(0, -6) : slug);
		file.locked =
			publicEdition && (!isPublished(relative) || (extension === 'md' && !noteSlugs.has(slug)));
		if (file.locked && omitLockedFiles) continue;
		files.push(file);
		count++;
		if (file.locked) {
			delete file.license;
			continue;
		}
		if (size > assetLimit) continue;
		const bytes = readFileSync(source);
		const hash = createHash('sha256').update(bytes).digest('hex');
		const suffix = extension === 'pdf' ? 'pdf' : inlineImages.has(extension) ? extension : 'bin';
		const blob = `${hash}.${suffix}`;
		file.download = `/_files/blobs/${blob}`;
		retain(course, path.join(output, 'blobs', blob));
		// A full reconciliation must repair bytes, not just missing blob names.
		if (!deferOutputValidation || !existsSync(path.join(output, 'blobs', blob)))
			writeChanged(path.join(output, 'blobs', blob), bytes);
		if (suffix === 'pdf') file.kind = 'pdf';
		else if (inlineImages.has(suffix)) file.kind = 'image';
		else if (previewText(bytes)) file.kind = 'text';
		file.history =
			development && !publicEdition && declared.has(course)
				? `/__content/history?course=${encodeURIComponent(course)}&file=${encodeURIComponent(file.path)}&v=${revisions.get(course)}-${hash}`
				: undefined;
		historyJobs.get(course)?.files.push({ file, source: path.join(output, 'blobs', blob) });
	}
	await buildHistories(
		[...historyJobs.values()].filter((job) => job.files.length),
		(job, file) => retain(path.basename(job.repo), file)
	);
	const entries: { course: string; file: string }[] = [];
	for (const [course, files] of courses) {
		if (publicEdition && !files.length) continue;
		if (active.has(course)) {
			if (development) setDevRmdPreviews(course, files);
			else await buildRmdPreviews(siteDir, course, files, output, (file) => retain(course, file));
		}
		retain(course, path.join(output, 'index', `${course}.json`));
		writeChanged(path.join(output, 'index', `${course}.json`), JSON.stringify(files));
		if (publicEdition) {
			const paths = new Set(['']);
			for (const file of files) {
				const segments = file.path.split('/');
				for (let i = 1; i <= segments.length; i++) paths.add(segments.slice(0, i).join('/'));
			}
			entries.push(...[...paths].map((file) => ({ course, file })));
		}
	}
	if (deferOutputValidation && previous) {
		// The global wanted set preserves blobs shared with unchanged courses.
		for (const course of active) pruneOutputFiles(previous.get(course)?.outputs ?? [], wanted);
	} else pruneOutputs(output, wanted, (file) => file === path.join(output, 'icons'));
	if (!publicEdition && !development) {
		const history = [...outputByCourse].flatMap(([course, outputs]) =>
			[...outputs]
				.filter((file) => path.dirname(file) === path.join(output, 'history'))
				.map((file) => `file-history/${course}/${path.basename(file)}`)
		);
		// Keep transport selection portable when a fresh runner restores only the cache.
		writeChanged(
			path.join(siteDir, 'build/generated/cache/history-current.json'),
			JSON.stringify([...new Set(history)].sort())
		);
	}
	mkdirSync(path.join(siteDir, 'src/lib/generated'), { recursive: true });
	writeChanged(path.join(siteDir, 'src/lib/generated/file-entries.json'), JSON.stringify(entries));
	// Existing-file edits cannot change file names; output validation still checks every icon.
	if (!deferOutputValidation || !previous) {
		for (const file of buildFileIcons(
			siteDir,
			[...courses.values()].flatMap((files) => files.map((file) => file.path))
		))
			wanted.add(file);
	}
	for (const course of active) {
		const fingerprint = fingerprints.get(course);
		if (fingerprint)
			saveCourseCache(
				cacheFile(course),
				fingerprint,
				courses.get(course)!,
				outputByCourse.get(course)!,
				cacheContext(course)
			);
	}
	if (!development)
		writeChanged(
			path.join(cacheRoot, `course-files-current-${publicEdition ? 'public' : 'full'}.json`),
			JSON.stringify(
				[...fingerprints.keys()]
					.map((course) => `course-files/${publicEdition ? 'public' : 'full'}/${course}.json`)
					.sort()
			)
		);
	state.set(
		new Map(
			[...courses].map(([course, files]) => [
				course,
				{ files, outputs: outputByCourse.get(course)!, notes: noteKeys.get(course)! }
			])
		)
	);
	console.log(
		`files: ${count} tracked files across ${active.size} changed courses (${courses.size - active.size} reused)`
	);
	return {
		outputs: wanted,
		courses: new Map([...courses].filter(([, files]) => !publicEdition || files.length)),
		entries
	};
}
