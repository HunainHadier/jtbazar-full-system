import { apiDelete, apiPost } from '../../lib/apiClient'

declare global {
  interface Window {
    firebase?: any
  }
}

const firebaseConfig = {
  apiKey: 'AIzaSyCxzSL0I38STGaR8D88gbKUbicU_VOCk8E',
  authDomain: 'jtbazar-9fc3d.firebaseapp.com',
  projectId: 'jtbazar-9fc3d',
  storageBucket: 'jtbazar-9fc3d.firebasestorage.app',
  messagingSenderId: '763074877925',
  appId: '1:763074877925:web:bc1449e25a81038b9df70c',
}
let foregroundListenerReady = false

const vapidKey = 'BLuGqLYCEksJlid3YciT2lJKbrd2USfD-yprN9c8C5wJje8ZOfBIJylY9mZC0CTaAbdvRMUQNEG_1TlVy2bwxTA'

function getMessaging() {
  const firebase = window.firebase
  if (!firebase) throw new Error('Firebase Messaging SDK could not be loaded. Refresh and try again.')
  const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(firebaseConfig)
  return firebase.messaging(app)
}

export async function enableWebPush(_accessToken?: string) {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    throw new Error('This browser does not support web push notifications.')
  }
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Notification permission was not granted.')
  if (!await window.firebase?.messaging?.isSupported?.()) throw new Error('Push notifications are not supported in this browser.')
  await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' })
  // register() may return while the worker is still installing. Firebase calls
  // PushManager.subscribe() immediately, so wait until a root-scope worker is active.
  const registration = await navigator.serviceWorker.ready
  if (!registration.active) throw new Error('The notification service worker is not active yet. Refresh and try again.')
  const activeMessaging = getMessaging()
  if (!foregroundListenerReady) {
    activeMessaging.onMessage((payload: any) => {
      const title = payload.notification?.title || 'JTBazar'
      const body = payload.notification?.body || 'You have a new update.'
      if (Notification.permission === 'granted') new Notification(title, { body, icon: '/pwa-icon-192.png' })
    })
    foregroundListenerReady = true
  }
  const token = await activeMessaging.getToken({ vapidKey, serviceWorkerRegistration: registration })
  if (!token) throw new Error('Firebase did not return a web push token.')
  await apiPost('/customer/push-token', {
    token,
    device_label: navigator.userAgent.slice(0, 110),
  })
  return token
}

export async function disableWebPush(_accessToken?: string) {
  try {
    const current = getMessaging()
    const token = await current.getToken({ vapidKey })
    if (token) await apiDelete(`/customer/push-token?${new URLSearchParams({ token }).toString()}`)
    await current.deleteToken()
  } catch (error) {
    console.warn('Could not fully unregister browser push token:', error)
  }
}

export async function sendTestPush() {
  const token = await getMessaging().getToken({ vapidKey })
  if (!token) throw new Error('Enable notifications on this browser first.')
  const response = await apiPost<{ accepted: boolean }>('/customer/push-test', { token })
  if (!response.accepted) throw new Error('The test notification could not be queued.')
  return response
}
