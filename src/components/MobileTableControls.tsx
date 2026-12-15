import React from 'react';
import { ChevronLeft, ChevronRight, LayoutGrid, Table as TableIcon } from 'lucide-react';

interface MobileViewToggleProps {
  mode: 'cards' | 'table';
  onChange: (mode: 'cards' | 'table') => void;
}

export const MobileViewToggle: React.FC<MobileViewToggleProps> = ({ mode, onChange }) => (
  <div
    className="md:hidden inline-flex w-full rounded-full border border-white/[0.08] p-1 bg-white/[0.03]"
    role="group"
    aria-label="Modo de visualização no celular"
  >
    <button
      type="button"
      onClick={() => onChange('cards')}
      className={`flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
        mode === 'cards'
          ? 'bg-[#B9A5FF]/20 text-[#D0C4FF] border border-[#B9A5FF]/35'
          : 'text-[#92939E] hover:text-[#F5F5F7] border border-transparent'
      }`}
    >
      <LayoutGrid className="w-3.5 h-3.5" />
      <span>Cartões</span>
    </button>
    <button
      type="button"
      onClick={() => onChange('table')}
      className={`flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
        mode === 'table'
          ? 'bg-[#B9A5FF]/20 text-[#D0C4FF] border border-[#B9A5FF]/35'
          : 'text-[#92939E] hover:text-[#F5F5F7] border border-transparent'
      }`}
    >
      <TableIcon className="w-3.5 h-3.5" />
      <span>Tabela</span>
    </button>
  </div>
);

interface MobilePaginationBarProps {
  page: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  onPageChange: (nextPage: number) => void;
}

export const MobilePaginationBar: React.FC<MobilePaginationBarProps> = ({
  page,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  onPageChange,
}) => {
  if (totalPages <= 1) return null;

  return (
    <div className="md:hidden flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        className="bt min-h-[42px] px-3 text-xs"
        aria-label="Página anterior"
      >
        <ChevronLeft className="w-4 h-4" />
        <span>Anterior</span>
      </button>

      <div className="text-center text-[11px] text-[#92939E] tabular-nums leading-tight">
        <div className="font-semibold text-[#F5F5F7]">
          Pág. {page} de {totalPages}
        </div>
        <div>
          {startIndex + 1}–{endIndex} de {totalItems}
        </div>
      </div>

      <button
        type="button"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
        className="bt min-h-[42px] px-3 text-xs"
        aria-label="Próxima página"
      >
        <span>Próxima</span>
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
};
