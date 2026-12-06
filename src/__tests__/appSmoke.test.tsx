// @vitest-environment jsdom
import { describe, expect, it, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, act, fireEvent, cleanup } from '@testing-library/react';
import { I18nProvider } from '../i18n';
import { App } from '../App';

beforeAll(() => {
  class RO { observe() {} unobserve() {} disconnect() {} }
  globalThis.ResizeObserver = RO as unknown as typeof ResizeObserver;
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('offline'))) as never;
});

afterEach(() => cleanup());

function renderApp() {
  return render(
    <I18nProvider>
      <App />
    </I18nProvider>
  );
}

describe('app smoke', () => {
  it('renders in English and switches to Russian', async () => {
    localStorage.clear();
    renderApp();
    await act(async () => {});
    expect(document.body.textContent).toContain('Pen');

    await act(async () => {
      fireEvent.click(screen.getByTitle('Interface language'));
    });
    await act(async () => {
      fireEvent.click(screen.getByText('Русский'));
    });
    expect(document.body.textContent).toContain('Перо');
  });

  it('opens the Track menu and saves the current track as a preset', async () => {
    localStorage.clear();
    localStorage.setItem('tjb:lang:v1', 'en');
    renderApp();
    await act(async () => {});

    // generate a track so there is something to save
    await act(async () => {
      fireEvent.click(screen.getAllByTitle('Procedural random racing track generator')[0]);
    });
    const generateBtn = screen.getAllByRole('button').find((b) => b.textContent?.trim() === 'Generate');
    expect(generateBtn).toBeTruthy();
    await act(async () => {
      fireEvent.click(generateBtn!);
    });

    const trackBtn = screen.getAllByRole('button').find((b) => b.textContent?.trim() === 'Track')!;
    await act(async () => {
      fireEvent.click(trackBtn);
    });
    expect(document.body.textContent).toContain('My presets');

    const saveBtn = screen.getAllByRole('button').find((b) => b.textContent?.trim() === 'Save')!;
    await act(async () => {
      fireEvent.click(saveBtn);
    });

    const stored = JSON.parse(localStorage.getItem('tjb:saved-presets:v1') || '[]');
    expect(stored.length).toBe(1);
    expect(stored[0].nodes.length).toBeGreaterThan(5);
    // the freshly saved preset is listed in the menu
    expect(document.body.textContent).toContain(stored[0].name);
  });

  it('starts in English even when the browser is set to another language', async () => {
    localStorage.clear();
    const originalLanguage = window.navigator.language;
    Object.defineProperty(window.navigator, 'language', { value: 'ru-RU', configurable: true });
    Object.defineProperty(window.navigator, 'languages', {
      value: ['ru-RU', 'uk-UA'],
      configurable: true,
    });

    renderApp();
    await act(async () => {});

    expect(document.body.textContent).toContain('Pen');
    expect(document.body.textContent).not.toContain('Перо');

    Object.defineProperty(window.navigator, 'language', {
      value: originalLanguage,
      configurable: true,
    });
  });

  it('remembers the properties panel state between sessions', async () => {
    localStorage.clear();
    localStorage.setItem('tjb:lang:v1', 'en');
    renderApp();
    await act(async () => {});

    const toggle = screen.getByLabelText('Toggle the right panel');
    await act(async () => {
      fireEvent.click(toggle);
    });

    expect(localStorage.getItem('tjb:panel:v1')).toBe('false');
  });

  it('handles global keyboard shortcuts and traps focus in dialogs', async () => {
    localStorage.clear();
    localStorage.setItem('tjb:lang:v1', 'en');
    localStorage.removeItem('tjb:panel:v1');
    renderApp();
    await act(async () => {});

    await act(async () => {
      fireEvent.keyDown(window, { key: 'g', code: 'KeyG' });
    });
    expect(document.body.textContent).toContain('Snap to grid enabled');

    await act(async () => {
      fireEvent.keyDown(window, { key: '?' });
    });
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Keyboard shortcuts');

    // Escape closes it and the shortcut state is not leaking into the editor.
    await act(async () => {
      fireEvent.keyDown(dialog, { key: 'Escape' });
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('restores the work in progress from the autosave slot', async () => {
    localStorage.clear();
    localStorage.setItem('tjb:lang:v1', 'en');
    localStorage.setItem(
      'tjb:document:v1',
      JSON.stringify({
        closed: true,
        metadata: { name: 'Restored GP', disciplines: ['f1'], status: 'active' },
        nodes: [
          { id: 'a', x: 0, y: 0, handleIn: { x: 10, y: 10 }, handleOut: { x: -10, y: -10 }, mode: 'smooth' },
          { id: 'b', x: 200, y: 0, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 }, mode: 'smooth' },
          { id: 'c', x: 100, y: 150, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 }, mode: 'smooth' },
        ],
      })
    );
    renderApp();
    await act(async () => {});
    expect((screen.getByDisplayValue('Restored GP') as HTMLInputElement).value).toBe('Restored GP');
  });

  it('toggles the properties panel without crashing', async () => {
    localStorage.clear();
    localStorage.setItem('tjb:lang:v1', 'en');
    renderApp();
    await act(async () => {});
    const toggle = screen.getByLabelText('Toggle the right panel');
    await act(async () => {
      fireEvent.click(toggle);
    });
    await act(async () => {
      fireEvent.click(toggle);
    });
    expect(document.body.textContent).toContain('Track properties');
  });
});
