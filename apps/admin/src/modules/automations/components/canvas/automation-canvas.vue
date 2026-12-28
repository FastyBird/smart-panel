<template>
	<div
		ref="container"
		class="automation-canvas"
		:class="{ 'automation-canvas--readonly': props.readonly, 'automation-canvas--run': props.run }"
		data-test-id="automation-canvas"
		@dragover="onDragOver"
		@drop="onDrop"
	>
		<vue-flow
			:id="flowId"
			:connection-mode="ConnectionMode.Strict"
			:is-valid-connection="isValidConnection"
			:nodes-draggable="!props.readonly"
			:nodes-connectable="!props.readonly"
			:edges-updatable="false"
			:elements-selectable="true"
			:delete-key-code="props.readonly ? null : ['Backspace', 'Delete']"
			:connect-on-click="true"
			:connection-radius="30"
			:snap-to-grid="true"
			:snap-grid="[10, 10]"
			:min-zoom="0.2"
			:max-zoom="2"
		>
			<template #node-automation="nodeProps">
				<handle
					v-for="(port, index) in portsOf(nodeProps.id, nodeProps.data.type).inputs"
					:id="port"
					:key="`in-${port}`"
					type="target"
					:position="Position.Left"
					:style="{ top: handleOffset(index, portsOf(nodeProps.id, nodeProps.data.type).inputs.length) }"
					:data-test-port="port"
					@click.stop
				/>

				<automation-node-card
					v-bind="cardOf(nodeProps.data)"
					:selected="nodeProps.selected"
					:issue="severities.nodes.get(nodeProps.id)"
					:run="runOf(nodeProps.id)"
				/>

				<template
					v-for="(port, index) in portsOf(nodeProps.id, nodeProps.data.type).outputs"
					:key="`out-${port}`"
				>
					<span
						v-if="portsOf(nodeProps.id, nodeProps.data.type).outputs.length > 1"
						:class="['automation-canvas__port-label', `automation-canvas__port-label--${edgeTone(port)}`]"
						:style="{ top: handleOffset(index, portsOf(nodeProps.id, nodeProps.data.type).outputs.length) }"
					>
						{{ portLabel(port) }}
					</span>
					<handle
						:id="port"
						type="source"
						:position="Position.Right"
						:class="`automation-canvas__handle--${edgeTone(port)}`"
						:style="{ top: handleOffset(index, portsOf(nodeProps.id, nodeProps.data.type).outputs.length) }"
						:data-test-port="port"
						@click.stop
					/>
				</template>
			</template>

			<background
				variant="dots"
				:gap="16"
				:size="1.5"
				:color="dotColor"
			/>
			<controls
				:position="props.controlsPosition"
				:show-interactive="false"
			/>
		</vue-flow>
	</div>
</template>

<script setup lang="ts">
/*
 * The ONLY file that imports the canvas library (ADR 0003, decision 1). Everything else talks plain graph
 * JSON, so the library can be replaced by rewriting this component:
 *   in:  `graph`         { version, nodes: [{ id, type, position, config }], edges: [{ id, source, source_port, target, target_port }] }
 *   out: `update:graph`  after every edit made on the canvas (a finished drag, a connection, a removal, an added node)
 */
import { computed, markRaw, nextTick, onMounted, ref, useId, watch } from 'vue';

import { Background } from '@vue-flow/background';
import { Controls } from '@vue-flow/controls';
import '@vue-flow/controls/dist/style.css';
import {
	type Connection,
	ConnectionMode,
	type Edge,
	type EdgeChange,
	Handle,
	type Node,
	type NodeChange,
	Position,
	VueFlow,
	useVueFlow,
} from '@vue-flow/core';
import '@vue-flow/core/dist/style.css';
import { useMutationObserver } from '@vueuse/core';

