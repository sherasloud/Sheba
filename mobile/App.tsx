import React, { useEffect, useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { NavigationContainer } from '@react-navigation/native'
import { createStackNavigator } from '@react-navigation/stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import * as SecureStore from 'expo-secure-store'
import * as ScreenOrientation from 'expo-screen-orientation'
import Ionicons from 'react-native-vector-icons/Ionicons'

import LoginScreen from './src/screens/auth/LoginScreen'
import OTPScreenWithConsent from './src/screens/auth/OTPScreenWithConsent'
import PINLockScreen from './src/screens/auth/PINLockScreen'
import HomeScreen from './src/screens/home/HomeScreen'
import VerificationScreen from './src/screens/verification/VerificationScreen'
import AddMoneyScreen from './src/screens/money/AddMoneyScreen'
import SendMoneyScreen from './src/screens/money/SendMoneyScreen'
import ScanQRScreen from './src/screens/money/ScanQRScreen'

const Stack = createStackNavigator()
const Tab = createBottomTabNavigator()

function AuthStack({ onAuthenticated }: { onAuthenticated: () => void }) {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="OTPVerification">
        {(props) => <OTPScreenWithConsent {...props} onAuthenticated={onAuthenticated} />}
      </Stack.Screen>
    </Stack.Navigator>
  )
}

function PINStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="PINLock" component={PINLockScreen} />
      <Stack.Screen name="Home" component={AppTabs} />
    </Stack.Navigator>
  )
}

function AppTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: true,
        headerStyle: { backgroundColor: '#111d2e' },
        headerTintColor: '#f8fafc',
        tabBarActiveTintColor: '#38bdf8',
        tabBarInactiveTintColor: '#94a3b8',
        tabBarStyle: { backgroundColor: '#111d2e', borderTopColor: '#27364a' },
        tabBarIcon: ({ focused, color, size }) => {
          const icons: Record<string, [string, string]> = {
            Home: ['home', 'home-outline'],
            AddMoney: ['wallet', 'wallet-outline'],
            SendMoney: ['send', 'send-outline'],
            ScanQR: ['qr-code', 'qr-code-outline'],
            Verification: ['shield-checkmark', 'shield-checkmark-outline'],
          }
          const [active, inactive] = icons[route.name] ?? ['ellipse', 'ellipse-outline']
          return <Ionicons name={focused ? active : inactive} size={size} color={color} />
        },
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: 'হোম' }} />
      <Tab.Screen name="AddMoney" component={AddMoneyScreen} options={{ title: 'টাকা যোগ করুন' }} />
      <Tab.Screen name="SendMoney" component={SendMoneyScreen} options={{ title: 'টাকা পাঠান' }} />
      <Tab.Screen name="ScanQR" component={ScanQRScreen} options={{ title: 'QR স্ক্যান' }} />
      <Tab.Screen name="Verification" component={VerificationScreen} options={{ title: 'যাচাইকরণ' }} />
    </Tab.Navigator>
  )
}

export default function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [isPINSet, setIsPINSet] = useState(false)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    void (async () => {
      try {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP)
        const [token, pinSet] = await Promise.all([
          SecureStore.getItemAsync('authToken'),
          SecureStore.getItemAsync('pinSet'),
        ])
        setIsLoggedIn(Boolean(token))
        setIsPINSet(Boolean(pinSet))
      } catch {
        setIsLoggedIn(false)
      } finally {
        setIsLoading(false)
      }
    })()
  }, [])

  if (isLoading) {
    return (
      <View style={{ alignItems: 'center', backgroundColor: '#08111f', flex: 1, justifyContent: 'center' }}>
        <ActivityIndicator color="#38bdf8" size="large" />
      </View>
    )
  }

  return (
    <NavigationContainer>
      {isLoggedIn ? (
        isPINSet ? <PINStack /> : <AppTabs />
      ) : (
        <AuthStack onAuthenticated={() => setIsLoggedIn(true)} />
      )}
    </NavigationContainer>
  )
}
