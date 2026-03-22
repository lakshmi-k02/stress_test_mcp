import { expect, test } from '@playwright/test';
import { SurveyActions } from '../actions/surveyActions';
import { QuestionActions } from '../actions/questionActions';
import { generateSurvey } from '../generators/surveyGenerator';
import { DashboardPage, type ProjectSetupOptions } from '../pages/dashboard.page';
import { LoginPage } from '../pages/login.page';
import { SurveyDesignerPage } from '../pages/surveyDesigner.page';
import { FrameworkLogger } from '../utils/logger';
import { getProjectSetupData, getTestCredentials } from '../utils/testData';
import { Timer } from '../utils/timer';

const credentials = getTestCredentials();
const missingCredentials = !credentials.email || !credentials.password;
const surveyConfig = {
  questionCount: Number(process.env.STRESS_QUESTION_COUNT ?? 100),
  answersPerQuestion: Number(process.env.STRESS_ANSWER_COUNT ?? 20),
  includeImages: true,
  includeLogic: true
};
const projectSetup: ProjectSetupOptions = {
  ...getProjectSetupData()
};

test.describe('Survey creation stress', () => {
  test.skip(missingCredentials, 'Set credentials in data/test-data.json or MAKEOPINION_EMAIL and MAKEOPINION_PASSWORD.');

  test('creates a large survey and saves it', async ({ page }) => {
    const logger = new FrameworkLogger();
    const survey = generateSurvey(surveyConfig);
    const loginPage = new LoginPage(page);
    const dashboardPage = new DashboardPage(page);
    const designerPage = new SurveyDesignerPage(page);
    const surveyActions = new SurveyActions(designerPage, logger);
    const questionActions = new QuestionActions(designerPage, logger);

    await loginPage.goto();
    await loginPage.login(credentials.email, credentials.password);
    await dashboardPage.openSurveyDesigner(projectSetup);
    await designerPage.waitForReady();

    await surveyActions.createSurvey(survey);

    for (const [index, question] of survey.questions.entries()) {
      await questionActions.populateQuestion(index, question);
    }

    await designerPage.expectQuestionCountAtLeast(survey.questions.length);
    if (survey.questions[0]) {
      await designerPage.expectAnswerCountAtLeast(0, survey.questions[0].answers.length);
    }

    const { durationMs } = await Timer.measure(async () => {
      await designerPage.saveSurvey();
    });

    logger.recordTiming('survey save time', durationMs, survey.title);
    logger.printSummary();

    await expect(page.locator('body')).toContainText(/saved|success|updated/i);
  });
});
