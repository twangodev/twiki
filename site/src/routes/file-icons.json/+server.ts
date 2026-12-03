import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requestContent } from '$lib/server/runtime-content';

export const prerender = import.meta.env.VITE_STATIC_EXPORT === 'true';
export const GET: RequestHandler = async ({ platform }) =>
	json(await requestContent(platform).icons());
