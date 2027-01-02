import { afterEach, expect, spyOn, test } from 'bun:test';
import * as fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
	stageRuntimeEdition,
	packageRuntime,
	promoteRuntimeProduct,
	publicApplicationAssetPaths
} from '../../tooling/lib/runtime-packaging';
import { createAssetInventory, deploymentAsset } from '../../tooling/lib/deployment-manifest';
import { sha256 } from '../../tooling/lib/deployment-config';
import { captureCoursePackages, type CourseSearchPlan } from '../../tooling/lib/course-packaging';
import { siteDefaults } from '../../tooling/lib/project-schema';
import { courseCatalog, coursePackages } from '../../worker/course-packages';
import { createContentWorker, type RuntimeEnv } from '../../worker/runtime';
import { routingShard, routingShardFiles } from '../../worker/routing-shards';

const roots: string[] = [];
const appVersion = 'a'.repeat(64);
function write(root: string, name: string, value: string | object) {
	const file = path.join(root, name);
	mkdirSync(path.dirname(file), { recursive: true });
	writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
}
function fixture() {
	const site = mkdtempSync(path.join(tmpdir(), 'wisconsin-runtime-pack-'));
	roots.push(site);
	const output = path.join(site, 'build/staged/cloudflare');
	write(output, '_app/immutable/main.js', 'neutral app');
	write(output, 'fonts/font.woff2', 'font');
	const appInventory = createAssetInventory(
		{
			'/_app/immutable/main.js': deploymentAsset(
				Buffer.from('neutral app'),
				'/_app/immutable/main.js'
			),
			'/fonts/font.woff2': deploymentAsset(Buffer.from('font'), '/fonts/font.woff2')
		},
		appVersion
	);
	return { site, output, appInventory };
}
function edition(
	site: string,
	selected: 'public' | 'full',
	body = 'Published note',
	privateSlug = 'course/private'
) {
	const note = {
		slug: 'course/note',
		title: 'Note',
		publication: { public: true },
		tags: [],
		html: body,
		toc: [],
		description: 'Published note'
	};
	const privateNote = {
		slug: privateSlug,
		title: 'Private note',
		publication: { public: false },
		tags: [],
		html: selected === 'public' ? '' : 'Secret body',
		markdown: selected === 'public' ? undefined : 'Secret source',
		description: '',
		locked: selected === 'public',
		toc: []
	};
	const manifest = {
		pages: { 'course/note': note, [privateSlug]: privateNote },
		folders: ['course'],
		tags: {},
		tree: { name: '', slug: '', title: '', children: [], pages: [] },
		assets: [],
		htmlAssets: []
	};
	write(site, 'build/generated/content-manifest.json', manifest);
	write(site, 'build/generated/pages/course/note.json', note);
	write(site, `build/generated/pages/${privateSlug}.json`, privateNote);
	write(site, 'src/lib/generated/nav.json', [
		{ title: 'Note', route: '/course/note', segment: 'note', children: [] }
	]);
	write(site, 'src/lib/generated/file-icons.json', { files: {}, folders: {} });
	const staticRoot = selected === 'public' ? 'build/generated/public-static' : 'static';
	write(site, `${staticRoot}/fonts/font.woff2`, 'font');
	write(site, `${staticRoot}/_files/index/course.json`, [
		{ path: 'note.md', kind: 'text', locked: selected === 'public' },
		{ path: 'lab 1/a.md', kind: 'text', locked: selected === 'public' },
		{ path: 'lab 1/b.md', kind: 'text', locked: selected === 'public' }
	]);
	if (selected === 'full') write(site, `${staticRoot}/_files/blobs/private.bin`, 'Secret file');
	const content = stageRuntimeEdition(
		site,
		selected,
		path.join(site, `build/metadata-${selected}-${body.length}`)
	);
	const search = path.join(site, `build/search-${selected}`);
	write(search, 'pagefind/index.js', `search ${selected}`);
	return content.withSearch(search);
}
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

test('a grant cannot combine distinct source folders in a course or its search index', () => {
	const { site } = fixture();
	write(site, 'static/_files/index/Lab A.json', [{ path: 'report.md' }]);
	write(site, 'static/_files/index/Lab-A.json', [{ path: 'task.md' }]);
	const full = edition(site, 'full');
	const plan = path.join(site, 'search.json');
	expect(() => captureCoursePackages(full, site, plan, siteDefaults.navigation)).toThrow(
		/Course folders "Lab A" and "Lab-A" share the grant "Lab-A"/
	);
	expect(existsSync(plan)).toBe(false);
	expect(full.courses).toBeUndefined();
});

