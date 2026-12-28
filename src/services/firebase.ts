import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  EmailAuthProvider,
  browserLocalPersistence,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  linkWithPopup,
  linkWithCredential,
  reauthenticateWithCredential,
  updatePassword,
  updateProfile as updateAuthProfile,
  deleteUser,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  collection,
  getDocs,
  query,
  where,
  limit,
  deleteDoc,
  runTransaction,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { Track, Playlist, Channel, ImagePosition, AppTheme, AccentColor, AnimationSpeed, PlayerMode } from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(
  app,
  firebaseConfig.firestoreDatabaseId || (firebaseConfig as Record<string, string>).firestoreDatabaseID
);
export const auth = getAuth(app);

// Keep sessions persisted across browser reloads
setPersistence(auth, browserLocalPersistence).catch(() => {});

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const DEFAULT_IMAGE_POSITION: ImagePosition = { x: 50, y: 50, zoom: 1 };
export const SYNTHETIC_EMAIL_DOMAIN = 'users.starplay.app';
export const SYNTHETIC_EMAIL_REGEX = /^u_[a-f0-9]{16,32}@users\.starplay\.app$/;
export const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 24;
export const PASSWORD_MIN = 6;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export interface UserProfile {
  uid: string;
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
  updatedAt?: number;
}

export interface RemoteUserPrefs {
  followedChannels?: Channel[];
  theme?: AppTheme;
  accentColor?: AccentColor;
  animationSpeed?: AnimationSpeed;
  defaultMode?: PlayerMode;
  autoPlayNext?: boolean;
  strictFilter?: boolean;
  contentTopic?: string;
}

function toMillis(value: unknown, fallback = Date.now()): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Timestamp) return value.toMillis();
  if (value && typeof (value as { toMillis?: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function mapProfileData(uid: string, raw: Record<string, unknown>): UserProfile {
  return {
    uid: String(raw.uid || uid),
    displayName: typeof raw.displayName === 'string' ? raw.displayName : '',
    username: typeof raw.username === 'string' ? raw.username : '',
    photoURL: typeof raw.photoURL === 'string' ? raw.photoURL : '',
    bio: typeof raw.bio === 'string' ? raw.bio : '',
    bannerURL: typeof raw.bannerURL === 'string' ? raw.bannerURL : '',
    bannerPosition: raw.bannerPosition as ImagePosition | undefined,
    avatarPosition: raw.avatarPosition as ImagePosition | undefined,
    isBannerGif: Boolean(raw.isBannerGif),
    isAvatarGif: Boolean(raw.isAvatarGif),
    createdAt: toMillis(raw.createdAt, Date.now()),
    updatedAt: raw.updatedAt ? toMillis(raw.updatedAt, Date.now()) : undefined,
  };
}

function sanitizeImagePosition(pos?: ImagePosition): ImagePosition {
  const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
  if (!pos || typeof pos !== 'object') return { ...DEFAULT_IMAGE_POSITION };
  return {
    x: Number.isFinite(pos.x) ? clamp(Math.round(pos.x), 0, 100) : 50,
    y: Number.isFinite(pos.y) ? clamp(Math.round(pos.y), 0, 100) : 50,
    zoom: Number.isFinite(pos.zoom) ? clamp(Number(pos.zoom.toFixed(2)), 1, 3) : 1,
  };
}

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, USERNAME_MAX);
}

export function isValidUsernameFormat(raw: string): boolean {
  return USERNAME_REGEX.test(normalizeUsername(raw));
}

export function generateSyntheticAuthEmail(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `u_${hex}@${SYNTHETIC_EMAIL_DOMAIN}`;
}

// Guard against onAuthStateChanged race condition during signup transaction
let pendingAuthSetupPromise: Promise<void> | null = null;
export async function waitForPendingAuthSetup(): Promise<void> {
  if (pendingAuthSetupPromise) {
    try {
      await pendingAuthSetupPromise;
    } catch {
      // Handled by caller
    }
  }
}

export function getAuthErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  return '';
}

