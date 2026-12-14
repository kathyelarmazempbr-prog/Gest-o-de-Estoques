import React, { useState } from 'react';
import { Eye, Lock, ShieldCheck, Upload } from 'lucide-react';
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
      <div className="w-full max-w-[920px] grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] gap-5 items-stretch">
        {/* Left Brand & Profiles Overview Card */}
        <section className="glass-card-static flex flex-col justify-between gap-6 p-7 sm:p-8">
          <div className="space-y-4">
            <img
              src={PAU_BRASIL_LOGO}
              alt="Pau Brasil Distribuidora Ambev"
              className="w-36 h-auto block"
            />
            <div>
              <div className="sl mb-1.5">Plataforma Integrada</div>
              <h1 className="text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] leading-[1.12] text-[#F5F5F7]">
                Estoque &amp; Sell-In
              </h1>
              <p className="text-[13.5px] text-[#92939E] mt-2 leading-relaxed">
                Acesso exclusivo por matrícula e senha (sem necessidade de e-mail), com cadastro por
                nome, matrícula e perfil sincronizados no banco de dados.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="sl">Perfis de acesso</div>
            <div className="rounded-[16px] border border-white/[0.08] bg-white/[0.03] px-4 py-3 flex items-start gap-3">
              <Eye className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold text-[#F5F5F7]">Visualizador</div>
                <p className="text-[11.5px] text-[#92939E] mt-0.5">
                  Visualiza todos os painéis, aplica filtros e baixa relatórios em CSV, Excel ou JSON
                  sem alterar os dados salvos.
                </p>
              </div>
            </div>

            <div className="rounded-[16px] border border-white/[0.08] bg-white/[0.03] px-4 py-3 flex items-start gap-3">
              <Upload className="w-4 h-4 text-[#65DDA5] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold text-[#F5F5F7]">Atualizador</div>
                <p className="text-[11.5px] text-[#92939E] mt-0.5">
                  Importa e atualiza os relatórios diários, base fixa (Lista e 01.11), demandas TOOS
                  e metas no banco de dados para toda a equipe.
                </p>
              </div>
            </div>

            <div className="rounded-[16px] border border-white/[0.08] bg-white/[0.03] px-4 py-3 flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-[#B9A5FF] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold text-[#F5F5F7]">Administrador</div>
                <p className="text-[11.5px] text-[#92939E] mt-0.5">
                  Atualiza relatórios e cadastra usuários por nome, matrícula e nível de acesso.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Right Login / Bootstrap Card */}
        <section className="glass-card-static flex flex-col justify-center p-7 sm:p-8">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-xl grid place-items-center bg-[#B9A5FF]/15 border border-[#B9A5FF]/30 text-[#B9A5FF]">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h2 className="card-title-grad text-lg">
                {isBootstrap ? 'Configurar primeiro Administrador' : 'Entrar com matrícula'}
              </h2>
              <p className="text-xs text-[#92939E] mt-0.5">
                {isBootstrap
                  ? 'Informe nome, matrícula e senha para criar o administrador inicial.'
                  : 'Informe sua matrícula e senha de acesso.'}
              </p>
            </div>
          </div>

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
              className="bt bt-pri w-full h-10 text-sm mt-2"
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
    </div>
  );
};