import { AUTOMATION_GRAPH_MAX_NODES, AUTOMATION_NODE_DRAG_MIME, type AutomationConnectionRejection } from '../../automations.constants';
import {
	type IAutomationConnectionCandidate,
	createGraphId,
	findFreePosition,
	mapIssueSeverities,
	normalizePosition,
	resolveNodePorts,
	validateConnection,
} from '../../automations.graph';
import { useAutomationNodePresentation } from '../../composables/useAutomationNodePresentation';
import { useAutomationRunPresentation } from '../../composables/useAutomationRunPresentation';
import type { IAutomationGraph, IAutomationGraphEdge, IAutomationGraphNode } from '../../store/automations.store.types';
import type { IAutomationNodeType, IAutomationNodeTypePorts } from '../../store/node-types.store.types';

import {
	DEFAULT_SOURCE_PORT,
	DEFAULT_TARGET_PORT,
	type IAutomationCanvasNodeData,
	edgeTone,
	graphStructure,
	toCanvasEdge,
	toCanvasNode,
	toGraph,
} from './automation-canvas.mapping';
import type { IAutomationCanvasProps } from './automation-canvas.types';
import type { IAutomationNodeCardProps, IAutomationNodeCardRun } from './automation-node-card.types';
import AutomationNodeCard from './automation-node-card.vue';

defineOptions({
	name: 'AutomationCanvas',
});

const props = withDefaults(defineProps<IAutomationCanvasProps>(), {
	issues: () => [],
	summaryComponent: undefined,
	nodeDomain: undefined,
	readonly: false,
	run: null,
	coveredRight: 0,
	controlsPosition: 'bottom-left',
});

const emit = defineEmits<{
	(e: 'update:graph', graph: IAutomationGraph): void;
	(e: 'select', nodeIds: string[], edgeIds: string[]): void;
	(e: 'reject', reason: AutomationConnectionRejection): void;
}>();

const { kindLabel, nodeTitle, nodeIcon, nodeSummary, portLabel } = useAutomationNodePresentation();

const { nodeRunText } = useAutomationRunPresentation();

// The size of a card, for one that is not drawn yet
const NODE_WIDTH = 220;
const NODE_HEIGHT = 76;

const flowId = `automation-canvas-${useId()}`;

const container = ref<HTMLDivElement | null>(null);

const {
	addEdges,
	addNodes,
	addSelectedNodes,
	findNode,
	fitView,
	getEdges,
	getNodes,
	getSelectedEdges,
	getSelectedNodes,
	getViewport,
	onConnect,
	onConnectEnd,
	onConnectStart,
	onEdgesChange,
	onNodesChange,
	onNodesInitialized,
	removeEdges,
	removeNodes,
	removeSelectedElements,
	screenToFlowCoordinate,
	setCenter,
	setEdges,
	setNodes,
	setViewport,
	updateNodeInternals,
} = useVueFlow(flowId);

/*
 * Node types
 */

const nodeTypesByType = computed<Map<string, IAutomationNodeType>>(
	(): Map<string, IAutomationNodeType> => new Map(props.nodeTypes.map((nodeType) => [nodeType.type, nodeType]))
);

const lookup = (type: string): IAutomationNodeType | null => nodeTypesByType.value.get(type) ?? null;

const portsOf = (id: string, type: string): IAutomationNodeTypePorts => resolveNodePorts({ id, type }, props.graph.edges, lookup);

const handleOffset = (index: number, count: number): string => `${((index + 1) / (count + 1)) * 100}%`;

// The summary a card with an admin element brings (`automationNodeCard`) instead of the generic one
const summaryOf = (data: IAutomationCanvasNodeData, nodeType: IAutomationNodeType): Partial<IAutomationNodeCardProps> => {
	const component = props.summaryComponent?.(data.type) ?? null;

	return component === null ? {} : { summaryComponent: markRaw(component), summaryProps: { nodeType, config: data.config } };
};

