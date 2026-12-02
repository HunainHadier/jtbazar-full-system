/* Firebase background notifications require a root-scope active service worker. */
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js')
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js')

firebase.initializeApp({
  apiKey: 'AIzaSyCxzSL0I38STGaR8D88gbKUbicU_VOCk8E',
  authDomain: 'jtbazar-9fc3d.firebaseapp.com',
  projectId: 'jtbazar-9fc3d',
  storageBucket: 'jtbazar-9fc3d.firebasestorage.app',
  messagingSenderId: '763074877925',
  appId: '1:763074877925:web:bc1449e25a81038b9df70c',
})

firebase.messaging().onBackgroundMessage((payload) => {
  const title = payload.notification?.title || 'JTBazar'
  const options = {
    body: payload.notification?.body || 'You have a new update.',
    icon: '/pwa-icon-192.png',
    data: payload.data || {},
  }
  self.registration.showNotification(title, options)
})
