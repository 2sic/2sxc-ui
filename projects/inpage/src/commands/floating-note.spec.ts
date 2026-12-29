import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { arrow, autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import type { Note } from '../toolbar/config/Note';
import { attachFloatingNote } from './floating-note';

vi.mock('@floating-ui/dom', () => ({
  arrow: vi.fn(options => ({ name: 'arrow', options })),
  autoUpdate: vi.fn((_reference, _floating, update) => {
    void update();
    return vi.fn();
  }),
  computePosition: vi.fn().mockResolvedValue({
    x: 10,
    y: 20,
    placement: 'top',
    middlewareData: { arrow: { x: 4 } },
  }),
  flip: vi.fn(() => ({ name: 'flip' })),
  offset: vi.fn(value => ({ name: 'offset', options: value })),
  shift: vi.fn(options => ({ name: 'shift', options })),
}));

describe('Floating toolbar note PoC', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
      return [this.getBoundingClientRect()] as unknown as DOMRectList;
    });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
  });

  afterEach(async () => {
    document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await vi.runAllTimersAsync();
    document.body.replaceChildren();
    await Promise.resolve();
  });

  test('shows plain text as an accessible tooltip on hover', async () => {
    const reference = document.createElement('button');
    document.body.append(reference);
    attachFloatingNote(reference, { note: 'Hello Floating UI' } as Note);

    reference.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.runAllTimersAsync();

    const floating = document.querySelector<HTMLElement>('.sxc-floating-note');
    expect(floating?.textContent).toBe('Hello Floating UI');
    expect(floating?.getAttribute('role')).toBe('tooltip');
    expect(reference.getAttribute('aria-describedby')).toBe(floating?.id);
    expect(floating?.style.left).toBe('10px');
    expect(floating?.dataset.state).toBe('open');
    expect(offset).toHaveBeenCalledWith(10);
    expect(flip).toHaveBeenCalledWith({ padding: 5 });
    expect(shift).toHaveBeenCalledWith({ padding: { top: 2, bottom: 2, left: 5, right: 5 } });
    expect(arrow).toHaveBeenCalledWith(expect.objectContaining({ padding: 3 }));
    expect(computePosition).toHaveBeenCalledWith(reference, floating, expect.objectContaining({
      placement: 'top',
      strategy: 'absolute',
    }));
  });

  test('suppresses a translated native title while preserving an accessible label', async () => {
    const reference = document.createElement('button');
    document.body.append(reference);
    attachFloatingNote(reference, { note: 'Floating note' } as Note);

    // i18n assigns the title after toolbar rendering and note initialization.
    reference.setAttribute('title', 'Translated button title');
    reference.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.runAllTimersAsync();

    expect(reference.hasAttribute('title')).toBe(false);
    expect(reference.getAttribute('aria-label')).toBe('Translated button title');
    expect(document.querySelector('.sxc-floating-note')?.textContent).toBe('Floating note');

    reference.setAttribute('title', 'Updated translated title');
    await Promise.resolve();
    expect(reference.hasAttribute('title')).toBe(false);
    expect(reference.getAttribute('aria-label')).toBe('Updated translated title');
  });

  test('keeps only one floating note when moving directly between buttons', async () => {
    const first = document.createElement('button');
    const second = document.createElement('button');
    document.body.append(first, second);
    attachFloatingNote(first, { note: 'First note' } as Note);
    attachFloatingNote(second, { note: 'Second note' } as Note);

    first.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelectorAll('.sxc-floating-note')).toHaveLength(1);

    // The first note may still be in its fade-out period when the second opens.
    first.dispatchEvent(new MouseEvent('mouseleave'));
    second.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(0);

    const notes = document.querySelectorAll('.sxc-floating-note');
    expect(notes).toHaveLength(1);
    expect(notes[0].textContent).toBe('Second note');
  });

  test('renders interactive links as DOM nodes and preserves note styling', async () => {
    const reference = document.createElement('button');
    document.body.append(reference);
    attachFloatingNote(reference, {
      note: '<strong>Help</strong>',
      asHtml: true,
      background: '#abcdef',
      links: [{ url: 'https://example.org', label: 'Read more', primary: true }],
    } as Note);

    reference.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.runAllTimersAsync();

    const floating = document.querySelector<HTMLElement>('.sxc-floating-note');
    const link = floating?.querySelector<HTMLAnchorElement>('a');
    expect(floating?.getAttribute('role')).toBe('tooltip');
    expect(floating?.querySelector('strong')?.textContent).toBe('Help');
    expect(floating?.querySelector<HTMLElement>('.sxc-floating-note__content')?.style.background).toBe('rgb(171, 205, 239)');
    expect(link?.textContent).toBe('Read more');
    expect(reference.getAttribute('aria-expanded')).toBe('true');
  });

  test('cancels a delayed note when hover ends before it opens', async () => {
    const reference = document.createElement('button');
    document.body.append(reference);
    attachFloatingNote(reference, { note: 'Delayed', delay: 100 } as Note);

    reference.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(99);
    expect(document.querySelector('.sxc-floating-note')).toBeNull();

    reference.dispatchEvent(new MouseEvent('mouseleave'));
    await vi.runAllTimersAsync();
    expect(document.querySelector('.sxc-floating-note')).toBeNull();
  });

  test('never reveals or applies a stale hover position', async () => {
    let resolveFirstPosition: (value: any) => void;
    vi.mocked(computePosition).mockImplementationOnce(() => new Promise(resolve => {
      resolveFirstPosition = resolve;
    }));
    const reference = document.createElement('button');
    document.body.append(reference);
    attachFloatingNote(reference, { note: 'Race safe' } as Note);

    reference.dispatchEvent(new MouseEvent('mouseenter'));
    const floating = document.querySelector<HTMLElement>('.sxc-floating-note');
    expect(floating?.dataset.state).toBe('closed');
    expect(floating?.style.left).toBe('');

    reference.dispatchEvent(new MouseEvent('mouseleave'));
    reference.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.runAllTimersAsync();
    expect(floating?.dataset.state).toBe('open');
    expect(floating?.style.left).toBe('10px');

    resolveFirstPosition!({
      x: 0,
      y: 0,
      placement: 'top',
      middlewareData: { arrow: { x: 0 } },
    });
    await Promise.resolve();
    expect(floating?.style.left).toBe('10px');
  });

  test('removes the note when a toolbar rerender detaches its button', async () => {
    const toolbar = document.createElement('div');
    const reference = document.createElement('button');
    toolbar.append(reference);
    document.body.append(toolbar);
    attachFloatingNote(reference, { note: 'Detached toolbar' } as Note);

    reference.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.runAllTimersAsync();
    expect(document.querySelector('.sxc-floating-note')).not.toBeNull();

    toolbar.replaceChildren(document.createElement('button'));
    await Promise.resolve();
    expect(document.querySelector('.sxc-floating-note')).toBeNull();
  });

  test('removes the note when a toolbar group keeps its button connected but hides it', async () => {
    const toolbar = document.createElement('div');
    const reference = document.createElement('button');
    toolbar.append(reference);
    document.body.append(toolbar);
    attachFloatingNote(reference, { note: 'Hidden toolbar group' } as Note);

    reference.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.runAllTimersAsync();
    expect(document.querySelector('.sxc-floating-note')).not.toBeNull();

    vi.spyOn(reference, 'getClientRects').mockReturnValue([] as unknown as DOMRectList);
    toolbar.classList.add('group-1');
    await Promise.resolve();
    expect(reference.isConnected).toBe(true);
    expect(document.querySelector('.sxc-floating-note')).toBeNull();
  });

  test('stops position updates as soon as the note starts fading out', async () => {
    const stop = vi.fn();
    vi.mocked(autoUpdate).mockImplementationOnce((_reference, _floating, update) => {
      void update();
      return stop;
    });
    const reference = document.createElement('button');
    document.body.append(reference);
    attachFloatingNote(reference, { note: 'Frozen while closing' } as Note);

    reference.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.runAllTimersAsync();
    const floating = document.querySelector<HTMLElement>('.sxc-floating-note');
    expect(floating?.style.left).toBe('10px');

    document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(stop).toHaveBeenCalledOnce();
    expect(floating?.dataset.state).toBe('closed');
    expect(floating?.style.left).toBe('10px');
  });
});
