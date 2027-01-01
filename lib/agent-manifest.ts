/**
 * The single source of truth for Yuva's built-in agents.
 *
 * Everything that lists, resolves, or routes agents derives from this file:
 * `yuva agent show/list` (lib/commands/agent.ts), `yuva list`
 * (lib/commands/list.ts), swarm work packages (lib/work-package.ts), and the
 * generated per-tool configs (lib/native-configs.ts). The tables in
 * template/.yuva/agents.md and template/.yuva/prompts/orchestrator.md are kept
 * in step by tests/docs-references.test.ts.
 *
 * To add an agent: add its prompt file under template/.yuva/prompts/ and one
 * entry here, then regenerate AGENTS.md (`yuva init --force`) and update the
 * two template tables the parity tests point at.
 */

export interface AgentSpec {
  /** CLI name: `yuva agent show <name>`. */
  name: string;
  /** Prompt file under template/.yuva/prompts/ (local .yuva/prompts/ overrides win). */
  file: string;
  /** One-line purpose, shown in every listing. */
  description: string;
  /**
   * Swarm role this agent's prompt is force-fed to, when set
   * (`yuva task add --role <swarmRole>`). Role names are historical and may
   * differ from the agent name (execution -> executor).
   */
  swarmRole?: string;
  /** Hidden from listings; still resolvable by name. */
  hidden?: boolean;
}

/** All built-in agents, in frontend-chain order. */
export const AGENTS: readonly AgentSpec[] = [
  {
    name: 'existingcode',
    file: 'existingcodeagent.md',
    description: 'Analyze existing codebase before making changes',
  },
  {
    name: 'requirements',
    file: 'requirementsagent.md',
    description: 'Gather and clarify project requirements',
  },
  {
    name: 'riskassessment',
    file: 'riskassessmentagent.md',
    description: 'Identify risks before development',
  },
  {
    name: 'design',
    file: 'designagent.md',
    description: 'Make design decisions and emit the design system (before planning)',
    swarmRole: 'design',
  },
  {
    name: 'planning',
    file: 'planningprompt.md',
    description: 'Design architecture and create implementation plans',
  },
  {
    name: 'execution',
    file: 'execution.md',
    description: 'Implement code step-by-step following the plan',
    swarmRole: 'executor',
  },
  {
    name: 'continuity',
    file: 'continuityagent.md',
    description: 'Resume work from last session state',
  },
  {
    name: 'tester',
    file: 'testeragent.md',
    description: 'Write and run tests, QA',
    swarmRole: 'tester',
  },
  {
    name: 'e2e',
    file: 'e2eagent.md',
    description: 'Write agent-driven behaviour tests (keyboard, focus, states)',
    swarmRole: 'e2e',
  },
  {
    name: 'visualqa',
    file: 'visualqaagent.md',
    description: 'Screenshot the UI and audit it against the design standard',
    swarmRole: 'visualqa',
  },
  {
    name: 'reviewer',
    file: 'revieweragent.md',
    description: 'Code quality audits and review',
    swarmRole: 'reviewer',
  },
  {
    name: 'security',
    file: 'securityagent.md',
    description: 'Security vulnerability analysis',
    swarmRole: 'security',
  },
  {
    name: 'debugger',
    file: 'debuggeragent.md',
    description: 'Bug investigation and fixing',
    swarmRole: 'debugger',
  },
  {
    name: 'refactor',
    file: 'refactoragent.md',
    description: 'Code improvement and cleanup',
  },
  {
    name: 'statemanager',
    file: 'statemanageragent.md',
    description: 'Update session and project state files',
  },
  {
    name: 'orchestrator',
    file: 'orchestrator.md',
    description: 'Coordinate the multi-agent workflow (internal)',
    hidden: true,
  },
];

/** Agents shown in listings (everything but `hidden` entries). */
export function visibleAgents(): readonly AgentSpec[] {
  return AGENTS.filter(a => !a.hidden);
}

/** name -> prompt file, for every agent including hidden ones. */
export const AGENT_FILES: Readonly<Record<string, string>> = Object.fromEntries(
  AGENTS.map(a => [a.name, a.file]),
);

/** name -> description, for listed (non-hidden) agents. */
export const AGENT_DESCRIPTIONS: Readonly<Record<string, string>> = Object.fromEntries(
  visibleAgents().map(a => [a.name, a.description]),
);

/** swarm role -> { agentFile, description }, for agents that serve a role. */
export const SWARM_ROLES: Readonly<Record<string, { agentFile: string; description: string }>> =
  Object.fromEntries(
    AGENTS.filter(a => a.swarmRole).map(a => [
      a.swarmRole as string,
      { agentFile: a.file, description: a.description },
    ]),
  );

/**
 * The fixed frontend chain, by agent name. The order is the point: design
 * decisions made during implementation get made as framework defaults, and
 * framework defaults are what generic UI is.
 */
export const FRONTEND_CHAIN: readonly string[] = [
  'existingcode',
  'requirements',
  'riskassessment',
  'design',
  'planning',
  'execution',
  'tester',
  'security',
  'reviewer',
  'e2e',
  'visualqa',
];