export function mapAuthErrorMessage(
  err: unknown,
  context: 'login' | 'signup' | 'google' | 'link_google' | 'password'
): string {
  const code = getAuthErrorCode(err);
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/operation-not-allowed') {
    return 'O provedor E-mail/senha precisa estar ativado no painel do Firebase (Authentication → Sign-in method).';
  }
  if (code === 'auth/unauthorized-domain') {
    return `Domínio não autorizado no Firebase Auth: "${hostname}". Adicione este domínio em Authentication → Settings → Domínios autorizados.`;
  }
  if (code === 'auth/too-many-requests') {
    return 'Muitas tentativas em sequência. Aguarde alguns minutos e tente novamente.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Sem conexão com a internet. Verifique sua rede e tente novamente.';
  }

  if (context === 'login') {
    return 'Nome de usuário ou senha incorretos.';
  }

  if (context === 'link_google') {
    if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
      return 'Esta conta Google já está vinculada a outra conta.';
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return 'Vinculação cancelada.';
    }
    if (code === 'auth/popup-blocked') {
      return 'O navegador bloqueou o popup. Permita popups para vincular sua conta Google.';
    }
    if (code === 'auth/provider-already-linked') {
      return 'Esta conta já possui o Google vinculado.';
    }
    return 'Não foi possível vincular a conta Google agora. Tente novamente.';
  }

  if (context === 'google') {
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return 'Login com Google cancelado.';
    }
    if (code === 'auth/popup-blocked') {
      return 'O navegador bloqueou a janela de login do Google. Permita popups e tente novamente.';
    }
    if (code === 'auth/operation-not-supported-in-this-environment') {
      return 'Este ambiente não suporta popup de login do Google.';
    }
    if (code === 'auth/account-exists-with-different-credential') {
      return 'Já existe uma conta cadastrada com outro método de acesso.';
    }
    return err instanceof Error && err.message ? err.message : 'Não foi possível entrar com o Google.';
  }

  if (context === 'password') {
    if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
      return 'Senha atual incorreta.';
    }
    if (code === 'auth/weak-password') {
      return 'A nova senha precisa ter pelo menos 6 caracteres.';
    }
    if (code === 'auth/requires-recent-login') {
      return 'Por segurança, saia e entre novamente antes de alterar sua senha.';
    }
    if (code === 'auth/provider-already-linked') {
      return 'Esta conta já possui uma senha configurada.';
    }
    if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
      return 'Não foi possível vincular a senha. Tente novamente.';
    }
    return err instanceof Error && err.message ? err.message : 'Não foi possível atualizar a senha.';
  }

  // signup
  if (code === 'auth/weak-password') {
    return 'A senha precisa ter pelo menos 6 caracteres.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Este nome de usuário já está sendo usado. Escolha outro.';
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Não foi possível criar a conta. Tente novamente.';
}

export function isInsideIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function hasPasswordProvider(user: FirebaseUser | null): boolean {
  if (!user) return false;
  return user.providerData.some((p) => p.providerId === 'password');
}

export function hasGoogleProvider(user: FirebaseUser | null): boolean {
  if (!user) return false;
  return user.providerData.some((p) => p.providerId === 'google.com');
}

export async function signInWithGoogle(): Promise<FirebaseUser | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (err) {
    const code = getAuthErrorCode(err);
    const canRedirectFallback =
      !isInsideIframe() &&
      (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment');

    if (canRedirectFallback) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw new Error(mapAuthErrorMessage(err, 'google'));
  }
}

export async function checkGoogleRedirectResult(): Promise<{ user: FirebaseUser | null; error: string | null }> {
  try {
    const result = await getRedirectResult(auth);
    return { user: result?.user ?? null, error: null };
  } catch (err) {
    const code = getAuthErrorCode(err);
    if (!code) return { user: null, error: null };
    return { user: null, error: mapAuthErrorMessage(err, 'google') };
  }
}

