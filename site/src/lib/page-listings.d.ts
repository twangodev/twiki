import type { ContentManifest, ManifestPage } from './types';

export function compareLabels(a: string, b: string): number;
export function sortedTags(tags: ContentManifest['tags']): string[];
export function sortedTagPages(slugs: string[], pages: ContentManifest['pages']): ManifestPage[];

export function formatPageDate(iso?: string): string;
