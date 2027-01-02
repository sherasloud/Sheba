'use client'

import { useState, useEffect } from 'react'
import { compressProfileImage } from '@/lib/profile/compress-image'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowUp, ArrowDown, LogOut, Copy, Check, Upload, User } from 'lucide-react'
import Link from 'next/link'
import { ChangePinRow, LanguageRow, NotificationRow } from '@/components/settings-rows'
import { savedLanguage, saveLanguage, useLanguage } from '@/lib/language'
import { disablePush } from '@/lib/push-client'

// Show a short form of a long transaction ID; the copy button still copies the full ID.
function shortTxId(id: string) {
  const full = String(id).replace('_rcv', '')
  return full.length > 16 ? `${full.slice(0, 8)}…${full.slice(-6)}` : full
}

// Operator logo chosen by the mobile number prefix (013/017 GP, 014/019 Banglalink, 015 Teletalk, 016 Airtel, 018 Robi).
const CARD_LOGO_BY_BRAND: Record<string, string> = { VISA: '/images/visa-logo.png', MASTERCARD: '/images/mastercard-logo.png', AMEX: '/images/amex-logo.png' }

const OPERATOR_LOGO_BY_PREFIX: Record<string, string> = {
  '013': '/images/grameenphone-logo.png',
  '017': '/images/grameenphone-logo.png',
  '014': '/images/banglalink-logo.png',
  '019': '/images/banglalink-logo.png',
  '015': '/images/teletalk-logo.webp',
  '016': '/images/airtel-logo.png',
  '018': '/images/robi-logo.jpeg',
}

