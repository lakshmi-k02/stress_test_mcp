import { test } from '@playwright/test';
import { LogicActions } from '../actions/logicActions';
import { QuestionActions } from '../actions/questionActions';
import { SurveyActions } from '../actions/surveyActions';
import { generateSurvey } from '../generators/surveyGenerator';
import { DashboardPage, type ProjectSetupOptions } from '../pages/dashboard.page';
import { LoginPage } from '../pages/login.page';
import { SurveyDesignerPage } from '../pages/surveyDesigner.page';
import { FrameworkLogger } from '../utils/logger';
import { getProjectSetupData, getTestCredentials } from '../utils/testData';

const credentials = getTestCredentials();
const missingCredentials = !credentials.email || !credentials.password;
const projectSetup: ProjectSetupOptions = {
  ...getProjectSetupData()
};

test.describe('Survey logic stress', () => {
  test.skip(missingCredentials, 'Set credentials in data/test-data.json or MAKEOPINION_EMAIL and MAKEOPINION_PASSWORD.');

  test('creates, edits, and removes conditional logic rules', async ({ page }) => {
    const logger = new FrameworkLogger();
    const survey = generateSurvey({
      questionCount: 25,
      answersPerQuestion: 4,
      includeImages: false,
      includeLogic: true
    });

    const loginPage = new LoginPage(page);
    const dashboardPage = new DashboardPage(page);
    const designerPage = new SurveyDesignerPage(page);
    const surveyActions = new SurveyActions(designerPage, logger);
    const questionActions = new QuestionActions(designerPage, logger);
    const logicActions = new LogicActions(designerPage, logger);

    await loginPage.goto();
    await loginPage.login(credentials.email, credentials.password);
    await dashboardPage.openSurveyDesigner(projectSetup);
    await designerPage.waitForReady();

    await surveyActions.createSurvey(survey);

    for (const [index, question] of survey.questions.entries()) {
      await questionActions.populateQuestion(index, question);

      if (question.logic?.length) {
        await logicActions.applyLogic(index, question.logic);
      }
    }

    await logicActions.removeLogic(0);
    await designerPage.saveSurvey();
    logger.printSummary();
  });
});
