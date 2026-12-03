import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ContentContext } from '../../worker/content-runtime';

export async function renderPublicHome(
	product: string,
	origin: string,
	context: ContentContext
): Promise<Response> {
	const { Server } = await import(pathToFileURL(path.join(product, 'output/server/index.js')).href);
	const { manifest } = await import(
		pathToFileURL(path.join(product, 'cloudflare-tmp/manifest.js')).href
	);
	const root = path.join(product, 'cloudflare');
	const metadata = `/_content/public/${context.snapshot}/`;
	const server = new Server(manifest);
	await server.init({ env: {} });
	return server.respond(new Request(new URL('/', origin)), {
		getClientAddress: () => '127.0.0.1',
		platform: {
			env: {
				WISCONSIN_CONTENT_CONTEXT: context,
				ASSETS: {
					async fetch(request: Request) {
						const pathname = new URL(request.url).pathname;
						const filename = path.resolve(root, '.' + decodeURIComponent(pathname));
						if (!pathname.startsWith(metadata) || !filename.startsWith(path.join(root, metadata)))
							return new Response(null, { status: 404 });
						const file = Bun.file(filename);
						return (await file.exists()) ? new Response(file) : new Response(null, { status: 404 });
					}
				}
			}
		}
	});
}
