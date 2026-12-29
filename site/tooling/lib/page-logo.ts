import { lucideDynamicIconImports, type LucideIconName } from '@lucide/icons/dynamic';
import type { PageLabel } from '../../src/lib/types';
import type { ContentSummary } from './content-cache';
import { invalidLogoWarning } from './logo-warnings';

type LogoSource = Pick<ContentSummary, 'rel' | 'frontmatter'> & Pick<PageLabel, 'logo'>;

function isLucideIconName(name: string): name is LucideIconName {
	return Object.hasOwn(lucideDynamicIconImports, name);
}

export async function resolvePageLogos(pages: LogoSource[], warn: (message: string) => void) {
	for (const page of pages) {
		const { logo } = page.frontmatter;
		if (logo === undefined) continue;
		const name = typeof logo === 'string' ? logo.trim() : '';
		if (!isLucideIconName(name)) {
			warn(invalidLogoWarning(page.rel, logo));
			continue;
		}
		const icon = await lucideDynamicIconImports[name]();
		page.logo = icon.default as PageLabel['logo'];
	}
}
