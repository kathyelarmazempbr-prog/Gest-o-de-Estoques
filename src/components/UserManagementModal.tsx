import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, Plus, ShieldCheck, Trash2, UserCheck, Users, UserX, X } from 'lucide-react';
import { formatFirebaseErrorForUi } from '../firebase';
import {
  changeOwnPassword,
  createUserByAdmin,
  deleteUserByAdmin,
  listUsersFromFirestore,
  updateUserByAdmin,
} from '../services/firebaseAuthService';
import { UserProfile, UserRole } from '../types/dashboard';

interface UserManagementModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: UserProfile;
  onNotify: (msg: string) => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  viewer: 'Visualizador (só consulta e baixa)',
  editor: 'Atualizador (importa e atualiza)',
  admin: 'Administrador (total)',
};

const ROLE_SHORT: Record<UserRole, string> = {
  viewer: 'Visualizador',
  editor: 'Atualizador',
  admin: 'Administrador',
};

export const UserManagementModal: React.FC<UserManagementModalProps> = ({
  open,
  onClose,
  currentUser,
  onNotify,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Create form
  const [newName, setNewName] = useState('');
  const [newMatricula, setNewMatricula] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('viewer');
  const [creating, setCreating] = useState(false);

  // Per-row actions
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showSelfPwd, setShowSelfPwd] = useState(false);
  const [selfPwdValue, setSelfPwdValue] = useState('');

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    else if (!open && dlg.open) dlg.close();
  }, [open]);

  const loadList = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await listUsersFromFirestore();
      setUsers(list);
    } catch (e) {
      setError(formatFirebaseErrorForUi(e, 'Erro ao carregar usuários do Firestore.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadList();
    }
  }, [open]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      const created = await createUserByAdmin({
        name: newName,
        matricula: newMatricula,
        password: newPassword,
        role: newRole,
      });
      setUsers((prev) => [...prev, created]);
      setNewName('');
      setNewMatricula('');
      setNewPassword('');
      setNewRole('viewer');
      onNotify(
        `Usuário "${created.name}" (matrícula ${created.matricula}) cadastrado como ${ROLE_SHORT[created.role]}.`
      );
    } catch (err) {
      setError(formatFirebaseErrorForUi(err, 'Não foi possível criar o usuário.'));
    } finally {
      setCreating(false);
    }
  };

  const handleRoleChange = async (user: UserProfile, role: UserRole) => {
    if (user.role === role) return;
    setBusyId(user.id);
    setError('');
    try {
      const updated = await updateUserByAdmin(user.id, currentUser.id, users, { role });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? updated : u)));
      onNotify(`Perfil de ${user.name} alterado para ${ROLE_SHORT[role]}.`);
    } catch (err) {
      setError(formatFirebaseErrorForUi(err, 'Erro ao alterar perfil.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (user: UserProfile) => {
    setBusyId(user.id);
    setError('');
    try {
      const updated = await updateUserByAdmin(user.id, currentUser.id, users, {
        active: !user.active,
      });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? updated : u)));
      onNotify(`${user.name} ${updated.active ? 'reativado' : 'desativado'}.`);
    } catch (err) {
      setError(formatFirebaseErrorForUi(err, 'Erro ao atualizar status.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSelfPasswordChange = async () => {
    setBusyId(currentUser.id);
    setError('');
    try {
      await changeOwnPassword(selfPwdValue);
      setShowSelfPwd(false);
      setSelfPwdValue('');
      onNotify('Sua senha foi atualizada com sucesso.');
    } catch (err) {
      setError(formatFirebaseErrorForUi(err, 'Erro ao atualizar senha.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (user: UserProfile) => {
    setBusyId(user.id);
    setError('');
    try {
      await deleteUserByAdmin(user.id, currentUser.id, users);
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      setConfirmDeleteId(null);
      onNotify(`Usuário "${user.name}" removido da plataforma.`);
    } catch (err) {
      setError(formatFirebaseErrorForUi(err, 'Erro ao excluir usuário.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      className="w-[calc(100%-16px)] sm:w-[calc(100%-24px)] max-w-4xl max-h-[92dvh] sm:max-h-[90vh] rounded-[20px] sm:rounded-[24px] border border-[#B9A5FF]/30 bg-[#181920]/95 backdrop-blur-2xl text-[#F5F5F7] p-0 backdrop:bg-black/70 backdrop:backdrop-blur-xs m-auto shadow-[0_24px_64px_-12px_rgba(0,0,0,0.85)] overflow-hidden"
    >
      <div className="flex flex-col max-h-[92dvh] sm:max-h-[90vh]">
        {/* Header */}
        <div className="flex items-start sm:items-center justify-between gap-3 sm:gap-4 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-white/[0.08]">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl grid place-items-center bg-[#B9A5FF]/15 border border-[#B9A5FF]/25 text-[#B9A5FF] shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="card-title-grad text-base">Gerenciamento de Usuários e Perfis</h2>
              <p className="text-xs text-[#92939E] mt-0.5">
                Cadastre nome, matrícula, senha e perfil (Visualizador, Atualizador ou Administrador).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar gerenciamento de usuários"
            className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 grid place-items-center rounded-full text-[#92939E] hover:text-[#F5F5F7] hover:bg-white/[0.06] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
          {/* Create User Form */}
          <form
            onSubmit={handleCreate}
            className="rounded-[18px] border border-[#B9A5FF]/20 bg-[#B9A5FF]/[0.04] p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[#F5F5F7]">
              <Plus className="w-4 h-4 text-[#B9A5FF]" />
              <span>Cadastrar novo usuário</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label htmlFor="new-user-name" className="sl block mb-1">
                  Nome completo
                </label>
                <input
                  id="new-user-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ex.: Maria Souza"
                  required
                  className="w-full h-9 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 text-xs text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
                />
              </div>

              <div>
                <label htmlFor="new-user-matricula" className="sl block mb-1">
                  Matrícula
                </label>
                <input
                  id="new-user-matricula"
                  type="text"
                  value={newMatricula}
                  onChange={(e) => setNewMatricula(e.target.value.toUpperCase())}
                  placeholder="Ex.: 10452"
                  required
                  className="w-full h-9 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 text-xs text-[#F5F5F7] uppercase placeholder:normal-case focus:outline-none focus:border-[#B9A5FF]"
                />
              </div>

              <div>
                <label htmlFor="new-user-pwd" className="sl block mb-1">
                  Senha inicial
                </label>
                <input
                  id="new-user-pwd"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mín. 6 caracteres"
                  minLength={6}
                  required
                  className="w-full h-9 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 text-xs text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
                />
              </div>

              <div>
                <label htmlFor="new-user-role" className="sl block mb-1">
                  Perfil de acesso
                </label>
                <select
                  id="new-user-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full h-9 rounded-xl border border-white/[0.12] bg-[#202127] px-2.5 text-xs text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
                >
                  <option value="viewer">Visualizador (só visualiza e baixa)</option>
                  <option value="editor">Atualizador (atualiza relatórios)</option>
                  <option value="admin">Administrador (total)</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button type="submit" disabled={creating} className="bt bt-pri h-9 px-4">
                <Plus className="w-3.5 h-3.5" />
                <span>{creating ? 'Cadastrando...' : 'Adicionar usuário'}</span>
              </button>
            </div>
          </form>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#FF8FA3]/40 bg-[#FF8FA3]/10 px-3.5 py-2.5 text-xs font-medium text-[#FF8FA3]"
            >
              {error}
            </div>
          )}

          {/* Users List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="sl">Usuários cadastrados ({users.length})</span>
              {loading && <span className="text-xs text-[#92939E]">Carregando...</span>}
            </div>

            {users.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6 text-center text-xs text-[#92939E]">
                Nenhum usuário encontrado.
              </div>
            ) : (
              <div className="space-y-2">
                {users.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  const isBusy = busyId === u.id;
                  return (
                    <div
                      key={u.id}
                      className="rounded-[16px] border border-white/[0.08] bg-white/[0.03] px-4 py-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-[#F5F5F7]">{u.name}</span>
                            {isSelf && <span className="status-pill n">Você</span>}
                            <span className={`status-pill ${u.active ? 'g' : 'r'}`}>
                              {u.active ? 'Ativo' : 'Desativado'}
                            </span>
                          </div>
                          <div className="text-xs text-[#92939E] mt-0.5 tabular-nums">
                            Matrícula: <strong className="text-[#D0C4FF]">{u.matricula}</strong>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                          <select
                            aria-label={`Perfil de ${u.name}`}
                            value={u.role}
                            disabled={isBusy || isSelf}
                            onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                            className="w-full sm:w-auto h-10 sm:h-8 rounded-full border border-white/[0.12] bg-[#202127] px-3 text-xs text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF] disabled:opacity-60"
                          >
                            {(Object.keys(ROLE_LABELS) as UserRole[]).map((rk) => (
                              <option key={rk} value={rk}>
                                {ROLE_LABELS[rk]}
                              </option>
                            ))}
                          </select>

                          {isSelf && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setShowSelfPwd((v) => !v);
                                setSelfPwdValue('');
                              }}
                              title="Alterar minha senha"
                              className="bt h-10 sm:h-8 px-3 sm:px-2.5"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>Minha senha</span>
                            </button>
                          )}

                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleToggleActive(u)}
                                title={u.active ? 'Desativar acesso' : 'Reativar acesso'}
                                className="bt h-8 px-2.5"
                              >
                                {u.active ? (
                                  <>
                                    <UserX className="w-3.5 h-3.5 text-[#FBBF24]" />
                                    <span>Desativar</span>
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="w-3.5 h-3.5 text-[#65DDA5]" />
                                    <span>Ativar</span>
                                  </>
                                )}
                              </button>

                              {confirmDeleteId === u.id ? (
                                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#FF8FA3]/40 bg-[#FF8FA3]/10 px-2.5 py-1">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleDelete(u)}
                                    className="text-[11px] font-bold text-[#FF8FA3] hover:underline"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="text-[11px] text-[#92939E] hover:text-[#F5F5F7]"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteId(u.id)}
                                  aria-label={`Excluir usuário ${u.name}`}
                                  className="p-1.5 rounded-full border border-white/[0.1] text-[#92939E] hover:text-[#FF8FA3] hover:border-[#FF8FA3]/40"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {isSelf && showSelfPwd && (
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
                          <input
                            type="password"
                            value={selfPwdValue}
                            onChange={(e) => setSelfPwdValue(e.target.value)}
                            placeholder="Nova senha (mín. 6 caracteres)"
                            aria-label="Nova senha pessoal"
                            className="flex-1 min-w-[200px] h-8 rounded-full border border-white/[0.14] bg-white/[0.05] px-3 text-xs text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSelfPasswordChange()}
                            className="bt bt-pri h-8"
                          >
                            Salvar minha senha
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowSelfPwd(false);
                              setSelfPwdValue('');
                            }}
                            className="bt h-8"
                          >
                            Cancelar
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-t border-white/[0.08] bg-white/[0.02]">
          <div className="flex items-center gap-2 text-xs text-[#92939E]">
            <ShieldCheck className="w-4 h-4 text-[#B9A5FF] shrink-0" />
            <span>Perfis e bloqueios são aplicados em tempo real no Firebase.</span>
          </div>
          <button type="button" onClick={onClose} className="bt bt-pri w-full sm:w-auto">
            Concluir
          </button>
        </div>
      </div>
    </dialog>
  );
};