test('a course grant includes encoded and display paths for its own notes and files', () => {
	const { site } = fixture();
	write(site, 'static/_files/index/C++.json', [{ path: 'lab.md' }]);
	const full = edition(site, 'full', undefined, 'C++/tutoriel-é');
	full.routing.routes.push('/C++extra/private', '/C%2B%2Bextra/private');
	write(full.metadata, 'nav.json', [{ segment: 'C++', title: 'C++', children: [{}] }]);
	write(site, 'variants.json', []);
	captureCoursePackages(full, site, path.join(site, 'search.json'), siteDefaults.navigation);
	expect(full.courses!['C++'].routes).toEqual([
		'/C%2B%2B/files',
		'/C%2B%2B/files/lab.md',
		'/C%2B%2B/tutoriel-%C3%A9',
		'/C++/tutoriel-%C3%A9'
	]);
	expect(full.routing.htmlKeys!['/C++/tutoriel-%C3%A9']).toMatch(/^[a-f0-9]{64}$/);
});

test('course search reads the captured scoped document without copying its body into the plan', () => {
	const { site } = fixture();
	const full = edition(site, 'full');
	const scope = path.join(site, 'scope');
	const plan = path.join(site, 'course-search.json');
	write(full.metadata, 'nav.json', [{ segment: 'course', title: 'Course', children: [{}] }]);
	write(scope, 'variants.json', ['course/private']);
	write(scope, 'course/private.json', { html: '<p>Course-only version</p>' });
	captureCoursePackages(full, scope, plan, siteDefaults.navigation);

	const serialized = readFileSync(plan, 'utf8');
	expect(serialized).not.toContain('Course-only version');
	expect(serialized).not.toContain('Secret body');
	const [course]: CourseSearchPlan[] = JSON.parse(serialized);
	expect(course.catalogPaths).toEqual(['', 'note.md', 'lab 1', 'lab 1/a.md', 'lab 1/b.md']);
	expect(full.courses!.course.routes.filter((route) => route.startsWith('/course/files'))).toEqual([
		'/course/files',
		'/course/files/lab%201',
		'/course/files/lab%201/a.md',
		'/course/files/lab%201/b.md',
		'/course/files/note.md'
	]);
	expect(course.pageFiles).toEqual([
		path.join(full.metadata, 'courses/course/pages/course/private.json')
	]);
	expect(JSON.parse(readFileSync(course.pageFiles[0], 'utf8')).html).toBe(
		'<p>Course-only version</p>'
	);

	execFileSync(
		'node',
		[path.resolve(import.meta.dir, '../../tooling/search.js'), '--courses', plan],
		{ cwd: site, timeout: 15000 }
	);
	const entry = JSON.parse(readFileSync(path.join(course.output, 'pagefind-entry.json'), 'utf8'));
	expect(entry.languages.en.page_count).toBe(6);
}, 20000);

test('only deployed CSS and JS matching the compiled client can bypass content routing', () => {
	const { site, output } = fixture();
	const kit = path.dirname(output);
	const client = path.join(kit, 'output/client');
	const asset = '/_app/immutable/assets/main-hash.css';
	const replaced = '/_app/immutable/chunks/replaced.js';
	const staticOnly = '/_app/immutable/chunks/static-only.js';
	const map = '/_app/immutable/chunks/main-hash.js.map';
	const font = '/fonts/known.woff2';
	for (const name of [asset, replaced, map]) write(client, name, 'compiled');
	const inventory = createAssetInventory(
		Object.fromEntries(
			[asset, replaced, map, staticOnly, font].map((name) => [
				name,
				deploymentAsset(Buffer.from(name === replaced ? 'overridden' : 'compiled'), name)
			])
		),
		appVersion
	);
	expect(publicApplicationAssetPaths(site, kit, inventory)).toEqual({
		directAssets: [asset],
		routedAssets: [replaced, map, staticOnly, font].sort()
	});
});