const cardOf = (data: IAutomationCanvasNodeData): IAutomationNodeCardProps => {
	const nodeType = lookup(data.type);

	return {
		kind: nodeType?.kind ?? null,
		kindLabel: kindLabel(nodeType?.kind ?? null),
		icon: nodeIcon(data.type, nodeType),
		title: nodeTitle(data.type, nodeType),
		summary: nodeSummary(data, nodeType),
		domain: props.nodeDomain?.(data),
		...(nodeType !== null && props.summaryComponent ? summaryOf(data, nodeType) : {}),
	};
};

/*
 * A run laid over the graph. It is only looked at here: nothing of it reaches the graph that is emitted.
 */

// Undefined without a run; null for a card the run did not reach
const runOf = (id: string): IAutomationNodeCardRun | null | undefined => {
	if (!props.run) {
		return undefined;
	}

	const overlay = props.run.overlay.nodes[id];

	return overlay ? { state: overlay.state, text: nodeRunText(overlay, props.run.ended), visits: overlay.visits } : null;
};

const takenEdges = computed<Set<string> | null>((): Set<string> | null => (props.run ? new Set(props.run.overlay.takenEdges) : null));

/*
 * The background pattern is drawn by the library from the colour it is given, where a stylesheet cannot reach it
 * (and a CSS variable does not resolve in an SVG attribute), so the Element Plus variable is read here. It is read
 * again whenever the theme class on the document changes.
 */

const readDotColor = (): string => {
	const value = getComputedStyle(container.value ?? document.documentElement)
		.getPropertyValue('--el-border-color')
		.trim();

	// Without the variable (a document without the theme) the library draws in the text colour
	return value !== '' ? value : 'currentColor';
};

const dotColor = ref<string>(readDotColor());

useMutationObserver(
	typeof document === 'undefined' ? null : document.documentElement,
	(): void => {
		dotColor.value = readDotColor();
	},
	{ attributes: true, attributeFilter: ['class', 'style'] }
);

/*
 * Issues
 */

const severities = computed(() => mapIssueSeverities(props.issues));

/*
 * Graph JSON -> library
 */

const toFlowNode = (node: IAutomationGraphNode): Node<IAutomationCanvasNodeData> => {
	const nodeType = lookup(node.type);

	return {
		...toCanvasNode(node),
		ariaLabel: `${kindLabel(nodeType?.kind ?? null)}: ${nodeTitle(node.type, nodeType)}`,
	};
};

const edgeClass = (id: string, sourcePort: string): string => {
	const issue = severities.value.edges.get(id);
	const taken = takenEdges.value === null ? null : takenEdges.value.has(id);

	return [
		'automation-canvas__edge',
		`automation-canvas__edge--${edgeTone(sourcePort)}`,
		...(issue ? [`automation-canvas__edge--${issue}`] : []),
		...(taken === null ? [] : [taken ? 'automation-canvas__edge--taken' : 'automation-canvas__edge--not-taken']),
	].join(' ');
};

const toFlowEdge = (edge: IAutomationGraphEdge): Edge => ({
	...toCanvasEdge(edge),
	type: 'smoothstep',
	class: edgeClass(edge.id, edge.source_port),
});

// The mark of a refused edge and of a taken one are part of the edge the library holds
watch([severities, takenEdges], (): void => {
	for (const edge of getEdges.value) {
		edge.class = edgeClass(edge.id, edge.sourceHandle ?? DEFAULT_SOURCE_PORT);
	}
});

/*
 * Library -> graph JSON
 */

const readGraph = (): IAutomationGraph => toGraph(props.graph.version, getNodes.value, getEdges.value);

let lastSynced = '';
let emitScheduled = false;

// The library runs `isValidConnection` on every edge it is handed, not only on the ones being drawn. A
// graph that is loaded or restored is shown as it is - what is wrong with it is the backend's to say - so
// the check stands back while edges are put on the canvas by the wrapper itself.
let placingEdges = false;

