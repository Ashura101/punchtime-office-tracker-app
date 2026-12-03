import React from 'react';
import { Platform } from 'react-native';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useAppStore } from './store/useAppStore';
import { useTheme } from './theme';
import { TodayScreen } from './screens/Today';
import { HistoryScreen } from './screens/History';
import { SettingsScreen, ScheduleScreen } from './screens/Settings';
import { DayEditScreen } from './screens/DayEdit';
import { DataScreen } from './screens/Data';
import { OnboardingScreen } from './screens/Onboarding';
import { CalendarIcon, ClockIcon, GearIcon } from './components/Icons';

export type RootStack = {
  Onboarding: undefined;
  Tabs: undefined;
  DayEdit: { date: string };
  Schedule: undefined;
  Data: undefined;
};

const Stack = createNativeStackNavigator<RootStack>();
const Tab = createBottomTabNavigator();

function Tabs() {
  const c = useTheme();
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.textDim,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border },
      }}>
      <Tab.Screen
        name="Today"
        component={TodayScreen}
        options={{ tabBarIcon: ({ color }) => <ClockIcon color={color} /> }}
      />
      <Tab.Screen
        name="History"
        component={HistoryScreen}
        options={{ tabBarIcon: ({ color }) => <CalendarIcon color={color} /> }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ tabBarIcon: ({ color }) => <GearIcon color={color} /> }}
      />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const c = useTheme();
  const onboarded = useAppStore(s => s.settings.onboarded);
  const base = c.dark ? DarkTheme : DefaultTheme;
  return (
    <NavigationContainer
      theme={{
        ...base,
        colors: {
          ...base.colors,
          background: c.bg,
          card: c.surface,
          text: c.text,
          border: c.border,
          primary: c.accent,
        },
      }}>
      <Stack.Navigator screenOptions={{ headerShadowVisible: false }}>
        {!onboarded ? (
          <Stack.Screen name="Onboarding" component={OnboardingScreen} options={{ headerShown: false }} />
        ) : (
          <>
            <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
            <Stack.Screen
              name="DayEdit"
              component={DayEditScreen}
              // iOS: a page sheet with the screen's own header (grabber + title), see DayEdit.
              options={{ presentation: 'modal', title: 'Edit day', headerShown: Platform.OS !== 'ios' }}
            />
            <Stack.Screen name="Schedule" component={ScheduleScreen} options={{ title: 'Work schedule' }} />
            <Stack.Screen name="Data" component={DataScreen} options={{ title: 'Backup & export' }} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
