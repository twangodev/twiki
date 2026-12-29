import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';

const logoWarning = '[logo] ';

export function invalidLogoWarning(file: string, value: unknown) {
	const problem =
		typeof value === 'string' && value.trim()
			? `Unknown Lucide icon ${JSON.stringify(value)}.`
			: 'Expected a non-empty Lucide icon name.';
	return `${logoWarning}${file}: ${problem} Rendering without a logo. Use a name like "book-open".`;
}

export function createLogoWarningReporter(site: string) {
	const file = path.join(site, 'build/generated/warnings.txt');

	function fileVersion() {
		const info = lstatSync(file, { bigint: true, throwIfNoEntry: false });
		return info?.isFile() ? `${info.ino}:${info.ctimeNs}` : undefined;
	}

	let lastVersion = fileVersion();
	let reported = new Set<string>();

	function reportCurrent() {
		lastVersion = fileVersion();
		const lines = lastVersion ? readFileSync(file, 'utf8').split('\n') : [];
		const current = new Set(lines.filter((line) => line.startsWith(logoWarning)));
		for (const line of current) {
			if (!reported.has(line)) console.warn(`Warning ${line}`);
		}
		reported = current;
	}

	function reportChanges() {
		if (fileVersion() !== lastVersion) reportCurrent();
	}

	return { reportCurrent, reportChanges };
}
