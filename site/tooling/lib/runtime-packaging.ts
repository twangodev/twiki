import {
	constants,
	cpSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	realpathSync,
	renameSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import path from 'node:path';
import type { ContentManifest, PageDoc } from '../../src/lib/types';
import { contentRoutePaths, fileRoute } from '../../src/lib/course-paths.js';
import { createContentModel, isLockedPageOutline } from '../../src/lib/server/content-model';
import {
	assetUrlPath as urlPath,
	isPublicApplicationAsset,
	manifestDependency,
	publicHomeAssetPath,
	type ContentContext,
	type ContentRouting
} from '../../worker/content-runtime';
import {
	coursePackageFile,
	courseSearchPath,
	type CourseCatalog,
	type CoursePackages
} from '../../worker/course-packages';
import { captureAssetHashes } from './asset-hash-cache';
import { currentRoutingLayout } from '../../worker/routing-shards';
import { partitionRouting } from './routing-packaging';
import { fileCatalogPaths } from './slug';
import { McpIndexBuilder } from './mcp-index';
import { sha256 } from './deployment-config';
import {
	assetContentType,
	createAssetInventory,
	deploymentAsset,
	mergeVerifiedInventories,
	type AssetInventory,
	type DeploymentAsset
} from './deployment-manifest';

export type RuntimeEdition = 'public' | 'full';
export type CapturedEdition = {
	edition: RuntimeEdition;
	metadata: string;
	staticRoot: string;
	routing: ContentRouting;
	manifestHtmlKey: string;
	staticAssets: Record<string, DeploymentAsset>;
	sources: Record<string, string>;
	fileCatalogs: ReadonlyMap<string, string>;
	courses?: CoursePackages;
};
const copyOptions = { recursive: true, mode: constants.COPYFILE_FICLONE, preserveTimestamps: true };
function editionAssetPath(edition: RuntimeEdition, pathname: string) {
	return edition === 'public' ? `/_published${pathname}` : pathname;
}
function ownedFile(root: string, file: string) {
	const absolute = path.resolve(root, file);
	if (
		!absolute.startsWith(path.resolve(root) + path.sep) ||
		!lstatSync(absolute).isFile() ||
		realpathSync(absolute) !== absolute
	)
		throw new Error('Runtime artifact must be an owned regular file');
	return absolute;
}
function files(directory: string): string[] {
	const result: string[] = [];
	function walk(relative: string) {
		for (const entry of readdirSync(path.join(directory, relative), { withFileTypes: true })) {
			const file = relative ? `${relative}/${entry.name}` : entry.name;
			if (entry.isDirectory()) walk(file);
			else {
				ownedFile(directory, file);
				result.push(file);
			}
		}
	}
	walk('');
	return result.sort();
}
function copy(source: string, destination: string) {
	mkdirSync(path.dirname(destination), { recursive: true });
	cpSync(source, destination, copyOptions);
}
function asset(site: string, source: string, filename: string): DeploymentAsset {
	return { ...captureAssetHashes(site, source), contentType: assetContentType(filename) };
}
function staticFiles(root: string) {
	return files(root).filter(
		(file) => !file.startsWith('.') && !['_headers', '_redirects', '_worker.js'].includes(file)
	);
}

function* applicationAliases(inventory: AssetInventory) {
	for (const [name, asset] of Object.entries(inventory.assets)) {
		if (!isPublicApplicationAsset(name)) continue;
		const file = name.slice(1);
		yield { file, route: urlPath(file), asset };
	}
}

export function publicApplicationAssetPaths(site: string, kit: string, inventory: AssetInventory) {
	const client = path.join(kit, 'output/client');
	const directAssets: string[] = [];
	const routedAssets: string[] = [];
	for (const { file, route, asset } of applicationAliases(inventory)) {
		if (
			route.startsWith('/_app/immutable/') &&
			/\.(?:css|js)$/.test(route) &&
			existsSync(path.join(client, file)) &&
			captureAssetHashes(site, ownedFile(client, file)).sha256 === asset.sha256
		)
			directAssets.push(route);
		else routedAssets.push(route);
	}
	return { directAssets: directAssets.sort(), routedAssets: routedAssets.sort() };
}

/** Capture an edition immediately after its pipeline, before the next edition replaces shared JSON. */
export function stageRuntimeEdition(
	site: string,
	edition: RuntimeEdition,
	metadata: string,
	enableMcp = false
) {
	if (existsSync(metadata)) throw new Error('Runtime metadata staging already exists');
	mkdirSync(metadata, { recursive: true });
	const generated = path.join(site, 'build/generated');
	const manifest: ContentManifest = JSON.parse(
		readFileSync(ownedFile(generated, 'content-manifest.json'), 'utf8')
	);
	copy(ownedFile(generated, 'content-manifest.json'), path.join(metadata, 'manifest.json'));
	const mcp = enableMcp && edition === 'full' ? new McpIndexBuilder() : undefined;
	for (const slug of Object.keys(manifest.pages)) {
		const name = `pages/${slug}.json`;
		const source = ownedFile(generated, name);
		const page: PageDoc = JSON.parse(readFileSync(source, 'utf8'));
		if (
			page.slug !== slug ||
			page.publication.public !== manifest.pages[slug].publication.public ||
			(edition === 'public' && !page.publication.public && !isLockedPageOutline(page))
		)
			throw new Error('Runtime PageDoc publication does not match its edition');
		copy(source, path.join(metadata, name));
		mcp?.add(page);
	}
	mcp?.write(metadata);
	for (const name of ['nav.json', 'file-icons.json'])
		copy(ownedFile(path.join(site, 'src/lib/generated'), name), path.join(metadata, name));
	const staticRoot = path.join(
		site,
		edition === 'public' ? 'build/generated/public-static' : 'static'
	);
	const staticAssets: Record<string, DeploymentAsset> = Object.create(null);
	const sources: Record<string, string> = Object.create(null);
	function captureAsset(root: string, name: string, target = name) {
		sources[target] = ownedFile(root, name);
		staticAssets[target] = asset(site, sources[target], urlPath(target));
	}
	for (const name of staticFiles(staticRoot)) {
		if (name.startsWith('pagefind/')) continue;
		if (/^(?:_app|_content|_published)(?:\/|$)/.test(name))
			throw new Error('Runtime assets cannot replace application/internal namespaces');
		captureAsset(staticRoot, name);
	}
	const model = createContentModel(manifest);
	const pageSlugs = new Map<string, string | undefined>();
	for (const entry of model.contentEntries()) {
		const slug = model.pageSlugForRoute(entry);
		for (const pathname of contentRoutePaths(entry)) pageSlugs.set(pathname, slug);
	}
	const routes = new Set([
		'/',
		'/tags',
		'/index.xml',
		'/sitemap.xml',
		'/graph.json',
		'/file-icons.json',
		'/robots.txt',
		'/404',
		...pageSlugs.keys(),
		...Object.keys(manifest.tags).map((tag) => `/tags/${tag}`)
	]);
	const fileCatalogs = new Map<string, string>();
	const catalogs = path.join(staticRoot, '_files/index');
	if (existsSync(catalogs))
		for (const name of readdirSync(catalogs)) {
			if (!name.endsWith('.json')) continue;
			const course = name.slice(0, -5);
			const catalog = ownedFile(catalogs, name);
			fileCatalogs.set(course, catalog);
			const entries = JSON.parse(readFileSync(catalog, 'utf8')) as {
				path: string;
			}[];
			for (const file of fileCatalogPaths(entries)) routes.add(fileRoute(course, file));
		}
	const navHash = captureAssetHashes(site, path.join(metadata, 'nav.json')).sha256;
	const iconHash = captureAssetHashes(site, path.join(metadata, 'file-icons.json')).sha256;
	const manifestHash = captureAssetHashes(site, path.join(metadata, 'manifest.json')).sha256;
	const manifestHtmlKey = sha256(JSON.stringify([manifestHash, navHash, iconHash]));
	const htmlKeys: Record<string, string> = Object.create(null);
	for (const route of routes) {
		const slug = pageSlugs.get(route);
		htmlKeys[route] = slug
			? sha256(
					JSON.stringify([
						captureAssetHashes(site, path.join(metadata, `pages/${slug}.json`)).sha256,
						navHash,
						iconHash
					])
				)
			: manifestDependency;
	}

	function withSearch(searchDirectory: string): CapturedEdition {
		const index = path.join(searchDirectory, 'pagefind');
		for (const name of files(index)) captureAsset(index, name, `pagefind/${name}`);

		const aliases: Record<string, string> = Object.create(null);
		for (const name of Object.keys(staticAssets)) {
			const route = urlPath(name);
			aliases[route] = editionAssetPath(edition, route);
		}
		for (const name of manifest.htmlAssets) {
			const target = aliases[urlPath(`${name}.html`)];
			if (!target) throw new Error('Runtime HTML asset is missing');
			aliases[urlPath(name)] = target;
		}
		const routing: ContentRouting = {
			schemaVersion: 1,
			routes: [...routes].sort(),
			assets: aliases,
			htmlKeys
		};
		return {
			edition,
			metadata,
			staticRoot,
			routing,
			manifestHtmlKey,
			staticAssets,
			sources,
			fileCatalogs
		};
	}

	return { withSearch };
}

function assetIdentity(value: DeploymentAsset) {
	return `${value.sha256}:${value.hash}:${value.size}:${value.contentType}`;
}

function canShareAsset(name: string, value: DeploymentAsset) {
	return (
		name.startsWith('pagefind/fragment/') ||
		name.startsWith('_files/blobs/') ||
		name.startsWith('_files/history/') ||
		(name !== 'favicon.ico' && value.contentType.startsWith('image/')) ||
		value.contentType === 'application/pdf'
	);
}

function routeStaticAssets(
	edition: CapturedEdition,
	routing: ContentRouting,
	stored: Map<string, string>
) {
	const unique: Record<string, DeploymentAsset> = Object.create(null);
	for (const [name, value] of Object.entries(edition.staticAssets)) {
		if (canShareAsset(name, value)) {
			const key = assetIdentity(value);
			const route = urlPath(name);
			const target = stored.get(key);
			if (target) {
				routing.assets[route] = target;
				continue;
			}
			routing.assets[route] = editionAssetPath(edition.edition, route);
			stored.set(key, routing.assets[route]);
		}
		unique[name] = value;
	}
	return unique;
}

function routeCourseAssets(
	courses: CoursePackages,
	assets: Record<string, DeploymentAsset>,
	routing: ContentRouting,
	stored: Map<string, string>
) {
	for (const course of Object.values(courses))
		for (const route of Object.keys(course.assets))
			if (Object.hasOwn(routing.assets, route)) course.assets[route] = routing.assets[route];

	const shared = new Set<string>();
	for (const [name, value] of Object.entries(assets)) {
		const match = /^courses\/([^/]+)\/pagefind\/(fragment\/[\w.-]+\.pf_fragment)$/.exec(name);
		if (!match) continue;
		const [, id, fragment] = match;
		const target = stored.get(assetIdentity(value));
		if (!target || !Object.hasOwn(courses, id) || !courses[id].search) continue;
		courses[id].assets[`${courseSearchPath(id)}/${fragment}`] = target;
		shared.add(name);
	}
	return shared;
}

function snapshotMetadata(site: string, directory: string) {
	const assets: Record<string, DeploymentAsset> = Object.create(null);
	const generated = new Map<string, Buffer>();
	for (const name of files(directory))
		assets[name] = asset(site, ownedFile(directory, name), urlPath(name));

	function addJson(name: string, value: unknown) {
		if (Object.hasOwn(assets, name)) throw new Error('Duplicate snapshot metadata');
		const bytes = Buffer.from(JSON.stringify(value));
		assets[name] = deploymentAsset(bytes, urlPath(name));
		generated.set(name, bytes);
	}

	function materialize(name: string, target: string) {
		const bytes = generated.get(name);
		if (!bytes) return copy(ownedFile(directory, name), target);
		mkdirSync(path.dirname(target), { recursive: true });
		writeFileSync(target, bytes);
	}

	return { assets, addJson, materialize };
}

function addCoursePackages(metadata: ReturnType<typeof snapshotMetadata>, courses: CoursePackages) {
	const catalog: CourseCatalog = Object.create(null);
	for (const [course, data] of Object.entries(courses)) {
		catalog[course] = { title: data.title };
		metadata.addJson(coursePackageFile(course), { course, ...data });
	}
	metadata.addJson('courses.json', catalog);
}

export async function packageRuntime(
	site: string,
	output: string,
	applicationVersion: string,
	editions: CapturedEdition[],
	appInventory: AssetInventory,
	renderHome?: (context: ContentContext) => Promise<Response>
) {
	const published = editions.find((edition) => edition.edition === 'public');
	const full = editions.find((edition) => edition.edition === 'full');
	if (!/^[a-f0-9]{64}$/.test(applicationVersion) || editions.length !== 2 || !published || !full)
		throw new Error('Runtime package requires one verified public and full edition');
	const pieces = [{ owner: 'application', inventory: appInventory }];
	const ownership: Record<string, { owner: string; sha256: string; size: number }> =
		Object.create(null);
	for (const [name, value] of Object.entries(appInventory.assets))
		ownership[name] = { owner: 'application', sha256: value.sha256, size: value.size };
	const snapshots = { public: '', full: '' };
	const shardedRouting: RuntimeEdition[] = [];
	const stored = new Map<string, string>();
	for (const edition of [published, full]) {
		const routing = { ...edition.routing, assets: { ...edition.routing.assets } };
		const staticAssets = routeStaticAssets(edition, routing, stored);
		if (edition.edition === 'public') {
			for (const { file, route, asset } of applicationAliases(appInventory)) {
				const inherited = edition.staticAssets[file];
				if (inherited && (inherited.sha256 !== asset.sha256 || inherited.size !== asset.size))
					throw new Error('Shared application asset conflicts with public static output');
				routing.assets[route] = route;
			}
		}
		const metadata = snapshotMetadata(site, edition.metadata);
		const partitions = partitionRouting(routing);
		if (partitions.sharded) shardedRouting.push(edition.edition);
		for (const [name, partition] of partitions.files) metadata.addJson(name, partition);
		let sharedSearch: Set<string> | undefined;
		if (edition === full && full.courses) {
			sharedSearch = routeCourseAssets(full.courses, metadata.assets, routing, stored);
			addCoursePackages(metadata, full.courses);
		}
		const snapshot = sha256(
			JSON.stringify([
				edition.edition,
				Object.entries(metadata.assets).map(([name, value]) => [name, value.sha256, value.size]),
				Object.entries(edition.staticAssets).map(([name, value]) => [
					name,
					value.sha256,
					value.size
				])
			])
		);
		snapshots[edition.edition] = snapshot;
		const assets: Record<string, DeploymentAsset> = Object.create(null);
		for (const [name, value] of Object.entries(metadata.assets)) {
			if (sharedSearch?.has(name)) continue;
			const physical = `/_content/${edition.edition}/${snapshot}/${name}`;
			metadata.materialize(name, path.join(output, physical));
			assets[physical] = value;
		}
		for (const [name, value] of Object.entries(staticAssets)) {
			const physical = editionAssetPath(edition.edition, '/' + name);
			const source = edition.sources[name];
			if (!source || !lstatSync(source).isFile() || realpathSync(source) !== source)
				throw new Error('Runtime source changed before packaging');
			copy(source, path.join(output, physical));
			assets[physical] = value;
		}
		const product = createAssetInventory(assets, snapshot);
		pieces.push({ owner: edition.edition, inventory: product });
		for (const [name, value] of Object.entries(assets))
			ownership[name] = { owner: edition.edition, sha256: value.sha256, size: value.size };
	}
	const controlAssets: Record<string, DeploymentAsset> = Object.create(null);
	let publicHome: { link: string | null } | undefined;
	if (renderHome) {
		const response = await renderHome({
			edition: 'public',
			snapshot: snapshots.public,
			applicationVersion
		});
		if (response.status >= 500) throw new Error('Unable to render the public homepage');
		if (
			response.status === 200 &&
			response.headers.get('Content-Type')?.startsWith('text/html') &&
			!response.headers.has('Set-Cookie') &&
			!response.headers.has('Vary') &&
			!response.headers.has('Content-Security-Policy') &&
			!response.headers.has('Content-Security-Policy-Report-Only') &&
			!/(?:private|no-store)/i.test(response.headers.get('Cache-Control') ?? '')
		) {
			const filename = publicHomeAssetPath(snapshots.public, applicationVersion);
			const destination = path.join(output, filename);
			writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
			controlAssets[filename] = asset(site, destination, filename);
			publicHome = { link: response.headers.get('Link') };
		}
	}
	const descriptor = Buffer.from(
		JSON.stringify({
			schemaVersion: 1,
			applicationVersion,
			snapshots,
			manifestHtmlKeys: { public: published.manifestHtmlKey, full: full.manifestHtmlKey },
			publicHome,
			...(shardedRouting.length && { shardedRouting, routingLayout: currentRoutingLayout }),
			...(full.courses && { coursePackages: 'per-course' })
		})
	);
	const provenance = sha256(descriptor);
	const currentPath = path.join(output, '_content/current.json');
	mkdirSync(path.dirname(currentPath), { recursive: true });
	writeFileSync(currentPath, descriptor); // Immutable snapshots are complete before the current pointer appears.
	controlAssets['/_content/current.json'] = asset(site, currentPath, '/_content/current.json');
	const control = createAssetInventory(controlAssets, provenance);
	pieces.push({ owner: 'current', inventory: control });
	for (const [name, value] of Object.entries(controlAssets))
		ownership[name] = { owner: 'current', sha256: value.sha256, size: value.size };
	const inventory = mergeVerifiedInventories({
		pieces,
		expectedProducts: Object.fromEntries(
			pieces.map((piece) => [
				piece.owner,
				{ provenance: piece.inventory.provenance, digest: piece.inventory.digest }
			])
		),
		ownership,
		provenance,
		controlFiles: appInventory.controlFiles
	});
	return {
		snapshots,
		provenance,
		inventory,
		publicRoutes: published.routing.routes.length
	};
}

/** Install a complete product after its application, both editions and descriptor have succeeded. */
export function promoteRuntimeProduct(site: string, staged: string) {
	const target = path.join(site, 'build/.svelte-kit');
	const transaction = mkdtempSync(path.join(site, 'build/.runtime-promotion-'));
	const previous = path.join(transaction, 'previous');
	let moved = false,
		preserve = false;
	try {
		if (existsSync(target)) {
			renameSync(target, previous);
			moved = true;
		}
		try {
			renameSync(staged, target);
		} catch (error) {
			if (moved)
				try {
					renameSync(previous, target);
				} catch (rollback) {
					preserve = true;
					throw new AggregateError(
						[error, rollback],
						'Previous runtime product preserved for recovery'
					);
				}
			throw error;
		}
	} finally {
		if (!preserve) rmSync(transaction, { recursive: true, force: true });
	}
}
