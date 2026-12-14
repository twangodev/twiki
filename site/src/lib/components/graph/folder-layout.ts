import { graphNodeFolder, type GraphNode } from './graph-data';

interface Point {
	x: number;
	y: number;
}

export interface FolderTreeNode extends Point {
	kind: 'root' | 'folder' | 'note';
	id: string;
	label: string;
	depth: number;
	branch: string;
}

export interface FolderTreeEdge {
	parent: FolderTreeNode;
	child: FolderTreeNode;
	control1: Point;
	control2: Point;
	stem?: { control: Point; end: Point };
}

export function folderTreeEdgePath({
	parent,
	child,
	control1,
	control2,
	stem
}: FolderTreeEdge): string {
	const start = `M${parent.x},${parent.y}`;
	const trunk = stem ? `Q${stem.control.x},${stem.control.y} ${stem.end.x},${stem.end.y}` : '';
	return (
		start + trunk + `C${control1.x},${control1.y} ${control2.x},${control2.y} ${child.x},${child.y}`
	);
}

interface Entry extends FolderTreeNode {
	children: Entry[];
	weight: number;
}

type CatalogNote = Pick<GraphNode, 'id' | 'title' | 'folder'>;
type Region = Point[];

const folderWeight = 3;

function catalogHierarchy(notes: readonly CatalogNote[]): Entry {
	const root: Entry = {
		kind: 'root',
		id: '',
		label: 'Vault',
		depth: 0,
		branch: '',
		x: 0,
		y: 0,
		children: [],
		weight: 0
	};
	const folders = new Map<string, Entry>();

	function add(parent: Entry, kind: 'folder' | 'note', id: string, label: string) {
		const branch = parent.kind === 'root' && kind === 'folder' ? id : parent.branch;
		const child = {
			kind,
			id,
			label,
			depth: parent.depth + 1,
			branch,
			x: 0,
			y: 0,
			children: [],
			weight: 1
		};
		parent.children.push(child);
		return child;
	}

	for (const note of notes) {
		let parent = root;
		for (const label of graphNodeFolder(note).split('/').filter(Boolean)) {
			const path = parent.id ? parent.id + '/' + label : label;
			let folder = folders.get(path);
			if (!folder) {
				folder = add(parent, 'folder', path, label);
				folders.set(path, folder);
			}
			parent = folder;
		}
		add(parent, 'note', note.id, note.title);
	}

	function weigh(entry: Entry): number {
		entry.children.sort((a, b) => {
			if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
			if (a.id === b.id) return 0;
			return a.id < b.id ? -1 : 1;
		});
		entry.weight = entry.children.reduce(
			(sum, child) => sum + weigh(child),
			entry.kind === 'note' ? 1 : folderWeight
		);
		return entry.weight;
	}
	weigh(root);
	return root;
}

