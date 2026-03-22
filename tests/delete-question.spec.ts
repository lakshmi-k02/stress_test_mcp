import { expect, test } from '@playwright/test';
import { createCustomQuestion, createProjectAndOpenDesigner, deleteQuestion, questionRow } from './survey-workflows.helpers';

test('Delete Question From Survey', async ({ page }) => {
  const questionText = `Delete me ${Date.now()}`;

  await createProjectAndOpenDesigner(page, `codex-delete-question-${Date.now()}`);
  await createCustomQuestion(page, {
    questionText,
    answers: ['Yes', 'No'],
    questionType: 'multi'
  });

  await expect(questionRow(page, questionText)).toBeVisible();
  await deleteQuestion(page, questionText);
  await expect(questionRow(page, questionText)).toHaveCount(0);
});