const placeEdges = (place: () => void): void => {
	placingEdges = true;

	try {
		place();
	} finally {
		placingEdges = false;
	}
};

const emitGraph = (): void => {
	if (emitScheduled) {
		return;
	}

	emitScheduled = true;

	// One edit arrives as several changes (a node and its edges, every node of a dragged selection)
	void nextTick((): void => {
		emitScheduled = false;

		const graph = readGraph();
		const serialised = JSON.stringify(graph);

		// What is told is clamped to the limit and rounded. A card dropped beyond it is put where it is stored,
		// as the echo of the graph is not patched in: it would otherwise jump there only once read again.
		for (const node of graph.nodes) {
			const existing = findNode<IAutomationCanvasNodeData>(node.id);

			if (existing && (existing.position.x !== node.position.x || existing.position.y !== node.position.y)) {
				existing.position = { ...node.position };
			}
		}

		if (serialised === lastSynced) {
			return;
		}

		lastSynced = serialised;

		emit('update:graph', graph);
	});
};

watch(
	(): IAutomationGraph => props.graph,
	(graph: IAutomationGraph): void => {
		const serialised = JSON.stringify(graph);

		if (serialised === lastSynced) {
			return;
		}

		const sameStructure = lastSynced !== '' && graphStructure(graph) === graphStructure(readGraph());

		lastSynced = serialised;

		if (sameStructure) {
			// A configuration or position changed from outside (the form, undo): patch in place, which keeps
			// the selection and the sizes the library has measured
			for (const node of graph.nodes) {
				const existing = findNode<IAutomationCanvasNodeData>(node.id);

				if (existing) {
					const next = toCanvasNode(node);

					existing.position = next.position;
					existing.data = next.data;
				}
			}

			return;
		}

		const selected = new Set(getSelectedNodes.value.map((node) => node.id));

		setNodes(graph.nodes.map(toFlowNode));
		placeEdges((): void => setEdges(graph.edges.map(toFlowEdge)));

		// The node the library is given has no `selected` field, so the selection is put back afterwards
		addSelectedNodes(getNodes.value.filter((node) => selected.has(node.id)));
	},
	{ deep: true, immediate: true }
);

// The handles of a card come from the catalogue; when it arrives late the library has to measure them again
watch(nodeTypesByType, (): void => {
	void nextTick((): void => {
		updateNodeInternals();
	});
});

/*
 * Connection validation. The library default lets a source handle connect to another source handle, so the
 * mode is strict, and every candidate is checked against what the backend would refuse.
 */

let lastRejection: AutomationConnectionRejection | null = null;
let connectedInGesture = false;

const toCandidate = (connection: Connection): IAutomationConnectionCandidate => ({
	source: connection.source,
	source_port: connection.sourceHandle ?? DEFAULT_SOURCE_PORT,
	target: connection.target,
	target_port: connection.targetHandle ?? DEFAULT_TARGET_PORT,
});

const checkConnection = (candidate: IAutomationConnectionCandidate): AutomationConnectionRejection | null =>
	validateConnection(readGraph(), candidate, lookup);

const isValidConnection = (connection: Connection): boolean => {
	if (placingEdges) {
		return true;
	}

	lastRejection = checkConnection(toCandidate(connection));

	return lastRejection === null;
};

onConnectStart((): void => {
	lastRejection = null;
	connectedInGesture = false;
});

onConnect((connection: Connection): void => {
	connectedInGesture = true;

	// `isValidConnection` has run for a drag, but this is the last line of defence for a tap-tap connection
	if (!isValidConnection(connection)) {
		return;
	}

	const candidate = toCandidate(connection);

	const id = createGraphId(
		'e',
		getEdges.value.map((edge) => edge.id)
	);

	placeEdges((): void => addEdges([toFlowEdge({ id, ...candidate })]));

	emitGraph();
});

