'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SearchableOption {
  value: string;
  label: string;
  sublabel?: string;
  meta?: string;
  searchText?: string;
  disabled?: boolean;
}

interface SearchableSelectProps {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  allowClear?: boolean;
  clearValue?: string;
  size?: 'sm' | 'md';
  variant?: 'default' | 'sidebar';
  maxVisible?: number;
  minDropdownWidth?: number;
  id?: string;
  ariaLabel?: string;
  className?: string;
}

interface MenuCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

interface IndexedOption {
  option: SearchableOption;
  labelLower: string;
  haystack: string;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = 'Select an option...',
  searchPlaceholder = 'Type to search...',
  emptyMessage = 'No matching results',
  disabled = false,
  allowClear = false,
  clearValue = '',
  size = 'md',
  variant = 'default',
  maxVisible = 60,
  minDropdownWidth = 220,
  id,
  ariaLabel,
  className = '',
}: SearchableSelectProps) {
  const autoId = useId();
  const listboxId = `${id || autoId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const indexed = useMemo<IndexedOption[]>(() => {
    return options.map((option) => {
      const labelLower = option.label.toLowerCase();
      const parts = [option.label, option.sublabel, option.meta, option.searchText]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return { option, labelLower, haystack: parts };
    });
  }, [options]);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const { visibleOptions, totalMatches } = useMemo(() => {
    const raw = query.trim().toLowerCase();
    if (!raw) {
      return {
        visibleOptions: options.slice(0, maxVisible),
        totalMatches: options.length,
      };
    }

    const tokens = raw.split(/\s+/).filter(Boolean);
    const prefixMatches: SearchableOption[] = [];
    const otherMatches: SearchableOption[] = [];
    let count = 0;

    for (let i = 0; i < indexed.length; i++) {
      const item = indexed[i];
      let matched = true;
      for (let t = 0; t < tokens.length; t++) {
        if (!item.haystack.includes(tokens[t])) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;
      count++;
      if (item.labelLower.startsWith(raw)) {
        if (prefixMatches.length < maxVisible) {
          prefixMatches.push(item.option);
        }
      } else if (prefixMatches.length + otherMatches.length < maxVisible) {
        otherMatches.push(item.option);
      }
    }

    const combined = prefixMatches.concat(otherMatches).slice(0, maxVisible);
    return { visibleOptions: combined, totalMatches: count };
  }, [indexed, options, query, maxVisible]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();

    if (rect.bottom < 0 || rect.top > window.innerHeight) {
      setOpen(false);
      return;
    }

    const gap = 4;
    const viewportMargin = 8;
    const desiredHeight = 320;
    const spaceBelow = window.innerHeight - rect.bottom - gap - viewportMargin;
    const spaceAbove = rect.top - gap - viewportMargin;
    const flipUp = spaceBelow < 220 && spaceAbove > spaceBelow;

    const width = Math.max(rect.width, Math.min(minDropdownWidth, window.innerWidth - viewportMargin * 2));
    let left = rect.left;
    if (left + width > window.innerWidth - viewportMargin) {
      left = Math.max(viewportMargin, window.innerWidth - viewportMargin - width);
    }

    if (flipUp) {
      setCoords({
        bottom: window.innerHeight - rect.top + gap,
        left,
        width,
        maxHeight: Math.max(160, Math.min(desiredHeight, spaceAbove)),
      });
    } else {
      setCoords({
        top: rect.bottom + gap,
        left,
        width,
        maxHeight: Math.max(160, Math.min(desiredHeight, spaceBelow)),
      });
    }
  }, [minDropdownWidth]);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });

    const handleScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };
    const handleResize = () => updatePosition();
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const selectedIdx = visibleOptions.findIndex((o) => o.value === value && !o.disabled);
    if (selectedIdx >= 0 && !query.trim()) {
      setActiveIndex(selectedIdx);
    } else {
      const firstEnabled = visibleOptions.findIndex((o) => !o.disabled);
      setActiveIndex(firstEnabled >= 0 ? firstEnabled : 0);
    }
  }, [open, query, visibleOptions, value]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(`[data-opt-index="${activeIndex}"]`);
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  const closeMenu = useCallback((restoreFocus = true) => {
    setOpen(false);
    setQuery('');
    if (restoreFocus) {
      window.requestAnimationFrame(() => {
        triggerRef.current?.focus();
      });
    }
  }, []);

  const selectOption = useCallback(
    (opt: SearchableOption) => {
      if (opt.disabled) return;
      onChange(opt.value);
      closeMenu(true);
    },
    [onChange, closeMenu]
  );

  const handleOpenToggle = () => {
    if (disabled) return;
    if (open) {
      closeMenu(true);
    } else {
      setQuery('');
      setOpen(true);
    }
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setQuery('');
      setOpen(true);
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
      return;
    }
    if (e.key === 'Tab') {
      closeMenu(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (visibleOptions.length === 0) return;
      setActiveIndex((prev) => {
        let next = (prev + 1) % visibleOptions.length;
        let guard = 0;
        while (visibleOptions[next]?.disabled && guard < visibleOptions.length) {
          next = (next + 1) % visibleOptions.length;
          guard++;
        }
        return next;
      });
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (visibleOptions.length === 0) return;
      setActiveIndex((prev) => {
        let next = (prev - 1 + visibleOptions.length) % visibleOptions.length;
        let guard = 0;
        while (visibleOptions[next]?.disabled && guard < visibleOptions.length) {
          next = (next - 1 + visibleOptions.length) % visibleOptions.length;
          guard++;
        }
        return next;
      });
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const target = visibleOptions[activeIndex];
      if (target && !target.disabled) {
        selectOption(target);
      }
    }
  };

  const showClear = allowClear && !disabled && value !== clearValue && Boolean(selectedOption);

  const triggerClasses =
    variant === 'sidebar'
      ? 'w-full rounded-lg bg-[#1E293B] border border-slate-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-[#273549] focus:outline-none focus:border-blue-500'
      : size === 'sm'
      ? 'w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] hover:border-[#94A3B8] focus:outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:hover:border-slate-600'
      : 'w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] hover:border-[#94A3B8] focus:outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:hover:border-slate-600';

  const menuClasses =
    variant === 'sidebar'
      ? 'bg-[#0F172A] border border-slate-700 text-slate-100 shadow-2xl'
      : 'bg-white border border-[#CBD5E1] text-[#0F172A] shadow-xl dark:bg-[#111827] dark:border-slate-700 dark:text-slate-100';

  const searchInputClasses =
    variant === 'sidebar'
      ? 'w-full rounded-md bg-[#1E293B] border border-slate-700 pl-8 pr-7 py-1.5 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500'
      : 'w-full rounded-md bg-[#F8FAFC] border border-[#E2E8F0] pl-8 pr-7 py-1.5 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#1D4ED8] dark:bg-[#0F172A] dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500';

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        onClick={handleOpenToggle}
        onKeyDown={handleTriggerKeyDown}
        className={`flex items-center justify-between gap-2 text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${triggerClasses}`}
      >
        <span
          className={`truncate flex-1 ${
            selectedOption
              ? ''
              : variant === 'sidebar'
              ? 'text-slate-400'
              : 'text-[#94A3B8] dark:text-slate-500'
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>

        <span className="flex items-center gap-1 shrink-0">
          {showClear && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear selection"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onChange(clearValue);
              }}
              className={`rounded p-0.5 transition-colors ${
                variant === 'sidebar'
                  ? 'text-slate-400 hover:text-white hover:bg-slate-700'
                  : 'text-[#94A3B8] hover:text-[#0F172A] hover:bg-[#F1F5F9] dark:hover:text-white dark:hover:bg-slate-700'
              }`}
            >
              <X className="h-3.5 w-3.5" />
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-150 ${open ? 'rotate-180' : ''} ${
              variant === 'sidebar' ? 'text-slate-400' : 'text-[#64748B] dark:text-slate-400'
            }`}
          />
        </span>
      </button>

      {mounted &&
        open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              width: coords.width,
              maxHeight: coords.maxHeight,
              zIndex: 100,
            }}
            className={`flex flex-col rounded-xl overflow-hidden ${menuClasses}`}
          >
            <div
              className={`p-2 border-b shrink-0 ${
                variant === 'sidebar' ? 'border-slate-800' : 'border-[#E2E8F0] dark:border-slate-800'
              }`}
            >
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#94A3B8]" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  autoComplete="off"
                  spellCheck={false}
                  className={searchInputClasses}
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#475569] dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div
              ref={listRef}
              id={listboxId}
              role="listbox"
              className="overflow-y-auto flex-1 py-1"
            >
              {visibleOptions.length === 0 ? (
                <div
                  className={`px-3 py-5 text-center text-xs ${
                    variant === 'sidebar' ? 'text-slate-400' : 'text-[#64748B] dark:text-slate-400'
                  }`}
                >
                  {emptyMessage}
                </div>
              ) : (
                visibleOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={`${opt.value}-${idx}`}
                      type="button"
                      role="option"
                      data-opt-index={idx}
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => {
                        if (!opt.disabled) setActiveIndex(idx);
                      }}
                      onClick={() => selectOption(opt)}
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        variant === 'sidebar'
                          ? isActive
                            ? 'bg-[#1E293B] text-white'
                            : isSelected
                            ? 'bg-blue-950/60 text-blue-200'
                            : 'text-slate-200 hover:bg-[#1E293B]'
                          : isActive
                          ? 'bg-[#EEF2F6] text-[#0F172A] dark:bg-slate-800 dark:text-white'
                          : isSelected
                          ? 'bg-blue-50/80 text-[#1D4ED8] dark:bg-blue-950/40 dark:text-blue-300'
                          : 'text-[#0F172A] hover:bg-[#F8FAFC] dark:text-slate-100 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium">{opt.label}</div>
                        {opt.sublabel && (
                          <div
                            className={`truncate text-[11px] font-mono ${
                              variant === 'sidebar'
                                ? 'text-slate-400'
                                : 'text-[#64748B] dark:text-slate-400'
                            }`}
                          >
                            {opt.sublabel}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {opt.meta && (
                          <span
                            className={`text-[11px] font-mono tabular-nums ${
                              variant === 'sidebar'
                                ? 'text-slate-300'
                                : 'text-[#475569] dark:text-slate-300'
                            }`}
                          >
                            {opt.meta}
                          </span>
                        )}
                        {isSelected && (
                          <Check
                            className={`h-3.5 w-3.5 shrink-0 ${
                              variant === 'sidebar'
                                ? 'text-blue-400'
                                : 'text-[#1D4ED8] dark:text-blue-400'
                            }`}
                          />
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {totalMatches > visibleOptions.length && (
              <div
                className={`px-3 py-1.5 text-[11px] border-t shrink-0 ${
                  variant === 'sidebar'
                    ? 'border-slate-800 bg-[#0B1120] text-slate-400'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] dark:border-slate-800 dark:bg-[#0B1120] dark:text-slate-400'
                }`}
              >
                Showing top {visibleOptions.length} of {totalMatches.toLocaleString()} matches — keep typing to narrow results
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