export default function InboxPage() {
  const router = useRouter()
  const { t, tb } = useLanguage()
  const [activeTab, setActiveTab] = useState('transactions')
  const [transactions, setTransactions] = useState([])
  const [notifications, setNotifications] = useState<any[]>([])
  const [notificationsError, setNotificationsError] = useState('')
  const [loading, setLoading] = useState(true)
  const [transactionsError, setTransactionsError] = useState('')
  const [userPhone, setUserPhone] = useState('')
  const [userName, setUserName] = useState('')
  const [isVerified, setIsVerified] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [profilePic, setProfilePic] = useState<string | null>(null)
  const [uploadingProfile, setUploadingProfile] = useState(false)
  const [transactionProfilePics, setTransactionProfilePics] = useState<Record<string, string | null>>({})
  const [showNameModal, setShowNameModal] = useState(false)
  const [newName, setNewName] = useState('')

  useEffect(() => {
    const phone = localStorage.getItem('phoneNumber')
    const name = localStorage.getItem('userName') || 'User'
  if (!phone) {
      router.push('/pin')
      return
    }
    if (new URLSearchParams(window.location.search).get('tab') === 'notifications') setActiveTab('notifications')
    setUserPhone(phone)
    setUserName(name)
    setNewName(name)
  fetch(`/api/verification-status?phone=${encodeURIComponent(phone)}`)
    .then((response) => response.ok ? response.json() : null)
    .then((result) => setIsVerified(result?.success === true && result.data?.nidVerified === true))
    .catch(() => setIsVerified(false))
  loadTransactions(phone)
    loadNotifications(phone)
  }, [router])

  const loadNotifications = async (phone: string) => {
    try {
      const trimmedPhone = phone.trim()
      const response = await fetch('/api/get-notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: trimmedPhone }),
      })

      const data = await response.json()
      if (response.ok) {
        setNotifications(data.notifications || [])
        setNotificationsError('')
      } else {
        setNotificationsError(response.status === 401 ? data.message : 'বিজ্ঞপ্তি আনা যায়নি। একটু পরে আবার চেষ্টা করুন।')
      }
    } catch (error) {
      console.error('[v0] Error loading notifications:', error)
      setNotificationsError('ইন্টারনেট সংযোগে সমস্যা হয়েছে।')
    }
  }

  // Seen once the tab is open. The list keeps its "new" colour until the next visit.
  const hasUnread = notifications.some((notif) => !notif.isRead)
  useEffect(() => {
    if (activeTab === 'notifications' && hasUnread) {
      void fetch('/api/notifications', { method: 'POST' }).catch(() => {})
    }
  }, [activeTab, hasUnread])

  const handleNameChange = async () => {
    const name = newName.trim().replace(/\s+/g, ' ')
    if (!name) return
    try {
      const response = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: userPhone, fullName: name }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) {
        alert(data.error || 'নাম সংরক্ষণ করা যায়নি')
        return
      }
      localStorage.setItem('userName', data.fullName)
      setUserName(data.fullName)
      setNewName(data.fullName)
      setShowNameModal(false)
    } catch {
      alert('নেটওয়ার্ক সমস্যা, আবার চেষ্টা করুন')
    }
  }

  const loadTransactions = async (phone: string) => {
    try {
      const trimmedPhone = phone.trim()
      console.log('[v0] Inbox: Loading transactions for:', trimmedPhone)
      
      const response = await fetch('/api/get-transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: trimmedPhone }),
      })

      const data = await response.json()
      console.log('[v0] Inbox: API response:', { status: response.status, count: data.transactions?.length })

      if (response.ok) {
        setTransactions(data.transactions || [])
        setTransactionsError('')
      } else {
        setTransactionsError(response.status === 401 ? data.message : 'লেনদেন আনা যায়নি। একটু পরে আবার চেষ্টা করুন।')
        console.error('[v0] Inbox: API error:', data)
      }
    } catch (error) {
      console.error('[v0] Error loading transactions:', error)
    } finally {
      setLoading(false)
    }
  }

  const formatDate = (date: string | Date) => {
    const d = new Date(date)
    const options: Intl.DateTimeFormatOptions = {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }
    return d.toLocaleDateString('bn-BD', options)
  }

  const getMonthYear = (date: string | Date) => {
    const d = new Date(date)
    return d.toLocaleDateString('bn-BD', { month: 'long', year: 'numeric' })
  }

  const groupedTransactions = transactions.reduce((acc: any, tx: any) => {
    const monthYear = getMonthYear(tx.createdAt)
    if (!acc[monthYear]) acc[monthYear] = []
    acc[monthYear].push(tx)
    return acc
  }, {})

  // Money goes out if this is the user's transaction
  const isMoneyOut = (tx: any) => tx.phonenumber === userPhone
  // Description contains recipient info
  const otherParty = (tx: any) => tx.description?.split(' ')?.pop() || 'Transaction'

  const handleLogout = async () => {
    // Stop this account's notifications on this phone, without letting a slow network block logout.
    await Promise.race([disablePush().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 3000))])
    const language = savedLanguage()
    localStorage.clear()
    if (language) saveLanguage(language)
    router.push('/pin')
  }

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  const handleProfilePicUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !userPhone) return

    setUploadingProfile(true)
    try {
      const dataUrl = await compressProfileImage(file)
      const response = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: userPhone, profilePic: dataUrl }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) {
        alert(data.error || 'ছবি সংরক্ষণ করা যায়নি')
        return
      }
      setProfilePic(dataUrl)
    } catch {
      alert('ছবি আপলোড করা যায়নি')
    } finally {
      setUploadingProfile(false)
      e.target.value = ''
    }
  }

  // Own photo and name come from the server, so they show on every device.
  useEffect(() => {
    if (!userPhone) return
    fetch('/api/user-profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: userPhone }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user?.profilePic) setProfilePic(d.user.profilePic)
        if (d?.user?.fullName) setUserName(d.user.fullName)
      })
      .catch(() => {})
  }, [userPhone])

  // Photos of people in this user's transactions, fetched from the server.
  useEffect(() => {
    if (!userPhone || transactions.length === 0) return
    const normalize = (value: string) => {
      let digits = value.replace(/\D/g, '')
      if (digits.startsWith('880')) digits = digits.slice(3)
      if (digits.length === 10 && digits.startsWith('1')) digits = `0${digits}`
      return digits
    }
    const others = [...new Set(
      transactions.map((tx: any) => tx.description?.split(' ')?.pop()).filter(Boolean)
    )] as string[]

    fetch('/api/profile/pictures', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: userPhone, phones: others }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.pictures) return
        const pics: Record<string, string | null> = {}
        for (const other of others) {
          const pic = d.pictures[normalize(other)]
          if (pic) pics[other] = pic
        }
        setTransactionProfilePics(pics)
      })
      .catch(() => {})
  }, [userPhone, transactions])

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="flex items-center justify-between bg-white px-5 pb-3 pt-5">
        <button onClick={() => router.push('/')} className="flex h-11 w-11 items-center justify-center text-[#142033]" aria-label="Back">
          <ArrowLeft size={30} strokeWidth={1.8} />
        </button>
        <img src="/images/inbox-header-logo.png" alt="সেবা" className="h-10 w-[150px] object-contain" />
        <div className="w-11" />
      </header>

      {/* Tabs */}
      <div className="flex gap-0 bg-white sticky top-0 z-10">
        <button
          onClick={() => setActiveTab('transactions')}
          className={`flex-1 py-3 px-4 font-medium transition-colors ${
            activeTab === 'transactions'
              ? 'text-[#1FBFFF]'
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          {t("Transactions", "লেনদেন")}
        </button>
        <button
          onClick={() => setActiveTab('notifications')}
          className={`flex-1 py-3 px-4 font-medium transition-colors ${
            activeTab === 'notifications'
              ? 'text-[#1FBFFF]'
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          {t("Notifications", "বিজ্ঞপ্তি")}
        </button>
        <button
          onClick={() => setActiveTab('account')}
          className={`flex-1 py-3 px-4 font-medium transition-colors ${
            activeTab === 'account'
              ? 'text-[#1FBFFF]'
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          {t("Settings", "সেটিংস")}
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {/* Transactions Tab */}
        {activeTab === 'transactions' && (
          <div className="p-0">
            {loading ? (
              <div className="flex items-center justify-center h-40">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#1FBFFF]"></div>
              </div>
            ) : transactions.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-40">
                <p className="text-gray-500 text-center">{transactionsError || tb("No transactions", "কোন লেনদেন নেই")}</p>
              </div>
            ) : (
              <div className="space-y-0">
                {transactions.map((tx: any, index: number) => {
                  const isReceived = tx.description?.includes('Received from')
                  const isAddMoney = tx.type === 'add_money'
                  const isCredit = isReceived || isAddMoney
                  const isFailed = tx.status === 'failed'
                  const otherPhone = tx.description?.split(' ')?.pop() || tx.phonenumber
                  const colors = ['bg-purple-500', 'bg-green-500', 'bg-pink-500', 'bg-red-500', 'bg-orange-500']
                  const hash = (otherPhone?.charCodeAt(0) || 0) % colors.length
                  const bgColor = colors[hash]
                  
                  const userProfilePic = transactionProfilePics[otherPhone]
                  const displayChar = otherPhone ? otherPhone.charAt(0).toUpperCase() : null
                  const isRecharge = tx.type === 'recharge'
                  const rechargePhone = isRecharge ? String(otherPhone || '') : ''
                  const operatorLogo = isRecharge ? OPERATOR_LOGO_BY_PREFIX[rechargePhone.slice(0, 3)] : undefined
                  const cardBrand = isAddMoney ? tx.description?.match(/\b(VISA|MASTERCARD|AMEX)\b/)?.[1] : undefined
                  const brandLogo = cardBrand ? CARD_LOGO_BY_BRAND[cardBrand] : undefined
                  const iconLogo = operatorLogo || brandLogo
                  const addMoneyNoLogo = isAddMoney && !iconLogo

                  return (
                    <div
                      key={tx.id}
                      className="flex items-center gap-4 p-2 bg-white mx-2 my-0 hover:bg-gray-50 transition"
                    >
                      <div className={`w-12 h-12 ${iconLogo ? 'rounded-xl' : addMoneyNoLogo || isReceived ? 'rounded-full bg-[#38afe8]' : `rounded-full ${bgColor}`} flex items-center justify-center text-white font-bold text-sm flex-shrink-0 overflow-hidden`}>
                        {iconLogo ? (
                          <img src={iconLogo} alt={cardBrand || 'Operator'} className="w-full h-full object-contain" />
                        ) : addMoneyNoLogo ? (
                          <span className="text-2xl leading-none">+</span>
                        ) : userProfilePic ? (
                          <img src={userProfilePic} alt={otherPhone || 'Profile'} className="w-full h-full object-cover" />
  ) : displayChar ? (
  displayChar
  ) : (
  <User size={22} strokeWidth={1.8} aria-hidden="true" />
  )}
                      </div>
                      
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-gray-900">
                          {isReceived ? t('Received', 'টাকা পেয়েছেন') : isAddMoney ? `${t('Add Money', 'টাকা যোগ')}${tx.description?.match(/\b(VISA|MASTERCARD|AMEX)\b/)?.[1] ? ` · ${tx.description.match(/\b(VISA|MASTERCARD|AMEX)\b/)[1]}` : ''}` : tx.type === 'transfer' ? t('Send Money', 'টাকা পাঠিয়েছেন') : tx.type === 'cashout' ? t('Cashout', 'ক্যাশআউট') : isRecharge ? t('Recharge', 'রিচার্জ') : t('Payment', 'পেমেন্ট')}{isFailed && <span className="ml-1 text-sm font-normal text-gray-500">{tb('(Failed, refunded)', '(ব্যর্থ, ফেরত দেওয়া হয়েছে)')}</span>}
                        </p>
                        <p className="text-sm text-gray-600">
                          {isReceived ? t('From', 'প্রেরক:') : t('To', 'প্রাপক:')} {otherPhone}
                        </p>
                        <p className="text-xs text-gray-500 mt-1">
                          {new Date(tx.createdAt).toLocaleDateString('en-BD')} {new Date(tx.createdAt).toLocaleTimeString('en-BD', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                            hour12: true
                          })}
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                          <p className="text-xs text-blue-600 font-medium whitespace-nowrap" title={tx.id.replace('_rcv', '')}>
                            ID: {shortTxId(tx.id)}
                          </p>
                          <button
                            onClick={() => copyToClipboard(tx.id.replace('_rcv', ''), tx.id)}
                            className="p-1 hover:bg-blue-50 rounded transition"
                            title="Copy Transaction ID"
                          >
                            {copiedId === tx.id ? (
                              <Check size={14} className="text-green-600" />
                            ) : (
                              <Copy size={14} className="text-blue-600 hover:text-blue-800" />
                            )}
                          </button>
                        </div>
                      </div>
                      
                      <div className="text-right flex-shrink-0">
                        <p className={`font-bold text-lg ${isFailed ? 'text-gray-400 line-through' : isCredit ? 'text-blue-600' : 'text-red-600'}`}>
                          {isFailed ? '' : isCredit ? '+' : '-'}৳{Number(tx.amount).toLocaleString('bn-BD')}
                        </p>
                        {tx.description?.includes('Fee:') && (
                          <p className="text-xs text-gray-600 mt-1">
                            {tx.description.split(' - ')[1]}
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* Notifications Tab */}
        {activeTab === 'notifications' && (
          <div className="p-0">
            {notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-40">
                <p className="text-gray-500 text-center">{notificationsError || tb('No notifications', 'কোনো বিজ্ঞপ্তি নেই')}</p>
              </div>
            ) : (
              <div className="divide-y divide-gray-200">
                {notifications.map((notif: any) => (
                  <div
                    key={notif.id}
                    className={`p-4 flex items-start gap-3 ${notif.isRead ? 'bg-gray-50' : 'bg-blue-50'}`}
                  >
                    <div className={`w-3 h-3 rounded-full mt-2 flex-shrink-0 ${notif.isRead ? 'bg-gray-300' : 'bg-blue-500'}`}></div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900">{notif.message}</p>
                      <p className="text-xs text-gray-500 mt-1">
                        {new Date(notif.createdAt).toLocaleDateString('bn-BD', {
                          day: 'numeric',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: true,
                        })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Settings Tab */}
        {activeTab === 'account' && (
          <div className="min-h-full bg-white px-6 pb-16 pt-12 text-black">
            <div className="flex flex-col items-center">
              <label className="relative cursor-pointer">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleProfilePicUpload}
                  disabled={uploadingProfile}
                  className="hidden"
                />
                <div className="flex h-52 w-52 items-center justify-center overflow-hidden rounded-full bg-[#b9ddf8]">
                  {profilePic ? (
                    <img src={profilePic} alt="Profile" className="h-full w-full object-cover" />
                  ) : (
                    <User size={92} strokeWidth={1.2} className="text-white" />
                  )}
                </div>
              </label>

              {!isVerified && (
                <button
                  type="button"
                  onClick={() => router.push("/kyc/owned")}
                  className="mt-6 flex items-center gap-2 text-xl font-normal text-[#1FBFFF]"
                >
                  {t("Verify your account", "অ্যাকাউন্ট যাচাই করুন")}
                </button>
              )}

              <div className="mt-12 flex w-full max-w-md flex-col gap-8 text-2xl font-normal leading-normal">
                <button onClick={() => setShowNameModal(true)} className="flex w-full items-center justify-between text-left">
                  <span>{t("Name", "নাম")}</span>
                  <span className="max-w-[60%] truncate text-right">{userName || "ShebaUser"}</span>
                </button>


                <button onClick={() => setShowNameModal(true)} className="flex w-full items-center justify-between text-left">
                  <span>{t("Account", "অ্যাকাউন্ট")}</span>
                  <span className="text-right">{t("Change", "বদলান")}</span>
                </button>

                <LanguageRow />

                <NotificationRow />

                <ChangePinRow />

                <button onClick={handleLogout} className="flex w-full items-center justify-between text-left">
                  <span>{t("Account", "অ্যাকাউন্ট")}</span>
                  <span className="text-right">{t("Logout", "লগআউট")}</span>
                </button>
              </div>

              <address className="mt-20 flex flex-col items-center gap-3 text-center text-lg not-italic leading-normal">
                <span>{t("Gulshan 2, Dhaka", "গুলশান ২, ঢাকা")}</span>
                <a href="https://shebabd.org" target="_blank" rel="noopener noreferrer" className="text-[#1FBFFF]">shebabd.org</a>
                <a href="mailto:contact@shebabd.org">contact@shebabd.org</a>
                <a href="tel:77977">77977</a>
              </address>
            </div>
          </div>
        )}
      </div>

      {/* Name Change Modal */}
      {showNameModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-sm">
            <h2 className="text-lg font-bold mb-4 text-gray-900">{tb("Change name", "নাম পরিবর্তন করুন")}</h2>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={tb("Enter new name", "নতুন নাম লিখুন")}
              className="w-full p-3 border border-gray-300 rounded-lg mb-4"
              autoFocus
            />
            <div className="flex gap-3">
              <button
                onClick={handleNameChange}
                className="flex-1 bg-[#29a9eb] text-white py-2 rounded-lg font-semibold hover:bg-blue-600 transition"
              >
                {tb("Save", "সংরক্ষণ করুন")}
              </button>
              <button
                onClick={() => setShowNameModal(false)}
                className="flex-1 bg-gray-300 text-gray-700 py-2 rounded-lg font-semibold hover:bg-gray-400 transition"
              >
                {tb("Cancel", "বাতিল করুন")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