onConnectEnd((): void => {
	// The order of `connect` and `connectEnd` is not documented; decide once both have had their turn
	setTimeout((): void => {
		if (!connectedInGesture && lastRejection !== null) {
			emit('reject', lastRejection);
		}

		lastRejection = null;
	}, 0);
});

/*
 * Change tracking
 */

onNodesChange((changes: NodeChange[]): void => {
	if (changes.some((change) => change.type === 'remove' || change.type === 'add' || (change.type === 'position' && !change.dragging))) {
		emitGraph();
	}
});

onEdgesChange((changes: EdgeChange[]): void => {
	if (changes.some((change) => change.type === 'remove' || change.type === 'add')) {
		emitGraph();
	}
});

watch(
	(): string => JSON.stringify([getSelectedNodes.value.map((node) => node.id), getSelectedEdges.value.map((edge) => edge.id)]),
	(): void => {
		emit(
			'select',
			getSelectedNodes.value.map((node) => node.id),
			getSelectedEdges.value.map((edge) => edge.id)
		);
	}
);

/*
 * Initial view: the whole graph.
 */

// An empty canvas has nothing to show: the first card added to it must not make the view jump
let viewInitialised = props.graph.nodes.length === 0;

onNodesInitialized((): void => {
	if (viewInitialised) {
		return;
	}

	viewInitialised = true;

	// Never beyond full size: a flow of one or two cards would otherwise fill the whole canvas
	void fitView({ maxZoom: 1, padding: 0.15 });
});

/*
 * Adding nodes: dragged from the palette (HTML5 drag and drop, which a touch does not start) or added by
 * a tap on a palette item, which puts the card in the middle of what is visible.
 */

// A card added by a tap must not land on top of another one
// The size of the new card is not known before it is drawn, so the largest card drawn so far stands in for it
const freePosition = (position: { x: number; y: number }): { x: number; y: number } => {
	const occupied = getNodes.value.map((node) => ({
		x: node.position.x,
		y: node.position.y,
		width: node.dimensions.width || NODE_WIDTH,
		height: node.dimensions.height || NODE_HEIGHT,
	}));

	return findFreePosition(position, occupied, {
		width: Math.max(NODE_WIDTH, ...occupied.map((area) => area.width)),
		height: Math.max(NODE_HEIGHT, ...occupied.map((area) => area.height)),
	});
};

const addNode = (type: string, position?: { x: number; y: number }): string | null => {
	if (props.readonly || lookup(type) === null) {
		return null;
	}

	if (getNodes.value.length >= AUTOMATION_GRAPH_MAX_NODES) {
		emit('reject', 'limit');

		return null;
	}

	let target = position;

	if (!target) {
		const rect = container.value?.getBoundingClientRect();

		target = screenToFlowCoordinate({
			x: (rect?.left ?? 0) + (rect?.width ?? 0) / 2 - NODE_WIDTH / 2,
			y: (rect?.top ?? 0) + (rect?.height ?? 0) / 2 - NODE_HEIGHT / 2,
		});
	}

	const id = createGraphId(
		'n',
		getNodes.value.map((node) => node.id)
	);

	addNodes([toFlowNode({ id, type, position: position ? normalizePosition(target) : freePosition(target), config: {} })]);

	emitGraph();

	// The new card is what the user wants to configure next
	void nextTick((): void => {
		const added = findNode(id);

		if (added) {
			removeSelectedElements();
			addSelectedNodes([added]);
		}
	});

	return id;
};

const onDragOver = (event: DragEvent): void => {
	if (props.readonly || !event.dataTransfer?.types.includes(AUTOMATION_NODE_DRAG_MIME)) {
		return;
	}

	event.preventDefault();
	event.dataTransfer.dropEffect = 'copy';
};

const onDrop = (event: DragEvent): void => {
	const type = event.dataTransfer?.getData(AUTOMATION_NODE_DRAG_MIME);

	if (props.readonly || !type) {
		return;
	}

	event.preventDefault();

	addNode(type, screenToFlowCoordinate({ x: event.clientX, y: event.clientY }));
};

