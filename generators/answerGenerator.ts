import { faker } from '@faker-js/faker';
import { randomBoolean, randomText } from '../utils/random';

export type GeneratedAnswer = {
  text: string;
  imagePath?: string;
};

export type AnswerGenerationOptions = {
  imageProbability?: number;
  imageFixtures?: string[];
};

export function generateAnswer(options: AnswerGenerationOptions = {}): GeneratedAnswer {
  const imageProbability = options.imageProbability ?? 0.2;
  const shouldAttachImage = randomBoolean(imageProbability) && !!options.imageFixtures?.length;

  return {
    text: `${faker.commerce.productAdjective()} ${randomText(2, 6)}`,
    imagePath: shouldAttachImage ? faker.helpers.arrayElement(options.imageFixtures ?? []) : undefined
  };
}
