import { test } from '@playwright/test';
import { QuestionActions } from '../actions/questionActions';
import { SurveyActions } from '../actions/surveyActions';
import { generateSurvey } from '../generators/surveyGenerator';
import { DashboardPage } from '../pages/dashboard.page';
import { LoginPage } from '../pages/login.page';
import { SurveyDesignerPage } from '../pages/surveyDesigner.page';
import { MutationEngine } from '../stress/mutationEngine';
import { StressRunner } from '../stress/stressRunner';
import { FrameworkLogger } from '../utils/logger';
import { getProjectSetupData, getTestCredentials } from '../utils/testData';

const credentials = getTestCredentials();
const missingCredentials = !credentials.email || !credentials.password;

test.describe('Survey edit stress', () => {
  test.skip(missingCredentials, 'Set credentials in data/test-data.json or MAKEOPINION_EMAIL and MAKEOPINION_PASSWORD.');

  test('performs random mutation operations for 200 iterations', async ({ page }) => {
    const logger = new FrameworkLogger();
    const survey = generateSurvey({
      questionCount: Number(process.env.STRESS_QUESTION_COUNT ?? 20),
      answersPerQuestion: Number(process.env.STRESS_ANSWER_COUNT ?? 5),
      includeImages: true,
      includeLogic: false
    });
    const loginPage = new LoginPage(page);
    const dashboardPage = new DashboardPage(page);
    const designerPage = new SurveyDesignerPage(page);
    const surveyActions = new SurveyActions(designerPage, logger);
    const questionActions = new QuestionActions(designerPage, logger);
    const mutationEngine = new MutationEngine(designerPage, logger);
    const stressRunner = new StressRunner(mutationEngine, logger);

    await loginPage.goto();
    await loginPage.login(credentials.email, credentials.password);
    await dashboardPage.openSurveyDesigner(getProjectSetupData());
    await designerPage.waitForReady();

    await surveyActions.createSurvey(survey);

    for (const [index, question] of survey.questions.entries()) {
      await questionActions.populateQuestion(index, question);
    }

    await stressRunner.run(Number(process.env.STRESS_MUTATION_COUNT ?? 200));
    await designerPage.saveSurvey();
    logger.printSummary();
  });
});