const removeSelected = (): void => {
	if (props.readonly) {
		return;
	}

	// Removing a node also removes the edges attached to it (the library does that)
	removeEdges(getSelectedEdges.value);
	removeNodes(getSelectedNodes.value);
};

const removeNode = (id: string): void => {
	if (!props.readonly) {
		removeNodes([id]);
	}
};

const clearSelection = (): void => {
	removeSelectedElements();
};

const focusNode = (id: string): void => {
	const node = findNode(id);

	if (!node) {
		return;
	}

	removeSelectedElements();
	addSelectedNodes([node]);

	const zoom = Math.max(getViewport().zoom, 0.75);

	// Centred in the part of the canvas that is not covered
	void setCenter(
		node.position.x + (node.dimensions.width || NODE_WIDTH) / 2 + props.coveredRight / 2 / zoom,
		node.position.y + (node.dimensions.height || NODE_HEIGHT) / 2,
		{
			zoom,
			duration: 200,
		}
	);
};

/**
 * Brings a node back into view when it is cut off - which happens to a card near the right edge once the
 * panel with its form opens beside the canvas and takes that room.
 */
const revealNode = (id: string): void => {
	const node = findNode(id);
	const rect = container.value?.getBoundingClientRect();

	if (!node || !rect || rect.width === 0 || rect.height === 0) {
		return;
	}

	const margin = 24;
	const viewport = getViewport();

	const left = node.position.x * viewport.zoom + viewport.x;
	const top = node.position.y * viewport.zoom + viewport.y;
	const right = left + (node.dimensions.width || NODE_WIDTH) * viewport.zoom;
	const bottom = top + (node.dimensions.height || NODE_HEIGHT) * viewport.zoom;

	let dx = 0;
	let dy = 0;

	// What lies over the right edge of the canvas takes its room, as a panel beside it does
	const width = rect.width - props.coveredRight;

	if (right > width - margin) dx = width - margin - right;
	if (left + dx < margin) dx = margin - left;
	if (bottom > rect.height - margin) dy = rect.height - margin - bottom;
	if (top + dy < margin) dy = margin - top;

	if (dx !== 0 || dy !== 0) {
		void setViewport({ x: viewport.x + dx, y: viewport.y + dy, zoom: viewport.zoom }, { duration: 150 });
	}
};

onMounted((): void => {
	dotColor.value = readDotColor();
});

// A block dragged out of the palette by touch (a long press): added where the finger lifted, when that is over the
// visible canvas. Returns the id of the new node, or null when it was dropped elsewhere (over what lies on the right
// edge, too) or the canvas cannot be edited
const addNodeAt = (type: string, clientX: number, clientY: number): string | null => {
	const bounds = container.value?.getBoundingClientRect();

	if (!bounds || props.readonly) {
		return null;
	}

	const right = bounds.right - props.coveredRight;

	if (clientX < bounds.left || clientX > right || clientY < bounds.top || clientY > bounds.bottom) {
		return null;
	}

	return addNode(type, screenToFlowCoordinate({ x: clientX, y: clientY }));
};

defineExpose({
	addNode,
	addNodeAt,
	removeNode,
	removeSelected,
	clearSelection,
	focusNode,
	revealNode,
	checkConnection,
	getGraph: readGraph,
	fitView: (): void => {
		void fitView();
	},
	getViewport: (): { x: number; y: number; zoom: number } => ({ ...getViewport() }),
});
</script>

<style lang="scss">
/*
 * Not scoped: the library renders its own DOM. Everything is nested under `.automation-canvas`.
 * `@vue-flow/core/dist/theme-default.css` is deliberately NOT imported; the rules below replace it and bind
 * every colour to an Element Plus CSS variable, so the `dark` class on <html> is all dark mode needs.
 */
