import fs from 'fs';
import { log, box, info, warn } from '../colors';
import { TaskBus, type TaskRecord } from '../task-bus';
import { parseFlags } from '../arg-utils';

/**
 * `yuva bench` — agent-performance KPIs computed from the task bus.
 *
 * This is the measurement half of the evaluation framework in
 * docs/eval-plan.md: it reads the swarm run that just happened (task records
 * + the JSONL event log) and reports task success, first-pass rate, rejection
 * recovery and timing. It is a pure read — it never writes to the bus, so it
 * cannot perturb the run it measures.
 *
 * Terminology (matches the bus statuses):
 * - verified  = the orchestrator's gates passed → SUCCESS
 * - done      = worker finished, awaiting verification → IN PROGRESS
 * - failed    = gave up → FAILURE
 * - rejected  = gates failed once; the task went back to pending (an event,
 *               not a status — rejected tasks end up verified or failed)
 */

interface BenchEvent {
  timestamp?: string;
  type?: string;
  taskId?: string;
  [key: string]: unknown;
}

interface RoleStats {
  total: number;
  verified: number;
  failed: number;
  firstPass: number;
}

interface BenchReport {
  label: string | null;
  generatedAt: string;
  totals: { tasks: number; byStatus: Record<string, number> };
  /** verified / all tasks — how much of the plan actually landed. */
  completionRate: number | null;
  /** verified / (verified + failed) — of the tasks that finished, how many succeeded. */
  successRate: number | null;
  /** verified on the first claim / all verified — quality without rework. */
  firstPassRate: number | null;
  rejections: {
    events: number;
    tasks: number;
    recovered: number;
    /** rejected tasks that later reached verified / all rejected tasks. */
    recoveryRate: number | null;
  };
  conflicts: number;
  /** createdAt → completedAt on verified tasks (includes queue time). */
  avgLeadTimeMs: number | null;
  /** last claimedAt → completedAt on verified tasks (pure execution time). */
  avgExecTimeMs: number | null;
  byRole: Record<string, RoleStats>;
}

function readEvents(eventsFile: string): BenchEvent[] {
  const events: BenchEvent[] = [];
  // The bus rotates the log to .old when it grows past the cap — read the
  // rotated half first so the order stays roughly chronological.
  for (const file of [eventsFile + '.old', eventsFile]) {
    let raw: string;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      try {
        events.push(JSON.parse(line));
      } catch {
        // A torn write mid-append is possible; a lost line must not lose the report.
      }
    }
  }
  return events;
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function computeBenchReport(
  tasks: TaskRecord[],
  events: BenchEvent[],
  { label = null }: { label?: string | null } = {}
): BenchReport {
  const byStatus: Record<string, number> = {};
  for (const task of tasks) {
    byStatus[task.status] = (byStatus[task.status] || 0) + 1;
  }

  const verified = tasks.filter(t => t.status === 'verified');
  const failed = tasks.filter(t => t.status === 'failed');
  const firstPass = verified.filter(t => t.attempts <= 1);

  const rejectedEvents = events.filter(e => e.type === 'task.rejected');
  const rejectedTaskIds = new Set(rejectedEvents.map(e => String(e.taskId)));
  const taskById = new Map(tasks.map(t => [t.id, t]));
  let recovered = 0;
  for (const id of rejectedTaskIds) {
    const task = taskById.get(id);
    if (task && task.status === 'verified') recovered++;
  }

  const leadTimes: number[] = [];
  const execTimes: number[] = [];
  for (const task of verified) {
    if (task.completedAt && task.createdAt) {
      const lead = Date.parse(task.completedAt) - Date.parse(task.createdAt);
      if (Number.isFinite(lead) && lead >= 0) leadTimes.push(lead);
    }
    if (task.completedAt && task.claimedAt) {
      const exec = Date.parse(task.completedAt) - Date.parse(task.claimedAt);
      if (Number.isFinite(exec) && exec >= 0) execTimes.push(exec);
    }
  }

  const byRole: Record<string, RoleStats> = {};
  for (const task of tasks) {
    const role = task.role || 'any';
    const stats = byRole[role] || (byRole[role] = { total: 0, verified: 0, failed: 0, firstPass: 0 });
    stats.total++;
    if (task.status === 'verified') {
      stats.verified++;
      if (task.attempts <= 1) stats.firstPass++;
    }
    if (task.status === 'failed') stats.failed++;
  }

  const finished = verified.length + failed.length;
  return {
    label,
    generatedAt: new Date().toISOString(),
    totals: { tasks: tasks.length, byStatus },
    completionRate: tasks.length ? verified.length / tasks.length : null,
    successRate: finished ? verified.length / finished : null,
    firstPassRate: verified.length ? firstPass.length / verified.length : null,
    rejections: {
      events: rejectedEvents.length,
      tasks: rejectedTaskIds.size,
      recovered,
      recoveryRate: rejectedTaskIds.size ? recovered / rejectedTaskIds.size : null,
    },
    conflicts: events.filter(e => e.type === 'task.conflict').length,
    avgLeadTimeMs: average(leadTimes),
    avgExecTimeMs: average(execTimes),
    byRole,
  };
}

