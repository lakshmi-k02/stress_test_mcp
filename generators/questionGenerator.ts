import { faker } from '@faker-js/faker';
import { generateAnswer, type AnswerGenerationOptions, type GeneratedAnswer } from './answerGenerator';
import { randomBoolean } from '../utils/random';

export type GeneratedLogicRule = {
  type: 'jump' | 'show' | 'visibility';
  targetQuestionNumber: number;
  triggerAnswerIndex: number;
  countryCode?: string;
};

export type GeneratedQuestion = {
  text: string;
  answers: GeneratedAnswer[];
  logic?: GeneratedLogicRule[];
};

export type QuestionGenerationOptions = AnswerGenerationOptions & {
  answerCount: number;
  includeLogic?: boolean;
  currentQuestionNumber: number;
  totalQuestionCount: number;
};

export function generateQuestion(options: QuestionGenerationOptions): GeneratedQuestion {
  const answers = Array.from({ length: options.answerCount }, () => generateAnswer(options));
  const logic = options.includeLogic ? buildLogic(options.currentQuestionNumber, options.totalQuestionCount, answers.length) : undefined;
  const sentence = faker.lorem.sentence({ min: 5, max: 12 });

  return {
    text: sentence.charAt(0).toUpperCase() + sentence.slice(1),
    answers,
    logic
  };
}

function buildLogic(currentQuestionNumber: number, totalQuestionCount: number, answerCount: number): GeneratedLogicRule[] | undefined {
  if (currentQuestionNumber >= totalQuestionCount || !randomBoolean(0.35)) {
    return undefined;
  }

  const nextTarget = Math.min(totalQuestionCount, currentQuestionNumber + faker.number.int({ min: 1, max: 5 }));
  const rules: GeneratedLogicRule[] = [
    {
      type: randomBoolean(0.5) ? 'jump' : 'show',
      targetQuestionNumber: nextTarget,
      triggerAnswerIndex: faker.number.int({ min: 0, max: Math.max(answerCount - 1, 0) })
    }
  ];

  if (randomBoolean(0.2)) {
    rules.push({
      type: 'visibility',
      targetQuestionNumber: nextTarget,
      triggerAnswerIndex: faker.number.int({ min: 0, max: Math.max(answerCount - 1, 0) }),
      countryCode: faker.location.countryCode()
    });
  }

  return rules;
}
