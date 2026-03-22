import { expect, type Locator, type Page } from '@playwright/test';

type QuestionAction = 'delete' | 'duplicate' | 'moveUp' | 'moveDown';

export class SurveyDesignerPage {
  private readonly page: Page;
  private readonly actionDelayMs = 300;

  public constructor(page: Page) {
    this.page = page;
  }

  private get addQuestionButton(): Locator {
    return this.page.locator('button, a').filter({ hasText: /add question|new question/i }).first();
  }

  private get saveSurveyButton(): Locator {
    return this.page.locator('button, a').filter({ hasText: /save|publish/i }).first();
  }

  private get nextStepButton(): Locator {
    return this.page.locator('.mo_action_btn.mo_action_btn_secondary.next__btn').first();
  }

  private get editScreeningCriteriaButton(): Locator {
    return this.page.getByRole('button', { name: /edit screening criteria/i }).first();
  }

  private get addToSurveyMenuButton(): Locator {
    return this.page.getByRole('button', { name: /add to survey/i }).first();
  }

  private get activeFileInput(): Locator {
    return this.page.locator('input[type="file"]').last();
  }

  private questionAt(index: number): Locator {
    return this.page.locator('[data-testid*="question"], .question, .question-item, .survey-question').nth(index);
  }

  private questionTextInput(index: number): Locator {
    return this.questionAt(index).locator('textarea, input[type="text"]').first();
  }

  private answerRows(questionIndex: number): Locator {
    return this.questionAt(questionIndex).locator('[data-testid*="answer"], .answer, .answer-item, li');
  }

  private answerTextInput(questionIndex: number, answerIndex: number): Locator {
    return this.answerRows(questionIndex).nth(answerIndex).locator('textarea, input[type="text"]').first();
  }

  private async questionAction(questionIndex: number, action: QuestionAction): Promise<void> {
    const question = this.questionAt(questionIndex);
    const matcher =
      action === 'delete'
        ? /delete|remove/i
        : action === 'duplicate'
          ? /duplicate|copy/i
          : action === 'moveUp'
            ? /move up|up/i
            : /move down|down/i;

    const button = question.locator('button, a').filter({ hasText: matcher }).first();
    await expect(button).toBeVisible({ timeout: 10_000 });
    await button.click();
  }

  public async waitForReady(): Promise<void> {
    await expect(this.page.locator('body')).toBeVisible();
    await expect(this.addQuestionButton).toBeVisible({ timeout: 30_000 });
  }

  public async openQuestionSectionFromAudienceStep(): Promise<void> {
    console.log('[edit-flow][designer] moving from audience step to question section');
    await expect(this.nextStepButton).toBeVisible({ timeout: 60_000 });
    await this.nextStepButton.click();
    await this.page.waitForTimeout(this.actionDelayMs);
    await expect(this.editScreeningCriteriaButton).toBeVisible({ timeout: 60_000 });
    await expect(this.addToSurveyMenuButton).toBeVisible({ timeout: 60_000 });
    console.log('[edit-flow][designer] question section is ready');
  }

  public async getQuestionCount(): Promise<number> {
    return this.page.locator('[data-testid*="question"], .question, .question-item, .survey-question').count();
  }

  public async addQuestion(): Promise<void> {
    await this.addQuestionButton.click();
  }

  public async deleteQuestion(index: number): Promise<void> {
    await this.questionAction(index, 'delete');
  }

  public async duplicateQuestion(index: number): Promise<void> {
    await this.questionAction(index, 'duplicate');
  }

  public async reorderQuestion(index: number, direction: 'up' | 'down'): Promise<void> {
    await this.questionAction(index, direction === 'up' ? 'moveUp' : 'moveDown');
  }

  public async addAnswer(questionIndex: number): Promise<void> {
    const question = this.questionAt(questionIndex);
    const addAnswerButton = question.locator('button, a').filter({ hasText: /add answer|new answer/i }).first();
    await expect(addAnswerButton).toBeVisible({ timeout: 10_000 });
    await addAnswerButton.click();
  }

  public async deleteAnswer(questionIndex: number, answerIndex: number): Promise<void> {
    const answer = this.answerRows(questionIndex).nth(answerIndex);
    const deleteButton = answer.locator('button, a').filter({ hasText: /delete|remove/i }).first();
    await expect(deleteButton).toBeVisible({ timeout: 10_000 });
    await deleteButton.click();
  }

