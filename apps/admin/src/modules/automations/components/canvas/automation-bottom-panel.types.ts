import type { IAutomationGraph, IAutomationGraphIssue } from '../../store/automations.store.types';
import type { IAutomationNodeType } from '../../store/node-types.store.types';
import type { IAutomationRun } from '../../store/runs.store.types';

export type AutomationBottomPanelTab = 'problems' | 'runs';

export interface IAutomationBottomPanelProps {
	issues: IAutomationGraphIssue[];
	runs: IAutomationRun[];
	selectedRunId?: string | null;
	runsLoading?: boolean;
	runsFailed?: boolean;
	// The graph and the catalogue the issues and the runs are about, to name their nodes
	graph: IAutomationGraph;
	nodeTypes: IAutomationNodeType[];
}
