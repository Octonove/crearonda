import { deleteApp, initializeApp, initializeServerApp, setLogLevel } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, getFirestore, serverTimestamp, setDoc } from 'firebase/firestore';
import { fetchFeed } from '../../src/youtube.mjs';
import { config } from '../config.js';
import { recordRound } from '../round.js';
import { failure, registerPair, readRound } from './client.mjs';

setLogLevel('silent');

async function timed(work) {
  let timer;
  try {
    return await Promise.race([work, new Promise((_, reject) => {
      timer = setTimeout(() => reject(failure('unavailable')), 25000);
    })]);
  } finally { clearTimeout(timer); }
}

export async function connectDevice() {
  const app = initializeApp(config);
  try {
    const { user } = await timed(signInAnonymously(getAuth(app)));
    if (!user.isAnonymous) throw failure('denied');
    const agent = user.uid;
    const db = getFirestore(app);
    const code = await registerPair(id => timed(setDoc(doc(db, 'crPairs', id), {
      agent, createdAt: serverTimestamp()
    })));
    return { code, device: { agent, refreshToken: user.refreshToken } };
  } finally { await deleteApp(app); }
}

export async function readDevice(device, rotate, daily) {
  const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: device.refreshToken });
  const response = await fetch('https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(config.apiKey), {
    method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw failure([400, 401, 403].includes(response.status) ? 'expired' : 'unavailable');
  const token = await response.json();
  if (token.user_id !== device.agent || !token.id_token || !token.refresh_token) throw failure('denied');
  const app = initializeServerApp(config, { authIdToken: token.id_token });
  try {
    const auth = getAuth(app);
    await timed(auth.authStateReady());
    if (!auth.currentUser) throw failure('unavailable');
    if (auth.currentUser.uid !== device.agent || !auth.currentUser.isAnonymous) throw failure('denied');
    await rotate(token.refresh_token);
    const db = getFirestore(app);
    return await readRound({
      agent: device.agent,
      one: async (...path) => (await timed(getDoc(doc(db, ...path)))).data(),
      all: async (...path) => (await timed(getDocs(collection(db, ...path)))).docs
        .map(row => ({ ...row.data(), id: row.id })),
      record: (gid, uid) => timed(recordRound(db, gid, uid)),
      feed: fetchFeed
    }, daily);
  } finally { await deleteApp(app); }
}
