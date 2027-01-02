import { LRUCache } from 'lru-cache';
import {
	bundledLanguages,
	createHighlighter,
	isSpecialLang,
	type Highlighter,
	type LanguageInput,
	type LanguageRegistration
} from 'shiki';

const themes = { light: 'github-light', dark: 'github-dark' } as const;
const aliases = new Map([
	['gitignore', 'ini'],
	['mysql', 'sql'],
	['fortran', 'fortran-free-form'],
	['cuda', 'cuda-cpp'],
	['cu', 'cuda-cpp'],
	['cuh', 'cuda-cpp']
]);
const retainedRegistryLimit = 8;

async function cudaCpp(): Promise<LanguageRegistration[]> {
	const [cpp, sql, grammar] = await Promise.all([
		bundledLanguages.cpp(),
		bundledLanguages.sql(),
		import('cuda-cpp-grammar/syntaxes/cuda-cpp.tmLanguage.json', { with: { type: 'json' } })
	]);
	const cuda = grammar.default as unknown as LanguageRegistration;
	return [...cpp.default, ...sql.default, { ...cuda, name: 'cuda-cpp' }];
}

const grammars = new Map<string, LanguageInput>(Object.entries(bundledLanguages));
grammars.set('cpp-macro', bundledLanguages.cpp);
grammars.set('cuda-cpp', cudaCpp);

export function resolveFenceLanguage(label: string) {
	const language = aliases.get(label) ?? label;
	return isSpecialLang(language) || grammars.has(language) ? language : undefined;
}

function createRegistryCache() {
	return new LRUCache<LanguageInput | 'text', Highlighter>({
		max: retainedRegistryLimit,
		dispose: (highlighter) => highlighter.dispose()
	});
}

const developmentRegistries = createRegistryCache();

export function createCodeHighlightSession(development = false) {
	const registries = development ? developmentRegistries : createRegistryCache();
	return {
		async highlight(source: string, lang: string) {
			const grammar = grammars.get(lang) ?? 'text';
			let highlighter = registries.get(grammar);
			if (!highlighter) {
				highlighter = await createHighlighter({
					themes: Object.values(themes),
					langs: grammar === 'text' ? [] : [grammar]
				});
				registries.set(grammar, highlighter);
			}
			return highlighter.codeToHast(source, { lang, themes, defaultColor: false });
		},
		dispose() {
			if (!development) registries.clear();
		}
	};
}
