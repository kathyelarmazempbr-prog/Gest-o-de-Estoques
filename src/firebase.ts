import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyB2Qdy2ETwCcZwic61mzFTh_A9xu2EuiFc',
  authDomain: 'gestao-de-estoques-21c31.firebaseapp.com',
  projectId: 'gestao-de-estoques-21c31',
  storageBucket: 'gestao-de-estoques-21c31.firebasestorage.app',
  messagingSenderId: '868691969954',
  appId: '1:868691969954:web:634006382981ac6d6554fb',
};

const app = getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

let secondaryApp: FirebaseApp | null = null;

/**
 * Secondary Firebase App used strictly by Administrators when creating new users,
 * so createUserWithEmailAndPassword does not replace the active Admin session.
 */
export function getSecondaryAuth(): Auth {
  if (!secondaryApp) {
    secondaryApp =
      getApps().find((a) => a.name === 'user-provisioning') ??
      initializeApp(firebaseConfig, 'user-provisioning');
  }
  return getAuth(secondaryApp);
}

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

export function formatFirebaseErrorForUi(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  let msg = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string') {
      msg = parsed.error;
    }
  } catch {
    // plain error message
  }

  const lower = msg.toLowerCase();
  if (lower.includes('operation-not-allowed') || lower.includes('configuration-not-found')) {
    return 'Habilite o Authentication (provedor padrão de senha) no Console do Firebase (gestao-de-estoques-21c31). Os usuários continuam entrando apenas com matrícula e senha, sem usar e-mail.';
  }
  if (
    lower.includes('invalid-credential') ||
    lower.includes('wrong-password') ||
    lower.includes('user-not-found') ||
    lower.includes('invalid-login-credentials')
  ) {
    return 'Matrícula ou senha inválidos.';
  }
  if (lower.includes('email-already-in-use')) {
    return 'Já existe um usuário cadastrado com esta matrícula.';
  }
  if (lower.includes('weak-password')) {
    return 'A senha deve ter pelo menos 6 caracteres.';
  }
  if (lower.includes('too-many-requests')) {
    return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
  }
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return 'Permissão negada no Firestore. Verifique as regras de acesso (firestore.rules) ou o perfil do usuário.';
  }
  if (lower.includes('client is offline') || lower.includes('network-request-failed')) {
    return 'Sem conexão com o Firebase. Verifique a internet e tente novamente.';
  }
  return msg || fallback;
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'system', 'bootstrap'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
