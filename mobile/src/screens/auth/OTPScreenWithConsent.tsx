import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
  const [otp, setOtp] = useState('')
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
    setOtp(code)
    setIsLoading(true)
    setError('')

    try {
      await authService.verifyOTP(phoneNumber, code)
      listenerRef.current?.remove()
      onAuthenticated()
    } catch (verifyError) {
      isVerifyingRef.current = false
      setOtp('')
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
      if (isSupported()) {
        listenerRef.current = listenForOtp((listenerError, message) => {
          if (listenerError || !message) return
          const code = /\b(\d{6})\b/.exec(message)?.[1]
          if (code) void verifyCode(code)
        })
        try {
          const isListening = await startUserConsent()
          if (!isListening) {
            listenerRef.current?.remove()
            listenerRef.current = null
          }
        } catch {
          listenerRef.current?.remove()
          listenerRef.current = null
        }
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

  const handleVerify = () => {
    if (otp.length !== 6) {
      setError('৬ সংখ্যার OTP লিখুন')
      return
    }
    void verifyCode(otp)
  }

  const handleResend = () => {
    if (timeLeft > 0 || isSending || isLoading) return
    setOtp('')
    setError('')
    void requestOtp()
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={styles.eyebrow}>শেবা</Text>
            <Text style={styles.title}>OTP যাচাই করুন</Text>
            <Text style={styles.subtitle}>
              {phoneNumber} নম্বরে পাঠানো ৬ সংখ্যার কোডটি লিখুন। Android-এ SMS এলে Google-এর সম্মতি prompt দেখাবে।
            </Text>
          </View>

          <TextInput
            accessibilityLabel="৬ সংখ্যার OTP"
            autoComplete="sms-otp"
            editable={!isLoading}
            keyboardType="number-pad"
            maxLength={6}
            onChangeText={(value) => {
              setOtp(value.replace(/\D/g, '').slice(0, 6))
              setError('')
            }}
            placeholder="000000"
            placeholderTextColor="#64748b"
            style={styles.otpInput}
            value={otp}
          />

          {isSending ? (
            <View style={styles.statusRow}>
              <ActivityIndicator color="#38bdf8" size="small" />
              <Text style={styles.statusText}>নিরাপদভাবে OTP পাঠানো হচ্ছে…</Text>
            </View>
          ) : null}

          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

          <TouchableOpacity
            accessibilityRole="button"
            disabled={isLoading || isSending || otp.length !== 6}
            onPress={handleVerify}
            style={[styles.primaryButton, (isLoading || isSending || otp.length !== 6) && styles.disabledButton]}
          >
            {isLoading ? <ActivityIndicator color="#08111f" /> : <Text style={styles.primaryButtonText}>যাচাই করে এগিয়ে যান</Text>}
          </TouchableOpacity>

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
            SMS পড়ার আগে Android-এর সম্মতি চাইবে। অনুমতি না দিলে কোড হাতে লিখেও যাচাই করতে পারবেন।
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#08111f' },
  flex: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  header: { marginBottom: 28 },
  eyebrow: { color: '#38bdf8', fontSize: 14, fontWeight: '700', marginBottom: 12 },
  title: { color: '#f8fafc', fontSize: 28, fontWeight: '700', marginBottom: 10 },
  subtitle: { color: '#aab8ca', fontSize: 15, lineHeight: 23 },
  otpInput: {
    backgroundColor: '#111d2e',
    borderColor: '#2b3b50',
    borderRadius: 14,
    borderWidth: 1,
    color: '#f8fafc',
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: 10,
    marginBottom: 18,
    padding: 16,
    textAlign: 'center',
  },
  statusRow: { alignItems: 'center', flexDirection: 'row', gap: 10, marginBottom: 18 },
  statusText: { color: '#aab8ca', fontSize: 13 },
  error: { color: '#fca5a5', fontSize: 14, marginBottom: 16 },
  primaryButton: { alignItems: 'center', backgroundColor: '#38bdf8', borderRadius: 12, padding: 16 },
  primaryButtonText: { color: '#08111f', fontSize: 16, fontWeight: '700' },
  disabledButton: { opacity: 0.5 },
  resendButton: { alignItems: 'center', marginTop: 22, padding: 10 },
  resendText: { color: '#7dd3fc', fontSize: 14, fontWeight: '600' },
  mutedText: { color: '#64748b' },
  privacyNote: { color: '#718198', fontSize: 12, lineHeight: 18, marginTop: 28, textAlign: 'center' },
})
