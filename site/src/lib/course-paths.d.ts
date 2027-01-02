export function encodedPath(path: string): string;
export function contentRoutePaths(route: string): string[];
export function isCourseSegment(course: unknown): boolean;
export function courseRouteMatcher(course: string): (route: unknown) => boolean;
export function isFileBrowserPath(pathname: string): boolean;
export function fileRoute(course: string, path?: string): string;
export function fileIndexUrl(course: string): string;
