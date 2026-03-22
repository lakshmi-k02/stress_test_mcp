import { type GeneratedLogicRule } from '../generators/questionGenerator';
import { type SurveyDesignerPage } from '../pages/surveyDesigner.page';
import { FrameworkLogger } from '../utils/logger';
import { Timer } from '../utils/timer';

export class LogicActions {
  public constructor(
    private readonly designerPage: SurveyDesignerPage,
    private readonly logger: FrameworkLogger
  ) {}

  public async applyLogic(questionIndex: number, rules: GeneratedLogicRule[]): Promise<void> {
    for (const rule of rules) {
      const { durationMs } = await Timer.measure(async () => {
        await this.designerPage.addLogicRule(
          questionIndex,
          rule.triggerAnswerIndex,
          rule.targetQuestionNumber,
          rule.type,
          rule.countryCode
        );
      });

      this.logger.recordTiming('logic editor response time', durationMs, `question-${questionIndex + 1}`);
    }
  }

  public async removeLogic(questionIndex: number): Promise<void> {
    const { durationMs } = await Timer.measure(async () => {
      await this.designerPage.removeLogicRule(questionIndex);
    });

    this.logger.recordTiming('logic editor response time', durationMs, `question-${questionIndex + 1}-remove`);
  }
}