  public async editQuestionText(index: number, text: string): Promise<void> {
    await this.questionTextInput(index).fill(text);
  }

  public async editAnswerText(questionIndex: number, answerIndex: number, text: string): Promise<void> {
    await this.answerTextInput(questionIndex, answerIndex).fill(text);
  }

  public async uploadAnswerImage(questionIndex: number, answerIndex: number, filePath: string): Promise<void> {
    const answer = this.answerRows(questionIndex).nth(answerIndex);
    const fileInput = answer.locator('input[type="file"]').first();

    if (await fileInput.count()) {
      await fileInput.setInputFiles(filePath);
      return;
    }

    const uploadButton = answer.locator('button, a').filter({ hasText: /upload image|add image|image/i }).first();
    await expect(uploadButton).toBeVisible({ timeout: 10_000 });
    await uploadButton.click();
    await expect(this.activeFileInput).toHaveCount(1, { timeout: 10_000 });
    await this.activeFileInput.setInputFiles(filePath);
  }

  public async removeAnswerImage(questionIndex: number, answerIndex: number): Promise<void> {
    const answer = this.answerRows(questionIndex).nth(answerIndex);
    const removeButton = answer.locator('button, a').filter({ hasText: /remove image|delete image|remove/i }).first();
    await expect(removeButton).toBeVisible({ timeout: 10_000 });
    await removeButton.click();
  }

  public async openLogicEditor(questionIndex: number): Promise<void> {
    const logicButton = this.questionAt(questionIndex).locator('button, a').filter({ hasText: /logic|conditions|branch/i }).first();
    await expect(logicButton).toBeVisible({ timeout: 10_000 });
    await logicButton.click();
  }

  public async addLogicRule(questionIndex: number, answerIndex: number, targetQuestionNumber: number, type: 'jump' | 'show' | 'visibility', countryCode?: string): Promise<void> {
    await this.openLogicEditor(questionIndex);

    const dialog = this.page.locator('[role="dialog"], .modal, .logic-editor').first();
    await expect(dialog).toBeVisible({ timeout: 10_000 });

    const selects = dialog.locator('select');
    if (await selects.count()) {
      await selects.nth(0).selectOption({ index: Math.max(answerIndex, 0) });
      if ((await selects.count()) > 1) {
        await selects.nth(1).selectOption({ label: type });
      }
      if ((await selects.count()) > 2) {
        await selects.nth(2).selectOption({ index: Math.max(targetQuestionNumber - 1, 0) });
      }
    }

    if (countryCode) {
      const countryInput = dialog.getByLabel(/country/i).or(dialog.locator('input[name*="country"], textarea[name*="country"]').first());
      if (await countryInput.count()) {
        await countryInput.fill(countryCode);
      }
    }

    const saveButton = dialog.locator('button, a').filter({ hasText: /save|apply|done/i }).first();
    await expect(saveButton).toBeVisible({ timeout: 10_000 });
    await saveButton.click();
  }

  public async removeLogicRule(questionIndex: number): Promise<void> {
    await this.openLogicEditor(questionIndex);
    const dialog = this.page.locator('[role="dialog"], .modal, .logic-editor').first();
    const removeButton = dialog.locator('button, a').filter({ hasText: /remove|delete/i }).first();
    await expect(removeButton).toBeVisible({ timeout: 10_000 });
    await removeButton.click();
  }

  public async saveSurvey(): Promise<void> {
    await expect(this.saveSurveyButton).toBeVisible({ timeout: 15_000 });
    await this.saveSurveyButton.click();
  }

  public async expectQuestionCountAtLeast(count: number): Promise<void> {
    await expect.poll(() => this.getQuestionCount()).toBeGreaterThanOrEqual(count);
  }

  public async getAnswerCount(questionIndex: number): Promise<number> {
    return this.answerRows(questionIndex).count();
  }

  public async expectAnswerCountAtLeast(questionIndex: number, count: number): Promise<void> {
    await expect.poll(() => this.getAnswerCount(questionIndex)).toBeGreaterThanOrEqual(count);
  }
}
