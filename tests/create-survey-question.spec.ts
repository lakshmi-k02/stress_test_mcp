import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  getCreateSurveyQuestionData,
  getProjectSetupsData,
  getStressTimingData,
  getSurveyLanguage,
  getTestCredentials,
  type CreateSurveyQuestionScenario
} from '../utils/testData';

const credentials = getTestCredentials();
const projectSetups = getProjectSetupsData();
const createSurveyQuestionData = getCreateSurveyQuestionData();
const stressTiming = getStressTimingData();
const surveyLanguage = getSurveyLanguage();
const missingCredentials = !credentials.email || !credentials.password;
const waitTimeoutMs = 5 * 60 * 1000;
const stepAttempts = Math.max(3, Number(process.env.STRESS_STEP_ATTEMPTS ?? String(stressTiming.stepAttempts ?? 3)));
const humanDelayMs = Math.max(150, Number(process.env.STRESS_HUMAN_DELAY_MS ?? String(stressTiming.humanDelayMs ?? 450)));
const humanDelayJitterMs = Math.max(
  0,
  Number(process.env.STRESS_HUMAN_DELAY_JITTER_MS ?? String(stressTiming.humanDelayJitterMs ?? 250))
);
const settleDelayMs = Math.max(
  humanDelayMs,
  Number(process.env.STRESS_SETTLE_DELAY_MS ?? String(stressTiming.settleDelayMs ?? 1100))
);
const typingDelayMs = Math.max(40, Number(process.env.STRESS_TYPING_DELAY_MS ?? String(stressTiming.typingDelayMs ?? 90)));
const stepLoggingEnabled = (() => {
  if (process.env.STRESS_STEP_LOGGING) {
    return !['0', 'false', 'off'].includes(process.env.STRESS_STEP_LOGGING.toLowerCase());
  }

  return stressTiming.stepLoggingEnabled ?? true;
})();

// Keep the most reused selectors in one place so wording changes are easier to update.
function addQuestionButton(page: Page): Locator {
  return page.getByRole('link', { name: /add your first question/i }).or(
    page.getByRole('button', { name: /add your first question|add question|new question/i })
  ).first();
}

function addAudienceButton(page: Page): Locator {
  return page.getByRole('button', { name: /add new audience|add audience/i }).first();
}

function previewTriggerButton(page: Page): Locator {
  return page.getByRole('button', { name: /test survey/i }).first();
}

function questionEditor(page: Page): Locator {
  return page.getByRole('textbox', { name: /rich text editor\. editing area: main/i }).first();
}

function answerInputs(page: Page): Locator {
  return page.getByRole('textbox', { name: /please insert answer/i });
}

interface DelayMetric {
  step: string;
  durationMs: number;
  status: 'ready' | 'timed_out';
}

interface BusinessStepMetric {
  stepNumber: number;
  label: string;
  durationMs: number;
  appLatencyMs: number;
  status: 'passed' | 'failed';
  detail?: string;
}

interface BusinessActionResult {
  passed: boolean;
  appLatencyMs: number;
  detail?: string;
}

