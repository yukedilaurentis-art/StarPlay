import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  query,
  where,
  deleteDoc,
  runTransaction,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { Track, Playlist, Channel, ImagePosition } from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId || (firebaseConfig as any).firestoreDatabaseID);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export const DEFAULT_IMAGE_POSITION: ImagePosition = { x: 50, y: 50, zoom: 1 };

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  username: string;
  photoURL: string;
  bio: string;
  bannerURL: string;
  bannerPosition?: ImagePosition;
  avatarPosition?: ImagePosition;
  isBannerGif?: boolean;
  isAvatarGif?: boolean;
  createdAt: number;
}

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');
}

export async function signInWithGoogle(): Promise<FirebaseUser> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function logOutUser(): Promise<void> {
  await signOut(auth);
}

// Atomically check username availability and claim it
export async function claimUsername(uid: string, username: string): Promise<string> {
  const clean = normalizeUsername(username);
  if (clean.length < 3 || clean.length > 30) {
    throw new Error('Use entre 3 e 30 caracteres (letras, números e _)');
  }

  const usernameRef = doc(db, 'usernames', clean);
  const userRef = doc(db, 'users', uid);

  await runTransaction(db, async (tx) => {
    const usernameSnap = await tx.get(usernameRef);
    const userSnap = await tx.get(userRef);

    if (usernameSnap.exists() && usernameSnap.data().uid !== uid) {
      throw new Error('Nome de usuário indisponível');
    }

    if (userSnap.exists()) {
      const oldUsername = userSnap.data().username;
      if (oldUsername && oldUsername !== clean) {
        tx.delete(doc(db, 'usernames', oldUsername));
      }
    }

    tx.set(usernameRef, { uid, username: clean });
  });

  return clean;
}

export async function releaseUsername(uid: string, oldUsername: string): Promise<void> {
  const clean = normalizeUsername(oldUsername);
  if (!clean) return;
  try {
    const ref = doc(db, 'usernames', clean);
    const snap = await getDoc(ref);
    if (snap.exists() && snap.data().uid === uid) {
      await deleteDoc(ref);
    }
  } catch {
    // Ignore cleanup errors
  }
}

export async function isUsernameAvailable(uid: string, username: string): Promise<boolean> {
  const clean = normalizeUsername(username);
  if (clean.length < 3 || clean.length > 30) return false;
  const snap = await getDoc(doc(db, 'usernames', clean));
  if (!snap.exists()) return true;
  return snap.data().uid === uid;
}

export async function saveUserProfile(
  uid: string,
  profile: Partial<UserProfile>,
  previousUsername?: string
): Promise<void> {
  const userRef = doc(db, 'users', uid);
  const nextProfile: Partial<UserProfile> = { ...profile };

  if (typeof nextProfile.username === 'string') {
    const clean = normalizeUsername(nextProfile.username);
    if (clean.length > 0) {
      await claimUsername(uid, clean);
      nextProfile.username = clean;
    } else {
      nextProfile.username = '';
      if (previousUsername) {
        await releaseUsername(uid, previousUsername);
      }
    }
  }

  // Sanitize strings to match schema limits
  if (typeof nextProfile.displayName === 'string') {
    nextProfile.displayName = nextProfile.displayName.slice(0, 100);
  }
  if (typeof nextProfile.bio === 'string') {
    nextProfile.bio = nextProfile.bio.slice(0, 250);
  }

  // Guard Firestore 1MB document limit
  const approxSize = JSON.stringify({ uid, ...nextProfile }).length;
  if (approxSize > 950_000) {
    throw new Error('Imagens muito grandes juntas');
  }

  await setDoc(userRef, { uid, ...nextProfile }, { merge: true });
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const userRef = doc(db, 'users', uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) {
    return snap.data() as UserProfile;
  }
  return null;
}

function sanitizeCoverImage(url?: string, maxLen = 350000): string {
  if (!url || typeof url !== 'string') return '';
  if (url.length > maxLen) return '';
  return url;
}

// Playlists sync
export async function savePlaylistToFirestore(uid: string, playlist: Playlist): Promise<void> {
  const plRef = doc(db, 'playlists', playlist.id);
  const title = String(playlist.title || playlist.name || 'Playlist').slice(0, 100);
  await setDoc(
    plRef,
    {
      id: playlist.id,
      uid,
      title,
      name: title,
      description: String(playlist.description || '').slice(0, 240),
      coverGradient: String(playlist.coverGradient || 'from-violet-600 to-indigo-950').slice(0, 120),
      coverImage: sanitizeCoverImage(playlist.coverImage, 350000),
      tracks: Array.isArray(playlist.tracks) ? playlist.tracks.slice(0, 200) : [],
      createdAt: playlist.createdAt || Date.now(),
      updatedAt: playlist.updatedAt || Date.now(),
    },
    { merge: true }
  );
}

