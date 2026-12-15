import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getDatabase } from 'firebase/database';

export const firebaseConfig = {
  apiKey: 'AIzaSyDYqUEKC3-iag5LXSC3cl17nwHkjNZe2gM',
  authDomain: 'bridgeonnet.firebaseapp.com',
  databaseURL: 'https://bridgeonnet-default-rtdb.firebaseio.com',
  projectId: 'bridgeonnet',
  storageBucket: 'bridgeonnet.firebasestorage.app',
  messagingSenderId: '276697742031',
  appId: '1:276697742031:web:f09151273031e506d955ba'
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);
