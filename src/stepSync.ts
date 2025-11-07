import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Pedometer } from 'expo-sensors';
import { Platform } from 'react-native';

const STEP_SYNC_TASK = 'background-step-sync';
const STORAGE_KEY = '@step-sync/pending';
const DEFAULT_MIN_INTERVAL_SECONDS = 60 * 60; // 1 hour

export type StepSummary = {
  dayStartISO: string;
  dayEndISO: string;
  capturedAtISO: string;
  steps: number;
  platform: 'ios' | 'android';
};

export type RegisterStepSyncOptions = {
  /**
   * Minimum number of seconds between background fetch executions.
   * Both iOS and Android treat this as a hint.
   */
  minimumIntervalSeconds?: number;
};

/**
 * Register a background task that captures the current day's step count and persists it locally.
 * Call this once when your app boots (after permissions are granted).
 */
export async function registerDailyStepSyncAsync(
  options: RegisterStepSyncOptions = {},
) {
  await ensurePedometerPermissionsAsync();
  await ensureBackgroundTaskAvailabilityAsync();

  const requestedIntervalSeconds =
    options.minimumIntervalSeconds ?? DEFAULT_MIN_INTERVAL_SECONDS;
  const minimumIntervalMinutes = secondsToIntervalMinutes(requestedIntervalSeconds);

  if (await TaskManager.isTaskRegisteredAsync(STEP_SYNC_TASK)) {
    await BackgroundTask.unregisterTaskAsync(STEP_SYNC_TASK);
  }

  await BackgroundTask.registerTaskAsync(STEP_SYNC_TASK, {
    minimumInterval: minimumIntervalMinutes,
  });
}

export async function unregisterDailyStepSyncAsync() {
  const alreadyRegistered = await TaskManager.isTaskRegisteredAsync(STEP_SYNC_TASK);
  if (alreadyRegistered) {
    await BackgroundTask.unregisterTaskAsync(STEP_SYNC_TASK);
  }
}

/**
 * Collect the current day's steps immediately and store them for later syncing.
 */
export async function collectTodayStepsNowAsync() {
  await ensurePedometerPermissionsAsync();
  const summary = await collectTodayStepSummaryAsync();
  await appendPendingSummaryAsync(summary);
  return summary;
}

export async function collectTodayStepSummaryAsync(): Promise<StepSummary> {
  const available = await Pedometer.isAvailableAsync();
  if (!available) {
    throw new Error('Pedometer data is not available on this device.');
  }

  const endDate = new Date();
  const startDate = new Date(endDate);
  startDate.setHours(0, 0, 0, 0);

  const { steps } = await Pedometer.getStepCountAsync(startDate, endDate);

  return {
    dayStartISO: startDate.toISOString(),
    dayEndISO: endDate.toISOString(),
    capturedAtISO: new Date().toISOString(),
    steps,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
  };
}

export async function getPendingStepSummariesAsync(): Promise<StepSummary[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return [];
  }

  try {
    const parsed: StepSummary[] = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function consumePendingStepSummariesAsync(): Promise<StepSummary[]> {
  const summaries = await getPendingStepSummariesAsync();
  if (summaries.length) {
    await AsyncStorage.removeItem(STORAGE_KEY);
  }
  return summaries;
}

async function appendPendingSummaryAsync(summary: StepSummary) {
  const pending = await getPendingStepSummariesAsync();
  const filtered = pending.filter((item) => item.dayStartISO !== summary.dayStartISO);
  filtered.push(summary);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
}

async function ensurePedometerPermissionsAsync() {
  const statusResponse = await Pedometer.getPermissionsAsync?.();
  const initialStatus = statusResponse?.status ?? 'undetermined';

  if (initialStatus === 'granted') {
    return;
  }

  const requested = await Pedometer.requestPermissionsAsync?.();
  if (!requested || requested.status !== 'granted') {
    throw new Error('Motion/Activity permission is required to read step counts.');
  }
}

async function ensureBackgroundTaskAvailabilityAsync() {
  const status = await BackgroundTask.getStatusAsync();
  if (status === BackgroundTask.BackgroundTaskStatus.Restricted) {
    throw new Error('Background tasks are not available on this device.');
  }
}

if (Platform.OS !== 'web') {
  TaskManager.defineTask(STEP_SYNC_TASK, async () => {
    try {
      await ensurePedometerPermissionsAsync();
      const summary = await collectTodayStepSummaryAsync();
      await appendPendingSummaryAsync(summary);
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch (error) {
      console.error('[StepSync] Background task failed', error);
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

function secondsToIntervalMinutes(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return Math.max(15, minutes);
}
