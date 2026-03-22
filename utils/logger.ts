export type PerformanceEntry = {
  action: string;
  durationMs: number;
  context?: string;
};

export type FrameworkCounters = {
  questionsCreated: number;
  answersCreated: number;
  mutationsExecuted: number;
  errors: string[];
};

export class FrameworkLogger {
  private readonly slowThresholdMs: number;
  private readonly performanceEntries: PerformanceEntry[] = [];
  private readonly counters: FrameworkCounters = {
    questionsCreated: 0,
    answersCreated: 0,
    mutationsExecuted: 0,
    errors: []
  };

  public constructor(slowThresholdMs = 2_000) {
    this.slowThresholdMs = slowThresholdMs;
  }

  public incrementQuestions(count = 1): void {
    this.counters.questionsCreated += count;
  }

  public incrementAnswers(count = 1): void {
    this.counters.answersCreated += count;
  }

  public incrementMutations(count = 1): void {
    this.counters.mutationsExecuted += count;
  }

  public recordError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.counters.errors.push(message);
  }

  public recordTiming(action: string, durationMs: number, context?: string): void {
    this.performanceEntries.push({ action, durationMs, context });

    if (durationMs > this.slowThresholdMs) {
      const suffix = context ? ` (${context})` : '';
      console.warn(`[slow-operation] ${action}${suffix} took ${durationMs.toFixed(0)}ms`);
    }
  }

  public getSummary(): { counters: FrameworkCounters; performanceEntries: PerformanceEntry[] } {
    return {
      counters: { ...this.counters, errors: [...this.counters.errors] },
      performanceEntries: [...this.performanceEntries]
    };
  }

  public printSummary(): void {
    const summary = this.getSummary();
    console.log(JSON.stringify(summary, null, 2));
  }
}