test('runtime packages hidden immutable snapshots, neutral public bootstrap aliases and one exact deployment inventory', async () => {
	const { site, output, appInventory } = fixture();
	const publicEdition = edition(site, 'public');
	const fullEdition = edition(site, 'full');
	const packed = await packageRuntime(
		site,
		output,
		appVersion,
		[publicEdition, fullEdition],
		appInventory,
		async ({ edition, snapshot, applicationVersion }) => {
			expect(edition).toBe('public');
			expect(applicationVersion).toBe(appVersion);
			return new Response(`<h1>Public ${snapshot}</h1>`, {
				headers: {
					'Content-Type': 'text/html',
					Link: '</_app/immutable/main.js>; rel="modulepreload"'
				}
			});
		}
	);
	const current = readFileSync(path.join(output, '_content/current.json'));
	expect(packed.provenance).toBe(sha256(current));
	expect(JSON.parse(current.toString())).toEqual({
		schemaVersion: 1,
		applicationVersion: appVersion,
		snapshots: packed.snapshots,
		manifestHtmlKeys: { public: publicEdition.manifestHtmlKey, full: fullEdition.manifestHtmlKey },
		publicHome: { link: '</_app/immutable/main.js>; rel="modulepreload"' }
	});
	const home = `/_content/public/${packed.snapshots.public}/home-${appVersion}`;
	expect(readFileSync(path.join(output, home), 'utf8')).toBe(
		`<h1>Public ${packed.snapshots.public}</h1>`
	);
	expect(packed.inventory.assets[home]).toBeDefined();
	const publicRoot = path.join(output, '_content/public', packed.snapshots.public);
	const routing = JSON.parse(readFileSync(path.join(publicRoot, 'routing.json'), 'utf8'));
	expect(routing.assets['/_app/immutable/main.js']).toBe('/_app/immutable/main.js');
	expect(routing.assets['/fonts/font.woff2']).toBe('/fonts/font.woff2');
	expect(routing.assets['/pagefind/index.js']).toBe('/_published/pagefind/index.js');
	expect(routing.routes).toContain('/course/files/note.md');
	expect(Object.keys(routing.assets).some((key) => key.startsWith('/_content'))).toBe(false);
	expect(routing.htmlKeys['/course/note']).toMatch(/^[a-f0-9]{64}$/);
	const privateStub = JSON.parse(
		readFileSync(path.join(publicRoot, 'pages/course/private.json'), 'utf8')
	);
	expect(privateStub.html).toBe('');
	expect(privateStub.markdown).toBeUndefined();
	expect(existsSync(path.join(output, '_published/_files/blobs/private.bin'))).toBe(false);
	expect(readFileSync(path.join(output, '_files/blobs/private.bin'), 'utf8')).toBe('Secret file');
	expect(packed.inventory.assets['/_content/current.json'].sha256).toBe(packed.provenance);
	expect(
		packed.inventory.assets[`/_content/full/${packed.snapshots.full}/pages/course/private.json`]
	).toBeDefined();
});

