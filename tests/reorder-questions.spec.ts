import { test } from '@playwright/test';
import {
  createCustomQuestion,
  createProjectAndOpenDesigner,
  expectQuestionOrder,
  reorderQuestions
} from './survey-workflows.helpers';

test('Reorder Questions', async ({ page }) => {
  const questions = ['Question 1', 'Question 2', 'Question 3'];

  await createProjectAndOpenDesigner(page, `codex-reorder-${Date.now()}`);

  for (const question of questions) {
    await createCustomQuestion(page, {
      questionText: question,
      answers: ['Option A', 'Option B', 'Option C'],
      questionType: 'multi'
    });
  }

  await reorderQuestions(page, 'Question 3', 'Question 1');
  await expectQuestionOrder(page, ['Question 3', 'Question 1', 'Question 2']);
});
