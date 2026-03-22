import fs from 'node:fs';
import path from 'node:path';

export interface TestCredentials {
  email: string;
  password: string;
}

export interface ProjectSetupData {
  country?: string;
  sampleSize?: number;
}

export interface CreateSurveyQuestionScenario {
  id: string;
  questionText: string;
  answers?: string[];
}

export interface CreateSurveyQuestionData {
  enabled?: boolean;
  publish?: boolean;
  preview?: boolean;
  scenarioIds?: string[];
  scenarios?: CreateSurveyQuestionScenario[];
}

export interface StressTimingData {
  stepAttempts?: number;
  humanDelayMs?: number;
  humanDelayJitterMs?: number;
  settleDelayMs?: number;
  typingDelayMs?: number;
  stepLoggingEnabled?: boolean;
}

export interface EditExistingSurveyQuestionData {
  enabled?: boolean;
  publish?: boolean;
  preview?: boolean;
  surveyName?: string;
  scenarioIds?: string[];
  scenarios?: CreateSurveyQuestionScenario[];
}

interface TestDataFile {
  credentials?: Partial<TestCredentials>;
  projectSetup?: ProjectSetupData | ProjectSetupData[];
  surveyLanguage?: string;
  createSurveyQuestion?: CreateSurveyQuestionData;
  editExistingSurveyQuestion?: EditExistingSurveyQuestionData;
  timing?: StressTimingData;
}

function resolveTestDataPath(fileName = 'test-data.json'): string {
  return path.resolve(__dirname, '../data', fileName);
}

function readTestDataFile(fileName = 'test-data.json'): TestDataFile {
  const testDataPath = resolveTestDataPath(fileName);
  if (!fs.existsSync(testDataPath)) {
    return {};
  }

  const raw = fs.readFileSync(testDataPath, 'utf-8');
  return JSON.parse(raw) as TestDataFile;
}

export function getTestCredentials(fileName = 'test-data.json'): TestCredentials {
  const data = readTestDataFile(fileName);
  const email = data.credentials?.email ?? process.env.MAKEOPINION_EMAIL ?? '';
  const password = data.credentials?.password ?? process.env.MAKEOPINION_PASSWORD ?? '';

  return { email, password };
}

export function getProjectSetupData(fileName = 'test-data.json'): ProjectSetupData {
  return getProjectSetupsData(fileName)[0] ?? {};
}

export function getProjectSetupsData(fileName = 'test-data.json'): ProjectSetupData[] {
  const data = readTestDataFile(fileName);
  const sampleSizeFromEnv = process.env.MAKEOPINION_SAMPLE_SIZE;
  const projectSetups = Array.isArray(data.projectSetup)
    ? data.projectSetup
    : data.projectSetup
      ? [data.projectSetup]
      : [{}];

  return projectSetups.map((projectSetup) => ({
    country: projectSetup.country ?? process.env.MAKEOPINION_COUNTRY,
    sampleSize: projectSetup.sampleSize ?? (sampleSizeFromEnv ? Number(sampleSizeFromEnv) : undefined)
  }));
}

export function getSurveyLanguage(fileName = 'test-data.json'): string {
  const data = readTestDataFile(fileName);
  return data.surveyLanguage ?? process.env.MAKEOPINION_SURVEY_LANGUAGE ?? 'English';
}

export function getCreateSurveyQuestionData(): Required<Omit<CreateSurveyQuestionData, 'scenarios'>> & {
  scenarios: CreateSurveyQuestionScenario[];
} {
  const data = readTestDataFile();
  const config = data.createSurveyQuestion ?? {};
  const selectedScenarioIds = (
    process.env.MAKEOPINION_CREATE_SURVEY_SCENARIOS
      ?.split(',')
      .map((value) => value.trim())
      .filter(Boolean) ??
    config.scenarioIds ??
    []
  ).map((value) => value.toLowerCase());

  const scenarios = (config.scenarios ?? [])
    .filter((scenario) => selectedScenarioIds.length === 0 || selectedScenarioIds.includes(scenario.id.toLowerCase()))
    .map((scenario) => ({
      ...scenario,
      answers: Array.isArray(scenario.answers) ? scenario.answers : []
    }));

  return {
    enabled: config.enabled !== false,
    publish: config.publish !== false,
    preview: config.preview !== false,
    scenarioIds: selectedScenarioIds,
    scenarios
  };
}

export function getEditExistingSurveyQuestionData(
  fileName = 'test-data.edit-flow.json'
): Required<Omit<EditExistingSurveyQuestionData, 'scenarios'>> & {
  scenarios: CreateSurveyQuestionScenario[];
} {
  const data = readTestDataFile(fileName);
  const config = data.editExistingSurveyQuestion ?? {};
  const selectedScenarioIds = (
    process.env.MAKEOPINION_EDIT_SURVEY_SCENARIOS
      ?.split(',')
      .map((value) => value.trim())
      .filter(Boolean) ??
    config.scenarioIds ??
    []
  ).map((value) => value.toLowerCase());

  const scenarios = (config.scenarios ?? [])
    .filter((scenario) => selectedScenarioIds.length === 0 || selectedScenarioIds.includes(scenario.id.toLowerCase()))
    .map((scenario) => ({
      ...scenario,
      answers: Array.isArray(scenario.answers) ? scenario.answers : []
    }));

  return {
    enabled: config.enabled !== false,
    publish: config.publish !== false,
    preview: config.preview !== false,
    surveyName: config.surveyName ?? '',
    scenarioIds: selectedScenarioIds,
    scenarios
  };
}

export function getStressTimingData(fileName = 'test-data.json'): StressTimingData {
  const data = readTestDataFile(fileName);

  return {
    stepAttempts: data.timing?.stepAttempts,
    humanDelayMs: data.timing?.humanDelayMs,
    humanDelayJitterMs: data.timing?.humanDelayJitterMs,
    settleDelayMs: data.timing?.settleDelayMs,
    typingDelayMs: data.timing?.typingDelayMs,
    stepLoggingEnabled: data.timing?.stepLoggingEnabled
  };
}