.automation-canvas {
	--automation-canvas-line: var(--el-text-color-placeholder);

	position: relative;
	width: 100%;
	height: 100%;
	min-height: 0;
	background-color: var(--el-fill-color-lighter);

	.vue-flow__node-automation {
		border-radius: 8px;
		cursor: grab;

		&.dragging {
			cursor: grabbing;
		}

		&:focus-visible {
			outline: 2px solid var(--el-color-primary);
			outline-offset: 3px;
		}
	}

	.vue-flow__handle {
		box-sizing: border-box;
		width: 10px;
		height: 10px;
		border: 2px solid var(--automation-canvas-line);
		border-radius: 50%;
		background-color: var(--el-bg-color);

		// A bigger hit area for fingers without changing how the handle looks
		&::after {
			position: absolute;
			inset: -12px;
			content: '';
		}

		&.connectable {
			cursor: crosshair;
		}

		&.connecting,
		&.connectionindicator:hover {
			border-color: var(--el-color-primary);
			background-color: var(--el-color-primary);
		}

		&.valid {
			border-color: var(--el-color-success);
			background-color: var(--el-color-success);
		}
	}

	// Outside the card, over the line that leaves the port
	&__port-label {
		position: absolute;
		left: calc(100% + 9px);
		transform: translateY(calc(-100% - 2px));
		color: var(--el-text-color-secondary);
		font-size: 11px;
		font-weight: 600;
		line-height: 12px;
		white-space: nowrap;
		pointer-events: none;

		&--positive {
			color: var(--fb-status-ok-text);
		}

		&--negative {
			color: var(--fb-status-danger-text);
		}
	}

	.vue-flow__edge-path,
	.vue-flow__connection-path {
		fill: none;
		stroke: var(--automation-canvas-line);
		stroke-width: 2;
	}

	// The wider invisible stroke the library adds for hit testing, made finger sized
	.vue-flow__edge-interaction {
		stroke-width: 24;
	}

	&__edge--warning .vue-flow__edge-path {
		stroke: var(--el-color-warning);
		stroke-dasharray: 6 4;
	}

	&__edge--error .vue-flow__edge-path {
		stroke: var(--el-color-danger);
		stroke-dasharray: 6 4;
	}

	// A run laid over the graph: the edges it went along stand out, the others step back
	&__edge--taken .vue-flow__edge-path {
		stroke: var(--el-color-primary);
		stroke-width: 3;
	}

	&__edge--not-taken .vue-flow__edge-path {
		opacity: 0.35;
	}

	.vue-flow__edge.selected .vue-flow__edge-path,
	.vue-flow__edge:focus-visible .vue-flow__edge-path {
		stroke: var(--el-color-primary);
		stroke-width: 3;
	}

	.vue-flow__selection,
	.vue-flow__nodesselection-rect {
		border: 1px dashed var(--el-color-primary);
		background-color: var(--el-color-primary-light-9);
		opacity: 0.6;
	}

	.vue-flow__controls {
		overflow: hidden;
		border: 1px solid var(--el-border-color-lighter);
		border-radius: var(--el-border-radius-base);
		box-shadow: none;
	}

	.vue-flow__controls-button {
		box-sizing: border-box;
		width: 32px;
		height: 32px;
		padding: 0;
		border: none;
		border-bottom: 1px solid var(--el-border-color-lighter);
		background-color: var(--el-bg-color);
		color: var(--el-text-color-regular);
		cursor: pointer;

		&:last-child {
			border-bottom: none;
		}

		&:hover {
			background-color: var(--el-fill-color);
		}

		svg {
			max-width: 14px;
			max-height: 14px;
			fill: currentcolor;
		}

		@media (pointer: coarse) {
			width: 40px;
			height: 40px;
		}
	}

	&--readonly {
		.vue-flow__node-automation {
			cursor: default;
		}

		.vue-flow__handle {
			pointer-events: none;
		}
	}
}
</style>
