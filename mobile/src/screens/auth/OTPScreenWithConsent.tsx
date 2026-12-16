import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import {
  isSupported,
  listenForOtp,
  startUserConsent,
} from 'react-native-android-otp-verification-api'
import { authService } from '../../services/auth'

interface OtpScreenProps {
  route: { params?: { phoneNumber?: string } }
  onAuthenticated: () => void
}

export default function OTPScreenWithConsent({ route, onAuthenticated }: OtpScreenProps) {
  const phoneNumber = route.params?.phoneNumber ?? ''
  const [isLoading, setIsLoading] = useState(false)
  const [isSending, setIsSending] = useState(true)
  const [timeLeft, setTimeLeft] = useState(120)
  const [error, setError] = useState('')
  const listenerRef = useRef<{ remove: () => void } | null>(null)
  const isVerifyingRef = useRef(false)
  const isMountedRef = useRef(true)

  const verifyCode = useCallback(async (code: string) => {
    if (code.length !== 6 || isVerifyingRef.current) return

    isVerifyingRef.current = true
    setIsLoading(true)
    setError('')

    try {
      const result = await authService.verifyOTP(phoneNumber, code)
      if (!result.exists) {
        // Accounts are opened on the web. Clear the half-login so nothing is left behind.
        await authService.logout()
        throw new Error('এই নম্বরে Sheba অ্যাকাউন্ট পাওয়া যায়নি। ওয়েবসাইট থেকে অ্যাকাউন্ট খুলুন।')
      }
      listenerRef.current?.remove()
      onAuthenticated()
    } catch (verifyError) {
      isVerifyingRef.current = false
      setError(verifyError instanceof Error ? verifyError.message : 'OTP যাচাই করা যায়নি')
    } finally {
      if (isMountedRef.current) setIsLoading(false)
    }
  }, [onAuthenticated, phoneNumber])

  const requestOtp = useCallback(async () => {
    setIsSending(true)
    setError('')
    listenerRef.current?.remove()
    listenerRef.current = null

    try {
      if (!isSupported()) {
        setTimeLeft(0)
        setError('স্বয়ংক্রিয় OTP যাচাই শুধু Android-এ সমর্থিত।')
        return
      }

      listenerRef.current = listenForOtp((listenerError, message) => {
        if (listenerError || !message) {
          if (isMountedRef.current) {
            setTimeLeft(0)
            setError('SMS সম্মতি না পাওয়ায় OTP পড়া যায়নি। আবার চেষ্টা করুন।')
          }
          return
        }
        const code = /\b(\d{6})\b/.exec(message)?.[1]
        if (code) void verifyCode(code)
      })
      const isListening = await startUserConsent()
      if (!isListening) {
        listenerRef.current?.remove()
        listenerRef.current = null
        throw new Error('SMS সম্মতি prompt চালু করা যায়নি। আবার চেষ্টা করুন।')
      }

      await authService.sendOTP(phoneNumber)

      setTimeLeft(120)
      setError('')
    } catch (sendError) {
      setTimeLeft(0)
      setError(sendError instanceof Error ? sendError.message : 'OTP পাঠানো যায়নি')
    } finally {
      if (isMountedRef.current) setIsSending(false)
    }
  }, [phoneNumber, verifyCode])

  useEffect(() => {
    isMountedRef.current = true
    void requestOtp()
    return () => {
      isMountedRef.current = false
      listenerRef.current?.remove()
      listenerRef.current = null
    }
  }, [requestOtp])

  useEffect(() => {
    if (timeLeft === 0) return
    const timer = setTimeout(() => setTimeLeft((seconds) => seconds - 1), 1000)
    return () => clearTimeout(timer)
  }, [timeLeft])

  const handleResend = () => {
    if (timeLeft > 0 || isSending || isLoading) return
    setError('')
    void requestOtp()
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>শেবা</Text>
          <Text style={styles.title}>OTP যাচাই করুন</Text>
          <Text style={styles.subtitle}>
            {phoneNumber} নম্বরে OTP পাঠানো হয়েছে। Android-এর সম্মতি prompt-এ Allow চাপলে কোডটি স্বয়ংক্রিয়ভাবে যাচাই হবে।
          </Text>
        </View>

        <View style={styles.waitingCard}>
          {isLoading ? <ActivityIndicator color="#38bdf8" size="small" /> : null}
          <Text style={styles.waitingText}>
            {isLoading ? 'OTP যাচাই করা হচ্ছে…' : 'SMS-এর সম্মতি prompt-এর জন্য অপেক্ষা করুন'}
          </Text>
        </View>

        {isSending ? (
          <View style={styles.statusRow}>
            <ActivityIndicator color="#38bdf8" size="small" />
            <Text style={styles.statusText}>নিরাপদভাবে OTP পাঠানো হচ্ছে…</Text>
          </View>
        ) : null}

        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

        <TouchableOpacity
          accessibilityRole="button"
          disabled={timeLeft > 0 || isSending || isLoading}
          onPress={handleResend}
          style={styles.resendButton}
        >
          <Text style={[styles.resendText, (timeLeft > 0 || isSending) && styles.mutedText]}>
            {timeLeft > 0 ? `আবার OTP পাঠান ${timeLeft} সেকেন্ড পর` : 'আবার OTP পাঠান'}
          </Text>
        </TouchableOpacity>

        <Text style={styles.privacyNote}>
          SMS পড়ার আগে Android-এর সম্মতি চাইবে। OTP হাতে লেখার কোনো প্রয়োজন নেই। সম্মতি না পেলে আবার OTP পাঠানোর চেষ্টা করুন।
        </Text>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#08111f' },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  header: { marginBottom: 28 },
  eyebrow: { color: '#38bdf8', fontSize: 14, fontWeight: '700', marginBottom: 12 },
  title: { color: '#f8fafc', fontSize: 28, fontWeight: '700', marginBottom: 10 },
  subtitle: { color: '#aab8ca', fontSize: 15, lineHeight: 23 },
  waitingCard: { alignItems: 'center', backgroundColor: '#111d2e', borderColor: '#2b3b50', borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 10, justifyContent: 'center', marginBottom: 18, padding: 18 },
  waitingText: { color: '#aab8ca', fontSize: 14, textAlign: 'center' },
  statusRow: { alignItems: 'center', flexDirection: 'row', gap: 10, marginBottom: 18 },
  statusText: { color: '#aab8ca', fontSize: 13 },
  error: { color: '#fca5a5', fontSize: 14, marginBottom: 16 },
  resendButton: { alignItems: 'center', marginTop: 22, padding: 10 },
  resendText: { color: '#7dd3fc', fontSize: 14, fontWeight: '600' },
  mutedText: { color: '#64748b' },
  privacyNote: { color: '#718198', fontSize: 12, lineHeight: 18, marginTop: 28, textAlign: 'center' },
})
