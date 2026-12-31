import {
	isSnapshotRecord,
	snapshotJsonCache,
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

const readCourses = snapshotJsonCache<CoursePackages>(1);

export async function coursePackages(
	binding: AssetBinding,
	origin: string,
	descriptor: ContentDescriptor
): Promise<CoursePackages> {
	if (!descriptor.coursePackages) return {};
	const file = `/_content/full/${descriptor.snapshots.full}/courses.json`;
	return readCourses(binding, origin, file, (value) => {
		if (!isSnapshotRecord(value)) throw new Error('Invalid course packages');
		return value as CoursePackages;
	});
}