export async function signInWithUsername(rawUsername: string, password: string): Promise<FirebaseUser> {
  const clean = normalizeUsername(rawUsername);
  if (!USERNAME_REGEX.test(clean) || !password) {
    throw new Error('Nome de usuário ou senha incorretos.');
  }

  let authEmail = '';
  try {
    const snap = await getDoc(doc(db, 'usernames', clean));
    if (!snap.exists()) {
      throw new Error('Nome de usuário ou senha incorretos.');
    }
    const data = snap.data();
    authEmail = typeof data?.authEmail === 'string' ? data.authEmail.trim() : '';
  } catch (err) {
    if (err instanceof Error && err.message === 'Nome de usuário ou senha incorretos.') {
      throw err;
    }
    throw new Error('Nome de usuário ou senha incorretos.');
  }

  if (!authEmail || !SYNTHETIC_EMAIL_REGEX.test(authEmail)) {
    throw new Error('Nome de usuário ou senha incorretos.');
  }

  try {
    const cred = await signInWithEmailAndPassword(auth, authEmail, password);
    return cred.user;
  } catch (err) {
    throw new Error(mapAuthErrorMessage(err, 'login'));
  }
}

export async function signUpWithUsername(
  displayName: string,
  rawUsername: string,
  password: string
): Promise<{ user: FirebaseUser; profile: UserProfile }> {
  const cleanName = displayName.trim().slice(0, 100);
  const clean = normalizeUsername(rawUsername);

  if (!cleanName) {
    throw new Error('Informe seu nome.');
  }
  if (!USERNAME_REGEX.test(clean)) {
    throw new Error('Use entre 3 e 24 caracteres (letras minúsculas, números e _).');
  }
  if (password.length < PASSWORD_MIN) {
    throw new Error('A senha precisa ter pelo menos 6 caracteres.');
  }

  // Pre-check username availability before creating Auth account
  try {
    const existingSnap = await getDoc(doc(db, 'usernames', clean));
    if (existingSnap.exists()) {
      throw new Error('Este nome de usuário já está sendo usado. Escolha outro.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('já está sendo usado')) {
      throw err;
    }
    // Continue and let the transaction enforce atomically
  }

  const authEmail = generateSyntheticAuthEmail();
  let resolveSetup!: () => void;
  pendingAuthSetupPromise = new Promise<void>((res) => {
    resolveSetup = res;
  });

  let createdUser: FirebaseUser | null = null;
  try {
    const cred = await createUserWithEmailAndPassword(auth, authEmail, password);
    createdUser = cred.user;

    try {
      await updateAuthProfile(createdUser, { displayName: cleanName });
    } catch {
      // Non-critical
    }

    const uid = createdUser.uid;
    const usernameRef = doc(db, 'usernames', clean);
    const userRef = doc(db, 'users', uid);

    await runTransaction(db, async (tx) => {
      const usernameSnap = await tx.get(usernameRef);
      if (usernameSnap.exists()) {
        throw new Error('Este nome de usuário já está sendo usado. Escolha outro.');
      }

      tx.set(userRef, {
        uid,
        displayName: cleanName,
        username: clean,
        photoURL: '',
        bio: '',
        bannerURL: '',
        isBannerGif: false,
        isAvatarGif: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(usernameRef, {
        uid,
        username: clean,
        authEmail,
        createdAt: serverTimestamp(),
      });
    });

    const profile: UserProfile = {
      uid,
      displayName: cleanName,
      username: clean,
      photoURL: '',
      bio: '',
      bannerURL: '',
      isBannerGif: false,
      isAvatarGif: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    return { user: createdUser, profile };
  } catch (err) {
    // Cleanup orphan Auth user if Firestore transaction failed (e.g. race condition)
    if (createdUser) {
      try {
        await deleteUser(createdUser);
      } catch {
        // Ignore cleanup failure
      }
    }
    if (err instanceof Error && err.message.includes('já está sendo usado')) {
      throw err;
    }
    throw new Error(mapAuthErrorMessage(err, 'signup'));
  } finally {
    pendingAuthSetupPromise = null;
    resolveSetup();
  }
}

export async function claimInitialUsernameForGoogle(
  uid: string,
  displayName: string,
  rawUsername: string
): Promise<UserProfile> {
  const cleanName = displayName.trim().slice(0, 100);
  const clean = normalizeUsername(rawUsername);

  if (!cleanName) {
    throw new Error('Informe seu nome.');
  }
  if (!USERNAME_REGEX.test(clean)) {
    throw new Error('Use entre 3 e 24 caracteres (letras minúsculas, números e _).');
  }

  const usernameRef = doc(db, 'usernames', clean);
  const userRef = doc(db, 'users', uid);

  let savedProfile: UserProfile | null = null;
  try {
    await runTransaction(db, async (tx) => {
      const usernameSnap = await tx.get(usernameRef);
      const userSnap = await tx.get(userRef);

      if (usernameSnap.exists() && usernameSnap.data().uid !== uid) {
        throw new Error('Este nome de usuário já está sendo usado. Escolha outro.');
      }

      const prevData = userSnap.exists() ? (userSnap.data() as Record<string, unknown>) : null;
      const prevUsername = prevData && typeof prevData.username === 'string' ? normalizeUsername(prevData.username) : '';

      let preservedAuthEmail = '';
      if (prevUsername && prevUsername !== clean) {
        const oldRef = doc(db, 'usernames', prevUsername);
        const oldSnap = await tx.get(oldRef);
        if (oldSnap.exists() && oldSnap.data().uid === uid) {
          preservedAuthEmail = typeof oldSnap.data().authEmail === 'string' ? oldSnap.data().authEmail : '';
          tx.delete(oldRef);
        }
      } else if (usernameSnap.exists() && usernameSnap.data().uid === uid) {
        preservedAuthEmail =
          typeof usernameSnap.data().authEmail === 'string' ? usernameSnap.data().authEmail : '';
      }

      const baseProfileData = {
        uid,
        displayName: cleanName,
        username: clean,
        photoURL: typeof prevData?.photoURL === 'string' ? prevData.photoURL : '',
        bio: typeof prevData?.bio === 'string' ? prevData.bio.slice(0, 250) : '',
        bannerURL: typeof prevData?.bannerURL === 'string' ? prevData.bannerURL : '',
        bannerPosition: sanitizeImagePosition(prevData?.bannerPosition as ImagePosition | undefined),
        avatarPosition: sanitizeImagePosition(prevData?.avatarPosition as ImagePosition | undefined),
        isBannerGif: Boolean(prevData?.isBannerGif),
        isAvatarGif: Boolean(prevData?.isAvatarGif),
        createdAt: prevData?.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(userRef, baseProfileData);

      if (!usernameSnap.exists()) {
        tx.set(usernameRef, {
          uid,
          username: clean,
          authEmail: preservedAuthEmail,
          createdAt: serverTimestamp(),
        });
      }

      savedProfile = {
        uid,
        displayName: cleanName,
        username: clean,
        photoURL: baseProfileData.photoURL,
        bio: baseProfileData.bio,
        bannerURL: baseProfileData.bannerURL,
        bannerPosition: baseProfileData.bannerPosition,
        avatarPosition: baseProfileData.avatarPosition,
        isBannerGif: baseProfileData.isBannerGif,
        isAvatarGif: baseProfileData.isAvatarGif,
        createdAt: prevData?.createdAt ? toMillis(prevData.createdAt) : Date.now(),
        updatedAt: Date.now(),
      };
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('já está sendo usado')) {
      throw err;
    }
    throw err;
  }

  try {
    if (auth.currentUser && auth.currentUser.uid === uid) {
      await updateAuthProfile(auth.currentUser, { displayName: cleanName });
    }
  } catch {
    // Non-critical
  }

  return savedProfile!;
}

export async function createPasswordForCurrentUser(newPassword: string, rawUsername: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Usuário não autenticado.');
  if (hasPasswordProvider(user)) throw new Error('Esta conta já possui uma senha configurada.');
  if (newPassword.length < PASSWORD_MIN) {
    throw new Error('A nova senha precisa ter pelo menos 6 caracteres.');
  }

  const cleanUsername = normalizeUsername(rawUsername);
  if (!USERNAME_REGEX.test(cleanUsername)) {
    throw new Error('Defina um @usuário válido antes de criar uma senha.');
  }

  const authEmail = generateSyntheticAuthEmail();
  const credential = EmailAuthProvider.credential(authEmail, newPassword);

  try {
    await linkWithCredential(user, credential);
  } catch (err) {
    throw new Error(mapAuthErrorMessage(err, 'password'));
  }

  const usernameRef = doc(db, 'usernames', cleanUsername);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(usernameRef);
      if (!snap.exists()) {
        tx.set(usernameRef, {
          uid: user.uid,
          username: cleanUsername,
          authEmail,
          createdAt: serverTimestamp(),
        });
      } else if (snap.data().uid === user.uid) {
        tx.update(usernameRef, { authEmail });
      } else {
        throw new Error('Este nome de usuário já está sendo usado. Escolha outro.');
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `usernames/${cleanUsername}`);
  }

  try {
    await user.reload();
  } catch {
    // ignore
  }
}

export async function changePasswordForCurrentUser(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Usuário não autenticado.');
  if (!currentPassword) throw new Error('Informe a senha atual.');
  if (newPassword.length < PASSWORD_MIN) {
    throw new Error('A nova senha precisa ter pelo menos 6 caracteres.');
  }

  const passwordProvider = user.providerData.find((p) => p.providerId === 'password');
  const email = passwordProvider?.email || user.email || '';
  if (!email) {
    throw new Error('Não foi possível identificar o acesso por senha desta conta.');
  }

  try {
    const credential = EmailAuthProvider.credential(email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
  } catch (err) {
    throw new Error(mapAuthErrorMessage(err, 'password'));
  }
}

export async function linkGoogleToCurrentUser(): Promise<FirebaseUser> {
  const user = auth.currentUser;
  if (!user) throw new Error('Usuário não autenticado.');
  if (hasGoogleProvider(user)) return user;

  try {
    const result = await linkWithPopup(user, googleProvider);
    await result.user.reload().catch(() => {});
    return result.user;
  } catch (err) {
    throw new Error(mapAuthErrorMessage(err, 'link_google'));
  }
}

export async function logOutUser(): Promise<void> {
  await signOut(auth);
}

export async function isUsernameAvailable(uid: string | null, username: string): Promise<boolean> {
  const clean = normalizeUsername(username);
  if (!USERNAME_REGEX.test(clean)) return false;
  try {
    const snap = await getDoc(doc(db, 'usernames', clean));
    if (!snap.exists()) return true;
    return Boolean(uid && snap.data().uid === uid);
  } catch {
    return false;
  }
}

export async function saveUserProfile(
  uid: string,
  profile: Partial<UserProfile>,
  previousUsername?: string
): Promise<UserProfile> {
  const userRef = doc(db, 'users', uid);
  const prevClean = normalizeUsername(previousUsername || '');
  const nextClean =
    typeof profile.username === 'string' ? normalizeUsername(profile.username) : prevClean;

  if (nextClean && !USERNAME_REGEX.test(nextClean)) {
    throw new Error('Use entre 3 e 24 caracteres (letras minúsculas, números e _).');
  }

  const displayName =
    typeof profile.displayName === 'string' ? profile.displayName.trim().slice(0, 100) : undefined;
  const bio = typeof profile.bio === 'string' ? profile.bio.slice(0, 250) : undefined;
  const photoURL = typeof profile.photoURL === 'string' ? profile.photoURL : undefined;
  const bannerURL = typeof profile.bannerURL === 'string' ? profile.bannerURL : undefined;

  const approxSize = JSON.stringify({
    uid,
    displayName,
    username: nextClean,
    bio,
    photoURL,
    bannerURL,
  }).length;
  if (approxSize > 950_000) {
    throw new Error('Imagens muito grandes juntas. Escolha arquivos menores.');
  }

  let resultProfile: UserProfile | null = null;

  try {
    await runTransaction(db, async (tx) => {
      // ALL reads strictly BEFORE any writes
      const userSnap = await tx.get(userRef);
      const oldUsernameRef = prevClean ? doc(db, 'usernames', prevClean) : null;
      const newUsernameRef = nextClean ? doc(db, 'usernames', nextClean) : null;

      const oldUsernameSnap = oldUsernameRef ? await tx.get(oldUsernameRef) : null;
      const newUsernameSnap =
        newUsernameRef && nextClean !== prevClean
          ? await tx.get(newUsernameRef)
          : nextClean === prevClean
          ? oldUsernameSnap
          : null;

      // Enforce global username uniqueness when changing to a different username
      if (nextClean && nextClean !== prevClean && newUsernameSnap?.exists()) {
        if (newUsernameSnap.data().uid !== uid) {
          throw new Error('Este nome de usuário já está sendo usado. Escolha outro.');
        }
      }

      // Preserve synthetic authEmail across username changes
      const preservedAuthEmail =
        oldUsernameSnap?.exists() && oldUsernameSnap.data().uid === uid
          ? typeof oldUsernameSnap.data().authEmail === 'string'
            ? oldUsernameSnap.data().authEmail
            : ''
          : '';

      const existing = userSnap.exists() ? (userSnap.data() as Record<string, unknown>) : null;
      const payload = {
        uid,
        displayName:
          displayName !== undefined
            ? displayName
            : typeof existing?.displayName === 'string'
            ? existing.displayName
            : '',
        username: nextClean,
        photoURL:
          photoURL !== undefined
            ? photoURL
            : typeof existing?.photoURL === 'string'
            ? existing.photoURL
            : '',
        bio:
          bio !== undefined
            ? bio
            : typeof existing?.bio === 'string'
            ? existing.bio.slice(0, 250)
            : '',
        bannerURL:
          bannerURL !== undefined
            ? bannerURL
            : typeof existing?.bannerURL === 'string'
            ? existing.bannerURL
            : '',
        bannerPosition: sanitizeImagePosition(
          profile.bannerPosition ?? (existing?.bannerPosition as ImagePosition | undefined)
        ),
        avatarPosition: sanitizeImagePosition(
          profile.avatarPosition ?? (existing?.avatarPosition as ImagePosition | undefined)
        ),
        isBannerGif:
          profile.isBannerGif !== undefined ? Boolean(profile.isBannerGif) : Boolean(existing?.isBannerGif),
        isAvatarGif:
          profile.isAvatarGif !== undefined ? Boolean(profile.isAvatarGif) : Boolean(existing?.isAvatarGif),
        createdAt: existing?.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(userRef, payload);

      if (nextClean && nextClean !== prevClean && newUsernameRef) {
        if (!newUsernameSnap?.exists()) {
          tx.set(newUsernameRef, {
            uid,
            username: nextClean,
            authEmail: preservedAuthEmail,
            createdAt: serverTimestamp(),
          });
        }
        if (oldUsernameRef && oldUsernameSnap?.exists() && oldUsernameSnap.data().uid === uid) {
          tx.delete(oldUsernameRef);
        }
      } else if (!nextClean && oldUsernameRef && oldUsernameSnap?.exists() && oldUsernameSnap.data().uid === uid) {
        tx.delete(oldUsernameRef);
      }

      resultProfile = {
        uid,
        displayName: payload.displayName,
        username: payload.username,
        photoURL: payload.photoURL,
        bio: payload.bio,
        bannerURL: payload.bannerURL,
        bannerPosition: payload.bannerPosition,
        avatarPosition: payload.avatarPosition,
        isBannerGif: payload.isBannerGif,
        isAvatarGif: payload.isAvatarGif,
        createdAt: existing?.createdAt ? toMillis(existing.createdAt) : Date.now(),
        updatedAt: Date.now(),
      };
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('já está sendo usado') || err.message.includes('Use entre'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  return resultProfile!;
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return mapProfileData(uid, snap.data() as Record<string, unknown>);
    }
    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }
}

function sanitizeCoverImage(url?: string, maxLen = 350000): string {
  if (!url || typeof url !== 'string') return '';
  if (url.length > maxLen) return '';
  return url;
}

function sanitizeTrack(track: Track): Record<string, unknown> {
  return {
    id: String(track.id || '').slice(0, 80),
    title: String(track.title || '').slice(0, 240),
    artist: String(track.artist || '').slice(0, 140),
    duration: Number.isFinite(track.duration) ? Math.max(0, Math.round(track.duration)) : 0,
    durationFormatted: String(track.durationFormatted || '').slice(0, 20),
    thumbnail: String(track.thumbnail || '').slice(0, 1000),
    category: String(track.category || '').slice(0, 60),
    addedAt: typeof track.addedAt === 'number' && Number.isFinite(track.addedAt) ? track.addedAt : Date.now(),
  };
}

// Playlists sync
export async function savePlaylistToFirestore(uid: string, playlist: Playlist): Promise<void> {
  const plRef = doc(db, 'playlists', playlist.id);
  const title = String(playlist.title || playlist.name || 'Playlist').slice(0, 100);
  const payload = {
    id: String(playlist.id).slice(0, 120),
    uid,
    title,
    name: title,
    description: String(playlist.description || '').slice(0, 240),
    coverGradient: String(playlist.coverGradient || 'from-violet-600 to-indigo-950').slice(0, 120),
    coverImage: sanitizeCoverImage(playlist.coverImage, 350000),
    tracks: Array.isArray(playlist.tracks) ? playlist.tracks.slice(0, 200).map(sanitizeTrack) : [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    const existingSnap = await getDoc(plRef);
    if (existingSnap.exists()) {
      await setDoc(
        plRef,
        {
          ...payload,
          createdAt: existingSnap.data().createdAt ?? serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      await setDoc(plRef, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `playlists/${playlist.id}`);
  }
}

export async function deletePlaylistFromFirestore(playlistId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'playlists', playlistId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `playlists/${playlistId}`);
  }
}

export async function fetchUserPlaylists(uid: string): Promise<Playlist[]> {
  try {
    const q = query(collection(db, 'playlists'), where('uid', '==', uid), limit(100));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data();
      const title = String(data.title || data.name || 'Playlist');
      const createdAt = toMillis(data.createdAt, Date.now());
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
        updatedAt: toMillis(data.updatedAt, createdAt),
      } as Playlist;
    });
    items.sort((a, b) => b.updatedAt - a.updatedAt);
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'playlists');
  }
}

// User preferences + followed channels sync in users/{uid}/settings/prefs
export async function saveUserPrefsRemote(uid: string, prefs: RemoteUserPrefs): Promise<void> {
  const ref = doc(db, 'users', uid, 'settings', 'prefs');
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (prefs.followedChannels !== undefined) {
    payload.followedChannels = (prefs.followedChannels || []).slice(0, 100).map((ch) => ({
      id: String(ch.id || ch.name).slice(0, 120),
      name: String(ch.name || '').slice(0, 100),
      avatar: sanitizeCoverImage(ch.avatar, 2000),
      subscribers: String(ch.subscribers || 'Criador do YouTube').slice(0, 80),
      followedAt: typeof ch.followedAt === 'number' ? ch.followedAt : Date.now(),
    }));
  }
  if (prefs.theme !== undefined) payload.theme = prefs.theme;
  if (prefs.accentColor !== undefined) payload.accentColor = prefs.accentColor;
  if (prefs.animationSpeed !== undefined) payload.animationSpeed = prefs.animationSpeed;
  if (prefs.defaultMode !== undefined) payload.defaultMode = prefs.defaultMode;
  if (prefs.autoPlayNext !== undefined) payload.autoPlayNext = Boolean(prefs.autoPlayNext);
  if (prefs.strictFilter !== undefined) payload.strictFilter = Boolean(prefs.strictFilter);
  if (prefs.contentTopic !== undefined) payload.contentTopic = String(prefs.contentTopic).slice(0, 80);

  try {
    await setDoc(ref, payload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/settings/prefs`);
  }
}

export async function fetchUserPrefsRemote(uid: string): Promise<RemoteUserPrefs | null> {
  try {
    const ref = doc(db, 'users', uid, 'settings', 'prefs');
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      followedChannels: Array.isArray(data?.followedChannels) ? (data.followedChannels as Channel[]) : undefined,
      theme: typeof data?.theme === 'string' ? (data.theme as AppTheme) : undefined,
      accentColor: typeof data?.accentColor === 'string' ? (data.accentColor as AccentColor) : undefined,
      animationSpeed:
        typeof data?.animationSpeed === 'string' ? (data.animationSpeed as AnimationSpeed) : undefined,
      defaultMode: typeof data?.defaultMode === 'string' ? (data.defaultMode as PlayerMode) : undefined,
      autoPlayNext: typeof data?.autoPlayNext === 'boolean' ? data.autoPlayNext : undefined,
      strictFilter: typeof data?.strictFilter === 'boolean' ? data.strictFilter : undefined,
      contentTopic: typeof data?.contentTopic === 'string' ? data.contentTopic : undefined,
    };
  } catch {
    return null;
  }
}

export async function saveFollowedChannelsRemote(uid: string, channels: Channel[]): Promise<void> {
  return saveUserPrefsRemote(uid, { followedChannels: channels });
}

export async function fetchFollowedChannelsRemote(uid: string): Promise<Channel[]> {
  const prefs = await fetchUserPrefsRemote(uid);
  return prefs?.followedChannels || [];
}

// Favorites sync
export async function saveFavoriteToFirestore(uid: string, track: Track): Promise<void> {
  const favId = `${uid}_${track.id}`.slice(0, 128);
  const ref = doc(db, 'userFavorites', favId);
  const clean = sanitizeTrack(track);
  try {
    await setDoc(
      ref,
      {
        id: favId,
        uid,
        trackId: clean.id,
        title: clean.title,
        artist: clean.artist,
        thumbnail: clean.thumbnail,
        duration: clean.duration,
        durationFormatted: clean.durationFormatted,
        category: clean.category,
        addedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `userFavorites/${favId}`);
  }
}

export async function removeFavoriteFromFirestore(uid: string, trackId: string): Promise<void> {
  const favId = `${uid}_${trackId}`.slice(0, 128);
  try {
    await deleteDoc(doc(db, 'userFavorites', favId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `userFavorites/${favId}`);
  }
}

export async function fetchUserFavorites(uid: string): Promise<Track[]> {
  try {
    const q = query(collection(db, 'userFavorites'), where('uid', '==', uid), limit(200));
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
        title: String(data.title || ''),
        artist: String(data.artist || ''),
        duration: Number(data.duration || 0),
        durationFormatted: String(data.durationFormatted || ''),
        thumbnail: String(data.thumbnail || ''),
        category: String(data.category || ''),
        addedAt: toMillis(data.addedAt, 0),
      } as Track);
    }
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'userFavorites');
  }
}

// History sync
export async function saveHistoryToFirestore(uid: string, track: Track): Promise<void> {
  const historyId = `${uid}_${track.id}`.slice(0, 128);
  const ref = doc(db, 'userHistory', historyId);
  const clean = sanitizeTrack(track);
  try {
    await setDoc(
      ref,
      {
        id: historyId,
        uid,
        trackId: clean.id,
        title: clean.title,
        artist: clean.artist,
        thumbnail: clean.thumbnail,
        duration: clean.duration,
        durationFormatted: clean.durationFormatted,
        category: clean.category,
        addedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `userHistory/${historyId}`);
  }
}

export async function clearUserHistoryInFirestore(uid: string): Promise<void> {
  try {
    const q = query(collection(db, 'userHistory'), where('uid', '==', uid), limit(100));
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'userHistory');
  }
}

export async function fetchUserHistory(uid: string): Promise<Track[]> {
  try {
    const q = query(collection(db, 'userHistory'), where('uid', '==', uid), limit(100));
    const snap = await getDocs(q);
    const sorted = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.trackId || data.id),
          title: String(data.title || ''),
          artist: String(data.artist || ''),
          duration: Number(data.duration || 0),
          durationFormatted: String(data.durationFormatted || ''),
          thumbnail: String(data.thumbnail || ''),
          category: String(data.category || ''),
          addedAt: toMillis(data.addedAt, 0),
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
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'userHistory');
  }
}
