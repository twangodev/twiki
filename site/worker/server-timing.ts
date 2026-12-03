export function createServerTiming() {
	const entries: string[] = [];
	return {
		start(metric: string) {
			const started = performance.now();
			return (description?: string) => {
				const duration = (performance.now() - started).toFixed(1);
				const entry = `${metric};dur=${duration}`;
				entries.push(description ? `${entry};desc="${description}"` : entry);
			};
		},
		appendTo(headers: Headers) {
			if (entries.length) headers.append('Server-Timing', entries.join(', '));
		}
	};
}
