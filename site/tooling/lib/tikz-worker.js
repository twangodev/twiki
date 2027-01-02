import { once } from 'node:events';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { load, tex, dvi2svg } from 'node-tikzjax';

const fonts = fileURLToPath(new URL('../css/bakoma/ttf/', import.meta.resolve('node-tikzjax')));
const maxOutputBytes = 2 * 1024 * 1024;

const tikzDependencies = createRequire(import.meta.resolve('node-tikzjax'));
const { default: PostScriptInterpreter } = tikzDependencies(
	'@prinsss/dvi2html/lib/specials/psinterpreter.js'
);

function resetDiagramGraphics() {
	const stack = PostScriptInterpreter.stateQueue;
	if (!Array.isArray(stack)) throw new Error('Unsupported TikZ graphics interpreter');
	stack.length = 0;
}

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

let diagnostic = '';
console.log = (line) => {
	if (!diagnostic && line.startsWith('! ')) diagnostic = line.slice(2, 256);
	else if (diagnostic && /^l\.\d+ /.test(line) && !diagnostic.includes(' — '))
		diagnostic += ' — ' + line.replace(/^l\.\d+ /, '').slice(0, 160);
};

try {
	await load();
	for await (const line of createInterface({ input: process.stdin })) {
		diagnostic = '';
		const dvi = await tex(JSON.parse(line), {
			showConsole: true,
			addToPreamble: '\\year=1970 \\month=1 \\day=1 \\time=0 '
		});
		if (diagnostic) throw new Error(diagnostic);
		if (dvi.length > maxOutputBytes) throw new Error('TikZ intermediate output exceeds 2 MiB');
		resetDiagramGraphics();
		const svg = await dvi2svg(dvi);
		if (Buffer.byteLength(svg) > maxOutputBytes) throw new Error('TikZ output exceeds 2 MiB');
		if (/<(?:[\w.-]+:)?(?:fe)?image\b/i.test(svg))
			throw new Error('TikZ images cannot load external files');
		const drawing = new Resvg(svg, {
			font: { loadSystemFonts: false, fontDirs: [fonts] }
		}).toString();
		const rules = ['svg{background:white}', 'svg:target{background:#1a1916}'];
		for (const [light, dark] of Object.entries(darkPalette)) {
			for (const paint of ['fill', 'stroke']) {
				const selector = `${paint}="${light}"`;
				if (drawing.includes(selector)) rules.push(`svg:target [${selector}]{${paint}:${dark}}`);
			}
		}
		const outlined = drawing
			.replace('<svg ', '<svg id="dark" ')
			.replace('>', `><style>${rules.join('')}</style>`);
		if (Buffer.byteLength(outlined) > maxOutputBytes) throw new Error('TikZ output exceeds 2 MiB');
		if (!process.stdout.write(outlined + '\0')) await once(process.stdout, 'drain');
	}
} catch (error) {
	process.stdin.destroy();
	console.error(diagnostic || (error instanceof Error ? error.message : String(error)));
	process.exitCode = 1;
}
