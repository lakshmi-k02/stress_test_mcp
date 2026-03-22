import fs from 'node:fs';
import path from 'node:path';
import type { FullConfig, FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';

interface DelayMetric {
  step: string;
  durationMs: number;
  status: 'ready' | 'timed_out';
}

interface BusinessStepMetric {
  stepNumber: number;
  label: string;
  durationMs: number;
  appLatencyMs: number;
  status: 'passed' | 'failed';
  detail?: string;
}

interface BusinessReporterOptions {
  outputFolder?: string;
}

interface BusinessTestSummary {
  title: string;
  file: string;
  project: string;
  status: TestResult['status'];
  durationMs: number;
  appLatencyMs: number;
  businessSteps: BusinessStepMetric[];
  slowestStep: string;
  slowestStepMs: number;
  timedOutSteps: number;
  errorMessage?: string;
}

interface BusinessReportPayload {
  generatedAt: string;
  runStatus: FullResult['status'];
  totalDurationMs: number;
  totals: {
    tests: number;
    passed: number;
    failed: number;
    skipped: number;
    timedOut: number;
    interrupted: number;
  };
  averages: {
    testDurationMs: number;
    appLatencyMs: number;
  };
  tests: BusinessTestSummary[];
}

const DEFAULT_OUTPUT_FOLDER = 'reports/business';
export default class BusinessReporter implements Reporter {
  private readonly outputFolder: string;
  private readonly summaries: BusinessTestSummary[] = [];
  private config?: FullConfig;

  public constructor(options: BusinessReporterOptions = {}) {
    this.outputFolder = options.outputFolder ?? DEFAULT_OUTPUT_FOLDER;
  }

  public onBegin(config: FullConfig): void {
    this.config = config;
  }

  public onTestEnd(test: TestCase, result: TestResult): void {
    const metrics = this.readDelayMetrics(result);
    const businessSteps = this.readBusinessSteps(result);

    const slowestBusinessStep = businessSteps.reduce<BusinessStepMetric | null>((slowest, metric) => {
      if (!slowest || metric.appLatencyMs > slowest.appLatencyMs) {
        return metric;
      }
      return slowest;
    }, null);

    this.summaries.push({
      title: test.title,
      file: path.relative(this.config?.rootDir ?? process.cwd(), test.location.file),
      project: test.parent.project()?.name ?? 'default',
      status: result.status,
      durationMs: result.duration,
      appLatencyMs: businessSteps.reduce((total, metric) => total + metric.appLatencyMs, 0),
      businessSteps,
      slowestStep: slowestBusinessStep?.label ?? toBusinessLabel(metrics[0]?.step ?? 'No step metrics captured'),
      slowestStepMs: slowestBusinessStep?.appLatencyMs ?? 0,
      timedOutSteps: metrics.filter((metric) => metric.status === 'timed_out').length,
      errorMessage: result.error?.message
    });
  }

  public async onEnd(result: FullResult): Promise<void> {
    const outputDir = path.resolve(this.config?.rootDir ?? process.cwd(), this.outputFolder);
    fs.mkdirSync(outputDir, { recursive: true });

    const payload = this.buildPayload(result);
    fs.writeFileSync(path.join(outputDir, 'summary.json'), JSON.stringify(payload, null, 2));
    fs.writeFileSync(path.join(outputDir, 'index.html'), renderHtml(payload));
  }

  public printsToStdio(): false {
    return false;
  }

  private buildPayload(result: FullResult): BusinessReportPayload {
    const totals = {
      tests: this.summaries.length,
      passed: this.summaries.filter((summary) => summary.status === 'passed').length,
      failed: this.summaries.filter((summary) => summary.status === 'failed').length,
      skipped: this.summaries.filter((summary) => summary.status === 'skipped').length,
      timedOut: this.summaries.filter((summary) => summary.status === 'timedOut').length,
      interrupted: this.summaries.filter((summary) => summary.status === 'interrupted').length
    };

    return {
      generatedAt: new Date().toISOString(),
      runStatus: result.status,
      totalDurationMs: result.duration,
      totals,
      averages: {
        testDurationMs: average(this.summaries.map((summary) => summary.durationMs)),
        appLatencyMs: average(this.summaries.map((summary) => summary.appLatencyMs))
      },
      tests: this.summaries
    };
  }

  private readDelayMetrics(result: TestResult): DelayMetric[] {
    return this.readAttachment<DelayMetric[]>(result, 'delay-report') ?? [];
  }

  private readBusinessSteps(result: TestResult): BusinessStepMetric[] {
    return this.readAttachment<BusinessStepMetric[]>(result, 'business-step-report') ?? [];
  }

  private readAttachment<T>(result: TestResult, name: string): T | undefined {
    const attachment = result.attachments.find((item) => item.name === name);
    if (!attachment) {
      return undefined;
    }

    try {
      if (attachment.body) {
        return JSON.parse(attachment.body.toString('utf-8')) as T;
      }

      if (attachment.path && fs.existsSync(attachment.path)) {
        return JSON.parse(fs.readFileSync(attachment.path, 'utf-8')) as T;
      }
    } catch {
      return undefined;
    }

    return undefined;
  }
}

function average(values: number[]): number {
  if (!values.length) {
    return 0;
  }

  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function toBusinessLabel(step: string): string {
  return step
    .replace(/\s*\(.*\)\s*/g, '')
    .replace(/\bms\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(^\w|\s\w)/g, (match) => match.toUpperCase());
}

function formatDuration(durationMs: number): string {
  if (durationMs >= 60_000) {
    return `${(durationMs / 60_000).toFixed(1)} min`;
  }

  if (durationMs >= 1_000) {
    return `${(durationMs / 1_000).toFixed(1)} s`;
  }

  return `${durationMs} ms`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderHtml(report: BusinessReportPayload): string {
  const slowestTest = [...report.tests].sort((left, right) => right.appLatencyMs - left.appLatencyMs)[0];

  const cards = [
    { label: 'Run Status', value: report.runStatus },
    { label: 'Tests', value: String(report.totals.tests) },
    { label: 'Average App Latency', value: formatDuration(report.averages.appLatencyMs) },
    { label: 'Average Test Duration', value: formatDuration(report.averages.testDurationMs) },
    { label: 'Slowest Scenario', value: slowestTest ? `${slowestTest.title} (${formatDuration(slowestTest.appLatencyMs)})` : 'N/A' }
  ];

  const rows = report.tests
    .map((test) => {
      const stepsTable = test.businessSteps.length
        ? `
          <table class="stepsTable">
            <thead>
              <tr>
                <th>Step</th>
                <th>Status</th>
                <th>App Latency</th>
                <th>Total Elapsed</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              ${test.businessSteps
                .map(
                  (step) => `
                    <tr>
                      <td>${escapeHtml(`${step.stepNumber}. ${step.label}`)}</td>
                      <td><span class="status status-${escapeHtml(step.status)}">${escapeHtml(step.status)}</span></td>
                      <td>${escapeHtml(formatDuration(step.appLatencyMs))}</td>
                      <td>${escapeHtml(formatDuration(step.durationMs))}</td>
                      <td>${step.detail ? escapeHtml(step.detail) : '<span class="muted">None</span>'}</td>
                    </tr>
                  `
                )
                .join('')}
            </tbody>
          </table>
        `
        : '<span class="muted">No business step data captured</span>';
      const notes = [
        test.timedOutSteps ? `${test.timedOutSteps} timed out step(s)` : '',
        test.errorMessage ? shorten(test.errorMessage) : ''
      ]
        .filter(Boolean)
        .map((note) => `<div>${escapeHtml(note)}</div>`)
        .join('');

      return `
        <tr>
          <td>
            <div class="title">${escapeHtml(test.title)}</div>
            <div class="meta">${escapeHtml(test.file)} · ${escapeHtml(test.project)}</div>
          </td>
          <td><span class="status status-${escapeHtml(test.status)}">${escapeHtml(test.status)}</span></td>
          <td>${escapeHtml(formatDuration(test.appLatencyMs))}</td>
          <td>${escapeHtml(formatDuration(test.durationMs))}</td>
          <td>${stepsTable}</td>
          <td>
            <div>${escapeHtml(test.slowestStep)}</div>
            <div class="meta">${escapeHtml(formatDuration(test.slowestStepMs))}</div>
          </td>
          <td>${notes || '<span class="muted">None</span>'}</td>
        </tr>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Business Test Report</title>
  <style>
    :root {
      --bg: #f6f3eb;
      --panel: #fffdf8;
      --ink: #1f1a17;
      --muted: #6f655d;
      --line: #ded4c7;
      --accent: #0f766e;
      --warn: #b45309;
      --bad: #b42318;
      --good: #166534;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Georgia, "Times New Roman", serif;
      color: var(--ink);
      background:
        radial-gradient(circle at top left, rgba(15,118,110,0.10), transparent 25%),
        linear-gradient(180deg, #f8f5ef 0%, var(--bg) 100%);
    }
    .wrap {
      max-width: 1280px;
      margin: 0 auto;
      padding: 32px 20px 48px;
    }
    h1 {
      font-size: 2.2rem;
      margin: 0 0 8px;
    }
    .sub {
      color: var(--muted);
      margin-bottom: 24px;
    }
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 14px;
      margin-bottom: 24px;
    }
    .card, .tableWrap {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 16px;
      box-shadow: 0 10px 30px rgba(31, 26, 23, 0.05);
    }
    .card {
      padding: 18px;
    }
    .label {
      font-size: 0.85rem;
      color: var(--muted);
      margin-bottom: 8px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .value {
      font-size: 1.4rem;
      line-height: 1.2;
    }
    .tableWrap {
      overflow: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      min-width: 980px;
    }
    .stepsTable {
      min-width: 640px;
      border: 1px solid var(--line);
      border-radius: 12px;
      overflow: hidden;
      background: rgba(255,255,255,0.7);
    }
    .stepsTable th, .stepsTable td {
      padding: 10px 12px;
      font-size: 0.9rem;
    }
    th, td {
      text-align: left;
      padding: 14px 16px;
      border-bottom: 1px solid var(--line);
      vertical-align: top;
    }
    th {
      font-size: 0.9rem;
      color: var(--muted);
      background: rgba(222, 212, 199, 0.2);
    }
    .title {
      font-weight: 700;
      margin-bottom: 4px;
    }
    .meta, .muted {
      color: var(--muted);
      font-size: 0.92rem;
    }
    .pill {
      display: inline-block;
      margin: 0 8px 8px 0;
      padding: 6px 10px;
      border-radius: 999px;
      background: rgba(15,118,110,0.08);
      color: var(--accent);
      font-size: 0.9rem;
      white-space: nowrap;
    }
    .status {
      display: inline-block;
      padding: 6px 10px;
      border-radius: 999px;
      font-size: 0.9rem;
      text-transform: capitalize;
      background: rgba(111,101,93,0.1);
    }
    .status-passed { color: var(--good); background: rgba(22,101,52,0.10); }
    .status-failed, .status-timedOut, .status-interrupted { color: var(--bad); background: rgba(180,35,24,0.10); }
    .status-skipped { color: var(--warn); background: rgba(180,83,9,0.10); }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Business-Friendly Test Report</h1>
    <div class="sub">Generated ${escapeHtml(report.generatedAt)} · Focused on application latency and scenario outcomes.</div>
    <div class="cards">
      ${cards
        .map(
          (card) => `
            <div class="card">
              <div class="label">${escapeHtml(card.label)}</div>
              <div class="value">${escapeHtml(card.value)}</div>
            </div>
          `
        )
        .join('')}
    </div>
    <div class="tableWrap">
      <table>
        <thead>
          <tr>
            <th>Scenario</th>
            <th>Status</th>
            <th>App Latency</th>
            <th>Total Test Time</th>
            <th>Business Steps</th>
            <th>Slowest Point</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  </div>
</body>
</html>`;
}

function shorten(value: string, maxLength = 180): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 1)}…`;
}