function pct(value: number | null): string {
  return value === null ? 'n/a' : `${(value * 100).toFixed(1)}%`;
}

function duration(ms: number | null): string {
  if (ms === null) return 'n/a';
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function printReport(report: BenchReport): void {
  box('Yuva AI - Bench Report');
  if (report.label) info(`Run label: ${report.label}`);

  const statuses = Object.entries(report.totals.byStatus)
    .map(([status, count]) => `${status} ${count}`)
    .join(', ');
  log(`Tasks: ${report.totals.tasks}  (${statuses || 'none'})`, 'bright');
  log('');
  log(`  Completion rate   ${pct(report.completionRate)}   (verified / all tasks)`);
  log(`  Success rate      ${pct(report.successRate)}   (verified / verified+failed)`);
  log(`  First-pass rate   ${pct(report.firstPassRate)}   (verified on the first claim)`);
  log(`  Recovery rate     ${pct(report.rejections.recoveryRate)}   (${report.rejections.recovered}/${report.rejections.tasks} rejected tasks later verified)`);
  log(`  File conflicts    ${report.conflicts}`);
  log(`  Avg lead time     ${duration(report.avgLeadTimeMs)}   (task added → verified work completed)`);
  log(`  Avg exec time     ${duration(report.avgExecTimeMs)}   (claimed → completed)`);

  const roles = Object.entries(report.byRole);
  if (roles.length) {
    log('');
    log('By role:', 'bright');
    for (const [role, stats] of roles) {
      log(`  ${role.padEnd(10)} total ${stats.total}, verified ${stats.verified}, first-pass ${stats.firstPass}, failed ${stats.failed}`);
    }
  }

  log('');
  info('Cost per task: yuva tokens project.  Methodology + scoring: docs/eval-plan.md');
  info('Machine-readable history: yuva bench --json --label "<run name>" >> bench-history.jsonl');
}

async function benchCommand(args: string[] = []): Promise<void> {
  const { flags } = parseFlags(args, { booleans: ['json'] });
  const bus = new TaskBus(process.cwd());

  if (!bus.exists()) {
    warn('No swarm bus found — bench measures a swarm run. Start one with: yuva swarm init');
    return;
  }

  const label = flags.label && flags.label !== true ? String(flags.label) : null;
  const report = computeBenchReport(bus.listTasks(), readEvents(bus.eventsFile), { label });

  if (flags.json) {
    process.stdout.write(JSON.stringify(report) + '\n');
    return;
  }
  printReport(report);
}

/* Callable default export that also carries named properties, matching the
 * command-module shape used across lib/commands/. */
const _benchCommand = Object.assign(benchCommand, { computeBenchReport });
export = _benchCommand;
