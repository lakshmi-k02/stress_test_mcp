import { expect, test } from '@playwright/test';
import { createCustomQuestion, createProjectAndOpenDesigner, fixturePath, questionRow } from './survey-workflows.helpers';

test('Add Question With Image Answers', async ({ page }) => {
  const questionText = 'Choose your favorite fruit';
  const answers = ['Apple', 'Banana', 'Orange'];
  const imagePaths = [
    fixturePath('fixtures/images/apple.png'),
    fixturePath('fixtures/images/banana.png'),
    fixturePath('fixtures/images/orange.png')
  ];

  await createProjectAndOpenDesigner(page, `codex-image-answer-${Date.now()}`);
  await createCustomQuestion(page, {
    questionText,
    answers,
    questionType: 'multi',
    imagePaths
  });

  const row = questionRow(page, questionText);
  await expect(row).toContainText(questionText);
  await expect(row).toContainText(/3/);
});
