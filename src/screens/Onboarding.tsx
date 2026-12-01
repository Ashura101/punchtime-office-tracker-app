import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScheduleEditor } from '../components/ScheduleEditor';
import { Button, Title } from '../components/ui';
import { useAppStore } from '../store/useAppStore';
import { space, useTheme } from '../theme';

export function OnboardingScreen() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const initial = useAppStore(s => s.schedule);
  const complete = useAppStore(s => s.completeOnboarding);
  const [schedule, setSchedule] = useState(initial);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView
        contentContainerStyle={{
          padding: space(5),
          paddingTop: insets.top + space(6),
          paddingBottom: space(32),
          gap: space(5),
        }}>
        <View style={{ gap: space(2) }}>
          <Title>Your work hours</Title>
          <Text style={{ color: c.textDim, fontSize: 16, lineHeight: 22 }}>
            Set them once. Pick days, set your times and tap Apply. If some
            days are different, select those and apply again.
          </Text>
        </View>
        <ScheduleEditor value={schedule} onChange={setSchedule} />
      </ScrollView>
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          padding: space(5),
          paddingBottom: insets.bottom + space(4),
          backgroundColor: c.bg,
        }}>
        <Button
          big
          title="Start tracking"
          onPress={() => complete(schedule)}
        />
      </View>
    </View>
  );
}
