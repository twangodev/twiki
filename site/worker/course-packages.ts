import { fileIndexUrl } from '../src/lib/files';
import { textExportUrl } from '../src/lib/text-exports';
import {
	assetUrlPath,
	isSnapshotRecord,
	readSnapshotJson,
	snapshotJsonCache,
	validAssetAliases,
	type AssetBinding,
	type ContentDescriptor
} from './content-runtime';

export interface CoursePackage {
	title: string;
	pages: Record<string, boolean>;
	assets: Record<string, string>;
	routes: string[];
	search: boolean;
}

export type CoursePackages = Record<string, CoursePackage>;
export type CourseCatalog = Record<string, Pick<CoursePackage, 'title'>>;

export interface ScopedContent {
	courses: CoursePackages;
	full: string;
}

export function isCourseSegment(course: string) {
	return !!course && course !== '.' && course !== '..' && !/[\\/%?#]/.test(course);
}

export function coursePackageFile(course: string) {
	if (!isCourseSegment(course)) throw new Error('Invalid course segment');
	return `courses/${course}/package.json`;
}

export function coursePackagePath(course: string) {
	return 'courses/' + encodeURIComponent(course);
}

export function courseSearchPath(course: string) {
	return '/pagefind/' + coursePackagePath(course);
}

const readCatalog = snapshotJsonCache<CourseCatalog>(2);
const retainedPackages = 32;
const readPackage = snapshotJsonCache<CoursePackage>(retainedPackages);

function parseCatalog(value: unknown): CourseCatalog {
	if (
		!isSnapshotRecord(value) ||
		!Object.entries(value).every(
			([course, entry]) =>
				isCourseSegment(course) && isSnapshotRecord(entry) && typeof entry.title === 'string'
		)
	)
		throw new Error('Invalid course catalog');
	return value as CourseCatalog;
}

function courseAssetAliases(course: string) {
	const root = '/' + encodeURIComponent(course);
	const index = fileIndexUrl(course);
	const fragments = courseSearchPath(course) + '/fragment/';
	const markdown = textExportUrl(course);
	const text = textExportUrl(course, 'txt');
	return (route: string, target: string) => {
		if (route === index) return target === index;
		return (
			route.startsWith(root + '/') ||
			route === markdown ||
			route === text ||
			route.startsWith('/_og/notes' + root + '/') ||
			route.startsWith('/_files/blobs/') ||
			route.startsWith('/_files/history/') ||
			route.startsWith(fragments)
		);
	};
}

function parsePackage(course: string, input: unknown): CoursePackage {
	const data = input as Partial<CoursePackage> | null;
	const root = '/' + encodeURIComponent(course);
	if (
		!data ||
		typeof data.title !== 'string' ||
		typeof data.search !== 'boolean' ||
		!isSnapshotRecord(data.pages) ||
		!Object.entries(data.pages).every(
			([slug, variant]) => slug.startsWith(course + '/') && typeof variant === 'boolean'
		) ||
		!Array.isArray(data.routes) ||
		!data.routes.every(
			(route) => typeof route === 'string' && (route === root || route.startsWith(root + '/'))
		) ||
		!validAssetAliases(data.assets, courseAssetAliases(course))
	)
		throw new Error('Invalid course package');
	return data as CoursePackage;
}

export async function courseCatalog(
	binding: AssetBinding,
	origin: string,
	descriptor: ContentDescriptor
): Promise<CourseCatalog> {
	if (!descriptor.coursePackages) return {};
	return readCatalog(
		binding,
		origin,
		`/_content/full/${descriptor.snapshots.full}/courses.json`,
		parseCatalog
	);
}

export async function coursePackages(
	binding: AssetBinding,
	origin: string,
	descriptor: ContentDescriptor,
	grants: readonly string[]
): Promise<CoursePackages> {
	const catalog = await courseCatalog(binding, origin, descriptor);
	const selected = [...new Set(grants)].filter((course) => Object.hasOwn(catalog, course)).sort();
	async function load(course: string, position: number) {
		if (descriptor.coursePackages === true) return parsePackage(course, catalog[course]);
		const path = `/_content/full/${descriptor.snapshots.full}${assetUrlPath(coursePackageFile(course))}`;
		const read = position < retainedPackages ? readPackage : readSnapshotJson<CoursePackage>;
		return read(binding, origin, path, (value) => {
			if (!isSnapshotRecord(value) || value.course !== course)
				throw new Error('Mismatched course package');
			return parsePackage(course, value);
		});
	}
	return Object.fromEntries(
		await Promise.all(selected.map(async (course, i) => [course, await load(course, i)]))
	);
}
