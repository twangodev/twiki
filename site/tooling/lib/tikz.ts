import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

declare module 'hast' {
	interface Data {
		tikz?: { location: string; source: string; alt?: string | null };
	}
}

const maxSourceBytes = 64 * 1024;
const maxOutputBytes = 2 * 1024 * 1024;

export function renderTikz(source: string): string {
	if (Buffer.byteLength(source) > maxSourceBytes) throw new Error('TikZ source exceeds 64 KiB');
	const result = spawnSync(
		process.versions.bun ? process.execPath : 'bun',
		['--no-install', '--no-env-file', import.meta.filename],
		{
			input: source,
			encoding: 'utf8',
			env: { PATH: process.env.PATH },
			timeout: 15_000,
			killSignal: 'SIGKILL',
			maxBuffer: maxOutputBytes
		}
	);
	if ((result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT')
		throw new Error('TikZ rendering exceeded 15 seconds');
	if (result.error) throw result.error;
	if (result.status !== 0 || !result.stdout.startsWith('<svg '))
		throw new Error(result.stderr.trim() || 'TikZ rendering failed');
	return result.stdout;
}

if (import.meta.main) {
	const { load, tex, dvi2svg } = await import('node-tikzjax');
	const { Resvg } = await import('@resvg/resvg-js');
	const fonts = fileURLToPath(new URL('../css/bakoma/ttf/', import.meta.resolve('node-tikzjax')));
	let diagnostic = '';
	console.log = (line: string) => {
		if (!diagnostic && line.startsWith('! ')) diagnostic = line.slice(2, 256);
		else if (diagnostic && /^l\.\d+ /.test(line) && !diagnostic.includes(' — '))
			diagnostic += ' — ' + line.replace(/^l\.\d+ /, '').slice(0, 160);
	};
	try {
		await load();
		const dvi = await tex(await Bun.stdin.text(), {
			showConsole: true,
			addToPreamble: '\\year=1970 \\month=1 \\day=1 \\time=0 '
		});
		if (diagnostic) throw new Error(diagnostic);
		if (dvi.length > maxOutputBytes) throw new Error('TikZ intermediate output exceeds 2 MiB');
		const svg = await dvi2svg(dvi);
		if (Buffer.byteLength(svg) > maxOutputBytes) throw new Error('TikZ output exceeds 2 MiB');
		if (/<image\b/i.test(svg)) throw new Error('TikZ images cannot load external files');
		const outlined = new Resvg(svg, {
			font: { loadSystemFonts: false, fontDirs: [fonts] }
		})
			.toString()
			.replace('<svg ', '<svg style="background:white" ');
		if (Buffer.byteLength(outlined) > maxOutputBytes) throw new Error('TikZ output exceeds 2 MiB');
		writeFileSync(1, outlined);
	} catch (error) {
		console.error(diagnostic || (error instanceof Error ? error.message : String(error)));
		process.exitCode = 1;
	}
}
