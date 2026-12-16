import React, { useEffect, useState } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, Vibration, ActivityIndicator } from 'react-native'
import Ionicons from 'react-native-vector-icons/Ionicons'
import * as SecureStore from 'expo-secure-store'
import { unlockWithPin, ApiError } from '../../services/api'

// The 6-digit PIN is checked on the server, the same PIN the web app uses.
const PIN_LENGTH = 6

type Props = {
  onUnlocked: () => void
  onLogout: () => void
}

export default function PINLockScreen({ onUnlocked, onLogout }: Props) {
  const [phone, setPhone] = useState<string | null>(null)
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    void (async () => {
      const saved = await SecureStore.getItemAsync('userPhone')
      if (!saved) onLogout()
      else setPhone(saved)
    })()
  }, [onLogout])

  const submit = async (value: string) => {
    if (!phone || checking) return
    setChecking(true)
    setError('')
    try {
      await unlockWithPin(phone, value)
      onUnlocked()
    } catch (err) {
      setPin('')
      setError(err instanceof ApiError ? err.message : 'PIN যাচাই করা যায়নি। আবার চেষ্টা করুন।')
      Vibration.vibrate([100, 50, 100])
    } finally {
      setChecking(false)
    }
  }

  const pressDigit = (digit: string) => {
    if (checking || pin.length >= PIN_LENGTH) return
    const next = pin + digit
    setPin(next)
    setError('')
    if (next.length === PIN_LENGTH) void submit(next)
  }

  const pressBackspace = () => {
    if (checking) return
    setPin(pin.slice(0, -1))
    setError('')
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>PIN দিন</Text>
        <Text style={styles.subtitle}>অ্যাকাউন্টে প্রবেশ করতে ৬ সংখ্যার PIN লিখুন</Text>
      </View>

      <View style={styles.pinDisplay}>
        {Array.from({ length: PIN_LENGTH }, (_, index) => (
          <View key={index} style={[styles.pinDot, index < pin.length && styles.pinDotFilled]} />
        ))}
      </View>

      {error ? <Text style={styles.errorText} accessibilityRole="alert">{error}</Text> : null}
      {checking ? <ActivityIndicator color="#38bdf8" style={{ marginBottom: 16 }} /> : null}

      <View style={styles.numberPad}>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
          <TouchableOpacity key={num} style={styles.numberButton} onPress={() => pressDigit(String(num))} disabled={checking}>
            <Text style={styles.numberText}>{num}</Text>
          </TouchableOpacity>
        ))}
        <View style={styles.numberButton} />
        <TouchableOpacity style={styles.numberButton} onPress={() => pressDigit('0')} disabled={checking}>
          <Text style={styles.numberText}>0</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.numberButton} onPress={pressBackspace} disabled={checking} accessibilityLabel="মুছুন">
          <Ionicons name="backspace" size={24} color="#3B82F6" />
        </TouchableOpacity>
      </View>

      <TouchableOpacity onPress={onLogout} disabled={checking}>
        <Text style={styles.link}>PIN ভুলে গেছেন? নতুন করে লগইন করুন</Text>
      </TouchableOpacity>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F4F6', paddingHorizontal: 20, paddingTop: 60, paddingBottom: 30 },
  header: { alignItems: 'center', marginBottom: 36 },
  title: { fontSize: 28, fontWeight: 'bold', color: '#1F2937', marginBottom: 8 },
  subtitle: { fontSize: 14, color: '#6B7280', textAlign: 'center' },
  pinDisplay: { flexDirection: 'row', justifyContent: 'center', gap: 14, marginBottom: 30 },
  pinDot: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#E5E7EB', borderWidth: 2, borderColor: '#D1D5DB' },
  pinDotFilled: { backgroundColor: '#3B82F6', borderColor: '#3B82F6' },
  errorText: { fontSize: 14, color: '#EF4444', textAlign: 'center', marginBottom: 16 },
  numberPad: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 20 },
  numberButton: { width: '33.33%', aspectRatio: 1.4, justifyContent: 'center', alignItems: 'center' },
  numberText: { fontSize: 26, fontWeight: '600', color: '#1F2937' },
  link: { fontSize: 14, color: '#3B82F6', fontWeight: '600', textAlign: 'center', marginTop: 12 },
})
