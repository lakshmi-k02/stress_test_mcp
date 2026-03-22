import path from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import { getTestCredentials } from '../utils/testData';

const credentials = getTestCredentials();

export interface CustomQuestionInput {
  questionText: string;
  answers: string[];
  questionType?: 'single' | 'multi';
  imagePaths?: string[];
}

function visible(locator: Locator): Locator {
  return locator.first();
}

async function clickIfVisible(locator: Locator): Promise<boolean> {
  if (!(await locator.count())) {
    return false;
  }

  if (!(await locator.first().isVisible().catch(() => false))) {
    return false;
  }

  await locator.first().click();
  return true;
}

export async function loginIfNeeded(page: Page): Promise<void> {
  await page.goto('/');

  const emailInput = page.getByRole('textbox', { name: /e-?mail address/i });
  if (!(await emailInput.isVisible().catch(() => false))) {
    return;
  }

  if (!credentials.email || !credentials.password) {
    throw new Error('Missing MakeOpinion credentials in data/test-data.json.');
  }

  await emailInput.fill(credentials.email);
  await page.getByRole('textbox', { name: /password/i }).fill(credentials.password);
  await page.getByRole('button', { name: /login/i }).click();
  await expect(page.getByRole('button', { name: /start a project/i })).toBeVisible({ timeout: 30_000 });
}

export async function createProjectAndOpenDesigner(page: Page, projectName: string): Promise<void> {
  await loginIfNeeded(page);

  await page.getByRole('button', { name: /start a project/i }).click();
  await expect(page.getByRole('textbox', { name: /please insert name/i })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('textbox', { name: /please insert name/i }).fill(projectName);
  await page.getByRole('button', { name: /create project/i }).click();

  await expect(page.getByRole('button', { name: /^200$/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /^200$/ }).click();

  const continueButton = page.getByRole('button', { name: /continue/i });
  await continueButton.click();
  await continueButton.click();

  await expect(page.getByRole('button', { name: /edit screening criteria/i })).toBeVisible({ timeout: 60_000 });
}

export async function openQuestionManager(page: Page): Promise<void> {
  await page.getByRole('button', { name: /edit screening criteria/i }).click();
  await expect(page.getByRole('heading', { name: /manage audience screening questions/i })).toBeVisible({ timeout: 20_000 });
}

export async function startNewQuestion(page: Page): Promise<void> {
  await openQuestionManager(page);
  await page.getByRole('link', { name: /create new question/i }).click();
  await page.getByRole('button', { name: /create new question/i }).click();
  await expect(page.getByRole('textbox', { name: /question text/i })).toBeVisible({ timeout: 20_000 });
}

async function ensureQuestionType(page: Page, target: 'single' | 'multi'): Promise<void> {
  const matcher = target === 'multi' ? /multi choice/i : /single choice/i;
  const typeButton = visible(page.locator('button').filter({ hasText: /choice/i }));

  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (matcher.test((await typeButton.innerText()).trim())) {
      return;
    }

    await typeButton.click();
  }

  if (!matcher.test((await typeButton.innerText()).trim())) {
    throw new Error(`Unable to switch question type to ${target}.`);
  }
}

async function answerTextboxAt(page: Page, index: number): Promise<Locator> {
  const inputs = page.getByRole('textbox', { name: /answer text/i });

  while ((await inputs.count()) <= index) {
    await page.getByRole('link', { name: /add answer/i }).click();
  }

  return inputs.nth(index);
}

async function deleteExtraAnswers(page: Page, keepCount: number): Promise<void> {
  const inputs = page.getByRole('textbox', { name: /answer text/i });

  while ((await inputs.count()) > keepCount) {
    const lastRow = inputs.nth((await inputs.count()) - 1).locator('xpath=ancestor::*[contains(@class,"custom_screener_input") or contains(@class,"answer_module_list")][1]');
    const deleteLink = lastRow.locator('a.answer_module_delete, a').filter({ hasText: /delete/i }).first();

    if (!(await deleteLink.count())) {
      break;
    }

    await deleteLink.click({ force: true });
    await page.waitForTimeout(300);
  }
}

async function attachImageToAnswer(page: Page, answerIndex: number, imagePath: string): Promise<void> {
  const answerInput = await answerTextboxAt(page, answerIndex);
  const row = answerInput.locator('xpath=ancestor::*[contains(@class,"custom_screener_input") or contains(@class,"answer_module_list")][1]');
  const fileInput = row.locator('input[type="file"]').first();

  if (await fileInput.count()) {
    await fileInput.setInputFiles(imagePath);
    return;
  }

  const uploadButton = row.locator('[aria-label*="upload" i], [title*="upload" i], .upload-button, button, a').filter({ hasText: /upload|image|photo/i }).first();
  if (await uploadButton.count()) {
    await uploadButton.click({ force: true });
    await page.locator('input[type="file"]').last().setInputFiles(imagePath);
    return;
  }

  throw new Error(`No image upload control found for answer ${answerIndex + 1}.`);
}

export async function createCustomQuestion(page: Page, input: CustomQuestionInput): Promise<void> {
  await startNewQuestion(page);
  await ensureQuestionType(page, input.questionType ?? 'multi');

  await page.getByRole('textbox', { name: /question text/i }).fill(input.questionText);

  for (const [index, answer] of input.answers.entries()) {
    const textbox = await answerTextboxAt(page, index);
    await textbox.fill(answer);

    if (input.imagePaths?.[index]) {
      await attachImageToAnswer(page, index, input.imagePaths[index]);
    }
  }

  await deleteExtraAnswers(page, input.answers.length);

  await page.getByRole('button', { name: /add to audience/i }).click();
  await expect(page.getByRole('button', { name: /save question to audience/i })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /save question to audience/i }).click();
  await expect(questionRow(page, input.questionText)).toBeVisible({ timeout: 30_000 });
}

