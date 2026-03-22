import path from 'node:path';
import { generateQuestion, type GeneratedQuestion } from './questionGenerator';

export type GeneratedSurvey = {
  title: string;
  questions: GeneratedQuestion[];
};

export type SurveyGenerationOptions = {
  title?: string;
  questionCount: number;
  answersPerQuestion: number;
  includeImages?: boolean;
  includeLogic?: boolean;
};

export function generateSurvey(options: SurveyGenerationOptions): GeneratedSurvey {
  const imageFixtures = options.includeImages
    ? [
        path.resolve(process.cwd(), 'fixtures/images/sample-upload.png')
      ]
    : [];

  return {
    title: options.title ?? `Stress Survey ${new Date().toISOString()}`,
    questions: Array.from({ length: options.questionCount }, (_, index) =>
      generateQuestion({
        answerCount: options.answersPerQuestion,
        includeLogic: options.includeLogic,
        currentQuestionNumber: index + 1,
        totalQuestionCount: options.questionCount,
        imageFixtures
      })
    )
  };
}
