export type TimedResult<T> = {
  durationMs: number;
  result: T;
};

export class Timer {
  public static async measure<T>(operation: () => Promise<T>): Promise<TimedResult<T>> {
    const start = performance.now();
    const result = await operation();
    const durationMs = performance.now() - start;
    return { durationMs, result };
  }
}
