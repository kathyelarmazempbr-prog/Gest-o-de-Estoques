import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface MultiSelectProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  allText?: string;
  formatOption?: (val: string) => string;
  showSelectAll?: boolean;
  alignRight?: boolean;
}

export const MultiSelect: React.FC<MultiSelectProps> = ({
  label,
  options,
  selected,
  onChange,
  allText = 'Todos',
  formatOption = (v) => v,
  showSelectAll = false,
  alignRight = false,
}) => {
  const [open, setOpen] = useState(false);
  const [flipRight, setFlipRight] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const handleToggleOpen = () => {
    if (!open && rootRef.current && typeof window !== 'undefined') {
      const rect = rootRef.current.getBoundingClientRect();
      const estimatedWidth = 240;
      const wouldOverflowRight = rect.left + estimatedWidth > window.innerWidth - 12;
      const canAlignRight = rect.right >= estimatedWidth + 12;
      setFlipRight(wouldOverflowRight && canAlignRight);
    }
    setOpen((prev) => !prev);
  };

  const count = selected.length;
  const isFiltered = count > 0 && count < options.length;

  let summaryText = allText;
  if (count === 1) {
    summaryText = formatOption(selected[0]);
  } else if (count > 1 && count < options.length) {
    summaryText = `${count} selecionados`;
  } else if (count === options.length && options.length > 0 && showSelectAll) {
    summaryText = allText;
  }

  const toggleVal = (val: string) => {
    if (selected.includes(val)) {
      onChange(selected.filter((v) => v !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const useRightAlign = alignRight || flipRight;

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        type="button"
        aria-expanded={open}
        aria-label={label}
        onClick={handleToggleOpen}
        className={`w-full h-10 md:h-9 flex items-center justify-between gap-2 px-3.5 text-xs rounded-full border transition-all text-left whitespace-nowrap ${
          isFiltered || open
            ? 'border-[#B9A5FF]/40 bg-[#B9A5FF]/[0.14] text-[#D0C4FF] font-semibold'
            : 'border-white/[0.08] bg-white/[0.04] text-[#F5F5F7] hover:border-[#B9A5FF]/35 hover:bg-[#B9A5FF]/[0.08]'
        }`}
      >
        <span className="truncate">{summaryText}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 text-[#92939E] transition-transform ${
            open ? 'rotate-180 text-[#D0C4FF]' : ''
          }`}
        />
      </button>

      {open && (
        <div
          className={`absolute top-full mt-1.5 z-40 w-[min(260px,calc(100vw-32px))] sm:w-auto sm:min-w-[230px] sm:max-w-[320px] rounded-[14px] border border-[#B9A5FF]/35 bg-[#16161E]/[0.97] backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.55)] p-1.5 ${
            useRightAlign ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-center justify-between gap-2 px-2.5 py-2 md:py-1.5 border-b border-white/[0.08] mb-1">
            {showSelectAll ? (
              <button
                type="button"
                onClick={() => onChange([...options])}
                className="text-xs font-semibold text-[#B9A5FF] hover:text-[#D0C4FF] whitespace-nowrap py-1 md:py-0"
              >
                Marcar todas
              </button>
            ) : (
              <span className="sl">{label}</span>
            )}
            <button
              type="button"
              disabled={count === 0}
              onClick={() => onChange([])}
              className="text-xs font-medium text-[#92939E] hover:text-[#F5F5F7] disabled:opacity-35 whitespace-nowrap py-1 md:py-0"
            >
              Limpar seleção
            </button>
          </div>
          <div className="max-h-60 overflow-y-auto space-y-0.5">
            {options.length === 0 ? (
              <div className="px-2.5 py-2 text-xs text-[#92939E]">Sem opções disponíveis</div>
            ) : (
              options.map((opt) => {
                const checked = selected.includes(opt);
                return (
                  <label
                    key={opt}
                    className={`flex items-center gap-2.5 px-2.5 py-2.5 md:py-1.5 rounded-[10px] text-xs cursor-pointer select-none transition-colors ${
                      checked
                        ? 'bg-[#8B7CFF]/[0.16] text-[#D0C4FF] font-semibold'
                        : 'text-[#F5F5F7] hover:bg-white/[0.05]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleVal(opt)}
                      className="w-4 h-4 md:w-3.5 md:h-3.5 rounded accent-[#B9A5FF] shrink-0"
                    />
                    <span className="truncate">{formatOption(opt)}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