// Console logging is optional so we can keep CI output readable while still enabling deep traces when debugging.
function logStep(message: string, force = false): void {
  if (stepLoggingEnabled || force) {
    console.log(`[stress-ui] ${message}`);
  }
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

function attemptTimeout(timeoutMs: number): number {
  // Split the overall budget across retries, but never make a single attempt unrealistically short.
  return Math.max(5_000, Math.ceil(timeoutMs / stepAttempts));
}

async function humanPause(page: Page, reason: string, baseDelayMs = humanDelayMs): Promise<void> {
  const jitter = humanDelayJitterMs > 0 ? Math.floor(Math.random() * (humanDelayJitterMs + 1)) : 0;
  const delayMs = baseDelayMs + jitter;
  logStep(`pause ${delayMs}ms before ${reason}`);
  await page.waitForTimeout(delayMs);
}

async function runBusinessStep(
  metrics: BusinessStepMetric[],
  stepNumber: number,
  label: string,
  action: () => Promise<BusinessActionResult>
): Promise<boolean> {
  const startedAt = Date.now();

  try {
    const result = await action();
    metrics.push({
      stepNumber,
      label,
      durationMs: Date.now() - startedAt,
      appLatencyMs: result.appLatencyMs,
      status: result.passed ? 'passed' : 'failed',
      detail: result.detail
    });
    return result.passed;
  } catch (error) {
    metrics.push({
      stepNumber,
      label,
      durationMs: Date.now() - startedAt,
      appLatencyMs: 0,
      status: 'failed',
      detail: formatError(error)
    });
    return false;
  }
}

async function recordTimedStep(
  step: string,
  metrics: DelayMetric[],
  action: () => Promise<void>,
  timeoutMs = waitTimeoutMs
): Promise<boolean> {
  const startedAt = Date.now();
  const errors: string[] = [];

  // Many UI actions are flaky under load, so we retry and preserve all failures for the final report.
  for (let attempt = 1; attempt <= stepAttempts; attempt += 1) {
    try {
      logStep(`${step} attempt ${attempt}/${stepAttempts}`);
      await action();
      metrics.push({
        step,
        durationMs: Date.now() - startedAt,
        status: 'ready'
      });
      return true;
    } catch (error) {
      const message = formatError(error);
      errors.push(`attempt ${attempt}: ${message}`);
      logStep(`${step} failed on attempt ${attempt}/${stepAttempts}: ${message}`, true);

      if (Date.now() - startedAt >= timeoutMs || attempt === stepAttempts) {
        break;
      }
    }
  }

  metrics.push({
    step: `${step} (${errors.join(' | ')})`,
    durationMs: Date.now() - startedAt,
    status: 'timed_out'
  });
  return false;
}

async function waitForBrowserReady(page: Page, step: string, metrics: DelayMetric[], timeoutMs = 15_000): Promise<void> {
  const startedAt = Date.now();

  await waitForPageReadyState(page, timeoutMs);
  // Give the app a small post-load settle window before the next interaction.
  await page.waitForTimeout(settleDelayMs);

  metrics.push({
    step,
    durationMs: Date.now() - startedAt,
    status: 'ready'
  });
}

async function waitForPageReadyState(page: Page, timeoutMs = 15_000): Promise<void> {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle', { timeout: timeoutMs }).catch(() => {});
  await expect(page.locator('body')).toBeVisible({ timeout: timeoutMs });
}

async function waitForVisibleWithReport(
  locator: Locator,
  step: string,
  metrics: DelayMetric[],
  timeoutMs = waitTimeoutMs
): Promise<boolean> {
  return recordTimedStep(
    step,
    metrics,
    async () => {
      await locator.waitFor({ state: 'visible', timeout: attemptTimeout(timeoutMs) });
    },
    timeoutMs
  );
}

async function waitForAudienceScreenReady(
  page: Page,
  step: string,
  metrics: DelayMetric[],
  timeoutMs = 45_000
): Promise<boolean> {
  const readyTarget = addAudienceButton(page).or(addQuestionButton(page)).first();
  const audienceLoader = page.getByText(/calculating current sample capacity and creating your audience/i).first();

  return recordTimedStep(
    step,
    metrics,
    async () => {
      await waitForPageReadyState(page, timeoutMs);
      await audienceLoader.waitFor({ state: 'hidden', timeout: attemptTimeout(timeoutMs) }).catch(() => {});
      await page.waitForTimeout(settleDelayMs);
      await readyTarget.waitFor({ state: 'visible', timeout: attemptTimeout(timeoutMs) });
      await expect(readyTarget).toBeEnabled({ timeout: attemptTimeout(timeoutMs) });
    },
    timeoutMs
  );
}

async function clickWithRetry(
  page: Page,
  locator: Locator,
  step: string,
  metrics: DelayMetric[],
  timeoutMs = waitTimeoutMs
): Promise<boolean> {
  return recordTimedStep(
    step,
    metrics,
    async () => {
      await locator.waitFor({ state: 'visible', timeout: attemptTimeout(timeoutMs) });
      await expect(locator).toBeEnabled({ timeout: attemptTimeout(timeoutMs) });
      await locator.scrollIntoViewIfNeeded();
      logStep(`click -> ${step}`);
      await humanPause(page, `click ${step}`);
      await locator.click();
      await humanPause(page, `settle ${step}`, settleDelayMs);
    },
    timeoutMs
  );
}

async function checkWithRetry(
  page: Page,
  locator: Locator,
  step: string,
  metrics: DelayMetric[],
  timeoutMs = waitTimeoutMs
): Promise<boolean> {
  return recordTimedStep(
    step,
    metrics,
    async () => {
      await locator.waitFor({ state: 'attached', timeout: attemptTimeout(timeoutMs) });
      await locator.scrollIntoViewIfNeeded().catch(() => {});
      logStep(`check -> ${step}`);
      await humanPause(page, `check ${step}`);
      await locator.check({ force: true });
      await expect(locator).toBeChecked({ timeout: attemptTimeout(timeoutMs) });
      await humanPause(page, `settle ${step}`, settleDelayMs);
    },
    timeoutMs
  );
}

async function typeWithRetry(
  page: Page,
  locator: Locator,
  value: string,
  step: string,
  metrics: DelayMetric[],
  timeoutMs = waitTimeoutMs
): Promise<boolean> {
  return recordTimedStep(
    step,
    metrics,
    async () => {
      await locator.waitFor({ state: 'visible', timeout: attemptTimeout(timeoutMs) });
      await expect(locator).toBeEditable({ timeout: attemptTimeout(timeoutMs) });
      await locator.scrollIntoViewIfNeeded();
      logStep(`type -> ${step}: "${value}"`);
      await humanPause(page, `type into ${step}`);
      await locator.click();
      await locator.fill('');
      await locator.pressSequentially(value, { delay: typingDelayMs });
      await humanPause(page, `settle typing ${step}`);
    },
    timeoutMs
  );
}

async function loginWithRetries(page: Page, metrics: DelayMetric[]): Promise<boolean> {
  const emailInput = page.getByRole('textbox', { name: /e-?mail address/i });
  const passwordInput = page.getByRole('textbox', { name: /password/i });
  const loginButton = page.getByRole('button', { name: /login/i });
  const dashboardReadyMarker = page
    .getByRole('button', { name: /start a project|create project|create survey|new survey|survey designer/i })
    .first();

  await page.goto('/');
  await waitForBrowserReady(page, 'login page ready', metrics, 20_000);

  if (!(await typeWithRetry(page, emailInput, credentials.email ?? '', 'email input', metrics, 30_000))) {
    return false;
  }

  if (!(await typeWithRetry(page, passwordInput, credentials.password ?? '', 'password input', metrics, 30_000))) {
    return false;
  }

  if (!(await clickWithRetry(page, loginButton, 'login button', metrics, 30_000))) {
    return false;
  }

  return waitForVisibleWithReport(dashboardReadyMarker, 'dashboard ready marker', metrics, 30_000);
}

// The business-step helpers below measure user-visible latency for each major milestone separately from low-level waits.
async function loadLoginPage(page: Page, metrics: DelayMetric[]): Promise<BusinessActionResult> {
  const appStartedAt = Date.now();
  await page.goto('/');
  await waitForPageReadyState(page, 20_000);
  const appLatencyMs = Date.now() - appStartedAt;
  await page.waitForTimeout(settleDelayMs);

  metrics.push({
    step: 'login page ready',
    durationMs: appLatencyMs + settleDelayMs,
    status: 'ready'
  });

  return { passed: true, appLatencyMs };
}

async function enterEmail(page: Page, metrics: DelayMetric[]): Promise<BusinessActionResult> {
  const emailInput = page.getByRole('textbox', { name: /e-?mail address/i });
  const passed = await typeWithRetry(page, emailInput, credentials.email ?? '', 'email input', metrics, 30_000);
  const appStartedAt = Date.now();
  await expect(emailInput).toHaveValue(credentials.email ?? '', { timeout: attemptTimeout(10_000) });
  return { passed, appLatencyMs: Date.now() - appStartedAt };
}

async function enterPassword(page: Page, metrics: DelayMetric[]): Promise<BusinessActionResult> {
  const passwordInput = page.getByRole('textbox', { name: /password/i });
  const passed = await typeWithRetry(page, passwordInput, credentials.password ?? '', 'password input', metrics, 30_000);
  const appStartedAt = Date.now();
  await expect(passwordInput).toHaveValue(credentials.password ?? '', { timeout: attemptTimeout(10_000) });
  return { passed, appLatencyMs: Date.now() - appStartedAt };
}

async function loginToDashboard(page: Page, metrics: DelayMetric[]): Promise<BusinessActionResult> {
  const loginButton = page.getByRole('button', { name: /login/i });
  const dashboardReadyMarker = page
    .getByRole('button', { name: /start a project|create project|create survey|new survey|survey designer/i })
    .first();

  await loginButton.waitFor({ state: 'visible', timeout: attemptTimeout(30_000) });
  await expect(loginButton).toBeEnabled({ timeout: attemptTimeout(30_000) });
  await loginButton.scrollIntoViewIfNeeded();
  await humanPause(page, 'click login button');
  const appStartedAt = Date.now();
  await loginButton.click();
  const passed = await waitForVisibleWithReport(dashboardReadyMarker, 'dashboard ready marker', metrics, 30_000);
  const appLatencyMs = Date.now() - appStartedAt;
  await humanPause(page, 'settle login to dashboard', settleDelayMs);

  metrics.push({
    step: 'login button',
    durationMs: appLatencyMs,
    status: passed ? 'ready' : 'timed_out'
  });

  return { passed, appLatencyMs };
}

async function startProjectFlow(page: Page, metrics: DelayMetric[]): Promise<BusinessActionResult> {
  const startProjectButton = page.getByRole('button', { name: /start a project/i });
  const projectTypeRadio = page.locator('input[name="projectCreateType"][value="2"]').first();
  await startProjectButton.waitFor({ state: 'visible', timeout: attemptTimeout(45_000) });
  await expect(startProjectButton).toBeEnabled({ timeout: attemptTimeout(45_000) });
  await startProjectButton.scrollIntoViewIfNeeded();
  await humanPause(page, 'click start project button');
  const appStartedAt = Date.now();
  await startProjectButton.click();
  const passed = await waitForVisibleWithReport(projectTypeRadio, 'project type radio visible after start project', metrics, 45_000);
  return { passed, appLatencyMs: Date.now() - appStartedAt };
}

async function selectProjectType(page: Page, metrics: DelayMetric[]): Promise<BusinessActionResult> {
  const projectTypeRadio = page.locator('input[name="projectCreateType"][value="2"]').first();
  const passed = await checkWithRetry(page, projectTypeRadio, 'project type radio value 2', metrics, 45_000);
  const appStartedAt = Date.now();
  await expect(projectTypeRadio).toBeChecked({ timeout: attemptTimeout(10_000) });
  return { passed, appLatencyMs: Date.now() - appStartedAt };
}

async function createProject(page: Page, metrics: DelayMetric[]): Promise<BusinessActionResult> {
  const createProjectButton = page.getByRole('button', { name: /create project/i });
  const countrySelectionButton = page.getByRole('button', { name: /switzerland|india|united states/i }).first();
  await createProjectButton.waitFor({ state: 'visible', timeout: attemptTimeout(45_000) });
  await expect(createProjectButton).toBeEnabled({ timeout: attemptTimeout(45_000) });
  await createProjectButton.scrollIntoViewIfNeeded();
  await humanPause(page, 'click create project button');
  const appStartedAt = Date.now();
  await createProjectButton.click();
  const passed = await waitForVisibleWithReport(countrySelectionButton, 'country selection button', metrics, 45_000);
  return { passed, appLatencyMs: Date.now() - appStartedAt };
}

async function selectAudience(
  page: Page,
  metrics: DelayMetric[],
  audienceSetup: (typeof projectSetups)[number],
  audienceLabel: string
): Promise<BusinessActionResult> {
  // Each audience entry in `projectSetups` drives one pass through the "Create New Audience" form.
  const countrySelectionButton = page.getByRole('button', { name: /switzerland|india|united states/i }).first();
  const countrySearchInput = page.getByRole('textbox', { name: /search for country/i }).first();
  const continueButton = page.getByRole('button', { name: /continue/i }).first();
  const targetCountry = audienceSetup.country ?? 'United States';
  const countryOptionButton = page.getByRole('button', { name: new RegExp(`^${escapeRegExp(targetCountry)}$`, 'i') }).first();
  const targetSampleSize = audienceSetup.sampleSize ?? 200;
  const audienceCountButton = page.getByRole('button', { name: new RegExp(`^${targetSampleSize}$`) }).first();

  // Open the country picker, search for the configured country, and choose the exact match from the dropdown.
  if (!(await waitForVisibleWithReport(countrySelectionButton, `${audienceLabel} country selection button`, metrics, 45_000))) {
    return { passed: false, appLatencyMs: 0 };
  }
  if (
    !(await clickWithRetry(page, countrySelectionButton, `${audienceLabel} country selection button click`, metrics, 45_000))
  ) {
    return { passed: false, appLatencyMs: 0 };
  }
  if (!(await typeWithRetry(page, countrySearchInput, targetCountry, `${audienceLabel} country search input`, metrics, 45_000))) {
    return { passed: false, appLatencyMs: 0 };
  }
  if (!(await clickWithRetry(page, countryOptionButton, `${audienceLabel} country option ${targetCountry}`, metrics, 45_000))) {
    return { passed: false, appLatencyMs: 0 };
  }

    // A successful submit here lands on the completes screen for this audience; selecting the completes happens next.
  const passed = await waitForVisibleWithReport(
    audienceCountButton,
    `${audienceLabel} audience count ${targetSampleSize} button`,
    metrics,
    45_000
  );

  await continueButton.waitFor({ state: 'visible', timeout: attemptTimeout(45_000) });
  await expect(continueButton).toBeEnabled({ timeout: attemptTimeout(45_000) });
  await continueButton.scrollIntoViewIfNeeded();
  await humanPause(page, `click ${audienceLabel} create new audience continue button`);
  const appStartedAt = Date.now();
  await continueButton.click();

  return { passed, appLatencyMs: Date.now() - appStartedAt };
}

async function selectAudienceCompletes(
  page: Page,
  metrics: DelayMetric[],
  audienceSetup: (typeof projectSetups)[number],
  audienceLabel: string
): Promise<BusinessActionResult> {
  const continueButton = page.getByRole('button', { name: /continue/i }).first();
  const sampleSize = audienceSetup.sampleSize ?? 200;
  const audienceCountButton = page.getByRole('button', { name: new RegExp(`^${sampleSize}$`) }).first();
  const templateHeading = page.getByRole('heading', { name: /starting template/i }).first();

  if (!(await waitForVisibleWithReport(audienceCountButton, `${audienceLabel} audience count ${sampleSize} button`, metrics, 45_000))) {
    return { passed: false, appLatencyMs: 0 };
  }
  if (!(await clickWithRetry(page, audienceCountButton, `${audienceLabel} audience count ${sampleSize} click`, metrics, 45_000))) {
    return { passed: false, appLatencyMs: 0 };
  }

  await continueButton.waitFor({ state: 'visible', timeout: attemptTimeout(45_000) });
  await expect(continueButton).toBeEnabled({ timeout: attemptTimeout(45_000) });
  await continueButton.scrollIntoViewIfNeeded();
  await humanPause(page, `click ${audienceLabel} audience count continue button`);
  const appStartedAt = Date.now();
  await continueButton.click();

  // This transition always goes to the Starting Template step before the designer becomes available.
  const templateReady = await waitForVisibleWithReport(
    templateHeading.or(continueButton).first(),
    `${audienceLabel} starting template ready`,
    metrics,
    45_000
  );

  return { passed: templateReady, appLatencyMs: Date.now() - appStartedAt };
}

async function addAudience(page: Page, metrics: DelayMetric[]): Promise<BusinessActionResult> {
  const startedAt = Date.now();

  for (const [index, audienceSetup] of projectSetups.entries()) {
    const audienceNumber = index + 1;
    const audienceLabel = audienceNumber === 1 ? 'initial' : `audience ${audienceNumber}`;

    if (index > 0) {
      const audienceButton = addAudienceButton(page);
      if (!(await waitForAudienceScreenReady(page, `${audienceLabel} screen ready before add`, metrics, 45_000))) {
        return { passed: false, appLatencyMs: Date.now() - startedAt };
      }
      if (!(await waitForVisibleWithReport(audienceButton, `add audience button ${audienceNumber}`, metrics, 45_000))) {
        return { passed: false, appLatencyMs: Date.now() - startedAt };
      }
      if (!(await clickWithRetry(page, audienceButton, `add audience button ${audienceNumber} click`, metrics, 45_000))) {
        return { passed: false, appLatencyMs: Date.now() - startedAt };
      }
    }

    if (!(await selectAudience(page, metrics, audienceSetup, audienceLabel)).passed) {
      return { passed: false, appLatencyMs: Date.now() - startedAt };
    }
    
    if (!(await selectAudienceCompletes(page, metrics, audienceSetup, audienceLabel)).passed) {
      return { passed: false, appLatencyMs: Date.now() - startedAt };
    }
    
    if (!(await continueFromTemplate(page, metrics, audienceLabel)).passed) {
      return { passed: false, appLatencyMs: Date.now() - startedAt };
    }
  }

  return { passed: true, appLatencyMs: Date.now() - startedAt };
}

async function continueFromTemplate(
  page: Page,
  metrics: DelayMetric[],
  audienceLabel = 'initial'
): Promise<BusinessActionResult> {
  const continueButton = page.locator('#use-template').first().or(page.getByRole('button', { name: /^continue$/i })).first();
  const addQuestionEntryPoint = addQuestionButton(page);
  const templateHeading = page.getByRole('heading', { name: /starting template/i }).first();
  const templateReady = await waitForVisibleWithReport(
    templateHeading,
    `${audienceLabel} starting template screen ready`,
    metrics,
    45_000
  );

  if (!templateReady) {
    return { passed: false, appLatencyMs: 0 };
  }

  await continueButton.waitFor({ state: 'visible', timeout: attemptTimeout(45_000) });
  await expect(continueButton).toBeEnabled({ timeout: attemptTimeout(45_000) });
  await continueButton.scrollIntoViewIfNeeded();
  await humanPause(page, `click ${audienceLabel} starting template continue button`);
  const appStartedAt = Date.now();
  await continueButton.click();
  const passed = await waitForVisibleWithReport(
    addQuestionEntryPoint,
    `${audienceLabel} designer ready after project setup`,
    metrics,
    60_000
  );
  return { passed, appLatencyMs: Date.now() - appStartedAt };
}

async function waitForDesignerReady(page: Page, metrics: DelayMetric[]): Promise<BusinessActionResult> {
  const passed = await waitForVisibleWithReport(addQuestionButton(page), 'designer ready after project setup', metrics, 60_000);
  return { passed, appLatencyMs: 0 };
}

async function openSurveyDesignerWithRetries(page: Page, metrics: DelayMetric[]): Promise<boolean> {
  const createSurveyButton = page
    .locator('button, a')
    .filter({ hasText: /create survey|new survey|survey designer/i })
    .first();

  await waitForBrowserReady(page, 'dashboard ready before project setup', metrics, 20_000);

  // Some accounts land directly on a survey entry point while others must go through project setup.
  if (!(await page.getByRole('button', { name: /start a project/i }).isVisible().catch(() => false))) {
    return clickWithRetry(page, createSurveyButton, 'create survey button', metrics, 45_000);
  }

  if (!(await startProjectFlow(page, metrics)).passed) {
    return false;
  }

  if (!(await selectProjectType(page, metrics)).passed) {
    return false;
  }

  if (!(await createProject(page, metrics)).passed) {
    return false;
  }

  if (!(await addAudience(page, metrics)).passed) {
    return false;
  }

  return (await waitForDesignerReady(page, metrics)).passed;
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

  if (explicitLabels[normalized]) {
    return explicitLabels[normalized];
  }

  return normalized
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function requiresAnswerOptions(scenarioId: CreateSurveyQuestionScenario['id']): boolean {
  return scenarioId.trim().toLowerCase() !== 'open-end';
}

async function ensureQuestionType(
  page: Page,
  scenarioId: CreateSurveyQuestionScenario['id'],
  metrics: DelayMetric[]
): Promise<boolean> {
  const targetLabel = scenarioIdToQuestionLabel(scenarioId);
  const targetMatcher = new RegExp(escapeRegExp(targetLabel), 'i');
  const typeButton = page.locator('button').filter({ hasText: /choice|open end|information display|grid question/i }).first();

  return recordTimedStep(
    `ensure question type ${targetLabel}`,
    metrics,
    async () => {
      await typeButton.waitFor({ state: 'visible', timeout: attemptTimeout(20_000) });

      if (targetMatcher.test((await typeButton.innerText()).trim())) {
        return;
      }

      // The editor defaults are not guaranteed, so switch types only when the current label does not match the scenario.
      await humanPause(page, `open question type picker for ${targetLabel}`);
      await typeButton.click();

      const questionTypeModal = page.locator('.sd_questionType_main_wrapper').first();
      await questionTypeModal.waitFor({ state: 'visible', timeout: attemptTimeout(20_000) });

      const optionCard = questionTypeModal
        .locator('.sd_question_type_item_wrapper')
        .filter({ hasText: targetMatcher })
        .first();

      await optionCard.waitFor({ state: 'visible', timeout: attemptTimeout(20_000) });
      await humanPause(page, `select question type ${targetLabel}`);
      await optionCard.getByRole('button', { name: /select question type/i }).click();
      await humanPause(page, `settle question type ${targetLabel}`, settleDelayMs);

      if (!targetMatcher.test((await typeButton.innerText()).trim())) {
        throw new Error(`Unable to switch question type to ${targetLabel}.`);
      }
    },
    20_000
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function ensureSurveyLanguage(page: Page, metrics: DelayMetric[], language: string): Promise<boolean> {
  const languageSettingsButton = page.getByRole('button', { name: /language settings/i }).first();
  const languageMenu = page.locator('div.MuiPopover-root ul[role="menu"], div.MuiMenu-root ul[role="menu"]').last();
  const languageMenuItem = languageMenu.locator('li[role="menuitem"]').filter({
    hasText: new RegExp(`\\b${escapeRegExp(language)}\\b`, 'i')
  }).first();

  if (!(await waitForVisibleWithReport(languageSettingsButton, 'language settings button', metrics, 30_000))) {
    return false;
  }
  if (!(await clickWithRetry(page, languageSettingsButton, 'language settings button click', metrics, 30_000))) {
    return false;
  }
  if (!(await waitForVisibleWithReport(languageMenu, 'language settings menu', metrics, 15_000))) {
    return false;
  }
  if (!(await clickWithRetry(page, languageMenuItem, `survey language ${language}`, metrics, 15_000))) {
    return false;
  }

  await waitForBrowserReady(page, `survey language ${language} ready`, metrics);
  return true;
}

async function fillSurveyQuestion(
  page: Page,
  metrics: DelayMetric[],
  scenario: CreateSurveyQuestionScenario,
  options: { useAddToSurveyMenu: boolean; surveyLanguage?: string }
): Promise<boolean> {
  if (!options.useAddToSurveyMenu && options.surveyLanguage) {
    if (!(await ensureSurveyLanguage(page, metrics, options.surveyLanguage))) {
      return false;
    }
  }

  if (options.useAddToSurveyMenu) {
    // After the first question, the designer exposes question creation from the "Add to survey" menu instead.
    const addToSurveyMenuButton = page.getByRole('button', { name: /add to survey/i }).first();
    if (!(await waitForVisibleWithReport(addToSurveyMenuButton, 'add to survey menu button', metrics))) {
      return false;
    }
    if (!(await clickWithRetry(page, addToSurveyMenuButton, 'add to survey menu button click', metrics))) {
      return false;
    }

    const questionMenu = page.locator('div.MuiPopover-root ul[role="menu"], div.MuiMenu-root ul[role="menu"]').last();
    if (!(await waitForVisibleWithReport(questionMenu, 'add to survey menu popup', metrics))) {
      return false;
    }

    const questionMenuItem = questionMenu.locator('li[role="menuitem"]').filter({ hasText: /^Question$/i }).first();
    if (!(await waitForVisibleWithReport(questionMenuItem, 'add to survey question menu item', metrics))) {
      return false;
    }

    if (
      !(
        await recordTimedStep(
          'add to survey question menu item click',
          metrics,
          async () => {
            await questionMenuItem.waitFor({ state: 'visible', timeout: attemptTimeout(waitTimeoutMs) });
            await questionMenuItem.scrollIntoViewIfNeeded().catch(() => {});
            logStep('click -> add to survey question menu item');
            await humanPause(page, 'click add to survey question menu item');
            await questionMenuItem.click({ force: true });
            await humanPause(page, 'settle add to survey question menu item', settleDelayMs);
          },
          waitTimeoutMs
        )
      )
    ) {
      return false;
    }
  } else {
    if (!(await waitForVisibleWithReport(addQuestionButton(page), 'add question entry point', metrics))) {
      return false;
    }
    if (!(await clickWithRetry(page, addQuestionButton(page), 'add question entry point click', metrics))) {
      return false;
    }
  }
  await waitForBrowserReady(page, 'designer ready after opening question form', metrics);

  const questionInput = questionEditor(page);
  if (!(await waitForVisibleWithReport(questionInput, 'question text input', metrics))) {
    return false;
  }
  if (!(await ensureQuestionType(page, scenario.id, metrics))) {
    return false;
  }
  if (!(await typeWithRetry(page, questionInput, scenario.questionText, 'question text input', metrics))) {
    return false;
  }

  if (requiresAnswerOptions(scenario.id)) {
    const answers = scenario.answers ?? [];
    for (const [index, answer] of answers.entries()) {
      // Some question types start with fewer answer inputs than the scenario needs, so add rows on demand.
      const input = answerInputs(page).nth(index);
      if (!(await input.count())) {
        const addAnswerButton = page.getByRole('button').filter({ hasText: /add answer/i }).first();
        if (!(await waitForVisibleWithReport(addAnswerButton, `add answer button ${index + 1}`, metrics))) {
          return false;
        }
        if (!(await clickWithRetry(page, addAnswerButton, `add answer button ${index + 1} click`, metrics))) {
          return false;
        }
      }

      if (!(await waitForVisibleWithReport(answerInputs(page).nth(index), `answer input ${index + 1}`, metrics))) {
        return false;
      }
      if (!(await typeWithRetry(page, answerInputs(page).nth(index), answer, `answer input ${index + 1}`, metrics))) {
        return false;
      }
    }
  }

  const addToSurveyButton = page.getByRole('button', { name: /add question to survey/i }).first();
  if (!(await waitForVisibleWithReport(addToSurveyButton, 'add question to survey button', metrics))) {
    return false;
  }
  if (!(await clickWithRetry(page, addToSurveyButton, 'add question to survey button click', metrics))) {
    return false;
  }
  await waitForBrowserReady(page, 'designer ready after add question to survey', metrics);
  return true;
}

async function publishSurvey(page: Page, metrics: DelayMetric[]): Promise<boolean> {
  const publishSurveyButtons = page.getByRole('button', { name: /publish survey/i });
  const openPublishPopupButton = publishSurveyButtons.first();

  if (!(await waitForVisibleWithReport(openPublishPopupButton, 'publish survey launch button', metrics, 30_000))) {
    return false;
  }
  if (!(await clickWithRetry(page, openPublishPopupButton, 'publish survey launch button click', metrics, 30_000))) {
    return false;
  }

  const publishPopup = page
    .locator('#survey-gen-react-app-wrapper > div.container > div.css-1lsl5xy > div.css-6ow0az > div')
    .last();
  const confirmPublishButton = page
    .locator(
      '#survey-gen-react-app-wrapper > div.container > div.css-1lsl5xy > div.css-6ow0az > div > div.mo_pt_16.mo_pb_24.mo_mx_24.mo_gap_10.d-flex.mo_border_top > button.mo_glow_btn.mo_glow_primary'
    )
    .last();
  if (!(await waitForVisibleWithReport(confirmPublishButton, 'confirm publish survey button', metrics, 30_000))) {
    return false;
  }
  if (
    !(
      await recordTimedStep(
        'confirm publish survey button click',
        metrics,
        async () => {
          await confirmPublishButton.waitFor({ state: 'visible', timeout: attemptTimeout(30_000) });
          await confirmPublishButton.scrollIntoViewIfNeeded().catch(() => {});
          logStep('click -> confirm publish survey button');
          await humanPause(page, 'click confirm publish survey button');
          await confirmPublishButton.click({ force: true });
          await humanPause(page, 'settle confirm publish survey button', settleDelayMs);
        },
        30_000
      )
    )
  ) {
    return false;
  }

  const closeButton = publishPopup.locator('button.mo_glow_btn.mo_glow_cancel').last();
  if (!(await waitForVisibleWithReport(closeButton, 'publish dialog close button', metrics, 30_000))) {
    return false;
  }
  if (
    !(
      await recordTimedStep(
        'publish dialog close button click',
        metrics,
        async () => {
          await closeButton.waitFor({ state: 'visible', timeout: attemptTimeout(30_000) });
          await closeButton.scrollIntoViewIfNeeded().catch(() => {});
          logStep('click -> publish dialog close button');
          await humanPause(page, 'click publish dialog close button');
          await closeButton.click({ force: true });
          await humanPause(page, 'settle publish dialog close button', settleDelayMs);
        },
        30_000
      )
    )
  ) {
    return false;
  }

  await waitForBrowserReady(page, 'designer ready after publish flow', metrics);

  return true;
}

async function openSurveyPreview(page: Page, metrics: DelayMetric[]): Promise<Page | null> {
  const previewButton = previewTriggerButton(page);
  if (!(await waitForVisibleWithReport(previewButton, 'test survey button', metrics))) {
    return null;
  }

  const popupPromise = page.waitForEvent('popup');
  if (!(await clickWithRetry(page, previewButton, 'test survey button click', metrics))) {
    return null;
  }

  const previewPopup = page.locator('#modal-content-div > div:nth-child(5) > div > div').last();
  const confirmPreviewButton = previewPopup.getByRole('button', { name: /test survey/i }).first();
  if (await confirmPreviewButton.isVisible().catch(() => false)) {
    metrics.push({
      step: 'confirm test survey button',
      durationMs: 0,
      status: 'ready'
    });
    if (!(await clickWithRetry(page, confirmPreviewButton, 'confirm test survey button click', metrics, 15_000))) {
      return null;
    }
  }

  const popup = await popupPromise;
  await popup.waitForLoadState('domcontentloaded');
  await popup.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
  return popup;
}

test.describe('Create survey question', () => {
  test.skip(missingCredentials, 'Set credentials in data/test-data.json or MAKEOPINION_EMAIL and MAKEOPINION_PASSWORD.');
  test.skip(!createSurveyQuestionData.enabled, 'Enable createSurveyQuestion in data/test-data.json to run this test.');
  test.skip(
    createSurveyQuestionData.scenarios.length === 0,
    'Add at least one enabled createSurveyQuestion scenario in data/test-data.json.'
  );

  test('creates survey questions from configured scenarios', async ({ page }, testInfo) => {
      test.setTimeout(30 * 60 * 1000);

      // `metrics` captures granular waits; `businessMetrics` captures user-facing milestones for the report.
      const metrics: DelayMetric[] = [];
      const businessMetrics: BusinessStepMetric[] = [];
      logStep(
        `step logging ${stepLoggingEnabled ? 'enabled' : 'disabled'} | attempts=${stepAttempts} | humanDelay=${humanDelayMs}ms | typingDelay=${typingDelayMs}ms`,
        true
      );

      if (!(await runBusinessStep(businessMetrics, 1, 'Page load: open login page', () => loadLoginPage(page, metrics)))) {
        await testInfo.attach('delay-report', {
          body: JSON.stringify(metrics, null, 2),
          contentType: 'application/json'
        });
        await testInfo.attach('business-step-report', {
          body: JSON.stringify(businessMetrics, null, 2),
          contentType: 'application/json'
        });
        return;
      }

      if (!(await runBusinessStep(businessMetrics, 2, 'Enter email', () => enterEmail(page, metrics)))) {
        await testInfo.attach('delay-report', {
          body: JSON.stringify(metrics, null, 2),
          contentType: 'application/json'
        });
        await testInfo.attach('business-step-report', {
          body: JSON.stringify(businessMetrics, null, 2),
          contentType: 'application/json'
        });
        return;
      }

      if (!(await runBusinessStep(businessMetrics, 3, 'Enter password', () => enterPassword(page, metrics)))) {
        await testInfo.attach('delay-report', {
          body: JSON.stringify(metrics, null, 2),
          contentType: 'application/json'
        });
        await testInfo.attach('business-step-report', {
          body: JSON.stringify(businessMetrics, null, 2),
          contentType: 'application/json'
        });
        return;
      }

      if (!(await runBusinessStep(businessMetrics, 4, 'Login click to dashboard ready', () => loginToDashboard(page, metrics)))) {
        await testInfo.attach('delay-report', {
          body: JSON.stringify(metrics, null, 2),
          contentType: 'application/json'
        });
        await testInfo.attach('business-step-report', {
          body: JSON.stringify(businessMetrics, null, 2),
          contentType: 'application/json'
        });
        return;
      }

      if (!(await runBusinessStep(businessMetrics, 5, 'Start project', () => startProjectFlow(page, metrics)))) {
        await testInfo.attach('delay-report', {
          body: JSON.stringify(metrics, null, 2),
          contentType: 'application/json'
        });
        await testInfo.attach('business-step-report', {
          body: JSON.stringify(businessMetrics, null, 2),
          contentType: 'application/json'
        });
        return;
      }

      if (!(await runBusinessStep(businessMetrics, 6, 'Select project type', () => selectProjectType(page, metrics)))) {
        await testInfo.attach('delay-report', {
          body: JSON.stringify(metrics, null, 2),
          contentType: 'application/json'
        });
        await testInfo.attach('business-step-report', {
          body: JSON.stringify(businessMetrics, null, 2),
          contentType: 'application/json'
        });
        return;
      }

      if (!(await runBusinessStep(businessMetrics, 7, 'Create project', () => createProject(page, metrics)))) {
        await testInfo.attach('delay-report', {
          body: JSON.stringify(metrics, null, 2),
          contentType: 'application/json'
        });
        await testInfo.attach('business-step-report', {
          body: JSON.stringify(businessMetrics, null, 2),
          contentType: 'application/json'
        });
        return;
      }

      if (!(await runBusinessStep(businessMetrics, 8, 'Add audiences and open designer', () => addAudience(page, metrics)))) {
        await testInfo.attach('delay-report', {
          body: JSON.stringify(metrics, null, 2),
          contentType: 'application/json'
        });
        await testInfo.attach('business-step-report', {
          body: JSON.stringify(businessMetrics, null, 2),
          contentType: 'application/json'
        });
        return;
      }

      if (!(await runBusinessStep(businessMetrics, 9, 'Designer ready and create questions', async () => {
        if (!(await waitForDesignerReady(page, metrics)).passed) {
          return { passed: false, appLatencyMs: 0 };
        }

        const appStartedAt = Date.now();
        for (const [index, scenario] of createSurveyQuestionData.scenarios.entries()) {
          const surveyFilled = await fillSurveyQuestion(page, metrics, scenario, {
            // The first question uses the empty-state CTA; later questions use the in-designer menu.
            useAddToSurveyMenu: index > 0,
            surveyLanguage
          });
          if (!surveyFilled) {
            return { passed: false, appLatencyMs: Date.now() - appStartedAt };
          }

          const questionCard = page.getByRole('heading', { name: scenario.questionText }).or(
            page.locator('button').filter({ hasText: scenario.questionText }).first()
          ).first();
          const created = await waitForVisibleWithReport(
            questionCard,
            `question card after creation: ${scenario.id}`,
            metrics
          );
          if (!created) {
            return { passed: false, appLatencyMs: Date.now() - appStartedAt };
          }
        }

        return { passed: true, appLatencyMs: Date.now() - appStartedAt };
      }))) {
        await testInfo.attach('delay-report', {
          body: JSON.stringify(metrics, null, 2),
          contentType: 'application/json'
        });
        await testInfo.attach('business-step-report', {
          body: JSON.stringify(businessMetrics, null, 2),
          contentType: 'application/json'
        });
        return;
      }

      if (createSurveyQuestionData.publish) {
        if (!(await runBusinessStep(businessMetrics, 10, 'Publish survey', async () => {
          const appStartedAt = Date.now();
          const passed = await publishSurvey(page, metrics);
          return { passed, appLatencyMs: Date.now() - appStartedAt };
        }))) {
          await testInfo.attach('delay-report', {
            body: JSON.stringify(metrics, null, 2),
            contentType: 'application/json'
          });
          await testInfo.attach('business-step-report', {
            body: JSON.stringify(businessMetrics, null, 2),
            contentType: 'application/json'
          });
          return;
        }
      } else {
        businessMetrics.push({
          stepNumber: 10,
          label: 'Publish survey',
          durationMs: 0,
          appLatencyMs: 0,
          status: 'passed',
          detail: 'Skipped by configuration'
        });
      }

      if (createSurveyQuestionData.preview) {
        if (!(await runBusinessStep(businessMetrics, 11, 'Open preview and verify questions', async () => {
          const appStartedAt = Date.now();
          const previewPage = await openSurveyPreview(page, metrics);
          if (!previewPage) {
            return { passed: false, appLatencyMs: 0 };
          }

          for (const scenario of createSurveyQuestionData.scenarios) {
            if (
              !(await waitForVisibleWithReport(
                previewPage.getByText(scenario.questionText, { exact: true }),
                `preview question text: ${scenario.id}`,
                metrics
              ))
            ) {
              return { passed: false, appLatencyMs: 0 };
            }

            if (requiresAnswerOptions(scenario.id)) {
              const answers = scenario.answers ?? [];
              for (const answer of answers) {
                if (
                  !(await waitForVisibleWithReport(
                    previewPage.getByText(answer, { exact: true }),
                    `preview answer: ${scenario.id} - ${answer}`,
                    metrics
                  ))
                ) {
                  return { passed: false, appLatencyMs: 0 };
                }
              }
            }
          }

          const passed = await waitForVisibleWithReport(
            previewPage.getByRole('button', { name: /continue|जारी रखें/i }),
            'preview continue button',
            metrics
          );
          return { passed, appLatencyMs: Date.now() - appStartedAt };
        }))) {
          await testInfo.attach('delay-report', {
            body: JSON.stringify(metrics, null, 2),
            contentType: 'application/json'
          });
          await testInfo.attach('business-step-report', {
            body: JSON.stringify(businessMetrics, null, 2),
            contentType: 'application/json'
          });
          return;
        }
      } else {
        businessMetrics.push({
          stepNumber: 11,
          label: 'Open preview and verify questions',
          durationMs: 0,
          appLatencyMs: 0,
          status: 'passed',
          detail: 'Skipped by configuration'
        });
      }

      await testInfo.attach('delay-report', {
        body: JSON.stringify(metrics, null, 2),
        contentType: 'application/json'
      });
      await testInfo.attach('business-step-report', {
        body: JSON.stringify(businessMetrics, null, 2),
        contentType: 'application/json'
      });

      for (const metric of metrics) {
        console.log(`[delay-report] ${metric.step}: ${metric.status} in ${metric.durationMs}ms`);
      }
    });
});
