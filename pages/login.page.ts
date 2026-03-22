import { expect, type Locator, type Page } from '@playwright/test';

export class LoginPage {
  private readonly page: Page;
  private readonly actionDelayMs = 300;
  private readonly readyTimeoutMs = 30_000;

  public constructor(page: Page) {
    this.page = page;
  }

  private get emailInput(): Locator {
    return this.page.getByRole('textbox', { name: /e-?mail address/i });
  }

  private get passwordInput(): Locator {
    return this.page.getByRole('textbox', { name: /password/i });
  }

  private get loginButton(): Locator {
    return this.page.getByRole('button', { name: /login/i });
  }

  private get dashboardReadyMarker(): Locator {
    return this.page.getByRole('button', { name: /start a project|create project|create survey|new survey|survey designer/i }).first();
  }

  private async waitForUiReady(): Promise<void> {
    await this.page.waitForLoadState('domcontentloaded');
    await this.page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
    await this.page.waitForTimeout(this.actionDelayMs);
  }

  private async clickWhenReady(locator: Locator): Promise<void> {
    await expect(locator).toBeVisible({ timeout: this.readyTimeoutMs });
    await expect(locator).toBeEnabled({ timeout: this.readyTimeoutMs });
    await locator.scrollIntoViewIfNeeded();
    await this.page.waitForTimeout(this.actionDelayMs);
    await locator.click();
    await this.waitForUiReady();
  }

  public async goto(): Promise<void> {
    await this.page.goto('/');
    await this.waitForUiReady();
    await expect(this.loginButton).toBeVisible();
  }

  public async login(email: string, password: string): Promise<void> {
    await this.emailInput.fill(email);
    await this.page.waitForTimeout(this.actionDelayMs);
    await this.passwordInput.fill(password);
    await this.clickWhenReady(this.loginButton);
    await expect(this.dashboardReadyMarker).toBeVisible({ timeout: 30_000 });
  }
}
