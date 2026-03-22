import { expect, test, type Locator, type Page } from '@playwright/test';
import { DashboardPage } from '../pages/dashboard.page';
import { LoginPage } from '../pages/login.page';
import { SurveyDesignerPage } from '../pages/surveyDesigner.page';
import {
  getEditExistingSurveyQuestionData,
  getStressTimingData,
  getTestCredentials,
  type CreateSurveyQuestionScenario
} from '../utils/testData';

const dataFileName = 'test-data.edit-flow.json';
const credentials = getTestCredentials(dataFileName);
const editFlowData = getEditExistingSurveyQuestionData(dataFileName);
const stressTiming = getStressTimingData(dataFileName);
const missingCredentials = !credentials.email || !credentials.password;
const settleDelayMs = Math.max(500, Number(process.env.STRESS_SETTLE_DELAY_MS ?? String(stressTiming.settleDelayMs ?? 1100)));

function logStep(message: string): void {
  console.log(`[edit-flow] ${message}`);
}

function questionEditor(page: Page): Locator {
  return page.getByRole('textbox', { name: /rich text editor\. editing area: main/i }).first();
}

function answerInputs(page: Page): Locator {
  return page.getByRole('textbox', { name: /please insert answer/i });
}

function scenarioIdToQuestionLabel(id: string): string {
  const normalized = id.trim().toLowerCase();
  const explicitLabels: Record<string, string> = {
    'single-choice': 'Single Choice',
    'multi-choice': 'Multiple Choice',
    'open-end': 'Open End',
    'information-display': 'Information Display',
    'grid-question': 'Grid Question'
  };

  return explicitLabels[normalized] ?? normalized;
}