function interpolate(a: Point, b: Point, t: number): Point {
	return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function center(region: Region): Point {
	const sum = region.reduce((p, v) => ({ x: p.x + v.x, y: p.y + v.y }), { x: 0, y: 0 });
	return { x: sum.x / region.length, y: sum.y / region.length };
}

function area(region: Region): number {
	let twiceArea = 0;
	for (let i = 0, j = region.length - 1; i < region.length; j = i++) {
		twiceArea += region[j].x * region[i].y - region[i].x * region[j].y;
	}
	return Math.abs(twiceArea) / 2;
}

function clip(region: Region, projections: number[], threshold: number, side: number): Region {
	const result: Region = [];
	for (let i = 0, j = region.length - 1; i < region.length; j = i++) {
		const a = projections[j] - threshold;
		const b = projections[i] - threshold;
		if ((a < 0 && b > 0) || (a > 0 && b < 0))
			result.push(interpolate(region[j], region[i], a / (a - b)));
		if (b * side >= 0) result.push(region[i]);
	}
	return result;
}

/** Partition a convex neighborhood by area, keeping the split across its long dimension. */
function splitRegion(
	region: Region,
	fraction: number,
	preferred: Point | undefined,
	random: () => number
) {
	let length = 0;
	let direction = 0;
	for (const a of region) {
		for (const b of region) {
			const dx = b.x - a.x,
				dy = b.y - a.y;
			if (dx * dx + dy * dy > length) {
				length = dx * dx + dy * dy;
				direction = Math.atan2(dy, dx);
			}
		}
	}
	direction += (random() - 0.5) * 0.75;
	const dx = Math.cos(direction),
		dy = Math.sin(direction);
	const middle = center(region);
	const sign =
		preferred && (preferred.x - middle.x) * dx + (preferred.y - middle.y) * dy > 0 ? -1 : 1;
	const projections = region.map((p) => sign * (p.x * dx + p.y * dy));
	let low = Math.min(...projections),
		high = Math.max(...projections);
	const target = area(region) * fraction;
	for (let i = 0; i < 14; i++) {
		const cut = (low + high) / 2;
		if (area(clip(region, projections, cut, -1)) < target) low = cut;
		else high = cut;
	}
	const cut = (low + high) / 2;
	return [clip(region, projections, cut, -1), clip(region, projections, cut, 1)];
}

interface Patch {
	weight: number;
	occupy: (region: Region) => void;
}

/** The first patch follows the folder's preferred location through each split. */
function partition(region: Region, patches: Patch[], random: () => number, preferred?: Point) {
	if (patches.length === 1) {
		patches[0].occupy(region);
		return;
	}
	const total = patches.reduce((sum, p) => sum + p.weight, 0);
	let count = 1,
		weight = patches[0].weight;
	while (
		count < patches.length - 1 &&
		Math.abs(weight + patches[count].weight - total / 2) < Math.abs(weight - total / 2)
	) {
		weight += patches[count++].weight;
	}
	const [first, second] = splitRegion(region, weight / total, preferred, random);
	partition(first, patches.slice(0, count), random, preferred);
	partition(second, patches.slice(count), random);
}

function routeFolderBranches(parent: FolderTreeNode, edges: FolderTreeEdge[]) {
	const bearings = edges
		.filter(({ child }) => child.kind === 'folder')
		.map((edge) => {
			const dx = edge.child.x - parent.x,
				dy = edge.child.y - parent.y;
			return { edge, angle: Math.atan2(dy, dx), distance: Math.hypot(dx, dy) };
		})
		.sort((a, b) => a.angle - b.angle);
	if (bearings.length < 4) return;
	const turn = 2 * Math.PI;
	let first = 0;
	let gap = 0;
	for (let i = 0; i < bearings.length; i++) {
		const previous = i === 0 ? bearings.at(-1)!.angle - turn : bearings[i - 1].angle;
		if (bearings[i].angle - previous > gap) {
			gap = bearings[i].angle - previous;
			first = i;
		}
	}
	const ordered = [
		...bearings.slice(first),
		...bearings.slice(0, first).map((b) => ({ ...b, angle: b.angle + turn }))
	];
	let start = 0;
	while (start < ordered.length) {
		let end = start + 1;
		while (
			end < ordered.length &&
			ordered[end].angle - ordered[start].angle < 1.55 &&
			end - start < 7
		)
			end++;
		const group = ordered.slice(start, end);
		start = end;
		if (group.length < 2) continue;
		const middle = (group[0].angle + group[group.length - 1].angle) / 2;
		const longest = Math.max(...group.map(({ distance }) => distance));
		if (longest === 0) continue;
		const reach = longest * (parent.kind === 'root' ? 0.38 : 0.65);
		const point = (radius: number, angle: number) => ({
			x: parent.x + radius * Math.cos(angle),
			y: parent.y + radius * Math.sin(angle)
		});
		const trunkControl = point(reach * 0.53, middle - 0.25);
		const trunkEnd = point(reach, middle);
		for (const { edge, distance } of group) {
			const t = distance / longest;
			const control = interpolate(parent, trunkControl, t);
			const end = interpolate(control, interpolate(trunkControl, trunkEnd, t), t);
			edge.stem = { control, end };
			edge.control1 = interpolate(control, end, 1.45);
			edge.control2 = interpolate(end, edge.child, 0.65);
		}
	}
}

function centerBranch(folder: Entry, region: Region) {
	const members = [...folder.children];
	for (const member of members) {
		for (const child of member.children) members.push(child);
	}
	if (members.length < 4) return;

	const middle = folder.kind === 'root' ? center(region) : center(members);
	const clearance = 0.65 * Math.sqrt(area(region) / folder.weight);
	for (let step = 0; step < 10; step++) {
		const point = interpolate(middle, folder, step / 10);
		if (members.every(({ x, y }) => (x - point.x) ** 2 + (y - point.y) ** 2 >= clearance ** 2)) {
			Object.assign(folder, point);
			return;
		}
	}
}

export function layoutFolderTree(notes: readonly CatalogNote[], aspectRatio = 1.6) {
	const root = catalogHierarchy(notes);
	const height = 1000;
	const width = height * (Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 1.6);
	const nodes: FolderTreeNode[] = [];
	const edges: FolderTreeEdge[] = [];
	let seed = 0x811c9dc5;
	const random = () => {
		seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
		return seed / 0x100000000;
	};
	const boundary = [
		{ x: 0, y: 0 },
		{ x: width, y: 0 },
		{ x: width, y: height },
		{ x: 0, y: height }
	];

	function place(folder: Entry, region: Region) {
		const origin = center(region);
		if (!folder.children.length) {
			Object.assign(folder, origin);
			return;
		}
		const directNotes = folder.children.filter((entry) => entry.kind === 'note');
		const scatter = [folder, ...directNotes].map((entry) => ({
			weight: entry === folder ? folderWeight : 1,
			occupy(cell: Region) {
				const point = interpolate(
					center(cell),
					cell[Math.floor(random() * cell.length)],
					0.15 + 0.28 * random()
				);
				entry.x = point.x;
				entry.y = point.y;
			}
		}));
		const patches: Patch[] = [
			{
				weight: directNotes.length + folderWeight,
				occupy: (area) => partition(area, scatter, random, origin)
			}
		];
		for (const child of folder.children) {
			if (child.kind !== 'folder') continue;
			patches.push({
				weight: child.weight,
				occupy(cell) {
					const middle = center(cell);
					const fill = child.depth === 1 ? 0.81 : 0.92;
					place(
						child,
						cell.map((p) => interpolate(middle, p, fill))
					);
				}
			});
		}
		partition(region, patches, random, origin);
		if (folder.depth <= 1) centerBranch(folder, region);
		if (directNotes.length > 3) {
			const phase = folder.id.length * 2.4;
			for (const note of directNotes) {
				const angle = Math.atan2(note.y - folder.y, note.x - folder.x);
				const scale = 0.77 + 0.1 * Math.sin(2 * angle + phase) + 0.08 * Math.cos(3 * angle - phase);
				Object.assign(note, interpolate(folder, note, scale));
			}
		}
	}

	place(root, boundary);
	function collect(entry: Entry) {
		const { children, weight, ...node } = entry;
		nodes.push(node);
		const childrenEdges: FolderTreeEdge[] = [];
		for (const child of children) {
			const end = collect(child);
			const control1 = interpolate(node, end, 0.32);
			const control2 = interpolate(node, end, 0.7);
			const bend = (random() - 0.5) * 0.22;
			control1.x -= (end.y - node.y) * bend;
			control1.y += (end.x - node.x) * bend;
			const edge = { parent: node, child: end, control1, control2 };
			edges.push(edge);
			childrenEdges.push(edge);
		}
		routeFolderBranches(node, childrenEdges);
		return node;
	}
	collect(root);
	return { width, height, nodes, edges };
}
