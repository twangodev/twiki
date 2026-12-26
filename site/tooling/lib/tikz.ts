import { spawnSync } from 'node:child_process';
import { writeSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

declare module 'hast' {
	interface Data {
		tikz?: { location: string; source: string; alt?: string | null };
	}
}

const maxSourceBytes = 64 * 1024;
const maxOutputBytes = 2 * 1024 * 1024;

const darkPalette = {
	'#000000': '#e8e5df',
	'#ffffff': '#1a1916',
	'#17324d': '#e5eff8',
	'#52687c': '#a3b8ca',
	'#e0f2fe': '#203850',
	'#087e83': '#5be2df',
	'#e7f3f3': '#153739',
	'#c23b32': '#ff9289',
	'#086ba8': '#79c6ff',
	'#fff2ba': '#534522',
	'#0000ff': '#86aaff'
};

function themedSvg(svg: string) {
	const rules = ['svg{background:white}', 'svg:target{background:#1a1916}'];
	for (const [light, dark] of Object.entries(darkPalette)) {
		for (const paint of ['fill', 'stroke']) {
			const selector = `${paint}="${light}"`;
			if (svg.includes(selector)) rules.push(`svg:target [${selector}]{${paint}:${dark}}`);
		}
	}
	return svg.replace('<svg ', '<svg id="dark" ').replace('>', `><style>${rules.join('')}</style>`);
}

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

async function writeSvg(svg: string) {
	const bytes = Buffer.from(svg);
	let offset = 0;
	while (offset < bytes.length) {
		try {
			offset += writeSync(1, bytes, offset);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== 'EAGAIN') throw error;
			await Bun.sleep(1);
		}
	}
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
		const drawing = new Resvg(svg, {
			font: { loadSystemFonts: false, fontDirs: [fonts] }
		});
		const outlined = themedSvg(drawing.toString());
		if (Buffer.byteLength(outlined) > maxOutputBytes) throw new Error('TikZ output exceeds 2 MiB');
		await writeSvg(outlined);
	} catch (error) {
		console.error(diagnostic || (error instanceof Error ? error.message : String(error)));
		process.exitCode = 1;
	}
}
