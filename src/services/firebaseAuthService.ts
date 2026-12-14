import {
  createUserWithEmailAndPassword,
  deleteUser,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  DocumentData,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, getSecondaryAuth, handleFirestoreError, OperationType } from '../firebase';
import { AuthStatusResponse, UserProfile, UserRole } from '../types/dashboard';
import {
  matriculaToAuthEmail,
  validateMatricula,
  validateUserName,
  validateUserPassword,
} from '../utils/matriculaAuth';

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function mapUserDoc(uid: string, data: DocumentData): UserProfile {
  return {
    id: String(data.uid || uid),
    name: String(data.name || ''),
    matricula: String(data.matricula || ''),
    role: (data.role as UserRole) || 'viewer',
    active: Boolean(data.active),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export async function checkBootstrapStatus(): Promise<AuthStatusResponse> {
  const path = 'system/bootstrap';
  try {
    const snap = await getDocFromServer(doc(db, 'system', 'bootstrap'));
    return { initialized: snap.exists() };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return mapUserDoc(uid, snap.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function bootstrapFirstAdmin(input: {
  name: string;
  matricula: string;
  password: string;
}): Promise<UserProfile> {
  const validName = validateUserName(input.name);
  const validMat = validateMatricula(input.matricula);
  const validPwd = validateUserPassword(input.password);
  const authEmail = matriculaToAuthEmail(validMat);

  const bootSnap = await getDoc(doc(db, 'system', 'bootstrap'));
  if (bootSnap.exists()) {
    throw new Error('O administrador inicial já foi configurado.');
  }

  const cred = await createUserWithEmailAndPassword(auth, authEmail, validPwd);
  try {
    await updateProfile(cred.user, { displayName: validName });
    const batch = writeBatch(db);
    batch.set(doc(db, 'system', 'bootstrap'), {
      initialized: true,
      adminUid: cred.user.uid,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', cred.user.uid), {
      uid: cred.user.uid,
      name: validName,
      matricula: validMat,
      role: 'admin',
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    try {
      await deleteUser(cred.user);
    } catch {
      // best effort cleanup
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${cred.user.uid}`);
  }

  const profile = await fetchUserProfile(cred.user.uid);
  if (!profile) {
    throw new Error('Conta criada, mas não foi possível carregar o perfil do administrador.');
  }
  return profile;
}

export async function loginWithMatricula(input: {
  matricula: string;
  password: string;
}): Promise<UserProfile> {
  const validMat = validateMatricula(input.matricula);
  const validPwd = validateUserPassword(input.password);
  const authEmail = matriculaToAuthEmail(validMat);

  const cred = await signInWithEmailAndPassword(auth, authEmail, validPwd);
  const profile = await fetchUserProfile(cred.user.uid);
  if (!profile) {
    await signOut(auth);
    throw new Error('Perfil de usuário não encontrado no banco de dados.');
  }
  if (!profile.active) {
    await signOut(auth);
    throw new Error('Este usuário está desativado. Procure um administrador.');
  }
  return profile;
}

export async function logoutFirebaseUser(): Promise<void> {
  await signOut(auth);
}

export async function changeOwnPassword(newPassword: string): Promise<void> {
  const validPwd = validateUserPassword(newPassword);
  const current = auth.currentUser;
  if (!current) {
    throw new Error('Sessão expirada. Entre novamente para alterar a senha.');
  }
  await updatePassword(current, validPwd);
}

export async function listUsersFromFirestore(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapUserDoc(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createUserByAdmin(input: {
  name: string;
  matricula: string;
  password: string;
  role: UserRole;
}): Promise<UserProfile> {
  const validName = validateUserName(input.name);
  const validMat = validateMatricula(input.matricula);
  const validPwd = validateUserPassword(input.password);
  const authEmail = matriculaToAuthEmail(validMat);

  const existingUsers = await listUsersFromFirestore();
  if (existingUsers.some((u) => u.matricula === validMat)) {
    throw new Error('Já existe um usuário cadastrado com esta matrícula.');
  }

  const secAuth = getSecondaryAuth();
  const cred = await createUserWithEmailAndPassword(secAuth, authEmail, validPwd);
  const newUid = cred.user.uid;
  try {
    await updateProfile(cred.user, { displayName: validName });
  } catch {
    // non-fatal
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', newUid), {
      uid: newUid,
      name: validName,
      matricula: validMat,
      role: input.role,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    try {
      await deleteUser(cred.user);
    } catch {
      // best effort cleanup
    }
    try {
      await signOut(secAuth);
    } catch {
      // ignore
    }
    handleFirestoreError(err, OperationType.CREATE, `users/${newUid}`);
  }

  try {
    await signOut(secAuth);
  } catch {
    // ignore
  }

  const created = await fetchUserProfile(newUid);
  if (!created) {
    throw new Error('Usuário criado, mas não foi possível confirmar o perfil salvo.');
  }
  return created;
}

export async function updateUserByAdmin(
  targetId: string,
  actorId: string,
  allUsers: UserProfile[],
  patch: { name?: string; role?: UserRole; active?: boolean }
): Promise<UserProfile> {
  const target = allUsers.find((u) => u.id === targetId);
  if (!target) {
    throw new Error('Usuário não encontrado.');
  }

  const nextRole = patch.role ?? target.role;
  const nextActive = patch.active ?? target.active;
  const nextName = patch.name !== undefined ? validateUserName(patch.name) : target.name;

  if (targetId === actorId && (!nextActive || nextRole !== 'admin')) {
    throw new Error('Você não pode rebaixar ou desativar o próprio usuário administrador.');
  }

  const otherActiveAdmins = allUsers.filter(
    (u) => u.id !== targetId && u.active && u.role === 'admin'
  ).length;
  if (
    target.active &&
    target.role === 'admin' &&
    (!nextActive || nextRole !== 'admin') &&
    otherActiveAdmins === 0
  ) {
    throw new Error('Deve existir pelo menos um administrador ativo na plataforma.');
  }

  const path = `users/${targetId}`;
  try {
    await updateDoc(doc(db, 'users', targetId), {
      name: nextName,
      role: nextRole,
      active: nextActive,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  const updated = await fetchUserProfile(targetId);
  if (!updated) {
    throw new Error('Erro ao recarregar usuário atualizado.');
  }
  return updated;
}

export async function deleteUserByAdmin(
  targetId: string,
  actorId: string,
  allUsers: UserProfile[]
): Promise<void> {
  if (targetId === actorId) {
    throw new Error('Você não pode excluir o próprio usuário conectado.');
  }
  const target = allUsers.find((u) => u.id === targetId);
  if (!target) {
    throw new Error('Usuário não encontrado.');
  }
  const otherActiveAdmins = allUsers.filter(
    (u) => u.id !== targetId && u.active && u.role === 'admin'
  ).length;
  if (target.active && target.role === 'admin' && otherActiveAdmins === 0) {
    throw new Error('Não é possível excluir o único administrador ativo.');
  }

  const path = `users/${targetId}`;
  try {
    await deleteDoc(doc(db, 'users', targetId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
