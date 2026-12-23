import { useCallback, useEffect, useMemo, useRef, useState, type AnimationEvent } from "react";
import { createPortal } from "react-dom";
import { Check, LoaderCircle, WandSparkles, X } from "lucide-react";
import { Badge } from "../../components/ui/badge";
import { useMobileDrawerBodyLock, useMobileDrawerGesture } from "../../components/ui/mobile-drawer";
import { apiRequest, ApiError } from "../../lib/api";
import { INTEGRATIONS_CATEGORY_ID, type CategorySuggestion, type CategorySummary, type CloudyItem } from "../../types/api";
import { CATEGORY_COLOR_OPTIONS, DEFAULT_CATEGORY_COLOR, getCategoryColorStyle } from "./category-colors";

interface CategorizeDialogProps {
  open: boolean;
  items: CloudyItem[];
  categories: CategorySummary[];
  onClose: () => void;
  onMoved: (count: number) => void;
  onClosingChange?: (closing: boolean) => void;
}

interface Group {
  key: string;
  name: string;
  categoryId: string | null;
  color: string;
  items: CloudyItem[];
}

const EXIT_DURATION = 220;
const DONE_PAUSE = 700;

export function CategorizeDialog({ open, items, categories, onClose, onMoved, onClosingChange }: CategorizeDialogProps) {
  const [shouldRender, setShouldRender] = useState(open);
  const [isClosing, setIsClosing] = useState(false);
  const [suggestions, setSuggestions] = useState<CategorySuggestion[] | null>(null);
  const [unchecked, setUnchecked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [movedIds, setMovedIds] = useState<string[]>([]);
  const [movingKey, setMovingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const exitTimerRef = useRef<number | undefined>(undefined);
  const closingRef = useRef(false);
  const busyRef = useRef(false);
  const requestRef = useRef(0);
  const createdRef = useRef(new Map<string, string>());
  const movingRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  const finishExit = useCallback(() => {
    if (exitTimerRef.current !== undefined) window.clearTimeout(exitTimerRef.current);
    exitTimerRef.current = undefined;
    closingRef.current = false;
    setShouldRender(false);
    setIsClosing(false);
    onClosingChange?.(false);
  }, [onClosingChange]);

  const startExit = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    requestRef.current += 1;
    setIsClosing(true);
    onClosingChange?.(true);
    exitTimerRef.current = window.setTimeout(finishExit, EXIT_DURATION);
  }, [finishExit, onClosingChange]);

  const requestClose = useCallback(() => {
    if (closingRef.current || busyRef.current) return;
    startExit();
    onClose();
  }, [onClose, startExit]);

  const drawerGesture = useMobileDrawerGesture(requestClose);
  useMobileDrawerBodyLock(shouldRender);

  const analyze = useCallback(async () => {
    const requestId = ++requestRef.current;
    setSuggestions(null);
    setError(null);
    setMovedIds([]);
    createdRef.current.clear();
    try {
      const response = await apiRequest<{ suggestions: CategorySuggestion[] }>("/items/categorize", { method: "POST" });
      if (requestId === requestRef.current) setSuggestions(response.suggestions);
    } catch {
      if (requestId === requestRef.current) setError("Não conseguimos analisar seus itens agora. Tente novamente.");
    }
  }, []);

  useEffect(() => {
    if (open) {
      if (exitTimerRef.current !== undefined) window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = undefined;
      closingRef.current = false;
      busyRef.current = false;
      setShouldRender(true);
      setIsClosing(false);
      setBusy(false);
      setMovingKey(null);
      setUnchecked([]);
      onClosingChange?.(false);
      void analyze();
    } else if (shouldRender) {
      startExit();
    }
    // Só reage à abertura e ao fechamento: analisar de novo a cada render gastaria a cota.
  }, [open]);

  useEffect(() => () => {
    if (exitTimerRef.current !== undefined) window.clearTimeout(exitTimerRef.current);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previousActiveElement = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => cancelButtonRef.current?.focus(), 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        requestClose();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>("button, input")].filter((element) => !element.hasAttribute("disabled"));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      previousActiveElement?.focus?.();
    };
  }, [open, requestClose]);

  const handleExitAnimationEnd = (event: AnimationEvent<HTMLElement>) => {
    if (!isClosing || event.target !== event.currentTarget) return;
    if (event.animationName === "item-dialog-departure" || event.animationName === "item-drawer-departure") finishExit();
  };

  // Retrato tirado quando as sugestões chegam: a lista não encolhe nem se reordena enquanto os itens são movidos.
  const snapshot = useMemo(() => ({ items, categories }), [suggestions]);
  const groups = groupSuggestions(suggestions ?? [], snapshot.items, snapshot.categories);
  const pending = (group: Group) => group.items.filter((item) => !unchecked.includes(item.id) && !movedIds.includes(item.id)).map((item) => item.id);
  const count = groups.reduce((total, group) => total + pending(group).length, 0);
  const selected = count + movedIds.length;
  const isDone = busy && count === 0;

  useEffect(() => {
    movingRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [movingKey]);

  const toggle = (id: string) => setUnchecked((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);

  const confirm = async () => {
    if (busyRef.current || count === 0) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    let moved = 0;
    try {
      for (const group of groups) {
        const itemIds = pending(group);
        if (itemIds.length === 0) continue;
        setMovingKey(group.key);
        // Guarda o id para uma nova tentativa não criar a categoria de novo.
        let categoryId = group.categoryId ?? createdRef.current.get(group.name);
        if (!categoryId) {
          const created = await apiRequest<CategorySummary>("/categories", { method: "POST", body: JSON.stringify({ name: group.name, color: group.color }) });
          categoryId = created.id;
          createdRef.current.set(group.name, created.id);
        }
        await apiRequest("/items/bulk-actions", { method: "POST", body: JSON.stringify({ action: "move", itemIds, sourceCategoryId: INTEGRATIONS_CATEGORY_ID, categoryId }) });
        moved += itemIds.length;
        setMovedIds((current) => [...current, ...itemIds]);
      }
      setMovingKey(null);
      if (moved) onMoved(moved);
      // Um instante com tudo marcado antes de fechar.
      await new Promise((resolve) => window.setTimeout(resolve, DONE_PAUSE));
      busyRef.current = false;
      requestClose();
    } catch (reason) {
      setMovingKey(null);
      if (moved) onMoved(moved);
      setError(reason instanceof ApiError && reason.code === "category_item_limit_reached" ? "Uma das categorias não tem espaço para todos os itens." : "Não conseguimos mover todos os itens. Tente novamente.");
      busyRef.current = false;
      setBusy(false);
    }
  };

  if (!shouldRender) return null;

  return createPortal(
    <div className="item-dialog-backdrop" data-closing={isClosing || undefined} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
      <section
        ref={dialogRef}
        className="item-delete-dialog bulk-action-dialog categorize-dialog"
        data-closing={isClosing || undefined}
        data-dragging={drawerGesture.isDragging || undefined}
        style={drawerGesture.panelStyle}
        onAnimationEnd={handleExitAnimationEnd}
        role="dialog"
        aria-modal="true"
        aria-labelledby="categorize-title"
        aria-describedby="categorize-description"
        {...drawerGesture.panelProps}
      >
        <div className="mobile-drawer-handle" aria-hidden="true" {...drawerGesture.handleProps} />
        <button className="modal-close item-delete-close" type="button" aria-label="Fechar" disabled={busy} onClick={requestClose}><X aria-hidden="true" /></button>
        <div className="modal-heading item-delete-heading">
          <div className="modal-heading-icon item-delete-heading-icon" aria-hidden="true"><WandSparkles /></div>
          <div className="modal-heading-copy">
            <h2 id="categorize-title">Categorizar itens</h2>
            <p id="categorize-description">Revise as sugestões. Nada muda até você confirmar.</p>
          </div>
        </div>
        {!suggestions && !error && <p className="share-empty" role="status"><LoaderCircle className="button-loading-spinner" aria-hidden="true" /> Analisando seus itens…</p>}
        {suggestions && groups.length === 0 && <p className="share-empty">Não encontramos sugestões para estes itens.</p>}
        {groups.length > 0 && <div className="share-list">
          {groups.map((group) => {
            const moving = movingKey === group.key;
            const moved = group.items.some((item) => movedIds.includes(item.id));
            return <div ref={moving ? movingRef : undefined} className={`categorize-group${moving ? " categorize-group--moving" : ""}`} style={getCategoryColorStyle(group.color)} key={group.key} role="group" aria-label={group.name}>
              <p className="categorize-group-heading">
                <span className="share-category-mark" aria-hidden="true"><span /></span>{group.name}{!group.categoryId && <Badge tone="red">Nova</Badge>}
                {(moving || moved) && <span className="categorize-group-status" role="status">
                  {moving ? <LoaderCircle className="button-loading-spinner" aria-hidden="true" /> : <Check aria-hidden="true" />}{moving ? "Movendo" : "Movido"}
                </span>}
              </p>
              {group.items.map((item) => <label className={`share-category-option${movedIds.includes(item.id) || (busy && unchecked.includes(item.id)) ? " share-category-option--disabled" : ""}`} key={item.id}>
                <input type="checkbox" checked={!unchecked.includes(item.id)} disabled={busy || movedIds.includes(item.id)} onChange={() => toggle(item.id)} />
                <span className="share-category-copy"><strong>{item.name}</strong>{item.observation && <small>{item.observation}</small>}</span>
              </label>)}
            </div>;
          })}
        </div>}
        {error && <p className="item-dialog-error" role="alert">{error}</p>}
        <div className="item-delete-actions bulk-action-actions">
          <button ref={cancelButtonRef} className="button-action item-delete-cancel" type="button" disabled={busy} onClick={requestClose}>Cancelar</button>
          {error && !suggestions
            ? <button className="button-action item-dialog-submit" type="button" onClick={() => void analyze()}>Tentar novamente</button>
            : <button className="button-action item-dialog-submit" type="button" disabled={count === 0 || busy} aria-busy={busy && !isDone} onClick={() => void confirm()}>
              {busy && (isDone ? <Check aria-hidden="true" width={16} height={16} /> : <LoaderCircle className="button-loading-spinner" aria-hidden="true" />)}
              <span>{isDone ? "Tudo movido" : busy ? `Movendo ${movedIds.length} de ${selected}…` : `Mover ${count} ${count === 1 ? "item" : "itens"}`}</span>
            </button>}
        </div>
      </section>
    </div>,
    document.body
  );
}

function groupSuggestions(suggestions: CategorySuggestion[], items: CloudyItem[], categories: CategorySummary[]): Group[] {
  const itemsById = new Map(items.map((item) => [item.id, item]));
  const used = new Set(categories.map((category) => category.color));
  const freeColors: string[] = CATEGORY_COLOR_OPTIONS.map((option) => option.value).filter((color) => !used.has(color));
  const groups = new Map<string, Group>();
  let newCount = 0;
  for (const suggestion of suggestions) {
    const item = itemsById.get(suggestion.itemId);
    if (!item) continue;
    // O nome identifica o grupo, inclusive depois que a categoria nova ganha um id.
    const key = suggestion.categoryName;
    let group = groups.get(key);
    if (!group) {
      const existing = categories.find((category) => category.id === suggestion.categoryId);
      const color = existing?.color ?? freeColors[newCount % freeColors.length] ?? DEFAULT_CATEGORY_COLOR;
      if (!existing) newCount += 1;
      group = { key, name: suggestion.categoryName, categoryId: suggestion.categoryId, color, items: [] };
      groups.set(key, group);
    }
    group.items.push(item);
  }
  // Categorias novas sempre por último.
  return [...groups.values()].sort((left, right) => Number(!left.categoryId) - Number(!right.categoryId));
}