function requiresAnswerOptions(scenarioId: CreateSurveyQuestionScenario['id']): boolean {
  return scenarioId.trim().toLowerCase() !== 'open-end';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function clickWhenReady(page: Page, locator: Locator, timeout = 30_000): Promise<void> {
  await expect(locator).toBeVisible({ timeout });
  await expect(locator).toBeEnabled({ timeout });
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  const label = (await locator.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
  if (label) {
    logStep(`clicking: ${label}`);
  } else {
    logStep('clicking element without readable label');
  }
  await locator.click({ force: true });
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(300);
}

async function ensureQuestionType(page: Page, scenarioId: CreateSurveyQuestionScenario['id']): Promise<void> {
  const targetLabel = scenarioIdToQuestionLabel(scenarioId);
  const targetMatcher = new RegExp(escapeRegExp(targetLabel), 'i');
  const typeButton = page.locator('button').filter({ hasText: /choice|open end|information display|grid question/i }).first();

  await expect(typeButton).toBeVisible({ timeout: 20_000 });
  if (targetMatcher.test((await typeButton.innerText()).trim())) {
    logStep(`question type already set to ${targetLabel}`);
    return;
  }

  logStep(`switching question type to ${targetLabel}`);
  await clickWhenReady(page, typeButton, 20_000);

  const questionTypeModal = page.locator('.sd_questionType_main_wrapper').first();
  await expect(questionTypeModal).toBeVisible({ timeout: 20_000 });

  const optionCard = questionTypeModal
    .locator('.sd_question_type_item_wrapper')
    .filter({ hasText: targetMatcher })
    .first();

  await expect(optionCard).toBeVisible({ timeout: 20_000 });
  await clickWhenReady(page, optionCard.getByRole('button', { name: /select question type/i }), 20_000);
  await expect(typeButton).toContainText(targetMatcher, { timeout: 20_000 });
  logStep(`question type confirmed: ${targetLabel}`);
}

async function openQuestionComposer(page: Page): Promise<void> {
  logStep('opening "Add to Survey" menu');
  const addToSurveyMenuButton = page.getByRole('button', { name: /add to survey/i }).first();
  await clickWhenReady(page, addToSurveyMenuButton, 30_000);

  const questionMenu = page.locator('div.MuiPopover-root ul[role="menu"], div.MuiMenu-root ul[role="menu"]').last();
  await expect(questionMenu).toBeVisible({ timeout: 15_000 });

  const questionMenuItem = questionMenu.locator('li[role="menuitem"]').filter({ hasText: /^Question$/i }).first();
  await clickWhenReady(page, questionMenuItem, 15_000);
  await expect(questionEditor(page)).toBeVisible({ timeout: 20_000 });
  logStep('question composer is visible');
}

async function addQuestionToExistingSurvey(page: Page, scenario: CreateSurveyQuestionScenario): Promise<void> {
  logStep(`starting question add: "${scenario.questionText}" [${scenario.id}]`);
  await openQuestionComposer(page);
  await ensureQuestionType(page, scenario.id);
  logStep(`filling question text: "${scenario.questionText}"`);
  await questionEditor(page).fill(scenario.questionText);

  if (requiresAnswerOptions(scenario.id)) {
    for (const [index, answer] of (scenario.answers ?? []).entries()) {
      const input = answerInputs(page).nth(index);

      if (!(await input.count())) {
        const addAnswerButton = page.getByRole('button').filter({ hasText: /add answer/i }).first();
        await clickWhenReady(page, addAnswerButton, 15_000);
      }

      await expect(answerInputs(page).nth(index)).toBeVisible({ timeout: 15_000 });
      logStep(`filling answer ${index + 1}: "${answer}"`);
      await answerInputs(page).nth(index).fill(answer);
    }
  } else {
    logStep('question type does not require answer options');
  }

  const addQuestionButton = page.getByRole('button', { name: /add question to survey/i }).first();
  logStep(`submitting question to survey: "${scenario.questionText}"`);
  await clickWhenReady(page, addQuestionButton, 20_000);
  await expect(page.getByText(new RegExp(escapeRegExp(scenario.questionText), 'i')).first()).toBeVisible({ timeout: 30_000 });
  logStep(`question added successfully: "${scenario.questionText}"`);
}

async function publishSurvey(page: Page): Promise<void> {
  logStep('starting publish flow');
  const publishSurveyButton = page.getByRole('button', { name: /publish survey|publish changes/i }).first();
  await clickWhenReady(page, publishSurveyButton, 30_000);

  const confirmPublishButton = page
    .locator(
      '#survey-gen-react-app-wrapper button.mo_glow_btn.mo_glow_primary, button.mo_glow_btn.mo_glow_primary'
    )
    .filter({ hasText: /publish/i })
    .last();
  await clickWhenReady(page, confirmPublishButton, 30_000);
  logStep('publish flow completed');
}

async function openPreview(page: Page): Promise<void> {
  logStep('starting preview flow');
  const popupPromise = page.waitForEvent('popup');
  await clickWhenReady(page, page.getByRole('button', { name: /test survey/i }).first(), 20_000);

  const confirmPreviewButton = page.locator('#modal-content-div button').filter({ hasText: /test survey/i }).first();
  if (await confirmPreviewButton.isVisible().catch(() => false)) {
    await clickWhenReady(page, confirmPreviewButton, 15_000);
  }

  const popup = await popupPromise;
  await popup.waitForLoadState('domcontentloaded');
  await popup.waitForTimeout(1_000);
  logStep(`preview popup opened at: ${popup.url()}`);
  await popup.close();
  logStep('preview popup closed');
}

test.describe('Edit existing survey question flow', () => {
  test.skip(missingCredentials, 'Set credentials in data/test-data.edit-flow.json or MAKEOPINION_EMAIL and MAKEOPINION_PASSWORD.');
  test.skip(!editFlowData.enabled, 'Enable editExistingSurveyQuestion in data/test-data.edit-flow.json to run this test.');
  test.skip(!editFlowData.surveyName, 'Set editExistingSurveyQuestion.surveyName in data/test-data.edit-flow.json.');
  test.skip(editFlowData.scenarios.length === 0, 'Add at least one editExistingSurveyQuestion scenario in data/test-data.edit-flow.json.');

  test('opens an existing survey and appends configured questions', async ({ page }) => {
    test.setTimeout(30 * 60 * 1000);
    logStep(`loaded config file: ${dataFileName}`);
    logStep(`target existing survey: "${editFlowData.surveyName}"`);
    logStep(`questions to append: ${editFlowData.scenarios.length}`);
    logStep(`preview enabled: ${editFlowData.preview ? 'yes' : 'no'} | publish enabled: ${editFlowData.publish ? 'yes' : 'no'}`);

    const loginPage = new LoginPage(page);
    const dashboardPage = new DashboardPage(page);
    const designerPage = new SurveyDesignerPage(page);

    logStep('navigating to login page');
    await loginPage.goto();
    logStep(`logging in as: ${credentials.email}`);
    await loginPage.login(credentials.email, credentials.password);
    logStep('login completed; opening dashboard survey');
    await dashboardPage.openExistingSurveyByName(editFlowData.surveyName);
    await designerPage.openQuestionSectionFromAudienceStep();

    for (const [index, scenario] of editFlowData.scenarios.entries()) {
      logStep(`processing scenario ${index + 1}/${editFlowData.scenarios.length}`);
      await addQuestionToExistingSurvey(page, scenario);
      logStep(`waiting ${settleDelayMs}ms before next scenario`);
      await page.waitForTimeout(settleDelayMs);
    }

    if (editFlowData.preview) {
      await openPreview(page);
    }

    if (editFlowData.publish) {
      await publishSurvey(page);
    }

    logStep('edit existing survey flow completed');
  });
});
