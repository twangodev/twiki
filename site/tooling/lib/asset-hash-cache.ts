import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import {
	ASSET_HASH,
	SHA256,
	WRANGLER_ASSET_HASH_VERSION,
	wranglerAssetHash
} from './deployment-manifest';
import { sha256 } from './deployment-config';
import { regularFileStamp, writeChanged } from './output';

export interface AssetHashes {
	hash: string;
	sha256: string;
	size: number;
}
type Record = AssetHashes & { stamp: string; extension: string };
type Inventory = { previous: Map<string, Record>; current: Map<string, Record> };
const staticRoots = ['static', 'build/generated/public-static'];
const inventories = new Map<string, Map<string | undefined, Inventory>>();

function cacheFile(site: string, directory: string) {
	return path.join(
		site,
		'build/generated/cache',
		`deployment-hashes-v2-${staticRoots.includes(directory) ? path.basename(directory) : 'prepared'}.json`
	);
}
function readInventory(site: string, directory: string) {
	const records = new Map<string, Record>();
	const prefix = path.resolve(site, directory) + path.sep;
	try {
		const saved = JSON.parse(readFileSync(cacheFile(site, directory), 'utf8'));
		if (
			saved.schema === 2 &&
			saved.algorithm === WRANGLER_ASSET_HASH_VERSION &&
			Array.isArray(saved.entries)
		) {
			for (const [file, record] of saved.entries) {
				if (
					typeof file === 'string' &&
					file.startsWith(prefix) &&
					path.resolve(file) === file &&
					valid(record) &&
					typeof record.stamp === 'string' &&
					typeof record.extension === 'string'
				)
					records.set(file, record);
			}
		}
	} catch {}
	return records;
}
function inventory(site: string, file: string, deploymentRoot?: string) {
	const root = path.resolve(site);
	let scopes = inventories.get(root);
	if (!scopes) {
		scopes = new Map();
		inventories.set(root, scopes);
	}
	const directory =
		deploymentRoot ?? staticRoots.find((name) => file.startsWith(path.join(root, name) + path.sep));
	let value = scopes.get(directory);
	if (!value) {
		value = {
			previous: directory ? readInventory(root, directory) : new Map(),
			current: new Map()
		};
		scopes.set(directory, value);
	}
	return value;
}
function valid(value: AssetHashes) {
	return (
		value &&
		SHA256.test(value.sha256) &&
		ASSET_HASH.test(value.hash) &&
		Number.isSafeInteger(value.size) &&
		value.size >= 0
	);
}
function observeAsset(site: string, absolute: string) {
	if (!absolute.startsWith(path.resolve(site) + path.sep) || realpathSync(absolute) !== absolute)
		throw new Error('Asset hashing requires an owned regular file');
	const stat = lstatSync(absolute, { bigint: true });
	const stamp = regularFileStamp(stat);
	if (!stamp) throw new Error('Asset hashing requires a regular file');
	const stableBefore = BigInt(Date.now() - 1000) * 1_000_000n;
	return {
		stamp,
		size: Number(stat.size),
		stable: stat.mtimeNs < stableBefore && stat.ctimeNs < stableBefore
	};
}

function lookupAsset(
	inventory: Inventory,
	absolute: string,
	observed: ReturnType<typeof observeAsset>
) {
	if (!observed.stable) return;
	const record = inventory.current.get(absolute) ?? inventory.previous.get(absolute);
	if (
		!record ||
		record.extension !== path.extname(absolute) ||
		record.size !== observed.size ||
		record.stamp !== observed.stamp
	)
		return;
	inventory.current.set(absolute, record);
	return { hash: record.hash, sha256: record.sha256, size: record.size };
}

export function cachedAssetHashes(
	site: string,
	file: string,
	deploymentRoot?: string
): AssetHashes | undefined {
	try {
		const absolute = path.resolve(file);
		return lookupAsset(
			inventory(site, absolute, deploymentRoot),
			absolute,
			observeAsset(site, absolute)
		);
	} catch {}
}

export function captureAssetHashes(
	site: string,
	file: string,
	deploymentRoot?: string
): AssetHashes {
	const absolute = path.resolve(file);
	const assets = inventory(site, absolute, deploymentRoot);
	const before = observeAsset(site, absolute);
	const cached = lookupAsset(assets, absolute, before);
	if (cached) return cached;
	const bytes = readFileSync(absolute);
	const value = {
		hash: wranglerAssetHash(bytes, absolute),
		sha256: sha256(bytes),
		size: bytes.length
	};
	if (before.size !== bytes.length || before.stamp !== observeAsset(site, absolute).stamp)
		throw new Error('Asset changed while hashing');
	if (before.stable)
		assets.current.set(absolute, {
			...value,
			stamp: before.stamp,
			extension: path.extname(absolute)
		});
	return value;
}
export function flushAssetHashCache(site: string) {
	const root = path.resolve(site);
	const scopes = inventories.get(root);
	if (!scopes) return;
	inventories.delete(root);
	for (const [directory, { current }] of scopes) {
		if (!directory) continue;
		writeChanged(
			cacheFile(root, directory),
			JSON.stringify({
				schema: 2,
				algorithm: WRANGLER_ASSET_HASH_VERSION,
				entries: [...current]
			})
		);
	}
}
