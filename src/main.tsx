import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Defer ResizeObserver callbacks to the next animation frame so React Flow node/viewport
// measurements never trigger Chromium's synchronous "ResizeObserver loop" error.
if (typeof window !== 'undefined' && typeof window.ResizeObserver === 'function') {
  const NativeResizeObserver = window.ResizeObserver;
  window.ResizeObserver = class SafeResizeObserver extends NativeResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      let frameId: number | null = null;
      const pendingEntries = new Map<Element, ResizeObserverEntry>();

      super((entries, observer) => {
        for (const entry of entries) {
          pendingEntries.set(entry.target, entry);
        }
        if (frameId === null) {
          frameId = window.requestAnimationFrame(() => {
            frameId = null;
            if (pendingEntries.size === 0) return;
            const batch = Array.from(pendingEntries.values());
            pendingEntries.clear();
            callback(batch, observer);
          });
        }
      });

      const origUnobserve = this.unobserve.bind(this);
      this.unobserve = (target: Element) => {
        pendingEntries.delete(target);
        origUnobserve(target);
      };

      const origDisconnect = this.disconnect.bind(this);
      this.disconnect = () => {
        pendingEntries.clear();
        if (frameId !== null) {
          window.cancelAnimationFrame(frameId);
          frameId = null;
        }
        origDisconnect();
      };
    }
  };

  window.addEventListener(
    'error',
    (event) => {
      if (event.message?.includes('ResizeObserver loop')) {
        event.stopImmediatePropagation();
        event.preventDefault();
      }
    },
    true
  );
}

createRoot(document.getElementById('root')!).render(<App />);