test('identical runtime files share storage without adding logical routes or expanding course access', async () => {
	const { site, output, appInventory } = fixture();
	const image = 'course/a b.png';
	const download = '_files/blobs/image.png';
	write(site, 'build/generated/public-static/' + image, 'published image');
	write(site, 'static/' + download, 'published image');
	write(site, 'static/' + image, 'different private image');
	write(site, 'static/course/copy.png', 'different private image');
	write(site, 'static/_files/blobs/image.bin', 'published image');
	const fragment = 'fragment/en_123.pf_fragment';
	write(site, 'build/search-public/pagefind/' + fragment, 'published');
	write(site, 'build/search-full/pagefind/' + fragment, 'private');
	const published = edition(site, 'public');
	const full = edition(site, 'full');
	const course = {
		title: 'One',
		pages: {},
		routes: [],
		assets: { ['/' + download]: '/' + download },
		search: true
	};
	full.courses = {
		'course one': course,
		other: { ...course, assets: {} },
		third: { ...course, assets: {} }
	};
	write(full.metadata, 'courses/course one/pagefind/' + fragment, 'published');
	write(full.metadata, 'courses/other/pagefind/' + fragment, 'private');
	write(full.metadata, 'courses/third/pagefind/' + fragment, 'unique');
	const { snapshots, inventory } = await packageRuntime(
		site,
		output,
		appVersion,
		[full, published],
		appInventory
	);
	const fullRoot = `/_content/full/${snapshots.full}/`;
	const publicRoot = `/_content/public/${snapshots.public}/`;
	const read = (name: string) => JSON.parse(readFileSync(path.join(output, name), 'utf8'));
	const publicAssets = read(publicRoot + 'routing.json').assets;
	const fullAssets = read(fullRoot + 'routing.json').assets;
	expect(publicAssets['/' + download]).toBeUndefined();
	expect(publicAssets['/course/a%20b.png']).toBe('/_published/course/a%20b.png');
	expect(fullAssets['/' + download]).toBe('/_published/course/a%20b.png');
	expect(fullAssets['/course/copy.png']).toBe('/course/a%20b.png');
	expect(inventory.assets['/_files/blobs/image.bin']).toBeDefined();
	expect(inventory.assets['/' + download]).toBeUndefined();
	expect(inventory.assets['/course/copy.png']).toBeUndefined();
	const scoped = '/pagefind/courses/course%20one/' + fragment;
	const requested: string[] = [];
	const binding = {
		async fetch(request: Request) {
			const pathname = new URL(request.url).pathname;
			requested.push(pathname);
			return Response.json(read(decodeURIComponent(pathname)));
		}
	};
	const descriptor = read('_content/current.json');
	const origin = 'https://site.test';
	expect(await courseCatalog(binding, origin, descriptor)).toEqual({
		'course one': { title: 'One' },
		other: { title: 'One' },
		third: { title: 'One' }
	});
	const selected = await coursePackages(binding, origin, descriptor, ['course one', 'unknown']);
	expect(Object.keys(selected)).toEqual(['course one']);
	expect(requested).toEqual([
		fullRoot + 'courses.json',
		fullRoot + 'courses/course%20one/package.json'
	]);
	expect(selected['course one'].assets).toEqual({
		['/' + download]: '/_published/course/a%20b.png',
		[scoped]: '/_published/pagefind/' + fragment
	});
	const courses = await coursePackages(binding, origin, descriptor, ['third', 'other']);
	expect(Object.keys(courses)).toEqual(['other', 'third']);
	expect(courses.other.assets).toEqual({
		['/pagefind/courses/other/' + fragment]: '/pagefind/' + fragment
	});
	expect(courses.third.assets).toEqual({});
	expect(publicAssets[scoped]).toBeUndefined();
	expect(fullAssets[scoped]).toBeUndefined();
	for (const id of ['course one', 'other']) {
		const file = fullRoot + 'courses/' + id + '/pagefind/' + fragment;
		expect(inventory.assets[file]).toBeUndefined();
		expect(existsSync(path.join(output, file))).toBe(false);
	}
	expect(inventory.assets[fullRoot + 'courses/third/pagefind/' + fragment]).toBeDefined();
});

test('one changed route replaces one shard and the Worker reads only the requested partition', async () => {
	const { site, output, appInventory } = fixture();
	const published = edition(site, 'public');
	const full = edition(site, 'full');
	const route = '/course/note';
	published.routing.routes.push(...Array.from({ length: 4096 }, (_, i) => '/notes/' + i));
	const literalFilename = '/course/files/__data.json';
	const htmlFilename = '/course/files/project/index.html';
	published.routing.routes.push(literalFilename, htmlFilename);
	published.routing.assets['/static/__data.json'] = '/_published/pagefind/index.js';
	const history = '/_files/history/' + 'a'.repeat(64);
	const revisions = [
		history + '.json',
		history + '-blame.json',
		history + '-' + 'b'.repeat(40) + '.diff'
	];
	for (const revision of revisions)
		published.routing.assets[revision] = '/_published/pagefind/index.js';
	const pack = () => packageRuntime(site, output, appVersion, [published, full], appInventory);
	const first = await pack();
	const requests: string[] = [];
	const origin = 'https://site.test';
	const env = {
		ORIGIN: origin,
		AUTH_MODE: 'none',
		ASSETS: {
			async fetch(request: Request) {
				const pathname = new URL(request.url).pathname;
				if (pathname.includes('/routing/')) requests.push(pathname);
				return new Response(readFileSync(path.join(output, pathname)));
			}
		}
	} as unknown as RuntimeEnv;
	const worker = createContentWorker({
		async fetch() {
			return new Response('rendered');
		}
	});
	const fetch = (pathname: string) =>
		worker.fetch(new Request(origin + pathname), env, { waitUntil() {} });
	const file = (snapshot: string, name: string) => `/_content/public/${snapshot}/${name}`;
	expect(await (await fetch(route + '/__data.json')).text()).toBe('rendered');
	expect(await (await fetch(route + '/')).text()).toBe('rendered');
	expect(requests).toEqual([file(first.snapshots.public, routingShard(route))]);
	expect(await (await fetch(literalFilename + '/')).text()).toBe('rendered');
	expect(await (await fetch(literalFilename + '/__data.json')).text()).toBe('rendered');
	expect(requests.slice(1)).toEqual([file(first.snapshots.public, 'routing/listings-15.json')]);
	expect(await (await fetch(htmlFilename + '__data.json')).text()).toBe('rendered');
	expect(await (await fetch('/static/__data.json')).text()).toBe('search public');
	expect((await fetch('/unlisted')).status).toBe(404);
	const beforeHistory = requests.length;
	for (const revision of revisions)
		expect(await (await fetch(revision)).text()).toBe('search public');
	expect(requests.length - beforeHistory).toBe(1);
	published.routing.htmlKeys![route] = 'e'.repeat(64);
	const second = await pack();
	expect(second.snapshots.full).toBe(first.snapshots.full);
	const changed = routingShardFiles().filter(
		(name) =>
			first.inventory.assets[file(first.snapshots.public, name)].hash !==
			second.inventory.assets[file(second.snapshots.public, name)].hash
	);
	expect(changed).toEqual([routingShard(route)]);
	expect((await fetch(route)).status).toBe(200);
	expect(requests.at(-1)).toBe(file(second.snapshots.public, routingShard(route)));
});

