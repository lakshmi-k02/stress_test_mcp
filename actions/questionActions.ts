import { type GeneratedQuestion } from '../generators/questionGenerator';
import { type SurveyDesignerPage } from '../pages/surveyDesigner.page';
import { FrameworkLogger } from '../utils/logger';
import { Timer } from '../utils/timer';

export class QuestionActions {
  public constructor(
    private readonly designerPage: SurveyDesignerPage,
    private readonly logger: FrameworkLogger
  ) {}

  public async populateQuestion(questionIndex: number, question: GeneratedQuestion): Promise<void> {
    await this.designerPage.editQuestionText(questionIndex, question.text);

    for (const [answerIndex, answer] of question.answers.entries()) {
      const { durationMs } = await Timer.measure(async () => {
        await this.designerPage.addAnswer(questionIndex);
        await this.designerPage.editAnswerText(questionIndex, answerIndex, answer.text);

        if (answer.imagePath) {
          await this.designerPage.uploadAnswerImage(questionIndex, answerIndex, answer.imagePath);
        }
      });

      this.logger.incrementAnswers();
      this.logger.recordTiming('answer creation time', durationMs, `question-${questionIndex + 1}-answer-${answerIndex + 1}`);
    }
  }
}
