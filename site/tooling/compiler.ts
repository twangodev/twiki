import { contentAssetPaths, resolveContentTarget, rewriteContentUrls } from './lib/content-urls';
import { courseFolders, courseListing, displayTitle, noteDetails } from './lib/course-notes';
import { applyReadingOrder, guideLinkTargets } from './lib/reading-order';
import { noteProperties } from './lib/note-properties';
import { resolvePageLogos } from './lib/page-logo';
import { fileRoute } from '../src/lib/files';
import { graphNodeForPage } from '../src/lib/server/graph-node';
import type { ContentManifest, CourseListing, ManifestPage, TreeNode } from '../src/lib/types';
import { browsablePath, assetExtensions, imageExtensions } from './lib/file-policy';
import { preserveCurrency } from './lib/currency';
/** Render tracked notes, resolve links and transclusions, and emit pages, assets, and graph data. */
import fs, { type BigIntStats } from 'node:fs';
import { writeChanged, copyChanged, pruneOutputs } from './lib/output';
import path from 'node:path';
import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import matter from 'gray-matter';
import * as yaml from 'js-yaml';
import { unified, type Plugin } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkSmartypants from 'remark-smartypants';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeSlug from 'rehype-slug';
import { rehypeMath } from '../src/lib/rehype-math';
import { SKIP as SKIP_VISIT, visit } from 'unist-util-visit';
import { visitElements } from './lib/visit-elements';
import { toString as mdastToString } from 'mdast-util-to-string';
import { toString as hastToString } from 'hast-util-to-string';
import { toHtml } from 'hast-util-to-html';
import Slugger from 'github-slugger';
import {
	bundledLanguagesInfo,
	createHighlighter,
	type BundledLanguage,
	type Highlighter
} from 'shiki';
import type { Code, Root as MdRoot } from 'mdast';
import type { Element, ElementContent, Root as HtmlRoot, RootContent } from 'hast';

import {
	type FilePath,
	type FullSlug,
	type SimpleSlug,
	type RelativeURL,
	type TransformOptions,
	getFileExtension,
	joinSegments,
	getAllSegmentPrefixes,
	normalizeHastElement,
	simplifySlug,
	slugifyFilePath,
	slugTag,
	splitAnchor,
	stripSlashes,
	transformLink,
	createTransformOptions
} from './lib/slug';
import {
	type OfmFileData,
	ofmBlockReferences,
	ofmCallouts,
	ofmCheckboxes,
	ofmMermaid,
	ofmReplacements,
	ofmTextTransform,
	ofmVideoEmbed,
	ofmYouTubeEmbed,
	rebindBlockReferences
} from './lib/ofm';
import { applyAutoTags } from './lib/autotag';
import { buildGitDateMap, resolveDates } from './lib/lastmod';
import { contentAuthor } from '../src/lib/metadata';
import { courseLicenseResolver, coursePolicies, publicationResolver } from './lib/publishing';
import { pageLinks, unchangedLinks } from './lib/link-lookups';
import { protectPublicLinks } from './lib/public-links';
import { stageFingerprint } from './fingerprint';
import { compiledAssetsDirectory } from './lib/edition-paths.js';
import {
	resolveProject,
	discoverSourceEntries,
	declaredContentCourses,
	projectIdentity
} from './lib/project-config';
import { contentSourceReader } from './lib/content-source';
import { renderTikz } from './lib/tikz';
import { renderClipboardMarkdown } from './lib/clipboard-markdown';
import {
	cachedTikz,
	contentHash,
	readContentBodies,
	readContentIndex,
	readContentParse,
	emitContentDocument,
	transclusionClosure,
	writeContentIndex,
	writeContentObject,
	writeContentParse,
	type ContentBody,
	type ContentCacheIndex,
	type ContentCachePage,
	type ContentSummary
} from './lib/content-cache';

// A dev worker owns this for its lifetime; production builds dispose their own instance.
let developmentHighlighter: Promise<Highlighter> | undefined;

interface SourceFile {
	rel: string; // path relative to content/
	abs: string;
	stat: Readonly<BigIntStats>;
	slug: FullSlug;
	kind: 'page' | 'asset' | 'other';
	/** in Quartz's RESOLUTION slug set (build.ts globs "**\/*.*": basename must
	 * contain a dot). The Assets emitter globs "**" (everything non-md), so
	 * extensionless files (Makefile, LICENSE, gradlew…) are SERVED by Quartz but
	 * never participate in link resolution. We mirror both sets exactly. */
	inResolution: boolean;
}

interface ContentDiscovery {
	readonly locale: string;
	readonly sourceNames: readonly string[];
	readonly files: readonly SourceFile[];
	readonly submoduleNames: string[];
}

export interface ContentCompilation {
	readonly key: string;
	readonly manifest: ContentManifest;
	readonly index: ContentCacheIndex;
	readonly discovery: ContentDiscovery;
}

