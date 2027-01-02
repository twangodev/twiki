import { execFileSync } from 'node:child_process';
import {
	appendFileSync,
	closeSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	readdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	rmdirSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setImmediate as processPendingSignals } from 'node:timers/promises';
import { compilerCacheFiles, portableCachePath } from './lib/cache-selection';
import { completedTikzFiles, readTikz } from './lib/content-cache';

const [mode, scope] = process.argv.slice(2);
if (mode !== 'restore' && mode !== 'save') throw new Error('Expected restore or save');
if (scope !== undefined && scope !== 'tikz') throw new Error('Unknown cache scope');
const diagramPath = /^tikz\/([a-f0-9]{64})\.json$/;
const { BUILD_CACHE_KEY: secret, ...environment } = process.env;
delete environment.TAR_OPTIONS;
const generated = path.resolve('build/generated');
const cache = path.join(generated, 'cache');
const encrypted = path.join(generated, `${scope ?? 'compiler'}-cache.gpg`);
if (!secret) {
	console.log(
		mode === 'restore'
			? 'BUILD_CACHE_KEY is missing; building cold'
			: 'BUILD_CACHE_KEY is missing; skipping cache save'
	);
	process.exit(0);
}
if (mode === 'restore' && !existsSync(encrypted)) {
	console.log('No compatible cache archive was restored; building cold');
	process.exit(0);
}

let interrupted = false;
function finishAfterCleanup(signal: NodeJS.Signals) {
	interrupted = true;
	process.exitCode = signal === 'SIGINT' ? 130 : 143;
}
process.on('SIGINT', finishAfterCleanup);
process.on('SIGTERM', finishAfterCleanup);

const temporary = mkdtempSync(path.join(tmpdir(), 'twiki-cache-'));
const archive = path.join(temporary, 'cache.tar');
const status = path.join(temporary, 'status');
const env = { ...environment, GNUPGHOME: temporary, ZSTD_CLEVEL: '3' };
const run = (command: string, args: string[], stdout: 'pipe' | number = 'pipe') =>
	execFileSync(command, args, {
		env,
		input: command === 'gpg' ? secret + '\n' : undefined,
		stdio: ['pipe', stdout, 'pipe'],
		maxBuffer: 32 * 1024 * 1024
	});
const gpg = [
	'--batch',
	'--yes',
	'--pinentry-mode',
	'loopback',
	'--no-symkey-cache',
	'--passphrase-fd',
	'0'
];

async function archiveCompression() {
	const header = Buffer.from(await Bun.file(archive).slice(0, 4).bytes()).toString('hex');
	if (header === '28b52ffd') return '--zstd';
	if (header.startsWith('1f8b08')) return '-z';
	throw new Error('Unsupported cache compression');
}

function archiveMembers(compression: string) {
	const listing = path.join(temporary, 'members');
	const output = openSync(listing, 'wx', 0o600);
	try {
		run('tar', [compression, '-tf', archive], output);
	} finally {
		closeSync(output);
	}
	const members = readFileSync(listing, 'utf8').replace(/\n$/, '').split('\n');
	if (!members.every(portableCachePath) || new Set(members).size !== members.length)
		throw new Error('Unsafe cache archive');
	if (scope === 'tikz' && !members.every((member) => diagramPath.test(member)))
		throw new Error('Unexpected file in TikZ archive');
	return members;
}

function activateCompilerCache(staged: string, members: string[]) {
	if (path.dirname(staged) === generated) return renameSync(staged, cache);
	const empty = readdirSync(cache).every((entry) => entry === path.basename(staged));
	const entries = empty ? readdirSync(staged) : members;
	const directories = new Map<string, boolean>();
	const targets = entries.map((member) => {
		let parent = cache;
		for (const part of member.split('/').slice(0, -1)) {
			parent = path.join(parent, part);
			if (directories.has(parent)) continue;
			const info = lstatSync(parent, { throwIfNoEntry: false });
			if (info && !info.isDirectory()) throw new Error('Unsafe cache directory');
			directories.set(parent, !info);
		}
		const target = path.join(cache, member);
		const info = lstatSync(target, { throwIfNoEntry: false });
		if (info && (!info.isFile() || info.nlink !== 1)) throw new Error('Unsafe local cache entry');
		return { member, target, replace: !!info };
	});
	const previous = mkdtempSync(path.join(cache, '.previous-'));
	const undo: (() => void)[] = [];
	function move(source: string, target: string) {
		renameSync(source, target);
		undo.push(() => renameSync(target, source));
	}
	try {
		for (const [directory, missing] of directories) {
			if (!missing) continue;
			mkdirSync(directory, { mode: 0o700 });
			undo.push(() => rmdirSync(directory));
		}
		for (const { member, target, replace } of targets) {
			if (replace) move(target, path.join(previous, String(undo.length)));
			move(path.join(staged, member), target);
		}
	} catch (error) {
		for (const revert of undo.reverse()) revert();
		rmdirSync(previous);
		throw error;
	}
	rmSync(previous, { recursive: true });
}

