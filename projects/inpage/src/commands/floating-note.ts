import {
  arrow,
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
  type Placement,
} from '@floating-ui/dom';
import type { Note } from '../toolbar/config/Note';

const hideDuration = 250;

let noteId = 0;
let activeNote: { owner: symbol; closeImmediately: () => void } | undefined;

/**
 * Floating UI proof of concept for toolbar notes.
 * Keeps the existing Note API while providing tooltip behavior and positioning.
 * @internal
 */
export function attachFloatingNote(reference: HTMLElement, note: Note): void {
  const interactive = !!note.interactive || !!note.links?.length;
  const id = `sxc-floating-note-${++noteId}`;
  const owner = Symbol(id);
  const hasExplicitAriaLabel = reference.hasAttribute('aria-label');
  let floating: HTMLElement | undefined;
  let arrowElement: HTMLElement | undefined;
  let stopAutoUpdate: (() => void) | undefined;
  let showTimer: ReturnType<typeof setTimeout> | undefined;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  let removeTimer: ReturnType<typeof setTimeout> | undefined;
  let hideAnimationFrame: number | undefined;
  let removeDocumentPress: (() => void) | undefined;
  let removeInteractiveMouseMove: (() => void) | undefined;
  let stopReferenceObserver: (() => void) | undefined;
  let didHideDueToDocumentPress = false;
  let positionRequest = 0;

  const clearTimer = (timer: ReturnType<typeof setTimeout> | undefined) => {
    if (timer != null) clearTimeout(timer);
  };

  // A translated title may be added after the button and note are initialized.
  // Move it to the accessible label before opening so the browser cannot display
  // its native tooltip alongside the Floating UI note.
  const suppressNativeTitle = () => {
    const title = reference.getAttribute('title');
    if (!title) return;
    if (!hasExplicitAriaLabel) reference.setAttribute('aria-label', title);
    reference.removeAttribute('title');
  };

  // Toolbar group changes hide their old buttons with display:none. Such a button is
  // still connected, but no longer provides a usable anchor box to Floating UI.
  const referenceHasLayout = () =>
    reference.isConnected && reference.getClientRects().length > 0;

  const updatePosition = async (expectedRequest?: number): Promise<boolean> => {
    if (!floating || !arrowElement) return false;
    if (!referenceHasLayout()) {
      close(true);
      return false;
    }

    const result = await computePosition(reference, floating, {
      strategy: 'absolute',
      placement: 'top' satisfies Placement,
      middleware: [
        offset(10),
        flip({ padding: 5 }),
        shift({ padding: { top: 2, bottom: 2, left: 5, right: 5 } }),
        arrow({ element: arrowElement, padding: 3 }),
      ],
    });

    // A slower, older hover calculation must never overwrite a newer one.
    if (expectedRequest != null && expectedRequest !== positionRequest) return false;
    if (!referenceHasLayout()) {
      close(true);
      return false;
    }

    Object.assign(floating.style, {
      left: `${result.x}px`,
      top: `${result.y}px`,
    });
    floating.dataset.placement = result.placement;

    const arrowData = result.middlewareData.arrow;
    const side = result.placement.split('-')[0] as 'top' | 'right' | 'bottom' | 'left';
    const staticSide = {
      top: 'bottom',
      right: 'left',
      bottom: 'top',
      left: 'right',
    }[side];

    Object.assign(arrowElement.style, {
      left: arrowData?.x == null ? '' : `${arrowData.x}px`,
      top: arrowData?.y == null ? '' : `${arrowData.y}px`,
      right: '',
      bottom: '',
      [staticSide]: '0px',
    });
    return true;
  };

  const removeFloating = () => {
    stopAutoUpdate?.();
    stopAutoUpdate = undefined;
    removeDocumentPress?.();
    removeDocumentPress = undefined;
    removeInteractiveMouseMove?.();
    removeInteractiveMouseMove = undefined;
    stopReferenceObserver?.();
    stopReferenceObserver = undefined;
    floating?.remove();
    floating = undefined;
    arrowElement = undefined;
    if (activeNote?.owner === owner) activeNote = undefined;
  };

  const close = (immediate = false) => {
    clearTimer(showTimer);
    clearTimer(hideTimer);
    clearTimer(removeTimer);
    if (hideAnimationFrame != null) cancelAnimationFrame(hideAnimationFrame);
    showTimer = undefined;
    hideTimer = undefined;
    removeTimer = undefined;
    hideAnimationFrame = undefined;
    positionRequest++;

    // Freeze the last valid position during the fade-out. In particular, clicking
    // "more" hides the current group immediately; continuing autoUpdate would then
    // reposition the fading note from the hidden button's zero-sized anchor.
    stopAutoUpdate?.();
    stopAutoUpdate = undefined;

    if (!floating) return;
    floating.dataset.state = 'closed';
    if (interactive) reference.setAttribute('aria-expanded', 'false');
    else reference.removeAttribute('aria-describedby');

    if (immediate) removeFloating();
    else removeTimer = setTimeout(removeFloating, hideDuration);

  };

  function cancelHide() {
    clearTimer(hideTimer);
    hideTimer = undefined;
    if (hideAnimationFrame != null) cancelAnimationFrame(hideAnimationFrame);
    hideAnimationFrame = undefined;
    removeInteractiveMouseMove?.();
    removeInteractiveMouseMove = undefined;
  }

  function scheduleHide() {
    clearTimer(showTimer);
    clearTimer(hideTimer);
    showTimer = undefined;
    const delay = note.linger ?? 0;
    if (delay) hideTimer = setTimeout(() => close(), delay);
    else hideAnimationFrame = requestAnimationFrame(() => close());
  }

  function trackInteractiveMouse() {
    if (!interactive || !floating || removeInteractiveMouseMove) {
      if (!interactive) scheduleHide();
      return;
    }

    const onMouseMove = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (reference.contains(target) || floating?.contains(target)) return;

      const rect = floating?.getBoundingClientRect();
      if (!rect) return scheduleHide();
      const placement = floating.dataset.placement?.split('-')[0];
      const border = 2;
      const gap = 10;
      const topGap = placement === 'bottom' ? gap : 0;
      const bottomGap = placement === 'top' ? gap : 0;
      const leftGap = placement === 'right' ? gap : 0;
      const rightGap = placement === 'left' ? gap : 0;
      const outside =
        event.clientY < rect.top - topGap - border ||
        event.clientY > rect.bottom + bottomGap + border ||
        event.clientX < rect.left - leftGap - border ||
        event.clientX > rect.right + rightGap + border;

      if (outside) {
        removeInteractiveMouseMove?.();
        removeInteractiveMouseMove = undefined;
        scheduleHide();
      }
    };

    document.addEventListener('mousemove', onMouseMove);
    removeInteractiveMouseMove = () => document.removeEventListener('mousemove', onMouseMove);
  }

  const createFloating = () => {
    const element = document.createElement('div');
    element.id = id;
    element.className = 'sxc-floating-note';
    element.dataset.state = 'closed';
    element.dataset.interactive = interactive.toString();
    element.setAttribute('role', 'tooltip');

    const content = document.createElement('div');
    content.className = 'sxc-floating-note__content';
    const text = document.createElement('div');
    text.className = 'sxc-floating-note__text';
    if (note.asHtml || note.links?.length) text.innerHTML = note.note;
    else text.textContent = note.note;
    content.append(text);

    if (note.links?.length) {
      content.append(document.createElement('br'));
      const links = document.createElement('div');
      links.className = 'sxc-floating-note__buttons';
      note.links.forEach((link, index) => {
        // The previous template interpolated an array, which inserted commas between links.
        if (index) links.append(document.createTextNode(','));
        const anchor = document.createElement('a');
        anchor.className = `sxc-floating-note__button${link.primary ? ' sxc-floating-note__button--primary' : ''}`;
        anchor.href = link.url;
        anchor.target = '_blank';
        anchor.innerHTML = link.label ?? '🔗 more';
        links.append(anchor);
      });
      content.append(links);
    }

    const background = note.background ?? (note.isSystem ? '#DFC2F2' : undefined);
    if (background) content.style.background = background;

    const arrowTag = document.createElement('div');
    arrowTag.className = 'sxc-floating-note__arrow';
    element.append(content, arrowTag);

    if (interactive) {
      element.addEventListener('mouseenter', cancelHide);
      element.addEventListener('mouseleave', trackInteractiveMouse);
      element.addEventListener('focusin', cancelHide);
      element.addEventListener('focusout', event => {
        if (!element.contains(event.relatedTarget as Node | null)) scheduleHide();
      });
    }
    element.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        close();
        reference.focus();
      }
    });

    floating = element;
    arrowElement = arrowTag;
    return element;
  };

  const open = () => {
    suppressNativeTitle();
    if (activeNote?.owner !== owner) activeNote?.closeImmediately();
    activeNote = { owner, closeImmediately: () => close(true) };

    clearTimer(hideTimer);
    clearTimer(removeTimer);
    hideTimer = undefined;
    removeTimer = undefined;

    const element = floating ?? createFloating();
    if (!element.isConnected) document.body.append(element);
    if (!stopReferenceObserver) {
      const observer = new MutationObserver(() => {
        suppressNativeTitle();
        if (!referenceHasLayout()) close(true);
      });
      observer.observe(reference.ownerDocument.documentElement, {
        attributes: true,
        childList: true,
        subtree: true,
        attributeFilter: ['class', 'hidden', 'style', 'title'],
      });
      stopReferenceObserver = () => observer.disconnect();
    }
    const request = ++positionRequest;
    void updatePosition(request).then(positioned => requestAnimationFrame(() => {
      if (!positioned || request !== positionRequest || !floating?.isConnected) return;
      stopAutoUpdate ??= autoUpdate(reference, element, () =>
        void updatePosition(++positionRequest)
      );
      floating.dataset.state = 'open';
    }));

    const onDocumentPress = (event: MouseEvent | TouchEvent) => {
      const target = event.composedPath?.()[0] ?? event.target;
      if (interactive && target instanceof Node && element.contains(target)) return;
      if (event.type.startsWith('touch') && target instanceof Node && reference.contains(target)) return;
      close();
      didHideDueToDocumentPress = true;
      setTimeout(() => didHideDueToDocumentPress = false);
    };
    if (!removeDocumentPress) {
      document.addEventListener('mousedown', onDocumentPress, true);
      document.addEventListener('touchend', onDocumentPress, true);
      removeDocumentPress = () => {
        document.removeEventListener('mousedown', onDocumentPress, true);
        document.removeEventListener('touchend', onDocumentPress, true);
      };
    }
    if (interactive) reference.setAttribute('aria-expanded', 'true');
    else reference.setAttribute('aria-describedby', id);
  };

  const scheduleShow = () => {
    suppressNativeTitle();
    clearTimer(showTimer);
    clearTimer(hideTimer);
    const delay = note.delay ?? 0;
    if (delay) showTimer = setTimeout(open, delay);
    else open();
  };

  if (interactive) {
    reference.setAttribute('aria-expanded', 'false');
  }

  reference.addEventListener('mouseenter', scheduleShow);
  reference.addEventListener('mouseleave', interactive ? trackInteractiveMouse : scheduleHide);
  reference.addEventListener('focus', () => {
    if (!didHideDueToDocumentPress) scheduleShow();
  });
  reference.addEventListener('blur', event => {
    if (!floating?.contains(event.relatedTarget as Node | null)) scheduleHide();
  });
  reference.addEventListener('keydown', event => {
    if (event.key === 'Escape') close();
  });
}
