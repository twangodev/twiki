import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { attributedMarkdown } from '../src/lib/content-license';
import { assetContentProvider } from '../src/lib/server/content-provider';
import type { AssetBinding, ContentContext } from './content-runtime';
import { readScope } from './mcp-config';
import { searchNotes } from './mcp-search';

const noteReference = z.object({ id: z.string(), title: z.string(), url: z.string() });
const readOnly = {
	annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
	_meta: { securitySchemes: [{ type: 'oauth2', scopes: [readScope] }] }
};

function toolResult<T extends Record<string, unknown>>(data: T) {
	return {
		structuredContent: data,
		content: [{ type: 'text' as const, text: JSON.stringify(data) }]
	};
}

function toolError(text: string) {
	return { isError: true as const, content: [{ type: 'text' as const, text }] };
}

async function readableNotes(assets: AssetBinding, context: ContentContext, origin: string) {
	const content = assetContentProvider({
		env: { ASSETS: assets, WISCONSIN_CONTENT_CONTEXT: context }
	});
	const manifest = await content.manifest();
	const model = await content.model();

	function readableReference(id: string) {
		if (!Object.hasOwn(manifest.pages, id)) return;
		const page = manifest.pages[id];
		const route = model.displayRoute(id);
		if (page.locked || model.pageSlugForRoute(route) !== id) return;
		const url = origin + '/' + route.split('/').map(encodeURIComponent).join('/');
		return { id, title: page.title, url };
	}

	return {
		async search(query: string) {
			const notes = new Map<string, z.infer<typeof noteReference>>();
			for (const id of Object.keys(manifest.pages)) {
				const note = readableReference(id);
				if (note) notes.set(id, note);
			}
			const fullSnapshot = context.scope?.full ?? context.snapshot;
			return { results: await searchNotes(assets, fullSnapshot, query, notes) };
		},
		async fetch(id: string) {
			const note = readableReference(id);
			if (!note) return;
			const page = await content.page(id);
			if (page.locked) return;
			const text = attributedMarkdown(page.clipboardMarkdown ?? page.markdown, page.license);
			if (text !== undefined) return { ...note, text };
		}
	};
}

export function serveMcp(request: Request, assets: AssetBinding, context: ContentContext) {
	const origin = new URL(request.url).origin;
	return createMcpHandler(
		() => {
			const server = new McpServer({ name: 'twiki', version: '1.0.0' });
			server.registerTool(
				'search',
				{
					...readOnly,
					title: 'Search notes',
					description:
						'Search accessible notes by keyword, course, title, or tag. Use fetch to read a result.',
					inputSchema: z.strictObject({ query: z.string().trim().min(1).max(512) }),
					outputSchema: z.object({ results: z.array(noteReference) })
				},
				async ({ query }) => {
					try {
						const notes = await readableNotes(assets, context, origin);
						return toolResult(await notes.search(query));
					} catch {
						return toolError('Note search is temporarily unavailable.');
					}
				}
			);
			server.registerTool(
				'fetch',
				{
					...readOnly,
					title: 'Read a note',
					description:
						'Read the Markdown of a note using the exact id returned by search. Cite its URL.',
					inputSchema: z.strictObject({ id: z.string().min(1).max(2048) }),
					outputSchema: noteReference.extend({ text: z.string() })
				},
				async ({ id }) => {
					try {
						const notes = await readableNotes(assets, context, origin);
						const note = await notes.fetch(id);
						return note ? toolResult(note) : toolError('Note not found.');
					} catch {
						return toolError('Notes are temporarily unavailable.');
					}
				}
			);
			return server;
		},
		{ maxRequestBodySize: 64 * 1024 }
	).fetch(request);
}
