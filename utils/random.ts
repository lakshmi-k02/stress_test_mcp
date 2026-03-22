import { faker } from '@faker-js/faker';

export function randomInt(min: number, max: number): number {
  return faker.number.int({ min, max });
}

export function randomBoolean(probability = 0.5): boolean {
  return faker.datatype.boolean({ probability });
}

export function randomItem<T>(items: T[]): T {
  if (!items.length) {
    throw new Error('randomItem requires at least one item.');
  }

  return items[randomInt(0, items.length - 1)];
}

export function randomText(minWords = 3, maxWords = 12): string {
  return faker.lorem.words(randomInt(minWords, maxWords));
}

export function shuffle<T>(items: T[]): T[] {
  return faker.helpers.shuffle(items);
}
