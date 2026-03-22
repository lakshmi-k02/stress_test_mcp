import { expect, test } from '@playwright/test';
import {
  configureConditionalLogic,
  createCustomQuestion,
  createProjectAndOpenDesigner,
  previewSurvey,
  questionRow
} from './survey-workflows.helpers';

test('Conditional Logic Test', async ({ page }) => {
  const q1 = 'Q1';
  const q2 = 'Q2';

  await createProjectAndOpenDesigner(page, `codex-logic-${Date.now()}`);
  await createCustomQuestion(page, {
    questionText: q1,
    answers: ['Answer A', 'Answer B'],
    questionType: 'multi'
  });
  await createCustomQuestion(page, {
    questionText: q2,
    answers: ['Option 1', 'Option 2'],
    questionType: 'multi'
  });

  await configureConditionalLogic(page, q1, 'Answer A', q2);
  await expect(questionRow(page, q1)).toBeVisible();
  await expect(questionRow(page, q2)).toBeVisible();

  const previewPage = await previewSurvey(page);
  await expect(previewPage.getByText(new RegExp(q1, 'i'))).toBeVisible();
});
