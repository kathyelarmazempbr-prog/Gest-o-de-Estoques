import React, { useState } from 'react';
import { PAU_BRASIL_LOGO } from '../assets/pauBrasilLogo';
import { formatFirebaseErrorForUi } from '../firebase';
import { bootstrapFirstAdmin, loginWithMatricula } from '../services/firebaseAuthService';
import { AuthStatusResponse, UserProfile } from '../types/dashboard';
import { validateMatricula, validateUserName, validateUserPassword } from '../utils/matriculaAuth';

interface AuthGateViewProps {
  authStatus: AuthStatusResponse;
  initError?: string;
  onRetryCheck?: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

export const AuthGateView: React.FC<AuthGateViewProps> = ({
  authStatus,
  initError,
  onRetryCheck,
  onAuthenticated,
}) => {
  const [forceBootstrap, setForceBootstrap] = useState(false);
  const isBootstrap = !authStatus.initialized || (Boolean(initError) && forceBootstrap);
  const [name, setName] = useState('');
  const [matricula, setMatricula] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    try {
      const validMat = validateMatricula(matricula);
      const validPwd = validateUserPassword(password);

      if (isBootstrap) {
        const validName = validateUserName(name);
        if (validPwd !== confirmPassword) {
          setError('As senhas não coincidem.');
          return;
        }
        setBusy(true);
        const user = await bootstrapFirstAdmin({
          name: validName,
          matricula: validMat,
          password: validPwd,
        });
        onAuthenticated(user);
        return;
      }

      setBusy(true);
      const user = await loginWithMatricula({
        matricula: validMat,
        password: validPwd,
      });
      onAuthenticated(user);
    } catch (err) {
      setError(
        formatFirebaseErrorForUi(
          err,
          isBootstrap
            ? 'Não foi possível criar o administrador inicial.'
            : 'Falha ao entrar na plataforma.'
        )
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative z-[1] min-h-screen flex items-center justify-center p-4 sm:p-6">
      <section className="w-full max-w-[440px] glass-card-static p-7 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <img
            src={PAU_BRASIL_LOGO}
            alt="Pau Brasil Distribuidora Ambev"
            className="w-36 h-auto block"
          />
          <h1 className="mt-4 text-[24px] sm:text-[26px] font-bold tracking-[-0.03em] leading-[1.15] text-[#F5F5F7]">
            Revenda Guarabira
          </h1>
          <p className="text-[13.5px] text-[#92939E] mt-1.5 leading-relaxed">
            {isBootstrap
              ? 'Configurar primeiro Administrador — informe nome, matrícula e senha.'
              : 'Acesso exclusivo por matrícula e senha.'}
          </p>
        </div>

        <div className="border-t border-white/[0.08] my-6" />

        {initError && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-[#FBBF24]/40 bg-[#FBBF24]/10 px-3.5 py-2.5 text-xs text-[#FBBF24] space-y-2"
          >
            <div>{initError}</div>
            <div className="text-[11px] text-[#F5F5F7]/80">
              O login na plataforma usa apenas <strong>matrícula e senha</strong> (sem e-mail). No
              Console do Firebase (<strong>gestao-de-estoques-21c31</strong>), crie o{' '}
              <strong>Firestore Database</strong>, publique as regras de{' '}
              <strong>firestore.rules</strong> e ative o serviço de <strong>Authentication</strong>.
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-0.5">
              {onRetryCheck && (
                <button
                  type="button"
                  onClick={onRetryCheck}
                  className="text-[11px] font-bold text-[#FBBF24] underline hover:text-[#F5F5F7]"
                >
                  Verificar conexão novamente
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setForceBootstrap((v) => !v);
                  setError('');
                }}
                className="text-[11px] font-bold text-[#B9A5FF] underline hover:text-[#D0C4FF]"
              >
                {forceBootstrap ? 'Voltar para login' : 'Primeiro acesso? Criar administrador'}
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isBootstrap && (
            <div>
              <label htmlFor="auth-name" className="sl block mb-1.5">
                Nome do usuário
              </label>
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: João Silva"
                className="w-full h-10 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3.5 text-sm text-[#F5F5F7] placeholder:text-[#92939E]/60 focus:outline-none focus:border-[#B9A5FF] focus:bg-[#B9A5FF]/[0.07]"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-matricula" className="sl block mb-1.5">
              Matrícula
            </label>
            <input
              id="auth-matricula"
              type="text"
              autoComplete="username"
              value={matricula}
              onChange={(e) => setMatricula(e.target.value.toUpperCase())}
              placeholder="Ex.: 10452 ou PB102"
              className="w-full h-10 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3.5 text-sm text-[#F5F5F7] uppercase placeholder:normal-case placeholder:text-[#92939E]/60 focus:outline-none focus:border-[#B9A5FF] focus:bg-[#B9A5FF]/[0.07]"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="sl block mb-1.5">
              Senha
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={isBootstrap ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isBootstrap ? 'Mínimo de 6 caracteres' : 'Digite sua senha'}
              className="w-full h-10 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3.5 text-sm text-[#F5F5F7] placeholder:text-[#92939E]/60 focus:outline-none focus:border-[#B9A5FF] focus:bg-[#B9A5FF]/[0.07]"
            />
          </div>

          {isBootstrap && (
            <div>
              <label htmlFor="auth-password-confirm" className="sl block mb-1.5">
                Confirmar senha
              </label>
              <input
                id="auth-password-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repita a senha"
                className="w-full h-10 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3.5 text-sm text-[#F5F5F7] placeholder:text-[#92939E]/60 focus:outline-none focus:border-[#B9A5FF] focus:bg-[#B9A5FF]/[0.07]"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#FF8FA3]/40 bg-[#FF8FA3]/10 px-3.5 py-2.5 text-xs font-medium text-[#FF8FA3]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="bt bt-pri w-full h-11 text-sm mt-2"
          >
            {busy
              ? 'Validando...'
              : isBootstrap
              ? 'Criar administrador e entrar'
              : 'Entrar na plataforma'}
          </button>
        </form>
      </section>
    </div>
  );
};
