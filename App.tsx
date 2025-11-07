import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  StepSummary,
  collectTodayStepSummaryAsync,
  collectTodayStepsNowAsync,
  consumePendingStepSummariesAsync,
  getPendingStepSummariesAsync,
  registerDailyStepSyncAsync,
} from './src/stepSync';

export default function App() {
  const [todaySteps, setTodaySteps] = useState<number | null>(null);
  const [pending, setPending] = useState<StepSummary[]>([]);
  const [statusMessage, setStatusMessage] = useState<string>('Initializing…');

  const hydrateDashboard = useCallback(async () => {
    try {
      const summary = await collectTodayStepSummaryAsync();
      setTodaySteps(summary.steps);
    } catch (error) {
      console.warn(error);
    }
    const stored = await getPendingStepSummariesAsync();
    setPending(stored);
  }, []);

  useEffect(() => {
    registerDailyStepSyncAsync()
      .then(() => setStatusMessage('Background step sync is active.'))
      .catch((error) => setStatusMessage(String(error)))
      .finally(() => {
        hydrateDashboard();
      });
  }, [hydrateDashboard]);

  const handleCollectNow = useCallback(async () => {
    try {
      const summary = await collectTodayStepsNowAsync();
      setTodaySteps(summary.steps);
      const stored = await getPendingStepSummariesAsync();
      setPending(stored);
      Alert.alert('Steps queued', `Stored ${summary.steps} steps for today.`);
    } catch (error) {
      Alert.alert('Unable to read steps', String(error));
    }
  }, []);

  const handleConsumePending = useCallback(async () => {
    const queued = await consumePendingStepSummariesAsync();
    if (!queued.length) {
      Alert.alert('No pending data', 'Everything is already synced.');
      return;
    }

    // Replace this with your API call. Here we just log for demo purposes.
    console.log('[StepSync] Uploading summaries', queued);
    Alert.alert('Synced', `Uploaded ${queued.length} record(s).`);
    setPending([]);
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.headline}>Daily Step Sync</Text>
      <Text style={styles.status}>{statusMessage}</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Today</Text>
        <Text style={styles.metric}>{todaySteps ?? '—'}</Text>
        <Text style={styles.metricLabel}>steps since midnight</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Pending Uploads</Text>
        <Text style={styles.metric}>{pending.length}</Text>
        <Text style={styles.metricLabel}>queued summaries</Text>
      </View>

      <View style={styles.buttonRow}>
        <Button title="Collect now" onPress={handleCollectNow} />
        <Button title="Mark pending synced" onPress={handleConsumePending} />
      </View>

      <Text style={styles.hint}>
        Background fetch runs opportunistically once the system allows it (usually every few
        hours). Each run snapshots the current day&apos;s steps using the platform pedometer APIs
        and stores them locally so you can sync them to your backend when convenient.
      </Text>

      <StatusBar style="auto" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    padding: 24,
    gap: 24,
  },
  headline: {
    fontSize: 24,
    fontWeight: '600',
  },
  status: {
    fontSize: 14,
    color: '#444',
  },
  card: {
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 12,
    padding: 16,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 8,
  },
  metric: {
    fontSize: 36,
    fontWeight: '700',
  },
  metricLabel: {
    fontSize: 12,
    color: '#666',
  },
  buttonRow: {
    flexDirection: 'column',
    gap: 12,
  },
  hint: {
    fontSize: 12,
    color: '#555',
  },
});
