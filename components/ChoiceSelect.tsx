"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";

export type ChoiceOption = {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
};

type BaseProps = {
  label: string;
  options: ChoiceOption[];
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  className?: string;
};

export default function ChoiceSelect({
  label,
  value,
  options,
  onChange,
  placeholder = "请选择",
  disabled = false,
  searchable,
  loading = false,
  error = "",
  onRetry,
  emptyText = "暂无可选项目",
  className = "",
}: BaseProps & {
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const closeTimer = useRef<number | null>(null);

  const showSearch = searchable ?? options.length > 8;
  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q)),
    );
  }, [options, query]);

  const closeMenu = useCallback((restoreFocus = false) => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
      setQuery("");
      setActiveIndex(-1);
      closeTimer.current = null;
      if (restoreFocus) triggerRef.current?.focus();
    }, 160);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((prev) => {
          for (let i = prev + 1; i < filteredOptions.length; i += 1) {
            if (!filteredOptions[i]?.disabled) return i;
          }
          return prev;
        });
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((prev) => {
          const start = prev <= 0 ? filteredOptions.length : prev;
          for (let i = start - 1; i >= 0; i -= 1) {
            if (!filteredOptions[i]?.disabled) return i;
          }
          return prev;
        });
      } else if (event.key === "Enter" && activeIndex >= 0 && filteredOptions[activeIndex] && !filteredOptions[activeIndex].disabled) {
        event.preventDefault();
        onChange(filteredOptions[activeIndex].value);
        closeMenu(true);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    };
  }, [open, closeMenu, filteredOptions, activeIndex, onChange]);

  const selected = options.find((option) => option.value === value);

  const panel = open && typeof document !== "undefined"
    ? createPortal(
        <div
          className={`choice-select-backdrop is-portal${closing ? " is-closing" : ""}`}
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) closeMenu(true);
          }}
        >
          <section
            ref={panelRef}
            className="choice-select-panel is-portal"
            role="dialog"
            aria-modal="true"
            aria-label={`选择${label}`}
          >
            <header className="choice-select-heading">
              <strong>选择{label}</strong>
              <button type="button" aria-label="关闭" onClick={() => closeMenu(true)}>
                <X size={18} />
              </button>
            </header>
            {showSearch && (
              <div className="choice-select-search">
                <Search size={15} aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setActiveIndex(0); }}
                  placeholder={`搜索${label}`}
                  aria-label={`搜索${label}`}
                  autoFocus
                />
              </div>
            )}
            <div
              className="choice-select-menu"
              id={id}
              role="listbox"
              aria-label={label}
              aria-hidden={closing || undefined}
            >
              {loading ? (
                <p className="choice-select-state">正在加载选项…</p>
              ) : error ? (
                <div className="choice-select-state is-error">
                  <span>{error}</span>
                  {onRetry && (
                    <button type="button" className="soft-button" onClick={onRetry}>
                      重试
                    </button>
                  )}
                </div>
              ) : !filteredOptions.length ? (
                <p className="choice-select-state">{emptyText}</p>
              ) : (
                filteredOptions.map((option, idx) => {
                  const isSelected = value === option.value;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={option.disabled || undefined}
                      disabled={option.disabled}
                      className={`choice-select-option${isSelected ? " selected" : ""}${isActive ? " is-focused" : ""}${option.disabled ? " is-disabled" : ""}`}
                      key={option.value || `empty-${idx}`}
                      onClick={() => {
                        if (option.disabled) return;
                        onChange(option.value);
                        closeMenu(true);
                      }}
                    >
                      <span>
                        <strong>{option.label}</strong>
                        {option.description && <small>{option.description}</small>}
                      </span>
                      {isSelected && <Check size={17} aria-hidden="true" />}
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </div>,
        document.body,
      )
    : null;

  return (
    <div className={`choice-select${open ? " is-open" : ""}${className ? ` ${className}` : ""}`} ref={root}>
      <button
        ref={triggerRef}
        type="button"
        className="choice-select-trigger"
        role="combobox"
        aria-label={label}
        aria-expanded={open && !closing}
        aria-controls={id}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => {
          if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
          if (open && !closing) closeMenu(false);
          else {
            setClosing(false);
            setOpen(true);
          }
        }}
      >
        <span>{selected?.label || placeholder}</span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      {panel}
    </div>
  );
}

export function ChoiceMultiSelect({
  label,
  values,
  options,
  onChange,
  placeholder = "请选择",
  disabled = false,
  searchable,
  loading = false,
  error = "",
  onRetry,
  emptyText = "暂无可选项目",
  selectAllScopeLabel = "全选当前项",
  className = "",
}: BaseProps & {
  values: string[];
  onChange: (nextValues: string[]) => void;
  selectAllScopeLabel?: string;
}) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [query, setQuery] = useState("");
  const [draftSet, setDraftSet] = useState<Set<string>>(() => new Set(values));
  const closeTimer = useRef<number | null>(null);

  const showSearch = searchable ?? options.length > 6;
  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q)),
    );
  }, [options, query]);

  const closeMenu = useCallback((restoreFocus = false) => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
      setQuery("");
      closeTimer.current = null;
      if (restoreFocus) triggerRef.current?.focus();
    }, 160);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    };
  }, [open, closeMenu]);

  const validOptionMap = useMemo(() => new Map(options.map((o) => [o.value, o])), [options]);
  const selectableFiltered = useMemo(() => filteredOptions.filter((o) => !o.disabled), [filteredOptions]);
  const allFilteredSelected =
    selectableFiltered.length > 0 && selectableFiltered.every((o) => draftSet.has(o.value));

  const toggleValue = (val: string) => {
    setDraftSet((prev) => {
      const next = new Set(prev);
      if (next.has(val)) next.delete(val);
      else next.add(val);
      return next;
    });
  };

  const toggleAllFiltered = () => {
    setDraftSet((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const o of selectableFiltered) next.delete(o.value);
      } else {
        for (const o of selectableFiltered) next.add(o.value);
      }
      return next;
    });
  };

  const confirm = () => {
    const legal = [...draftSet].filter((v) => {
      const opt = validOptionMap.get(v);
      return opt && !opt.disabled;
    });
    onChange(legal);
    closeMenu(true);
  };

  const summaryLabel = useMemo(() => {
    if (!values.length) return placeholder;
    if (values.length === 1) return validOptionMap.get(values[0])?.label || values[0];
    return `已选 ${values.length} 项`;
  }, [values, placeholder, validOptionMap]);

  const panel = open && typeof document !== "undefined"
    ? createPortal(
        <div
          className={`choice-select-backdrop is-portal${closing ? " is-closing" : ""}`}
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) closeMenu(true);
          }}
        >
          <section
            className="choice-select-panel is-portal is-multi"
            role="dialog"
            aria-modal="true"
            aria-label={`选择${label}`}
          >
            <header className="choice-select-heading">
              <strong>选择{label}</strong>
              <button type="button" aria-label="关闭" onClick={() => closeMenu(true)}>
                <X size={18} />
              </button>
            </header>
            {showSearch && (
              <div className="choice-select-search">
                <Search size={15} aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`搜索${label}`}
                  aria-label={`搜索${label}`}
                />
              </div>
            )}
            <div className="choice-select-toolbar">
              <span>已选 {draftSet.size} 项</span>
              <div>
                {selectableFiltered.length > 0 && (
                  <button type="button" className="choice-select-link" onClick={toggleAllFiltered}>
                    {allFilteredSelected ? "取消全选" : selectAllScopeLabel}
                  </button>
                )}
                {draftSet.size > 0 && (
                  <button type="button" className="choice-select-link" onClick={() => setDraftSet(new Set())}>
                    清空
                  </button>
                )}
              </div>
            </div>
            <div className="choice-select-menu" id={id} role="listbox" aria-multiselectable="true" aria-label={label}>
              {loading ? (
                <p className="choice-select-state">正在加载选项…</p>
              ) : error ? (
                <div className="choice-select-state is-error">
                  <span>{error}</span>
                  {onRetry && (
                    <button type="button" className="soft-button" onClick={onRetry}>
                      重试
                    </button>
                  )}
                </div>
              ) : !filteredOptions.length ? (
                <p className="choice-select-state">{emptyText}</p>
              ) : (
                filteredOptions.map((option, idx) => {
                  const checked = draftSet.has(option.value);
                  return (
                    <button
                      type="button"
                      role="option"
                      aria-selected={checked}
                      aria-disabled={option.disabled || undefined}
                      disabled={option.disabled}
                      className={`choice-select-option is-multi${checked ? " selected" : ""}${option.disabled ? " is-disabled" : ""}`}
                      key={option.value || `m-${idx}`}
                      onClick={() => !option.disabled && toggleValue(option.value)}
                    >
                      <span className={`choice-select-circle${checked ? " is-checked" : ""}`} aria-hidden="true">
                        {checked && <Check size={13} />}
                      </span>
                      <span>
                        <strong>{option.label}</strong>
                        {option.description && <small>{option.description}</small>}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            <footer className="choice-select-footer">
              <button type="button" className="soft-button" onClick={() => closeMenu(true)}>
                取消
              </button>
              <button type="button" className="primary-button" onClick={confirm}>
                确认（{draftSet.size}）
              </button>
            </footer>
          </section>
        </div>,
        document.body,
      )
    : null;

  return (
    <div className={`choice-select${open ? " is-open" : ""}${className ? ` ${className}` : ""}`}>
      <button
        ref={triggerRef}
        type="button"
        className="choice-select-trigger"
        role="combobox"
        aria-label={label}
        aria-expanded={open && !closing}
        aria-controls={id}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => {
          if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
          if (open && !closing) closeMenu(false);
          else {
            setDraftSet(new Set(values));
            setClosing(false);
            setOpen(true);
          }
        }}
      >
        <span>{summaryLabel}</span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      {panel}
    </div>
  );
}
