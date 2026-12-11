interface ModalEntry {
  id: string;
  onClose: () => void;
  priority: number;
  canCloseOnEscape: boolean;
}

const activeModals: ModalEntry[] = [];
let originalOverflow: string | null = null;
let listenerAttached = false;
let scrollLockTimeout: ReturnType<typeof setTimeout> | null = null;

function handleKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return;
  if (activeModals.length === 0) return;

  // The modal with highest priority (or last registered if same priority) is the top modal
  const topModal = activeModals[activeModals.length - 1];
  if (!topModal) return;

  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();

  if (topModal.canCloseOnEscape) {
    topModal.onClose();
  }
}

function scheduleScrollLockUpdate() {
  if (typeof document === 'undefined') return;
  if (scrollLockTimeout) {
    clearTimeout(scrollLockTimeout);
    scrollLockTimeout = null;
  }

  if (activeModals.length > 0) {
    if (originalOverflow === null) {
      originalOverflow = document.body.style.overflow || '';
      document.body.style.overflow = 'hidden';
    }
  } else {
    // Release scroll lock after a tick to prevent flicker during fast unmount/mount cycles
    scrollLockTimeout = setTimeout(() => {
      if (activeModals.length === 0 && originalOverflow !== null) {
        document.body.style.overflow = originalOverflow;
        originalOverflow = null;
      }
      scrollLockTimeout = null;
    }, 0);
  }
}

/**
 * Registers an active modal in the global stack.
 * Ensures:
 * 1. Background scroll remains locked as long as ANY modal is open.
 * 2. Escape key only closes the topmost modal (highest priority).
 * 
 * @param id Unique ID for the modal
 * @param onClose Callback to close the modal when Escape is pressed
 * @param priority Number indicating stacking priority (higher = on top, e.g. 50 parent, 60 child)
 * @param canCloseOnEscape Whether Escape can trigger onClose
 * @returns Cleanup function to unregister modal
 */
export function registerActiveModal(
  id: string,
  onClose: () => void,
  priority = 50,
  canCloseOnEscape = true
): () => void {
  if (typeof window === 'undefined') return () => {};

  if (!listenerAttached) {
    window.addEventListener('keydown', handleKeyDown, true);
    listenerAttached = true;
  }

  // Remove existing modal with this id
  const existingIdx = activeModals.findIndex((m) => m.id === id);
  if (existingIdx !== -1) {
    activeModals.splice(existingIdx, 1);
  }

  // Insert maintaining ascending order by priority (lowest first, highest last)
  const newEntry: ModalEntry = { id, onClose, priority, canCloseOnEscape };
  let insertIdx = activeModals.length;
  for (let i = 0; i < activeModals.length; i++) {
    if (activeModals[i].priority > priority) {
      insertIdx = i;
      break;
    }
  }
  activeModals.splice(insertIdx, 0, newEntry);
  scheduleScrollLockUpdate();

  let unmounted = false;
  return () => {
    if (unmounted) return;
    unmounted = true;

    const idx = activeModals.findIndex((m) => m.id === id);
    if (idx !== -1) {
      activeModals.splice(idx, 1);
    }
    scheduleScrollLockUpdate();

    if (activeModals.length === 0 && listenerAttached) {
      window.removeEventListener('keydown', handleKeyDown, true);
      listenerAttached = false;
    }
  };
}
