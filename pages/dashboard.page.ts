import { expect, type Locator, type Page } from '@playwright/test';

export interface ProjectSetupOptions {
  country?: string;
  sampleSize?: number;
}

export class DashboardPage {
  private readonly page: Page;
  private readonly actionDelayMs = 350;
  private readonly readyTimeoutMs = 45_000;

  public constructor(page: Page) {
    this.page = page;
  }

  private locatorByLabels(labels: RegExp[]): Locator {
    return this.page.locator('button, a').filter({
      hasText: new RegExp(labels.map((label) => label.source).join('|'), 'i')
    }).first();
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  public get createSurveyButton(): Locator {
    return this.locatorByLabels([/create survey/i, /new survey/i, /survey designer/i]);
  }

  public get startProjectButton(): Locator {
    return this.page.getByRole('button', { name: /start a project/i });
  }

  public get createProjectButton(): Locator {
    return this.page.getByRole('button', { name: /create project/i });
  }

  public get continueButton(): Locator {
    return this.page.getByRole('button', { name: /continue/i });
  }

  public get recentProjectsButton(): Locator {
    return this.page.getByRole('button', { name: /recent projects/i }).first();
  }

  public get recentTabButton(): Locator {
    return this.page.getByRole('button', { name: /recent\s+\d+/i }).first();
  }

  public get projectSearchInput(): Locator {
    return this.page.getByRole('textbox', { name: /search project name, id, etc|search for projects/i }).first();
  }

  private async waitForUiReady(): Promise<void> {
    await this.page.waitForLoadState('domcontentloaded');
    await this.page.waitForLoadState('networkidle', { timeout: 12_000 }).catch(() => {});
    await this.page.waitForTimeout(this.actionDelayMs);
  }

  private async clickWhenReady(locator: Locator, timeout = this.readyTimeoutMs): Promise<void> {
    await expect(locator).toBeVisible({ timeout });
    await expect(locator).toBeEnabled({ timeout });
    await locator.scrollIntoViewIfNeeded();
    await this.page.waitForTimeout(this.actionDelayMs);
    await locator.click();
    await this.waitForUiReady();
  }

  public async waitForReady(): Promise<void> {
    await expect(this.page.locator('body')).toBeVisible();
    await this.waitForUiReady();
  }

  public async startProject(): Promise<void> {
    await this.waitForReady();
    await this.clickWhenReady(this.startProjectButton);
    await this.clickWhenReady(this.createProjectButton);
  }

  public async configureProject(options: ProjectSetupOptions = {}): Promise<void> {
    const { country, sampleSize = 200 } = options;

    const countrySelector = this.page.locator('div').filter({ hasText: /country\s+select the country/i }).nth(5);
    await expect(countrySelector).toBeVisible({ timeout: this.readyTimeoutMs });
    await this.page.waitForTimeout(this.actionDelayMs);
    await countrySelector.click();
    await this.waitForUiReady();

    if (country) {
      await this.page.getByRole('option', { name: new RegExp(country, 'i') }).click().catch(async () => {
        await this.clickWhenReady(this.page.getByText(new RegExp(country, 'i')).first());
      });
      await this.waitForUiReady();
    }

    await this.clickWhenReady(this.continueButton);

    await this.clickWhenReady(this.page.getByRole('button', { name: new RegExp(`^${sampleSize}$`) }));
    await this.clickWhenReady(this.continueButton);
    await this.clickWhenReady(this.continueButton);
  }

  public async openSurveyDesigner(options: ProjectSetupOptions = {}): Promise<void> {
    await this.waitForReady();
    if (await this.startProjectButton.isVisible().catch(() => false)) {
      await this.startProject();
      await this.configureProject(options);
      return;
    }

    await this.clickWhenReady(this.createSurveyButton);
  }

  public async openExistingSurveyByName(surveyName: string): Promise<void> {
    console.log(`[edit-flow][dashboard] preparing to open existing survey: "${surveyName}"`);
    await this.waitForReady();

    if (await this.recentProjectsButton.isVisible().catch(() => false)) {
      console.log('[edit-flow][dashboard] opening recent projects menu');
      await this.clickWhenReady(this.recentProjectsButton);
    }

    if (await this.recentTabButton.isVisible().catch(() => false)) {
      console.log('[edit-flow][dashboard] switching to Recent tab');
      await this.clickWhenReady(this.recentTabButton);
    }

    if (surveyName && (await this.projectSearchInput.isVisible().catch(() => false))) {
      console.log(`[edit-flow][dashboard] filtering projects with search text: "${surveyName}"`);
      await this.projectSearchInput.fill(surveyName);
      await this.waitForUiReady();
    }

    const visibleProjectCards = this.page
      .locator('main a[href*="project_id"]:visible')
      .filter({ hasText: new RegExp(this.escapeRegExp(surveyName), 'i') });

    const visibleProjectCount = await visibleProjectCards.count();
    console.log(`[edit-flow][dashboard] found ${visibleProjectCount} matching survey entries; selecting the first one in the list`);

    if (visibleProjectCount === 0) {
      throw new Error(`No visible survey entries found for "${surveyName}" after filtering the dashboard list.`);
    }

    const projectLink = visibleProjectCards.first();

    console.log(`[edit-flow][dashboard] clicking first visible survey result for: "${surveyName}"`);
    await this.clickWhenReady(projectLink, 60_000);
    console.log(`[edit-flow][dashboard] survey opened: "${surveyName}"`);
  }
}