export async function deletePlaylistFromFirestore(playlistId: string): Promise<void> {
  await deleteDoc(doc(db, 'playlists', playlistId));
}

export async function fetchUserPlaylists(uid: string): Promise<Playlist[]> {
  const q = query(collection(db, 'playlists'), where('uid', '==', uid));
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => {
    const data = d.data();
    const title = String(data.title || data.name || 'Playlist');
    const createdAt = typeof data.createdAt === 'number' ? data.createdAt : Date.now();
    return {
      id: String(data.id || d.id),
      title,
      name: title,
      description: typeof data.description === 'string' ? data.description : '',
      coverGradient:
        typeof data.coverGradient === 'string' && data.coverGradient
          ? data.coverGradient
          : 'from-violet-600 to-indigo-950',
      coverImage: sanitizeCoverImage(data.coverImage, 350000),
      tracks: Array.isArray(data.tracks) ? data.tracks : [],
      createdAt,
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : createdAt,
    } as Playlist;
  });
  items.sort((a, b) => b.updatedAt - a.updatedAt);
  return items;
}

// Followed channels sync in users/{uid}/settings/prefs (keeps user profile doc compact)
export async function saveFollowedChannelsRemote(uid: string, channels: Channel[]): Promise<void> {
  const ref = doc(db, 'users', uid, 'settings', 'prefs');
  const compact = (channels || []).slice(0, 100).map((ch) => ({
    id: String(ch.id || ch.name).slice(0, 120),
    name: String(ch.name || '').slice(0, 100),
    avatar: sanitizeCoverImage(ch.avatar, 2000),
    subscribers: String(ch.subscribers || 'Criador do YouTube').slice(0, 80),
    followedAt: ch.followedAt || Date.now(),
  }));
  await setDoc(ref, { followedChannels: compact, updatedAt: Date.now() }, { merge: true });
}

export async function fetchFollowedChannelsRemote(uid: string): Promise<Channel[]> {
  try {
    const ref = doc(db, 'users', uid, 'settings', 'prefs');
    const snap = await getDoc(ref);
    if (!snap.exists()) return [];
    const data = snap.data();
    return Array.isArray(data?.followedChannels) ? (data.followedChannels as Channel[]) : [];
  } catch {
    return [];
  }
}

// Favorites sync
export async function saveFavoriteToFirestore(uid: string, track: Track): Promise<void> {
  const favId = `${uid}_${track.id}`;
  const ref = doc(db, 'userFavorites', favId);
  const { id, ...trackData } = track;
  await setDoc(ref, { id: favId, uid, trackId: id, ...trackData }, { merge: true });
}

export async function removeFavoriteFromFirestore(uid: string, trackId: string): Promise<void> {
  const favId = `${uid}_${trackId}`;
  await deleteDoc(doc(db, 'userFavorites', favId));
}

export async function fetchUserFavorites(uid: string): Promise<Track[]> {
  const q = query(collection(db, 'userFavorites'), where('uid', '==', uid));
  const snap = await getDocs(q);
  const seen = new Set<string>();
  const items: Track[] = [];
  for (const d of snap.docs) {
    const data = d.data();
    const trackId = String(data.trackId || data.id);
    if (seen.has(trackId)) continue;
    seen.add(trackId);
    items.push({
      id: trackId,
      title: data.title,
      artist: data.artist,
      duration: data.duration,
      durationFormatted: data.durationFormatted,
      thumbnail: data.thumbnail,
      category: data.category,
      addedAt: data.addedAt,
    } as Track);
  }
  return items;
}

// History sync (deterministic doc ID per user+track avoids duplicates and saves writes)
export async function saveHistoryToFirestore(uid: string, track: Track): Promise<void> {
  const historyId = `${uid}_${track.id}`;
  const ref = doc(db, 'userHistory', historyId);
  const { id, ...trackData } = track;
  await setDoc(ref, { id: historyId, uid, trackId: id, ...trackData, addedAt: Date.now() }, { merge: true });
}

export async function fetchUserHistory(uid: string): Promise<Track[]> {
  const q = query(collection(db, 'userHistory'), where('uid', '==', uid));
  const snap = await getDocs(q);
  const sorted = snap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: String(data.trackId || data.id),
        title: data.title,
        artist: data.artist,
        duration: data.duration,
        durationFormatted: data.durationFormatted,
        thumbnail: data.thumbnail,
        category: data.category,
        addedAt: data.addedAt || 0,
      } as Track;
    })
    .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));

  const seen = new Set<string>();
  const unique: Track[] = [];
  for (const item of sorted) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    unique.push(item);
    if (unique.length >= 50) break;
  }
  return unique;
}