async function restoreCompilerCache(staged: string) {
	if (!lstatSync(encrypted).isFile()) throw new Error('Invalid cache archive');
	run('gpg', [...gpg, '--status-file', status, '--output', archive, '--decrypt', encrypted]);
	if (!readFileSync(status, 'utf8').split('\n').includes('[GNUPG:] GOODMDC'))
		throw new Error('Cache integrity was not verified');
	const compression = await archiveCompression();
	const members = archiveMembers(compression);
	run('tar', [
		compression,
		'-xf',
		archive,
		'-C',
		staged,
		'--no-same-owner',
		'--no-same-permissions'
	]);
	for (const member of members) {
		const file = path.join(staged, member);
		const info = lstatSync(file);
		if (!info.isFile() || info.nlink !== 1 || realpathSync(file) !== file)
			throw new Error('Cache entries must be regular files');
		if (scope === 'tikz' && !readTikz(staged, diagramPath.exec(member)![1]))
			throw new Error('Invalid TikZ object');
	}
	await processPendingSignals();
	if (interrupted) return;
	activateCompilerCache(staged, members);
	console.log('Compiler cache archive restored; each stage validates its own inputs');
}

function saveCompilerCache(staged: string) {
	const files = scope === 'tikz' ? completedTikzFiles(cache) : compilerCacheFiles(cache);
	if (!files.length) throw new Error('No current compiler cache entries');
	const list = path.join(temporary, 'files');
	writeFileSync(list, files.map((file) => file + '\0').join(''));
	const options = run('tar', ['--help']);
	const compression = Bun.which('zstd') && options.includes('--zstd') ? '--zstd' : '-z';
	const pack = [compression, '-cf', archive, '-C', cache, '--null', '--files-from', list];
	if (options.includes('--hard-dereference')) pack.unshift('--hard-dereference');
	run('tar', pack);
	const output = path.join(staged, path.basename(encrypted));
	run('gpg', [
		...gpg,
		'--symmetric',
		'--cipher-algo',
		'AES256',
		'--compress-algo',
		'none',
		'--output',
		output,
		archive
	]);
	renameSync(output, encrypted);
	if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'ready=true\n');
	const bytes = files.reduce((sum, file) => sum + statSync(path.join(cache, file)).size, 0);
	console.log(
		`Compiler cache encrypted (${files.length} current files, ${(bytes / 1024 ** 2).toFixed(1)} MiB before compression)`
	);
}

let staged: string | undefined;
try {
	const existing = lstatSync(cache, { throwIfNoEntry: false });
	if (realpathSync(generated) !== generated || (existing && !existing.isDirectory()))
		throw new Error('Invalid cache directory');
	const stagingRoot = mode === 'restore' && existing ? cache : generated;
	staged = mkdtempSync(path.join(stagingRoot, '.cache-'));
	if (mode === 'restore') await restoreCompilerCache(staged);
	else saveCompilerCache(staged);
} catch {
	console.log(
		mode === 'restore'
			? 'Cache could not be verified; building cold'
			: 'Cache encryption failed; skipping cache save'
	);
} finally {
	try {
		run('gpgconf', ['--kill', 'gpg-agent']);
	} catch {}
	rmSync(temporary, { recursive: true, force: true });
	if (staged) rmSync(staged, { recursive: true, force: true });
	await processPendingSignals();
	process.off('SIGINT', finishAfterCleanup);
	process.off('SIGTERM', finishAfterCleanup);
}
