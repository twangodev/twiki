import type { AnalyticsConfig } from '../../tooling/lib/project-schema';
import { authEnabled, site } from './config';
import configuredAnalytics from './analytics-config.json';

const analytics = configuredAnalytics as AnalyticsConfig | null;

function hasOptedOutOfRybbit() {
	if ((window as Window & { __RYBBIT_OPTOUT__?: boolean }).__RYBBIT_OPTOUT__) return true;
	try {
		return localStorage.getItem('disable-rybbit') !== null;
	} catch {
		return false;
	}
}

async function currentGitHubUsername(): Promise<string | null> {
	if (!authEnabled) return null;
	try {
		const response = await fetch('/api/access', {
			cache: 'no-store',
			signal: AbortSignal.timeout(5000)
		});
		if (!response.ok) return null;
		const { githubUsername } = await response.json();
		return typeof githubUsername === 'string' && githubUsername.trim() ? githubUsername : null;
	} catch {
		return null;
	}
}

export async function initializeAnalytics() {
	if (!analytics || window.location.origin !== new URL(site.url).origin || hasOptedOutOfRybbit())
		return;

	const { default: rybbit } = await import('@rybbit/js');
	const username = await currentGitHubUsername();
	await rybbit.init({ analyticsHost: analytics.endpoint, siteId: analytics.siteId });
	if (username) rybbit.identify(username);
	else rybbit.clearUserId();
}
