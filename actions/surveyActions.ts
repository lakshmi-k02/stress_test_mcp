import { type GeneratedSurvey } from '../generators/surveyGenerator';
import { type SurveyDesignerPage } from '../pages/surveyDesigner.page';
import { FrameworkLogger } from '../utils/logger';
import { Timer } from '../utils/timer';

export class SurveyActions {
  public constructor(
    private readonly designerPage: SurveyDesignerPage,
    private readonly logger: FrameworkLogger
  ) {}

  public async createSurvey(survey: GeneratedSurvey): Promise<void> {
    for (const [questionIndex, question] of survey.questions.entries()) {
      const { durationMs } = await Timer.measure(async () => {
        await this.designerPage.addQuestion();
        await this.designerPage.editQuestionText(questionIndex, question.text);
      });

      this.logger.incrementQuestions();
      this.logger.recordTiming('question creation time', durationMs, `question-${questionIndex + 1}`);
    }
  }
}
