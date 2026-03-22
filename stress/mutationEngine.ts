import path from 'node:path';
import { faker } from '@faker-js/faker';
import { type SurveyDesignerPage } from '../pages/surveyDesigner.page';
import { FrameworkLogger } from '../utils/logger';
import { randomInt, randomItem } from '../utils/random';

export const MUTATION_TYPES = [
  'ADD_QUESTION',
  'DELETE_QUESTION',
  'ADD_ANSWER',
  'DELETE_ANSWER',
  'EDIT_QUESTION',
  'UPLOAD_IMAGE',
  'REMOVE_IMAGE',
  'ADD_LOGIC',
  'REMOVE_LOGIC',
  'REORDER_QUESTION'
] as const;

export type MutationType = (typeof MUTATION_TYPES)[number];

export class MutationEngine {
  private readonly imageFixture = path.resolve(process.cwd(), 'fixtures/images/sample-upload.png');

  public constructor(
    private readonly designerPage: SurveyDesignerPage,
    private readonly logger: FrameworkLogger
  ) {}

  public async runRandomMutation(): Promise<MutationType> {
    const action = randomItem([...MUTATION_TYPES]);
    const questionCount = Math.max(await this.designerPage.getQuestionCount(), 1);
    const questionIndex = randomInt(0, questionCount - 1);

    switch (action) {
      case 'ADD_QUESTION':
        await this.designerPage.addQuestion();
        await this.designerPage.editQuestionText(questionCount, faker.lorem.sentence());
        break;
      case 'DELETE_QUESTION':
        if (questionCount > 1) {
          await this.designerPage.deleteQuestion(questionIndex);
        }
        break;
      case 'ADD_ANSWER':
        await this.designerPage.addAnswer(questionIndex);
        await this.designerPage.editAnswerText(questionIndex, Math.max((await this.designerPage.getAnswerCount(questionIndex)) - 1, 0), faker.lorem.words(4));
        break;
      case 'DELETE_ANSWER': {
        const answerCount = await this.designerPage.getAnswerCount(questionIndex);
        if (answerCount > 1) {
          await this.designerPage.deleteAnswer(questionIndex, randomInt(0, answerCount - 1));
        }
        break;
      }
      case 'EDIT_QUESTION':
        await this.designerPage.editQuestionText(questionIndex, faker.lorem.sentence({ min: 5, max: 12 }));
        break;
      case 'UPLOAD_IMAGE':
        if ((await this.designerPage.getAnswerCount(questionIndex)) === 0) {
          await this.designerPage.addAnswer(questionIndex);
        }
        await this.designerPage.uploadAnswerImage(questionIndex, 0, this.imageFixture);
        break;
      case 'REMOVE_IMAGE':
        if ((await this.designerPage.getAnswerCount(questionIndex)) > 0) {
          await this.designerPage.removeAnswerImage(questionIndex, 0);
        }
        break;
      case 'ADD_LOGIC':
        await this.designerPage.addLogicRule(questionIndex, 0, Math.min(questionCount, questionIndex + 2), 'jump');
        break;
      case 'REMOVE_LOGIC':
        await this.designerPage.removeLogicRule(questionIndex);
        break;
      case 'REORDER_QUESTION':
        if (questionCount > 1) {
          await this.designerPage.reorderQuestion(questionIndex, questionIndex === 0 ? 'down' : 'up');
        }
        break;
    }

    this.logger.incrementMutations();
    return action;
  }
}
