import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TaskBus } from '../lib/task-bus';
import benchCommand from '../lib/commands/bench';

const { computeBenchReport } = benchCommand;

/**
 * Drives a real TaskBus through a miniature swarm run and checks that the
 * bench KPIs come out right. Uses the bus's own API (claim/complete/verify/
 * reject) rather than hand-written records, so the test breaks if the bus's
 * bookkeeping (attempts, timestamps, events) ever changes shape.
 */
describe('bench', () => {
  let tmpDir: string;
  let bus: TaskBus;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yuva-bench-'));
    bus = new TaskBus(tmpDir);
    bus.init();
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function readEvents() {
    const raw = fs.readFileSync(bus.eventsFile, 'utf8');
    return raw.split('\n').filter(Boolean).map(line => JSON.parse(line));
  }

  it('computes success, first-pass and recovery rates from a real run', () => {
    const worker = bus.registerWorker({ role: 'executor' });

    // t1: clean first-pass success.
    const t1 = bus.addTask({ title: 'clean task', role: 'executor' });
    bus.claimTask(worker.id, 'executor');
    bus.completeTask(t1.id, { workerId: worker.id });
    bus.verifyTask(t1.id);

    // t2: rejected once, then recovered and verified (attempts = 2).
    const t2 = bus.addTask({ title: 'rework task', role: 'executor' });
    bus.claimTask(worker.id, 'executor');
    bus.completeTask(t2.id, { workerId: worker.id });
    bus.rejectTask(t2.id, 'gates failed');
    bus.claimTask(worker.id, 'executor');
    bus.completeTask(t2.id, { workerId: worker.id });
    bus.verifyTask(t2.id);

    // t3: claimed and abandoned.
    const t3 = bus.addTask({ title: 'doomed task', role: 'tester' });
    const testerWorker = bus.registerWorker({ role: 'tester' });
    bus.claimTask(testerWorker.id, 'tester');
    bus.failTask(t3.id, 'gave up', { workerId: testerWorker.id });

    // t4: never picked up.
    bus.addTask({ title: 'pending task', role: 'reviewer' });

    const report = computeBenchReport(bus.listTasks(), readEvents());

    expect(report.totals.tasks).toBe(4);
    expect(report.totals.byStatus).toMatchObject({ verified: 2, failed: 1, pending: 1 });
    expect(report.completionRate).toBeCloseTo(2 / 4);
    expect(report.successRate).toBeCloseTo(2 / 3); // 2 verified of 3 finished
    expect(report.firstPassRate).toBeCloseTo(1 / 2); // t1 yes, t2 needed rework
    expect(report.rejections.tasks).toBe(1);
    expect(report.rejections.recovered).toBe(1);
    expect(report.rejections.recoveryRate).toBe(1);
    expect(report.avgLeadTimeMs).not.toBeNull();
    expect(report.avgExecTimeMs).not.toBeNull();
    expect(report.byRole.executor).toMatchObject({ total: 2, verified: 2, firstPass: 1, failed: 0 });
    expect(report.byRole.tester).toMatchObject({ total: 1, verified: 0, failed: 1 });
  });

  it('returns null rates instead of dividing by zero on an empty bus', () => {
    const report = computeBenchReport([], []);
    expect(report.totals.tasks).toBe(0);
    expect(report.completionRate).toBeNull();
    expect(report.successRate).toBeNull();
    expect(report.firstPassRate).toBeNull();
    expect(report.rejections.recoveryRate).toBeNull();
    expect(report.avgLeadTimeMs).toBeNull();
  });

  it('carries the run label into the report for history files', () => {
    const report = computeBenchReport([], [], { label: 'B-A1-run2' });
    expect(report.label).toBe('B-A1-run2');
    // History lines are JSONL — one line, parseable.
    const line = JSON.stringify(report);
    expect(line).not.toContain('\n');
    expect(JSON.parse(line).label).toBe('B-A1-run2');
  });
});