export function questionRow(page: Page, questionText: string): Locator {
  return page.locator('button').filter({ hasText: questionText }).first();
}

export async function openQuestionDetails(page: Page, questionText: string): Promise<void> {
  await questionRow(page, questionText).click();
  await expect(page.getByText(new RegExp(questionText, 'i')).first()).toBeVisible({ timeout: 10_000 });
}

export async function saveQuestionEdits(page: Page): Promise<void> {
  await clickIfVisible(page.getByRole('button', { name: /save changes/i }));
  await clickIfVisible(page.getByRole('button', { name: /apply changes/i }));
}

export async function deleteQuestion(page: Page, questionText: string): Promise<void> {
  const row = questionRow(page, questionText);
  await expect(row).toBeVisible({ timeout: 20_000 });

  const rowMenu = row.locator('.questionLeftMenubtn, .survey_Dots_event, .survey_tooltip--Dots').last();
  if (await rowMenu.count()) {
    await rowMenu.click({ force: true });
  }

  const removeLink = page.locator('a, button, span').filter({ hasText: /remove question/i }).first();
  if (!(await removeLink.count())) {
    throw new Error(`No remove-question action found for "${questionText}".`);
  }

  await removeLink.click({ force: true });
  await page.locator('button').filter({ hasText: /delete|remove|confirm|yes/i }).first().click().catch(() => {});
  await expect(row).toHaveCount(0, { timeout: 20_000 });
}

export async function reorderQuestions(page: Page, sourceQuestion: string, targetQuestion: string): Promise<void> {
  const source = questionRow(page, sourceQuestion);
  const target = questionRow(page, targetQuestion);

  await expect(source).toBeVisible({ timeout: 20_000 });
  await expect(target).toBeVisible({ timeout: 20_000 });

  await source.dragTo(target).catch(async () => {
    const sourceHandle = source.locator('.questionLeftMenubtn, .survey_tooltip--Dots').first();
    await sourceHandle.dragTo(target);
  });

  await page.waitForTimeout(1_000);
}

export async function expectQuestionOrder(page: Page, expectedOrder: string[]): Promise<void> {
  const list = page.locator('button').filter({ hasText: /CUSTOM_|AGE|GENDER/i });
  await expect.poll(async () => {
    const texts = await list.allInnerTexts();
    return expectedOrder.map((text) => texts.findIndex((value) => value.includes(text)));
  }).toEqual(expectedOrder.map((_, index) => index));
}

export async function configureConditionalLogic(page: Page, triggerQuestion: string, triggerAnswer: string, targetQuestion: string): Promise<void> {
  await openQuestionDetails(page, triggerQuestion);

  const answerRow = page.locator('[class*="answer_module"]').filter({ hasText: triggerAnswer }).first();
  const answerMenu = answerRow.locator('.survey_Dots_event, .survey_tooltip--Dots').first();
  if (await answerMenu.count()) {
    await answerMenu.click({ force: true });
  }

  const logicEntry = page.locator('a, button, span').filter({ hasText: /logic|condition/i }).first();
  if (!(await logicEntry.count())) {
    throw new Error('Conditional logic UI was not available in the current question editor.');
  }

  await logicEntry.click({ force: true });

  const dialog = page.locator('[role="dialog"], .modal.show, .offcanvas.show').last();
  await expect(dialog).toBeVisible({ timeout: 15_000 });

  await dialog.locator('button, [role="combobox"]').filter({ hasText: new RegExp(triggerAnswer, 'i') }).first().click().catch(() => {});
  await dialog.locator('button, [role="combobox"]').filter({ hasText: /show/i }).first().click().catch(() => {});
  await dialog.locator('button, [role="combobox"]').filter({ hasText: new RegExp(targetQuestion, 'i') }).first().click().catch(() => {});
  await dialog.locator('button').filter({ hasText: /save|apply|done/i }).first().click();
}

export async function previewSurvey(page: Page): Promise<Page> {
  const previewButton = page.getByRole('button', { name: /test survey/i });
  await expect(previewButton).toBeVisible({ timeout: 20_000 });

  const popupPromise = page.waitForEvent('popup').catch(() => null);
  await previewButton.click();

  const popup = await popupPromise;
  if (popup) {
    await popup.waitForLoadState('domcontentloaded');
    return popup;
  }

  await page.waitForLoadState('domcontentloaded');
  return page;
}

export function fixturePath(relativePath: string): string {
  return path.resolve(__dirname, '..', relativePath);
}
