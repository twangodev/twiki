import type { AssetBinding, ContentDescriptor } from './content-runtime';

export interface CoursePackage {
	title: string;
	pages: Record<string, boolean>;
	assets: Record<string, string>;
	routes: string[];
	search: boolean;
}

export type CoursePackages = Record<string, CoursePackage>;

export interface ScopedContent {
	courses: CoursePackages;
	full: string;
}

export function coursePackagePath(course: string) {
	return 'courses/' + encodeURIComponent(course);
}

export function courseSearchPath(course: string) {
	return '/pagefind/' + coursePackagePath(course);
}

const inventories = new WeakMap<
	AssetBinding,
	{ snapshot: string; result: Promise<CoursePackages> }
>();

export async function coursePackages(
	binding: AssetBinding,
	origin: string,
	descriptor: ContentDescriptor
): Promise<CoursePackages> {
	if (!descriptor.coursePackages) return {};
	const snapshot = descriptor.snapshots.full;
	const existing = inventories.get(binding);
	if (existing?.snapshot === snapshot) return existing.result;
	const result = (async () => {
		const response = await binding.fetch(
			new Request(new URL('/_content/full/' + snapshot + '/courses.json', origin))
		);
		if (!response.ok) throw new Error('Course packages unavailable');
		return (await response.json()) as CoursePackages;
	})();
	inventories.set(binding, { snapshot, result });
	try {
		return await result;
	} catch (error) {
		if (inventories.get(binding)?.result === result) inventories.delete(binding);
		throw error;
	}
}