export async function compileContent(
	options: {
		siteDir?: string;
		repoRoot?: string;
		publicEdition?: boolean;
		incremental?: boolean;
		changedInputs?: ReadonlySet<string>;
		/** Caller must verify the full expected output tree after deferred emission. */
		deferOutputValidation?: boolean;
		/** Engine-owned metadata from an enclosing validated development build. */
		previous?: ContentCompilation;
		development?: boolean;
		tikzRenderer?: string;
	} = {}
) {
	const SITE_DIR = options.siteDir ?? path.resolve(import.meta.dirname, '..');
	const project = resolveProject(SITE_DIR, options.repoRoot);
	const REPO_ROOT = project.root;
	const [parser, tikzRenderer] = await Promise.all([
		stageFingerprint('parser'),
		options.tikzRenderer ?? stageFingerprint('tikz')
	]);
	const PIPELINE_VERSION = crypto
		.createHash('sha256')
		.update(parser)
		.update(tikzRenderer)
		.update(project.discovery)
		.digest('hex');
	const scopedBodies = process.env.TWIKI_SCOPE_OUTPUT;
	const publicEdition = options.publicEdition ?? process.env.VITE_PUBLIC_EDITION === 'true';
	const edition = publicEdition ? 'public' : 'full';
	const CONTENT_DIR = project.contentDir;
	const OUT_DIR = path.join(SITE_DIR, 'build/generated');
	const CACHE_DIR = path.join(OUT_DIR, 'cache');
	const compilationKey = JSON.stringify([
		path.resolve(CACHE_DIR),
		projectIdentity(project),
		edition,
		PIPELINE_VERSION
	]);
	const previous =
		options.development && options.incremental !== false && options.previous?.key === compilationKey
			? options.previous
			: undefined;
	const ASSETS_DIR =
		options.publicEdition === undefined
			? compiledAssetsDirectory(SITE_DIR)
			: path.join(OUT_DIR, publicEdition ? 'public-assets' : 'assets');

	const SIZE_WARN = 20 * 1024 * 1024;
	const SIZE_FAIL = 25 * 1024 * 1024;

	const warnings: string[] = [];
	const warn = (msg: string) => {
		warnings.push(msg);
	};

	// ---------------------------------------------------------------------------
	// stage 0 — discover
	// ---------------------------------------------------------------------------

	/**
	 * Quartz's resolution discovery was globby("**\/*.*", { gitignore: true }) —
	 * i.e. visible files whose basename contains a dot and with no dot-leading
	 * path segment. We use git ls-files (authoritative, kills untracked junk) and
	 * apply the same visibility rule so the resolution slug set matches Quartz's
	 * allSlugs. The served set is wider: Quartz's Assets emitter globs "**", which
	 * additionally picks up extensionless basenames (see SourceFile.inResolution).
	 */
	function dotLed(rel: string): boolean {
		return rel.split('/').some((s) => s.startsWith('.'));
	}
	function globVisible(rel: string): boolean {
		if (dotLed(rel)) return false;
		const base = rel.split('/').pop()!;
		return base.slice(1).includes('.');
	}

	function discover(): ContentDiscovery {
		const courses = declaredContentCourses(project);
		const entries = discoverSourceEntries(project);
		const sourceNames = entries.map((entry) => entry.relative);
		const locale = Intl.Collator().resolvedOptions().locale;
		if (
			previous &&
			previous.discovery.locale === locale &&
			previous.discovery.sourceNames.length === sourceNames.length &&
			previous.discovery.sourceNames.every((name, index) => name === sourceNames[index])
		) {
			// Paths and collation agree; file identities still come from the current snapshot.
			const stats = new Map(entries.map((entry) => [entry.relative, entry.stat]));
			return {
				locale,
				sourceNames,
				files: previous.discovery.files.map((file) => ({ ...file, stat: stats.get(file.rel)! })),
				submoduleNames: courses.map((course) => course.name)
			};
		}

		const files: SourceFile[] = [];
		for (const { relative: rel, stat } of entries) {
			if (rel.split('/').includes('publish.yaml')) continue;
			// Discovery already selects regular, contained files for this build snapshot.
			// The pipeline reconciles source changes with fresh post-build discovery.
			// dot-led paths are invisible to every Quartz glob (globby dot:false)
			if (dotLed(rel)) continue;
			const ext = (getFileExtension(rel) ?? '').toLowerCase();
			const kind: SourceFile['kind'] =
				ext === '.md' ? 'page' : assetExtensions.has(ext) ? 'asset' : 'other';
			files.push({
				rel,
				abs: path.join(CONTENT_DIR, rel),
				stat,
				slug: slugifyFilePath(rel as FilePath),
				kind,
				inResolution: globVisible(rel)
			});
		}
		files.sort((a, b) => a.rel.localeCompare(b.rel));
		return { locale, sourceNames, files, submoduleNames: courses.map((course) => course.name) };
	}

	// ---------------------------------------------------------------------------
	// stage 1 — parse (per file, cacheable)
	// ---------------------------------------------------------------------------
	interface TocEntry {
		depth: number;
		text: string;
		slug: string;
	}

	interface PageParse extends ContentSummary, Pick<ManifestPage, 'logo'> {
		markdown: string;
		blocks: Record<string, Element>;
		tree: HtmlRoot;
	}

	let highlighter: Highlighter | undefined;
	const SHIKI_LANGS = [
		'asm',
		'bash',
		'c',
		'console',
		'cpp',
		'csharp',
		'css',
		'csv',
		'diff',
		'dockerfile',
		'go',
		'html',
		'ini',
		'java',
		'javascript',
		'json',
		'jsx',
		'kotlin',
		'latex',
		'lua',
		'makefile',
		'markdown',
		'nginx',
		'perl',
		'php',
		'python',
		'r',
		'regex',
		'ruby',
		'rust',
		'scss',
		'shell',
		'sql',
		'text',
		'toml',
		'tsx',
		'typescript',
		'verilog',
		'xml',
		'yaml'
	];
	const shikiLangAliases: Record<string, string> = {
		// languages seen in the corpus that shiki has no grammar for / different name
		'c++': 'cpp',
		sh: 'bash',
		zsh: 'bash',
		shellsession: 'console',
		plaintext: 'text',
		txt: 'text',
		gitignore: 'ini',
		mysql: 'sql'
	};
	const unknownLangs = new Map<string, number>();

	const configuredLanguages = new Set(
		SHIKI_LANGS.flatMap((language) => {
			const info = bundledLanguagesInfo.find(
				(info) => info.id === language || info.aliases?.includes(language)
			);
			return info ? [info.id, ...(info.aliases ?? [])] : [language];
		})
	);

	async function getHighlighter(languages: string[]): Promise<Highlighter> {
		let hl: Highlighter;
		if (options.development) {
			developmentHighlighter ??= createHighlighter({
				themes: ['github-light', 'github-dark'],
				langs: languages
			}).catch((error) => {
				developmentHighlighter = undefined;
				throw error;
			});
			hl = await developmentHighlighter;
		} else {
			highlighter ??= await createHighlighter({
				themes: ['github-light', 'github-dark'],
				langs: languages
			});
			hl = highlighter;
		}
		const loaded = new Set(hl.getLoadedLanguages());
		const missing = languages.filter((language) => language !== 'text' && !loaded.has(language));
		if (missing.length) await hl.loadLanguage(...(missing as BundledLanguage[]));
		return hl;
	}

	/** Load only grammars needed by this page before highlighting its code blocks. */
	function rehypeShiki(tikz: Map<number, Code>, file: string, lineOffset: number) {
		return async (tree: HtmlRoot) => {
			const blocks: {
				pre: Element;
				code: Element;
				classNames: string[];
				lang: string;
			}[] = [];
			visit(tree, 'element', (node) => {
				if (
					node.tagName !== 'pre' ||
					node.children.length !== 1 ||
					(node.children[0] as Element).tagName !== 'code'
				) {
					return;
				}
				const code = node.children[0] as Element;
				const classNames = (code.properties?.className ?? []) as string[];
				if (classNames.includes('mermaid')) return;
				if (classNames.includes('language-tikz')) {
					const fence = tikz.get(node.position?.start.offset ?? -1);
					if (!fence) return;
					const { line, column } = fence.position!.start;
					node.data = {
						position: {},
						tikz: {
							note: file,
							location: `${file}:${line + lineOffset}:${column}`,
							source: fence.value,
							alt: fence.meta
						}
					};
					node.children = [];
					return;
				}
				// $$ math blocks: remark-math emits <pre><code class="language-math math-display">,
				// consumed by the math renderer downstream — leave untouched
				if (classNames.includes('math-display') || classNames.includes('math-inline')) return;
				let lang =
					classNames
						.find((c) => c.startsWith('language-'))
						?.slice('language-'.length)
						.toLowerCase() ?? 'text';
				lang = shikiLangAliases[lang] ?? lang;
				blocks.push({ pre: node, code, classNames, lang });
			});
			if (!blocks.length) return;
			const requested = [...new Set(blocks.map((block) => block.lang))];
			// Some supported grammars were previously loaded as dependencies of the
			// configured set. Resolve uncommon languages through that same set so
			// their highlighting and unknown-language warnings stay compatible.
			const languages = requested.some((lang) => !configuredLanguages.has(lang))
				? SHIKI_LANGS
				: requested;
			const hl = await getHighlighter(languages);
			const loaded = new Set(hl.getLoadedLanguages());
			for (const { pre, code, classNames, lang: requestedLanguage } of blocks) {
				let lang = requestedLanguage;
				if (lang !== 'text' && !loaded.has(lang)) {
					unknownLangs.set(lang, (unknownLangs.get(lang) ?? 0) + 1);
					lang = 'text';
				}
				const source = hastToString(code).replace(/\n$/, '');
				const highlighted = hl.codeToHast(source, {
					lang,
					themes: { light: 'github-light', dark: 'github-dark' },
					defaultColor: false
				});
				const highlightedPre = highlighted.children[0] as Element;
				const newCode = highlightedPre.children[0] as Element;
				newCode.properties = { ...newCode.properties, className: classNames };
				pre.properties = { ...pre.properties, ...highlightedPre.properties };
				pre.children = highlightedPre.children;
			}
		};
	}

	// vendored from quartz/util/escape.ts
	const escapeHTML = (unsafe: string) =>
		unsafe
			.replaceAll('&', '&amp;')
			.replaceAll('<', '&lt;')
			.replaceAll('>', '&gt;')
			.replaceAll('"', '&quot;')
			.replaceAll("'", '&#039;');

	// vendored from quartz/plugins/transformers/description.ts (defaults)
	const urlRegex = new RegExp(
		/(https?:\/\/)?(?<domain>([\da-z\.-]+)\.([a-z\.]{2,6})(:\d+)?)(?<path>[\/\w\.-]*)(\?[\/\w\.=&;-]*)?/,
		'g'
	);
	function computeDescription(tree: HtmlRoot, frontmatterDescription?: string): string {
		let fmDesc = frontmatterDescription;
		let text = escapeHTML(hastToString(tree));
		fmDesc = fmDesc?.replace(urlRegex, '$<domain>$<path>');
		text = text.replace(urlRegex, '$<domain>$<path>');
		if (fmDesc) return fmDesc;

		const desc = text;
		const sentences = desc.replace(/\s+/g, ' ').split(/\.\s/);
		let finalDesc = '';
		let sentenceIdx = 0;
		while (sentenceIdx < sentences.length) {
			const sentence = sentences[sentenceIdx];
			if (!sentence) break;
			const currentSentence = sentence.endsWith('.') ? sentence : sentence + '.';
			const nextLength = finalDesc.length + currentSentence.length + (finalDesc ? 1 : 0);
			if (nextLength <= 150 || sentenceIdx === 0) {
				finalDesc += (finalDesc ? ' ' : '') + currentSentence;
				sentenceIdx++;
			} else {
				break;
			}
		}
		return finalDesc.length > 300 ? finalDesc.slice(0, 300) + '...' : finalDesc;
	}

	function readingText(node: HtmlRoot | RootContent): string {
		if (node.type === 'text') return node.value;
		if (node.type === 'element') {
			const classes = node.properties.className;
			if (Array.isArray(classes) && classes.includes('katex-mathml')) return '';
		}
		return 'children' in node ? node.children.map(readingText).join('') : '';
	}

	// frontmatter coalescing, vendored from quartz/plugins/transformers/frontmatter.ts
	function coalesceAliases(data: Record<string, any>, aliases: string[]) {
		for (const alias of aliases) {
			if (data[alias] !== undefined && data[alias] !== null) return data[alias];
		}
	}
	function coerceToArray(input: unknown): string[] | undefined {
		if (input === undefined || input === null) return undefined;
		let arr: unknown[] = Array.isArray(input)
			? input
			: String(input)
					.split(',')
					.map((tag: string) => tag.trim());
		return arr
			.filter((tag: unknown) => typeof tag === 'string' || typeof tag === 'number')
			.map((tag) => String(tag));
	}

	function sha256(s: string): string {
		return crypto.createHash('sha256').update(s).digest('hex');
	}

	let parseHits = 0;
	const parseCacheFiles = new Set<string>();
	async function parsePage(
		file: SourceFile,
		raw = fs.readFileSync(file.abs, 'utf8')
	): Promise<PageParse> {
		const cacheKey = sha256(`${PIPELINE_VERSION}|${file.rel}|${raw}`);
		const cacheFile = path.join(CACHE_DIR, 'stage1', cacheKey.slice(0, 2), cacheKey + '.json');
		parseCacheFiles.add(path.relative(CACHE_DIR, cacheFile).split(path.sep).join('/'));
		if (fs.existsSync(cacheFile)) {
			try {
				const saved = readContentParse(CACHE_DIR, cacheKey) as PageParse | undefined;
				if (
					!saved ||
					saved.slug !== file.slug ||
					saved.tree?.type !== 'root' ||
					!Array.isArray(saved.tags)
				)
					throw new Error('Invalid parse cache');
				rebindBlockReferences(saved.tree, saved.blocks);
				parseHits++;
				return saved;
			} catch {
				/* re-parse */
			}
		}

		const { data: fmRaw, content } = matter(raw, {
			engines: {
				yaml: (s) => yaml.load(s, { schema: yaml.JSON_SCHEMA }) as object
			}
		});
		const data: Record<string, any> = { ...fmRaw };

		// OFM text phase
		const tikz = new Map<number, Code>();
		const text = ofmTextTransform(content, tikz);
		const lineOffset = tikz.size
			? raw.slice(0, raw.length - content.length).split('\n').length - 1
			: 0;

		// tags first so the inline-#tag plugin can append (fork order: FrontMatter -> AutoTag -> ... -> OFM)
		const fmTags = coerceToArray(coalesceAliases(data, ['tags', 'tag']));
		if (fmTags) data.tags = fmTags;
		let tags: string[] = fmTags ? [...new Set(fmTags.map((tag) => slugTag(tag)))] : [];
		// AutoTag (fork ran it right after FrontMatter, before OFM appends inline tags)
		if (project.discovery === 'git') tags = applyAutoTags(tags, file.rel);

		const aliases = coerceToArray(coalesceAliases(data, ['aliases', 'alias']));
		if (aliases && aliases.length > 0) {
			warn(
				`${file.rel}: frontmatter aliases present but alias redirects are not emitted: ${aliases.join(', ')}`
			);
		}

		const modified = coalesceAliases(data, ['modified', 'lastmod', 'updated', 'last-modified']);
		if (modified) data.modified = modified;
		const published = coalesceAliases(data, ['published', 'publishDate']);
		if (published) data.published = published;

		const ofmData: OfmFileData = { slug: file.slug, tags };

		// markdown phase — plugin order mirrors quartz.config.ts transformer order
		// TOC is collected at the hast stage AFTER rehype-raw + rehype-slug so that
		// entry slugs always equal the final rendered heading ids. (Quartz slugged
		// the mdast text instead, which diverges when a heading contains raw-HTML-
		// looking tokens — e.g. `ArrayList<Partition>` in fa24-cs300/p06 — producing
		// a TOC anchor broken on the live site. Deliberate fix-not-replicate;
		// handleMissingId:'fail' enforces it corpus-wide.)
		const toc: TocEntry[] = [];
		const collectToc = () => (tree: HtmlRoot) => {
			let highestDepth = 6;
			const entries: TocEntry[] = [];
			visit(tree, 'element', (node: Element) => {
				const m = /^h([1-6])$/.exec(node.tagName);
				if (m && typeof node.properties?.id === 'string') {
					const depth = Number(m[1]);
					highestDepth = Math.min(highestDepth, depth);
					entries.push({ depth, text: hastToString(node), slug: node.properties.id });
				}
			});
			if (entries.length > 1) {
				toc.push(...entries.map((e) => ({ ...e, depth: e.depth - highestDepth })));
			}
		};

		let description = '';
		const captureDescription = () => (tree: HtmlRoot) => {
			description = computeDescription(tree, data.description as string | undefined);
		};

		const processor = unified()
			.use(remarkParse)
			// syntax-extension-only plugins (position in chain irrelevant, parse-time)
			.use(remarkGfm)
			.use(remarkMath)
			.use(() => preserveCurrency(text))
			// OFM mdast phase (fork order)
			.use(() => ofmReplacements(ofmData))
			.use(() => ofmVideoEmbed())
			.use(() => ofmCallouts())
			.use(() => ofmMermaid(ofmData))
			.use(remarkSmartypants)
			.use(remarkRehype, { allowDangerousHtml: true })
			.use(rehypeRaw)
			.use(() => ofmBlockReferences(ofmData))
			.use(() => ofmYouTubeEmbed())
			.use(rehypeSlug)
			.use(collectToc)
			.use(() => rehypeShiki(tikz, file.rel, lineOffset))
			.use(captureDescription)
			.use(rehypeMath, {
				output: 'htmlAndMathml',
				macros: {},
				ignoreMathmlForSearch: true,
				preserveTexSource: true
			});

		const mdast = processor.parse(text) as MdRoot;

		let heading: string | undefined;
		visit(mdast, 'heading', (node) => {
			if (node.depth === 1 && !heading) heading = mdastToString(node).trim() || undefined;
		});
		let title: string;
		if (data.title != null && String(data.title) !== '') {
			title = String(data.title);
		} else {
			const stem = path.basename(file.rel, '.md');
			const keepFilename = stem.toLowerCase().includes('readme');
			title = (keepFilename ? stem : heading) ?? stem ?? 'Untitled';
		}
		data.title = title;

		const tree = (await processor.run(mdast)) as HtmlRoot;

		const fullText = readingText(tree);
		const wordCount = fullText.split(/\s+/).filter((w) => w.length > 0).length;

		const page: PageParse = {
			markdown: content,
			slug: file.slug,
			rel: file.rel,
			frontmatter: data as PageParse['frontmatter'],
			heading,
			title: displayTitle(title, data),
			description,
			tags: ofmData.tags,
			toc,
			draft: data.draft === true || data.draft === 'true',
			hasMermaid: ofmData.hasMermaidDiagram ?? false,
			wordCount,
			blocks: ofmData.blocks ?? {},
			tree
		};

		writeContentParse(CACHE_DIR, cacheKey, page);
		return page;
	}

	function summary(page: PageParse): ContentSummary {
		const { tree: _tree, blocks: _blocks, markdown: _markdown, ...metadata } = page;
		return metadata;
	}

	function directTranscludes(tree: HtmlRoot) {
		const references: ContentCachePage['transcludes'] = [];
		visitElements(tree, (node) => {
			if (node.tagName !== 'blockquote') return;
			const classes = node.properties.className;
			if (!Array.isArray(classes) || !classes.includes('transclude')) return;
			const anchor = node.children[0] as Element | undefined;
			const target = anchor?.properties?.['data-slug'];
			if (typeof target === 'string')
				references.push({
					target,
					...(typeof node.properties.dataBlock === 'string'
						? { selector: node.properties.dataBlock }
						: {})
				});
		});
		return references;
	}

	function hasTranscludes(tree: HtmlRoot) {
		let found = false;
		visitElements(tree, (node) => {
			const classes = node.properties.className;
			if (node.tagName === 'blockquote' && Array.isArray(classes) && classes.includes('transclude'))
				found = true;
		});
		return found;
	}

	// ---------------------------------------------------------------------------
	// stage 2 — resolve (global)
	// ---------------------------------------------------------------------------

	// vendored from quartz CrawlLinks' use of is-absolute-url
	function isAbsoluteUrl(url: string): boolean {
		if (/^[a-zA-Z][a-zA-Z\d+\-.]*?:/.test(url)) {
			const windowsPath = /^[a-zA-Z]:\\/;
			if (windowsPath.test(url)) return false;
			return true;
		}
		return false;
	}

	const EXTERNAL_ICON: ElementContent = {
		type: 'element',
		tagName: 'svg',
		properties: {
			'aria-hidden': 'true',
			class: 'external-icon',
			style: 'max-width:0.8em;max-height:0.8em',
			viewBox: '0 0 512 512'
		},
		children: [
			{
				type: 'element',
				tagName: 'path',
				properties: {
					d: 'M320 0H288V64h32 82.7L201.4 265.4 178.7 288 224 333.3l22.6-22.6L448 109.3V192v32h64V192 32 0H480 320zM32 32H0V64 480v32H32 456h32V480 352 320H424v32 96H64V96h96 32V32H160 32z'
				},
				children: []
			}
		]
	};

	/** Vendored CrawlLinks visitor (quartz/plugins/transformers/links.ts) with the
	 * config used in quartz.config.ts: markdownLinkResolution "shortest",
	 * prettyLinks true, openLinksInNewTab false, lazyLoad false, externalLinkIcon true. */
	function crawlLinks(page: PageParse, links: ReturnType<typeof pageLinks>): SimpleSlug[] {
		const curSlug = simplifySlug(page.slug);
		const outgoing: Set<SimpleSlug> = new Set();

		visitElements(page.tree, (node) => {
			if (node.tagName === 'a' && node.properties && typeof node.properties.href === 'string') {
				let dest = node.properties.href as RelativeURL;
				const classes = (node.properties.className ?? []) as string[];
				const isExternal = isAbsoluteUrl(dest);
				classes.push(isExternal ? 'external' : 'internal');

				if (isExternal) {
					node.children.push(structuredClone(EXTERNAL_ICON));
				}

				// Check if the link has alias text
				if (
					node.children.length === 1 &&
					node.children[0].type === 'text' &&
					node.children[0].value !== dest
				) {
					classes.push('alias');
				}
				node.properties.className = classes;

				// don't process external links or intra-document anchors
				const isInternal = !(isAbsoluteUrl(dest) || dest.startsWith('#'));
				if (isInternal) {
					dest = node.properties.href = links.link(dest);

					const url = new URL(dest, 'https://base.com/' + stripSlashes(curSlug, true));
					const canonicalDest = url.pathname;
					let [destCanonical, _destAnchor] = splitAnchor(canonicalDest);
					if (destCanonical.endsWith('/')) {
						destCanonical += 'index';
					}
					const full = decodeURIComponent(stripSlashes(destCanonical, true)) as FullSlug;
					const simple = simplifySlug(full);
					outgoing.add(simple);
					node.properties['data-slug'] = full;
					const fileDestination = links.file(full);
					if (fileDestination) {
						node.properties.href = fileDestination + url.hash;
						delete node.properties['data-slug'];
					}

					// broken-link audit (build artifact only; quartz had no equivalent)
					if (
						!fileDestination &&
						!links.emitted(full) &&
						!links.emitted(joinSegments(full, 'index'))
					) {
						if (links.dropped(full)) {
							warn(
								`link-to-dropped-file: ${page.rel} -> "${dest}" (target "${full}" excluded by whitelist — review!)`
							);
						} else {
							warn(
								`broken link (also broken on live site): ${page.rel} -> "${dest}" (resolved to "${full}")`
							);
						}
					}
				}

				// rewrite link internals if prettylinks is on
				if (
					isInternal &&
					node.children.length === 1 &&
					node.children[0].type === 'text' &&
					!node.children[0].value.startsWith('#')
				) {
					node.children[0].value = path.basename(node.children[0].value);
				}
			}

			// transform all other resources that may use links
			if (
				['img', 'video', 'audio', 'iframe'].includes(node.tagName) &&
				node.properties &&
				typeof node.properties.src === 'string'
			) {
				if (!isAbsoluteUrl(node.properties.src)) {
					let dest = node.properties.src as RelativeURL;
					dest = node.properties.src = links.link(dest);
					node.properties.src = dest;

					const url = new URL(dest, 'https://base.com/' + stripSlashes(curSlug, true));
					const full = decodeURIComponent(stripSlashes(url.pathname, true));
					if (!links.emitted(full)) {
						if (links.dropped(full)) {
							warn(
								`asset-ref-to-dropped-file: ${page.rel} -> "${dest}" (target "${full}" excluded by whitelist — review!)`
							);
						} else {
							warn(`broken asset ref: ${page.rel} -> "${dest}" (resolved to "${full}")`);
						}
					}
				}
			}
		});

		return [...outgoing];
	}

	const headerRegex = new RegExp(/h[1-6]/);

	/** Vendored transclusion inliner (quartz/components/renderPage.tsx
	 * renderTranscludes), run at build time, depth-limited (<=3, quartz recursed
	 * unboundedly via unist-util-visit's natural re-traversal). */
	function inlineTranscludes(
		root: HtmlRoot,
		slug: FullSlug,
		pagesBySlug: Map<string, PageParse>,
		depth: number,
		rel: string,
		canInline?: (page: PageParse) => boolean
	) {
		if (depth > 3) return;
		visitElements(root, (node): typeof SKIP_VISIT | undefined => {
			if (node.tagName !== 'blockquote') return;
			const classNames = (node.properties?.className ?? []) as string[];
			if (!classNames.includes('transclude')) return;

			const inner = node.children[0] as Element;
			// already-expanded blockquotes no longer have the inner transclude anchor
			if (!inner || inner.type !== 'element' || !inner.properties?.['data-slug']) return SKIP_VISIT;
			const transcludeTarget = inner.properties['data-slug'] as FullSlug;
			const page = pagesBySlug.get(transcludeTarget);
			if (!page) {
				warn(`transclude target not found: ${rel} -> ${transcludeTarget}`);
				return SKIP_VISIT;
			}
			if (canInline && !canInline(page)) {
				node.children = [linkToOriginal(inner)];
				return SKIP_VISIT;
			}
			if (transcludeTarget === slug) {
				warn(`self-transclusion skipped: ${rel}`);
				return SKIP_VISIT;
			}

			let blockRef = node.properties?.dataBlock as string | undefined;
			if (blockRef?.startsWith('#^')) {
				// block transclude
				blockRef = blockRef.slice('#^'.length);
				let blockNode = page.blocks?.[blockRef];
				if (blockNode) {
					if (blockNode.tagName === 'li') {
						blockNode = { type: 'element', tagName: 'ul', properties: {}, children: [blockNode] };
					}
					node.children = [
						normalizeHastElement(blockNode, slug, transcludeTarget),
						linkToOriginal(inner)
					];
				}
			} else if (blockRef?.startsWith('#') && page.tree) {
				// header transclude
				blockRef = blockRef.slice(1);
				let startIdx: number | undefined = undefined;
				let startDepth: number | undefined = undefined;
				let endIdx: number | undefined = undefined;
				for (const [i, el] of page.tree.children.entries()) {
					if (!(el.type === 'element' && el.tagName.match(headerRegex))) continue;
					const depth_ = Number(el.tagName.substring(1));
					if (startIdx === undefined || startDepth === undefined) {
						if (el.properties?.id === blockRef) {
							startIdx = i;
							startDepth = depth_;
						}
					} else if (depth_ <= startDepth) {
						endIdx = i;
						break;
					}
				}
				if (startIdx === undefined) {
					warn(`transclude header not found: ${rel} -> ${transcludeTarget}#${blockRef}`);
					return;
				}
				node.children = [
					...(page.tree.children.slice(startIdx, endIdx) as ElementContent[]).map((child) =>
						normalizeHastElement(child as Element, slug, transcludeTarget)
					),
					linkToOriginal(inner)
				];
			} else if (page.tree) {
				// page transclude
				node.children = [
					{
						type: 'element',
						tagName: 'h1',
						properties: {},
						children: [
							{
								type: 'text',
								value: page.frontmatter?.title ?? `Transclude of ${page.slug}`
							}
						]
					},
					...(page.tree.children as ElementContent[]).map((child) =>
						normalizeHastElement(child as Element, slug, transcludeTarget)
					),
					linkToOriginal(inner)
				];
			}

			// nested transcludes inside the inlined content (explicit recursion with
			// depth accounting; SKIP stops the outer traversal from re-descending)
			inlineTranscludes(
				{ type: 'root', children: node.children } as HtmlRoot,
				slug,
				pagesBySlug,
				depth + 1,
				rel,
				canInline
			);
			return SKIP_VISIT;
		});
	}

	function renderBody(page: PageParse, tree: HtmlRoot): ContentBody {
		ofmCheckboxes()(tree);
		const noteRoute = stripSlashes(simplifySlug(page.slug), true);
		const sourceUrl = new URL(
			'/' + noteRoute.split('/').map(encodeURIComponent).join('/'),
			project.site.url
		).href;
		const clipboardMarkdown = renderClipboardMarkdown(tree, page.title, sourceUrl);
		visitElements(tree, (node) => {
			const diagram = node.data?.tikz;
			if (!diagram) return;
			const { source } = diagram;
			try {
				const svg = cachedTikz(CACHE_DIR, PIPELINE_VERSION, source, () => renderTikz(source));
				node.tagName = 'picture';
				node.children = [
					{
						type: 'element',
						tagName: 'img',
						properties: {
							alt: diagram.alt || 'TikZ diagram',
							className: ['tikz'],
							src: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
						},
						children: []
					}
				];
			} catch (error) {
				throw new Error(`${diagram.location}: tikz: ${(error as Error).message}`);
			}
		});
		return {
			html: toHtml(tree, { allowDangerousHtml: true }),
			markdown: page.markdown,
			clipboardMarkdown
		};
	}

	function linkToOriginal(inner: Element): ElementContent {
		return {
			type: 'element',
			tagName: 'a',
			properties: { href: inner.properties?.href, class: ['internal', 'transclude-src'] },
			children: [{ type: 'text', value: 'Link to original' }]
		};
	}

	// ---------------------------------------------------------------------------
	// stage 3 — emit
	// ---------------------------------------------------------------------------

	function buildTree(pages: PageParse[]): TreeNode {
		const root: TreeNode = { name: '', slug: '', title: 'Notes', children: [], pages: [] };
		const dirOf = (slug: string) => slug.split('/').slice(0, -1).join('/');
		const folderNode = (dir: string): TreeNode => {
			if (dir === '') return root;
			const parts = dir.split('/');
			let cur = root;
			let acc: string[] = [];
			for (const part of parts) {
				acc.push(part);
				let next = cur.children.find((c) => c.name === part);
				if (!next) {
					next = { name: part, slug: acc.join('/'), title: part, children: [], pages: [] };
					cur.children.push(next);
				}
				cur = next;
			}
			return cur;
		};
		for (const page of pages) {
			const dir = dirOf(page.slug);
			const node = folderNode(dir);
			if (page.slug.split('/').pop() === 'index') {
				node.title = page.title; // folder with its own index page
			}
			node.pages.push({ slug: page.slug, title: page.title });
		}
		const sortNode = (n: TreeNode) => {
			n.children.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
			n.pages.sort((a, b) => a.slug.localeCompare(b.slug, undefined, { numeric: true }));
			n.children.forEach(sortNode);
		};
		sortNode(root);
		return root;
	}

	async function main() {
		const t0 = performance.now();
		fs.mkdirSync(OUT_DIR, { recursive: true });
		fs.mkdirSync(CACHE_DIR, { recursive: true });
		const wantedPages = new Set<string>();
		const wantedAssets = new Set<string>();
		fs.mkdirSync(ASSETS_DIR, { recursive: true });

		// stage 0
		const discovery = discover();
		const { files: discovered, submoduleNames } = discovery;
		const publicationFor = publicationResolver(REPO_ROOT, project);
		const licenseFor = courseLicenseResolver(REPO_ROOT, project);
		const files = publicEdition
			? discovered.filter((file) => publicationFor(file.rel).public)
			: discovered;
		const pagesSrc = discovered.filter((f) => f.kind === 'page');
		const assetsSrc = files.filter((f) => f.kind === 'asset');
		const otherSrc = files.filter((f) => f.kind === 'other');
		console.log(
			`discover: ${files.length} tracked+visible files — ${pagesSrc.length} md, ${assetsSrc.length} whitelisted assets, ${otherSrc.length} dropped`
		);

		// resolution slug set = "**/*.*"-visible files only (matches quartz ctx.allSlugs;
		// extensionless served files are deliberately NOT in it, same as quartz)
		const allSlugs = discovered.filter((f) => f.inResolution).map((f) => f.slug);

		// git dates (one batched walk per submodule, HEAD-keyed cache)
		const tDates = performance.now();
		const gitDates = buildGitDateMap(REPO_ROOT, CACHE_DIR, project);
		console.log(
			`git dates: ${Object.keys(gitDates.modified).length} paths in ${Math.round(performance.now() - tDates)}ms`
		);

		// stage 1
		const t1 = performance.now();
		const previousIndex =
			options.incremental === false
				? undefined
				: (previous?.index ?? readContentIndex(CACHE_DIR, edition, PIPELINE_VERSION));
		const currentRecords: Record<string, ContentCachePage> = {};
		const loaded = new Set<string>();
		const changedSlugs = new Set<string>();
		const sourceByRel = new Map(pagesSrc.map((file) => [file.rel, file]));
		let compactHits = 0;
		const parses: PageParse[] = [];
		const readSource = contentSourceReader(
			pagesSrc,
			PIPELINE_VERSION,
			options.development && options.incremental !== false && project.discovery === 'git',
			options.changedInputs
		);
		for (const f of pagesSrc) {
			try {
				const { raw, parseKey } = readSource(f);
				parseCacheFiles.add(`stage1/${parseKey.slice(0, 2)}/${parseKey}.json`);
				const saved = previousIndex?.pages[f.rel];
				if (saved?.parseKey === parseKey && saved.summary.slug === f.slug) {
					parses.push({
						...saved.summary,
						markdown: '',
						blocks: {},
						tree: { type: 'root', children: [] }
					});
					currentRecords[f.rel] = { ...saved };
					warnings.push(...saved.parseWarnings);
					for (const [language, count] of Object.entries(saved.unknownLanguages ?? {}))
						unknownLangs.set(language, (unknownLangs.get(language) ?? 0) + count);
					parseHits++;
					compactHits++;
				} else {
					const warningStart = warnings.length;
					const previousLanguages = new Map(unknownLangs);
					const page = await parsePage(f, raw);
					parses.push(page);
					loaded.add(f.rel);
					changedSlugs.add(f.slug);
					currentRecords[f.rel] = {
						parseKey,
						summary: summary(page),
						outgoing: [],
						transcludes: [],
						parseWarnings: warnings.slice(warningStart),
						unknownLanguages: Object.fromEntries(
							[...unknownLangs].flatMap(([language, count]) =>
								count > (previousLanguages.get(language) ?? 0)
									? [[language, count - (previousLanguages.get(language) ?? 0)]]
									: []
							)
						),
						linkWarnings: [],
						transclusionWarnings: []
					};
				}
			} catch (e) {
				console.error(`PARSE FAILED: ${f.rel}`);
				throw e;
			}
		}
		console.log(
			`parse: ${parses.length} pages in ${Math.round(performance.now() - t1)}ms (${parseHits} cached, ${parses.length - parseHits} parsed)`
		);
		console.log(`content cache: ${compactHits} compact metadata hits, ${loaded.size} ASTs loaded`);
		for (const [relative, saved] of Object.entries(previousIndex?.pages ?? {}))
			if (!sourceByRel.has(relative)) changedSlugs.add(saved.summary.slug);
		const hydrate = async (page: PageParse) => {
			if (loaded.has(page.rel)) return;
			// Existing diagnostics are replayed from the compact record, not duplicated during hydration.
			const start = warnings.length;
			const previousLanguages = new Map(unknownLangs);
			Object.assign(page, await parsePage(sourceByRel.get(page.rel)!));
			warnings.length = start;
			unknownLangs.clear();
			for (const [language, count] of previousLanguages) unknownLangs.set(language, count);
			loaded.add(page.rel);
		};

		const drafts = parses.filter((p) => p.draft);
		const notes = parses.filter((p) => !p.draft);
		const pages = publicEdition ? notes.filter((page) => publicationFor(page.rel).public) : notes;
		await resolvePageLogos(pages, warn);
		const omitPrivateOutlines = publicEdition && !project.showLockedOutlines;
		const catalog = omitPrivateOutlines ? pages : notes;
		const courses = courseFolders(catalog);
		const lockedPages =
			publicEdition && project.showLockedOutlines
				? notes.filter((page) => !publicationFor(page.rel).public)
				: [];
		if (drafts.length > 0) {
			console.log(`drafts skipped: ${drafts.length} (${drafts.map((d) => d.rel).join(', ')})`);
		}

		// stage 2
		const t2 = performance.now();
		const transformOptions: TransformOptions = createTransformOptions(allSlugs);
		// emitted output set for broken-link audit: pages + assets + folder pages + tag pages
		const pageSlugSet = new Set<string>(pages.map((p) => p.slug as string));
		const readableNotes = new Set(pages);
		for (const page of parses) {
			if (readableNotes.has(page)) continue;
			const record = currentRecords[page.rel];
			delete record.body;
			delete record.bodyKey;
			if (page.draft || omitPrivateOutlines) {
				delete record.document;
				delete record.documentKey;
			}
		}
		const folderSet = new Set<string>();
		for (const p of pages) {
			const parts = (p.slug as string).split('/');
			for (let i = 1; i < parts.length; i++) {
				folderSet.add(parts.slice(0, i).join('/'));
			}
		}
		const allTags = new Set<string>(catalog.flatMap((p) => p.tags.flatMap(getAllSegmentPrefixes)));
		const emittedSlugs = new Set<string>([
			...pageSlugSet,
			...assetsSrc.map((a) => a.slug as string),
			...folderSet, // folder pages (route serves /<dir>)
			...[...folderSet].map((f) => `${f}/index`),
			...[...allTags].map((t) => `tags/${t}`),
			'index',
			'tags',
			'tags/index'
		]);

		// Non-note files have catalog routes even when their contents are private.
		const fileRoutes = new Map<string, string>();
		for (const file of omitPrivateOutlines ? files : discovered) {
			const [course, ...parts] = file.rel.split('/');
			const relative = parts.join('/');
			if (file.kind === 'other' && submoduleNames.includes(course) && browsablePath(relative))
				fileRoutes.set(file.slug, fileRoute(course, relative));
		}
		const droppedSlugs = new Set<string>(otherSrc.map((f) => f.slug as string));
		const catalogSlugs = new Set([
			...emittedSlugs,
			...catalog.map((page) => page.slug as string),
			...[...fileRoutes.values()].map((route) => decodeURIComponent(route.slice(1)))
		]);
		const publicLinkSlugs = omitPrivateOutlines
			? new Set([...catalogSlugs].map((slug) => simplifySlug(slug as FullSlug)))
			: undefined;
		// Audit existence against discovery without making private assets available to public pages.
		const linkAuditSlugs = publicEdition
			? new Set([
					...catalogSlugs,
					...notes.map((page) => page.slug),
					...discovered.filter((file) => file.kind === 'asset').map((file) => file.slug)
				])
			: catalogSlugs;
		const assetPaths = contentAssetPaths(assetsSrc);
		const bodyContext = contentHash(
			JSON.stringify([
				edition,
				project.discovery,
				project.publication,
				project.showLockedOutlines,
				project.site.url,
				[...coursePolicies(REPO_ROOT, project)].map(([path, { include, exclude }]) => [
					path,
					include,
					exclude
				]),
				discovery.locale
			])
		);
		// Ordering of shortest-link candidates is semantic; do not reduce allSlugs to a set.
		const context = contentHash(
			JSON.stringify([
				'content-resolution-v1',
				bodyContext,
				allSlugs,
				[...emittedSlugs],
				[...catalogSlugs],
				publicEdition ? [...linkAuditSlugs] : undefined,
				[...droppedSlugs],
				[...fileRoutes],
				[...assetPaths],
				catalog.map((page) => [page.rel, publicationFor(page.rel)])
			])
		);
		const sameBodyContext = previousIndex?.bodyContext === bodyContext;
		const sameContext = sameBodyContext && previousIndex.context === context;
		const deferredEmission = Boolean(options.deferOutputValidation && previous && sameContext);
		const bodies = new Map<string, () => ContentBody>();
		const cachedBodies = readContentBodies(
			CACHE_DIR,
			edition,
			sameBodyContext ? pages.flatMap(({ rel }) => currentRecords[rel].body ?? []) : [],
			options.development
		);
		const dirtySlugs = new Set(changedSlugs);
		for (const page of pages) {
			const { body, bodyKey } = currentRecords[page.rel];
			const readBody = body && bodyKey && cachedBodies.get(body);
			if (readBody) bodies.set(page.rel, readBody);
			else dirtySlugs.add(page.slug);
		}
		const previousPages = Object.values(previousIndex?.pages ?? {});
		const affected = transclusionClosure(previousPages, dirtySlugs);
		const changedTransclusion = catalog.some(
			(page) =>
				changedSlugs.has(page.slug) &&
				(currentRecords[page.rel].transcludes.length > 0 ||
					(loaded.has(page.rel) && hasTranscludes(page.tree)))
		);
		const fullResolve =
			!sameContext ||
			changedTransclusion ||
			(affected.size > changedSlugs.size &&
				previousPages.some(
					(page) => page.transcludes.length > 0 && affected.has(page.summary.slug)
				));
		const linkContext = { transformOptions, linkAuditSlugs, droppedSlugs, fileRoutes, assetPaths };
		const replayLinks = !sameContext && sameBodyContext && !publicEdition && !changedTransclusion;
		for (const page of catalog) {
			if (affected.has(page.slug)) await hydrate(page);
			else if (fullResolve) {
				const { lookups, transcludes } = currentRecords[page.rel];
				if (
					!replayLinks ||
					transcludes.length ||
					!lookups ||
					!unchangedLinks(page.slug, linkContext, lookups)
				)
					await hydrate(page);
			}
		}
		function resolveLinks(page: PageParse) {
			const record = currentRecords[page.rel];
			record.lookups = publicEdition ? undefined : [];
			return crawlLinks(page, pageLinks(page.slug, linkContext, record.lookups));
		}
		const listings = new Map<FullSlug, CourseListing>();
		const guides = new Map<string, string[]>();
		const indexOrders = new Map<string, string[]>();
		const collectionTitles = new Map<string, string>();
		const outgoingBySlug = new Map<string, string[]>();
		for (const page of catalog) {
			const record = currentRecords[page.rel];
			const readable = pageSlugSet.has(page.slug);
			if (loaded.has(page.rel)) {
				const start = warnings.length;
				const outgoing = resolveLinks(page);
				if (publicEdition && readable)
					protectPublicLinks(page.tree, page.slug, emittedSlugs, catalogSlugs, project.site.url);
				record.outgoing = publicLinkSlugs
					? outgoing.filter((slug) => publicLinkSlugs.has(slug))
					: outgoing;
				if (
					readable &&
					page.frontmatter.navOrder === 'links' &&
					/(^|\/)(index|README)$/.test(page.slug)
				)
					record.guideLinks = guideLinkTargets(page.tree);
				record.transcludes = directTranscludes(page.tree);
				record.linkWarnings = warnings.slice(start);
			} else warnings.push(...record.linkWarnings);
			if (readable && record.guideLinks) guides.set(page.slug, record.guideLinks);
			const listing = readable && courseListing(page, catalog, pageSlugSet);
			let outgoing = record.outgoing;
			if (listing) {
				listings.set(page.slug, listing);
				const targets = listing.entries.map((entry) => entry.slug);
				outgoing = [...new Set([...outgoing, ...targets])];
				if (listing.kind === 'collection' || project.site.navigation.order === 'index')
					indexOrders.set(page.slug, targets);
				if (listing.kind === 'collection')
					for (const entry of listing.entries) collectionTitles.set(entry.slug, entry.title);
			}
			outgoingBySlug.set(page.slug, outgoing);
		}

		// tag pages exist for every tag (incl. hierarchical prefixes) — add them to
		// the emitted set retroactively for the link audit? (tag links are generated
		// by the pipeline itself and always valid, so nothing to do)

		// transclusions (after link resolution, mirrors quartz render order)
		const pagesBySlug = new Map<string, PageParse>(pages.map((p) => [p.slug as string, p]));
		const prepared = new Set<PageParse>();
		async function prepareDependencies(page: PageParse) {
			if (prepared.has(page)) return;
			prepared.add(page);
			if (!loaded.has(page.rel)) {
				await hydrate(page);
				const start = warnings.length;
				resolveLinks(page);
				warnings.length = start;
			}
			for (const { target } of currentRecords[page.rel].transcludes) {
				const dependency = pagesBySlug.get(target);
				if (dependency) await prepareDependencies(dependency);
			}
		}
		if (replayLinks)
			for (const page of pages)
				if (loaded.has(page.rel) && currentRecords[page.rel].transcludes.length)
					await prepareDependencies(page);
		if (scopedBodies && !publicEdition) {
			const variants: string[] = [];
			for (const page of pages) {
				if (
					!page.rel.includes('/') ||
					publicationFor(page.rel).public ||
					!currentRecords[page.rel].transcludes.length
				)
					continue;
				await prepareDependencies(page);
				const tree = structuredClone(page.tree);
				const course = page.rel.split('/')[0];
				const start = warnings.length;
				inlineTranscludes(
					tree,
					page.slug,
					pagesBySlug,
					1,
					page.rel,
					(source) => source.rel.startsWith(course + '/') || publicationFor(source.rel).public
				);
				warnings.length = start;
				rewriteContentUrls(tree, page.slug, assetPaths);
				const output = path.join(scopedBodies, page.slug + '.json');
				fs.mkdirSync(path.dirname(output), { recursive: true });
				fs.writeFileSync(output, JSON.stringify(renderBody(page, tree)));
				variants.push(page.slug);
			}
			fs.mkdirSync(scopedBodies, { recursive: true });
			fs.writeFileSync(path.join(scopedBodies, 'variants.json'), JSON.stringify(variants));
		}
		for (const page of pages) {
			const record = currentRecords[page.rel];
			if (loaded.has(page.rel)) {
				const start = warnings.length;
				inlineTranscludes(page.tree, page.slug, pagesBySlug, 1, page.rel);
				record.transclusionWarnings = warnings.slice(start);
			} else warnings.push(...record.transclusionWarnings);
		}

		// backlinks (simple-slug space, like quartz)
		const backlinks = new Map<string, Set<string>>();
		for (const page of pages) {
			const fromSimple = simplifySlug(page.slug);
			for (const out of outgoingBySlug.get(page.slug) ?? []) {
				if (!backlinks.has(out)) backlinks.set(out, new Set());
				backlinks.get(out)!.add(fromSimple);
			}
		}

		for (const page of pages) {
			if (!loaded.has(page.rel)) continue;
			const record = currentRecords[page.rel];
			const links = pageLinks(page.slug, linkContext, record.lookups);
			rewriteContentUrls(page.tree, page.slug, { get: links.asset });
			const bodyInputs =
				record.lookups && !record.transcludes.length
					? record.lookups.filter(([kind]) => kind !== 'emitted' && kind !== 'dropped')
					: page.tree;
			const bodyKey = contentHash(JSON.stringify([record.parseKey, bodyInputs]));
			if (record.bodyKey !== bodyKey) bodies.delete(page.rel);
			record.bodyKey = bodyKey;
		}
		const resolution = replayLinks
			? 'replayed link lookups'
			: fullResolve
				? 'full resolution fallback'
				: 'incremental resolution';
		console.log(
			`content cache: ${resolution}, ${pages.length - bodies.size} dirty bodies, ${loaded.size} ASTs loaded`
		);
		console.log(`resolve: links+transcludes+backlinks in ${Math.round(performance.now() - t2)}ms`);

		// stage 3
		const t3 = performance.now();
		const sizeViolations: string[] = [];
		const checkSize = (outPath: string, size: number) => {
			if (size > SIZE_FAIL) {
				sizeViolations.push(
					`${outPath} is ${(size / 1024 / 1024).toFixed(1)}MiB (> 25MiB Workers cap)`
				);
			} else if (size > SIZE_WARN) {
				warn(`size: ${outPath} is ${(size / 1024 / 1024).toFixed(1)}MiB (> 20MiB warn threshold)`);
			}
			return size;
		};

		// assets
		let assetBytes = 0;
		for (const asset of assetsSrc) {
			// html assets: extensionless at slug, exactly like quartz's Assets emitter
			const dest = path.join(ASSETS_DIR, asset.slug);
			// An explicit editor event must read bytes even when filesystem identities collide.
			const size = deferredEmission
				? Number(asset.stat.size)
				: copyChanged(
						asset.abs,
						dest,
						options.development && !options.changedInputs?.has(asset.abs)
					);
			if (size === undefined) throw new Error(`Missing compiled asset: ${asset.rel}`);
			wantedAssets.add(dest);
			assetBytes += checkSize(dest, size);
		}

		// per-page JSON
		const simpleToFull = new Map<string, string>();
		for (const p of pages) simpleToFull.set(simplifySlug(p.slug), p.slug);
		const pageMeta: Record<string, ManifestPage> = {};
		const tagIndex = new Map<string, string[]>();
		for (const page of catalog) {
			for (const tag of page.tags.flatMap(getAllSegmentPrefixes)) {
				if (!tagIndex.has(tag)) tagIndex.set(tag, []);
				if (!tagIndex.get(tag)!.includes(page.slug)) tagIndex.get(tag)!.push(page.slug);
			}
		}

		for (const page of pages) {
			const dates = resolveDates({
				relativePath: page.rel,
				frontmatter: page.frontmatter,
				gitDates,
				warn
			});
			const simple = simplifySlug(page.slug);
			const pageBacklinks = [...(backlinks.get(simple) ?? [])]
				.filter((s) => s !== simple)
				.sort()
				.map((s) => {
					const full = simpleToFull.get(s);
					const p = full ? pagesBySlug.get(full) : undefined;
					return { slug: s, title: p?.title ?? s };
				});

			const record = currentRecords[page.rel];
			if (!bodies.has(page.rel)) {
				const body = renderBody(page, page.tree);
				bodies.set(page.rel, () => body);
				record.body = writeContentObject(CACHE_DIR, edition, 'bodies', JSON.stringify(body));
			}
			const readBody = bodies.get(page.rel);
			if (!readBody || !record.body) throw new Error(`Missing resolved content body: ${page.rel}`);
			const navTitle = page.frontmatter.navTitle;
			const meta = {
				logo: page.logo,
				navTitle:
					collectionTitles.get(simple) ??
					(typeof navTitle === 'string' ? navTitle.trim() || undefined : undefined),
				author: contentAuthor(page.frontmatter.author),
				license: licenseFor(page.rel),
				publication: publicEdition ? { public: true } : publicationFor(page.rel),
				slug: page.slug,
				title: page.title,
				description: page.description,
				heading: page.heading,
				tags: page.tags,
				dates: {
					created: dates.created?.toISOString() ?? '',
					modified: dates.modified?.toISOString() ?? '',
					published: dates.published?.toISOString() ?? ''
				},
				links: outgoingBySlug.get(page.slug) ?? [],
				backlinks: pageBacklinks.map((b) => b.slug),
				wordCount: page.wordCount,
				readingTime: Math.max(1, Math.ceil(page.wordCount / 200)),
				hasMermaid: page.hasMermaid,
				relativePath: page.rel
			};
			pageMeta[page.slug] = meta;

			const outPath = path.join(OUT_DIR, 'pages', page.slug + '.json');
			wantedPages.add(outPath);
			const pageUrl = new URL('/' + stripSlashes(simple, true), 'https://content.invalid');
			const properties = noteProperties(page.frontmatter, (target) => {
				if (target.startsWith('#')) return { href: splitAnchor(target)[1] };
				if (!target || isAbsoluteUrl(target) || target.startsWith('//')) return undefined;
				try {
					const resolved = transformLink(page.slug, target, transformOptions);
					const url = new URL(resolved, pageUrl);
					const destination = decodeURIComponent(stripSlashes(url.pathname, true));
					const full = destination as FullSlug;
					const file = fileRoutes.get(full);
					if (file) return { href: file + url.hash };
					if (catalogSlugs.has(full) || catalogSlugs.has(joinSegments(full, 'index')))
						return resolveContentTarget(resolved, pageUrl, assetPaths);
				} catch (error) {
					if (!(error instanceof URIError || error instanceof TypeError)) throw error;
				}
			});
			const details = {
				...noteDetails(page, properties, courses, collectionTitles.has(simple)),
				listing: listings.get(page.slug)
			};
			const documentKey = contentHash(
				JSON.stringify([meta, page.toc, pageBacklinks, record.body, details])
			);
			const size = emitContentDocument(
				CACHE_DIR,
				edition,
				record,
				documentKey,
				outPath,
				() => {
					const body = readBody();
					return {
						...meta,
						toc: page.toc,
						backlinks: pageBacklinks,
						...details,
						html: body.html,
						markdown: body.markdown,
						clipboardMarkdown: body.clipboardMarkdown
					};
				},
				options.development,
				deferredEmission
			);
			checkSize(outPath, size);
		}

		for (const page of lockedPages) {
			const meta = {
				locked: true,
				publication: { public: false },
				slug: page.slug,
				title: page.title,
				description: '',
				heading: page.heading,
				tags: page.tags,
				dates: { created: '', modified: '', published: '' },
				links: [],
				backlinks: [],
				wordCount: 0,
				readingTime: 0,
				hasMermaid: false,
				relativePath: page.rel
			};
			pageMeta[page.slug] = meta;
			const outPath = path.join(OUT_DIR, 'pages', page.slug + '.json');
			wantedPages.add(outPath);
			const record = currentRecords[page.rel];
			const documentKey = contentHash(JSON.stringify([meta, page.toc, 'locked']));
			emitContentDocument(
				CACHE_DIR,
				edition,
				record,
				documentKey,
				outPath,
				() => ({ ...meta, toc: page.toc, html: '' }),
				options.development,
				deferredEmission
			);
			const parts = page.slug.split('/');
			for (let i = 1; i < parts.length; i++) folderSet.add(parts.slice(0, i).join('/'));
		}

		// manifest
		const tree = buildTree(catalog);
		if (guides.size || indexOrders.size) applyReadingOrder(tree, guides, indexOrders, warn);
		const nodes = catalog.map(({ slug }) => graphNodeForPage(pageMeta[slug], simplifySlug(slug)));
		const catalogIds = new Set(nodes.map((node) => node.id));
		const graph = {
			nodes,
			links: catalog.flatMap(({ slug, frontmatter }) => {
				const targets = (outgoingBySlug.get(slug) ?? []).filter((target) => catalogIds.has(target));
				if (frontmatter.navOrder === 'links') targets.sort();
				return targets.map((target) => ({ source: simplifySlug(slug), target }));
			})
		};
		// Body metadata also changes the manifest. Invalidate the dev graph only
		// when its actual nodes or links change, preserving the existing canvas.
		if (options.development)
			writeChanged(
				path.join(SITE_DIR, 'src/lib/generated/graph-version.json'),
				JSON.stringify(contentHash(JSON.stringify(graph)))
			);
		const manifest: ContentManifest = {
			generatedAt: new Date().toISOString(),
			counts: {
				pages: pages.length,
				drafts: drafts.length,
				assets: assetsSrc.length,
				images: assetsSrc.filter((a) =>
					imageExtensions.has((getFileExtension(a.rel) ?? '').toLowerCase())
				).length,
				pdfs: assetsSrc.filter((a) => a.rel.toLowerCase().endsWith('.pdf')).length,
				htmlAssets: assetsSrc.filter((a) => a.rel.toLowerCase().endsWith('.html')).length,
				dropped: otherSrc.length
			},
			pages: pageMeta,
			folders: [...folderSet].sort(),
			tags: Object.fromEntries(
				[...tagIndex.entries()]
					.sort(([a], [b]) => a.localeCompare(b))
					.map(([t, slugs]) => [t, slugs.sort()])
			),
			tree,
			assets: assetsSrc.map((a) => a.slug),
			htmlAssets: assetsSrc.filter((a) => a.rel.toLowerCase().endsWith('.html')).map((a) => a.slug),
			graph
		};
		const manifestFile = path.join(OUT_DIR, 'content-manifest.json');
		if (previous) {
			// Both values are compiler-owned objects with the same optional-field
			// representation, so compare directly instead of serializing the vault twice.
			const saved = previous.manifest;
			if (isDeepStrictEqual({ ...manifest, generatedAt: saved.generatedAt }, saved))
				manifest.generatedAt = saved.generatedAt;
		} else if (fs.existsSync(manifestFile)) {
			const saved = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
			if (JSON.stringify({ ...manifest, generatedAt: saved.generatedAt }) === JSON.stringify(saved))
				manifest.generatedAt = saved.generatedAt;
		}
		writeChanged(manifestFile, JSON.stringify(manifest, null, 1));

		// dropped-urls.txt — tracked files the old Quartz site served but the
		// whitelist excludes.
		writeChanged(
			path.join(OUT_DIR, 'dropped-urls.txt'),
			otherSrc.map((f) => '/' + f.slug).join('\n') + '\n'
		);

		// warnings
		if (unknownLangs.size > 0) {
			warn(
				`shiki: unknown languages rendered as plaintext: ${[...unknownLangs.entries()]
					.map(([l, n]) => `${l} (${n})`)
					.join(', ')}`
			);
		}
		writeChanged(path.join(OUT_DIR, 'warnings.txt'), warnings.join('\n') + '\n');

		console.log(
			`emit: ${pages.length} page JSONs, ${assetsSrc.length} assets (${(assetBytes / 1024 / 1024).toFixed(1)}MiB) in ${Math.round(performance.now() - t3)}ms`
		);
		console.log(
			`counts: pages=${pages.length} drafts=${drafts.length} assets=${assetsSrc.length} (images=${manifest.counts.images} pdfs=${manifest.counts.pdfs} html=${manifest.counts.htmlAssets}) dropped=${otherSrc.length} tags=${tagIndex.size} folders=${folderSet.size}`
		);
		console.log(`warnings: ${warnings.length} (site/build/generated/warnings.txt)`);

		if (sizeViolations.length > 0) {
			console.error('SIZE FAILURES:\n' + sizeViolations.join('\n'));
			throw new Error('Content exceeds the deployment asset limit');
		}
		// A narrowed pass keeps the same namespace; the final output scan repairs unexpected files.
		if (!deferredEmission) {
			pruneOutputs(path.join(OUT_DIR, 'pages'), wantedPages);
			pruneOutputs(
				ASSETS_DIR,
				wantedAssets,
				(file) => !publicEdition && file === path.join(ASSETS_DIR, '_files')
			);
		}
		const index: ContentCacheIndex = {
			schema: 1,
			renderer: PIPELINE_VERSION,
			context,
			bodyContext,
			pages: currentRecords
		};
		console.log(`done in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
		return { key: compilationKey, manifest, index, discovery };
	}

	try {
		const compilation = await main();
		writeChanged(
			path.join(CACHE_DIR, 'stage1-current.json'),
			JSON.stringify([...parseCacheFiles].sort())
		);
		writeContentIndex(CACHE_DIR, edition, compilation.index);
		return compilation;
	} finally {
		highlighter?.dispose();
	}
}
