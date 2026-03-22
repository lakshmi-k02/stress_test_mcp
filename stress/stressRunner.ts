import { FrameworkLogger } from '../utils/logger';
import { Timer } from '../utils/timer';
import { MutationEngine } from './mutationEngine';

export class StressRunner {
  public constructor(
    private readonly mutationEngine: MutationEngine,
    private readonly logger: FrameworkLogger
  ) {}

  public async run(iterations: number): Promise<void> {
    for (let index = 0; index < iterations; index += 1) {
      try {
        const { durationMs, result } = await Timer.measure(async () => this.mutationEngine.runRandomMutation());
        this.logger.recordTiming('mutation execution time', durationMs, `${result}-${index + 1}`);
      } catch (error) {
        this.logger.recordError(error);
      }
    }
  }
}
