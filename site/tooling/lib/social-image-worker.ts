import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { json } from 'node:stream/consumers';
import { writeChanged } from './output.ts';

const fontPath = path.resolve(
	import.meta.dirname,
	'../../assets/fonts/OverusedGrotesk-SemiBold.ttf'
);
const font = readFileSync(fontPath);
const background = readFileSync(
	path.resolve(import.meta.dirname, '../../assets/social-background.svg')
);
const backgroundImage = `data:image/svg+xml;base64,${background.toString('base64')}`;

export interface SocialImage {
	title: string;
	subtitle: string;
	label: string;
	siteName: string;
	host: string;
	size: { width: number; height: number };
}

export interface SocialImageJob {
	image: SocialImage;
	cached: string;
}

export async function renderImage(image: SocialImage) {
	const { title, subtitle, label, siteName, host, size } = image;
	const svg = await satori(
		{
			type: 'div',
			props: {
				style: {
					position: 'relative',
					overflow: 'hidden',
					display: 'flex',
					flexDirection: 'column',
					width: '100%',
					height: '100%',
					background: '#1a1916',
					color: '#e8e5df',
					padding: '64px 72px',
					fontFamily: 'Overused Grotesk',
					fontWeight: 600
				},
				children: [
					{
						type: 'img',
						props: {
							src: backgroundImage,
							width: size.width,
							height: size.height,
							style: { position: 'absolute', top: 0, left: 0 }
						}
					},
					{
						type: 'div',
						props: {
							style: { color: '#e68578', fontSize: 24 },
							children: label
						}
					},
					{
						type: 'div',
						props: {
							style: {
								display: 'flex',
								flex: 1,
								flexDirection: 'column',
								justifyContent: 'center'
							},
							children: [
								{
									type: 'div',
									props: {
										style: {
											fontSize: title.length > 130 ? 48 : title.length > 80 ? 60 : 80,
											lineHeight: 1.08,
											letterSpacing: '-1.5px',
											overflowWrap: 'anywhere'
										},
										children: title
									}
								},
								{
									type: 'div',
									props: {
										style: { marginTop: 24, fontSize: 26, color: '#7a7568' },
										children: subtitle
									}
								}
							]
						}
					},
					{
						type: 'div',
						props: {
							style: {
								display: 'flex',
								justifyContent: 'space-between',
								fontSize: 20,
								color: '#7a7568'
							},
							children: [
								{ type: 'span', props: { children: siteName } },
								{ type: 'span', props: { children: host } }
							]
						}
					}
				]
			}
		},
		{
			...size,
			fonts: [{ name: 'Overused Grotesk', data: font, weight: 600, style: 'normal' }]
		}
	);
	return new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
}

export async function renderImages(jobs: SocialImageJob[]) {
	for (const { image, cached } of jobs) writeChanged(cached, await renderImage(image));
}

if (process.argv[1] === import.meta.filename)
	await renderImages((await json(process.stdin)) as SocialImageJob[]);
