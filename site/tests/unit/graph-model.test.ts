import { describe, expect, test } from 'bun:test';
import { localGraphConfig, type GraphData } from '../../src/lib/components/graph/graph-data';
import { layoutFolderTree } from '../../src/lib/components/graph/folder-layout';
import { canvasPosition, orderedGraphElements } from '../../src/lib/components/graph/graph-model';

describe('graph model', () => {
	test('orders direct neighbours and includes neighbours reached through notes or tags at two hops', () => {
		const graph = {
			nodes: [
				{ id: 'a', title: 'A', tags: [] },
				{ id: 'current', title: 'Current', tags: ['topic'] },
				{ id: 'b', title: 'B', tags: [] },
				{ id: 'c', title: 'C', tags: [] },
				{ id: 'tag-sibling', title: 'Tag sibling', tags: ['topic'] }
			],
			links: [
				{ source: 'a', target: 'current' },
				{ source: 'current', target: 'b' },
				{ source: 'b', target: 'c' }
			]
		};

		const selected = orderedGraphElements(graph, 'current', { ...localGraphConfig, depth: 1 });
		expect(selected.nodeIds).toEqual(['current', 'b', 'tags/topic', 'a']);
		expect(selected.links).toEqual([
			{ source: 'a', target: 'current' },
			{ source: 'current', target: 'b' },
			{ source: 'current', target: 'tags/topic' }
		]);
		expect(orderedGraphElements(graph, 'current', localGraphConfig).nodeIds).toEqual([
			'current',
			'b',
			'tags/topic',
			'a',
			'c',
			'tag-sibling'
		]);
	});

	test('connects each folder and note only to its containing folder, including index notes', () => {
		const { nodes, edges } = layoutFolderTree([
			{ id: '/', title: 'Home' },
			{ id: 'course/', title: 'Course index' },
			{ id: 'course/homework', title: 'Homework overview' },
			{ id: 'course/homework/hw4', title: 'Homework four' },
			{ id: 'course/Lecture-Notes/isolated', folder: 'course/Lecture Notes', title: 'Isolated' }
		]);
		expect(nodes.filter((node) => node.kind === 'root')).toHaveLength(1);
		expect(edges).toHaveLength(nodes.length - 1);
		expect(
			edges.map(({ parent, child }) => [parent.kind, parent.id, child.kind, child.id]).sort()
		).toEqual(
			[
				['root', '', 'note', '/'],
				['root', '', 'folder', 'course'],
				['folder', 'course', 'note', 'course/'],
				['folder', 'course', 'note', 'course/homework'],
				['folder', 'course', 'folder', 'course/homework'],
				['folder', 'course/homework', 'note', 'course/homework/hw4'],
				['folder', 'course', 'folder', 'course/Lecture Notes'],
				['folder', 'course/Lecture Notes', 'note', 'course/Lecture-Notes/isolated']
			].sort()
		);
	});

	test('spreads sibling notes through the interior of a flat vault in a repeatable layout', () => {
		const notes = Array.from({ length: 40 }, (_, i) => ({ id: String(i), title: `Note ${i}` }));
		const { nodes, width, height } = layoutFolderTree(notes);
		const root = nodes.find((node) => node.kind === 'root')!;
		const distances = nodes
			.filter((node) => node.kind === 'note')
			.map((note) => Math.hypot((note.x - root.x) / width, (note.y - root.y) / height));
		expect(Math.min(...distances)).toBeLessThan(Math.max(...distances) / 2);
		expect(layoutFolderTree(notes.toReversed()).nodes).toEqual(nodes);
	});

	test('renders a zero simulation coordinate at canvas center', () => {
		expect(canvasPosition(0, 0, 314, 250)).toEqual({ x: 157, y: 125 });
		expect(canvasPosition(undefined, 0, 314, 250)).toBeUndefined();
	});
});

test('tag nodes keep first-occurrence order while parallel tag links remain ordered', () => {
	const graph: GraphData = {
		nodes: [
			{ id: 'a', title: 'A', tags: ['shared', 'shared', 'excluded'] },
			{ id: 'b', title: 'B', tags: ['shared', 'second'] }
		],
		links: [{ source: 'a', target: 'b' }]
	};
	const config = { depth: -1, showTags: true, removeTags: ['excluded'] };
	const global = orderedGraphElements(graph, 'a', config);
	expect(global).toEqual({
		nodeIds: ['a', 'b', 'tags/shared', 'tags/second'],
		links: [
			{ source: 'a', target: 'b' },
			{ source: 'a', target: 'tags/shared' },
			{ source: 'a', target: 'tags/shared' },
			{ source: 'b', target: 'tags/shared' },
			{ source: 'b', target: 'tags/second' }
		]
	});
	expect(orderedGraphElements(graph, 'a', { ...config, depth: 1 })).toEqual({
		nodeIds: ['a', 'b', 'tags/shared'],
		links: global.links.slice(0, -1)
	});
	expect(orderedGraphElements(graph, undefined, { ...config, showTags: false })).toEqual({
		nodeIds: ['a', 'b'],
		links: graph.links
	});
});