test('content-only changes alter snapshot and affected HTML key without altering the application bytes', async () => {
	const { site, output, appInventory } = fixture();
	const publicEdition = edition(site, 'public');
	const fullEdition = edition(site, 'full');
	const first = await packageRuntime(
		site,
		output,
		appVersion,
		[publicEdition, fullEdition],
		appInventory
	);
	const oldRouting = JSON.parse(
		readFileSync(path.join(output, '_content/full', first.snapshots.full, 'routing.json'), 'utf8')
	);
	const changed = edition(site, 'full', 'Changed published note content');
	const second = await packageRuntime(
		site,
		output,
		appVersion,
		[publicEdition, changed],
		appInventory
	);
	const newRouting = JSON.parse(
		readFileSync(path.join(output, '_content/full', second.snapshots.full, 'routing.json'), 'utf8')
	);
	expect(second.snapshots.full).not.toBe(first.snapshots.full);
	expect(second.snapshots.public).toBe(first.snapshots.public);
	expect(newRouting.htmlKeys['/course/note']).not.toBe(oldRouting.htmlKeys['/course/note']);
	expect(changed.manifestHtmlKey).not.toBe(fullEdition.manifestHtmlKey);
	expect(newRouting.htmlKeys['/course/files/note.md']).toBe('manifest');
	expect(newRouting.htmlKeys['/course/files/note.md']).toBe(
		oldRouting.htmlKeys['/course/files/note.md']
	);
	expect(readFileSync(path.join(output, '_app/immutable/main.js'), 'utf8')).toBe('neutral app');
});

test.each([
	['html', 'Private HTML'],
	['clipboardMarkdown', 'Private clipboard Markdown'],
	['recap', 'Private recap'],
	['listing', { kind: 'sections', entries: [{ slug: 'secret', title: 'Private' }] }],
	['sources', { name: 'sources', value: 'Private citation' }],
	['properties', [{ name: 'private', value: 'Private metadata' }]]
] as const)(
	'public snapshots reject locked pages containing private %s',
	(field, privateContent) => {
		const { site, output } = fixture();
		edition(site, 'public');
		write(site, 'build/generated/pages/course/private.json', {
			slug: 'course/private',
			publication: { public: false },
			locked: true,
			html: '',
			[field]: privateContent
		});
		expect(() => stageRuntimeEdition(site, 'public', path.join(site, 'build/refused'))).toThrow(
			'publication'
		);
		expect(existsSync(path.join(output, '_content/current.json'))).toBe(false);
	}
);

test('runtime promotion failure restores the previous complete canonical product', () => {
	const { site } = fixture();
	write(site, 'build/.svelte-kit/cloudflare/sentinel', 'previous deployed output');
	const staged = path.join(site, 'build/new-product');
	write(staged, 'cloudflare/sentinel', 'new output');
	const rename = fs.renameSync;
	const injected = spyOn(fs, 'renameSync').mockImplementation((source, destination) => {
		if (String(source) === staged) throw new Error('Injected product promotion failure');
		return rename(source, destination);
	});
	try {
		expect(() => promoteRuntimeProduct(site, staged)).toThrow('Injected product promotion failure');
		expect(readFileSync(path.join(site, 'build/.svelte-kit/cloudflare/sentinel'), 'utf8')).toBe(
			'previous deployed output'
		);
	} finally {
		injected.mockRestore();
	}
});
