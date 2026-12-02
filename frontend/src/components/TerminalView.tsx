import React, { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { SearchAddon } from '@xterm/addon-search';
import { ClipboardGetText, ClipboardSetText } from '../../wailsjs/runtime/runtime';
import '@xterm/xterm/css/xterm.css';

async function copyTextToClipboard(text: string): Promise<void> {
  if ((window as any).runtime?.ClipboardSetText) {
    await ClipboardSetText(text);
    return;
  }
  await navigator.clipboard?.writeText(text);
}

async function readTextFromClipboard(): Promise<string> {
  if ((window as any).runtime?.ClipboardGetText) {
    return (await ClipboardGetText()) || '';
  }
  return (await navigator.clipboard?.readText()) || '';
}

interface TerminalViewProps {
  sessionId: string;
  wsPort: number;
  isActive: boolean;
  isVisible?: boolean;
  isMac?: boolean;
  onFocus?: () => void;
}

export const TerminalView: React.FC<TerminalViewProps> = ({
  sessionId,
  wsPort,
  isActive,
  isVisible = true,
  isMac = false,
  onFocus,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const initRef = useRef(false);
  const isMacRef = useRef(isMac);
  isMacRef.current = isMac;

  // Initialize terminal
  useEffect(() => {
    if (!containerRef.current || initRef.current || wsPort <= 0) return;
    initRef.current = true;
    let disposed = false;

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'bar',
      fontSize: 13,
      fontFamily: '"SF Mono", "Cascadia Code", "JetBrains Mono", Menlo, Monaco, Consolas, "Courier New", monospace',
      lineHeight: 1.25,
      letterSpacing: 0,
      allowProposedApi: true,
      scrollback: 10000,
      theme: {
        background: '#111318',
        foreground: '#d7dde8',
        cursor: '#d7dde8',
        cursorAccent: '#111318',
        selectionBackground: '#263859',
        selectionForeground: '#f1f5f9',
        black: '#0c0e12',
        red: '#e06c75',
        green: '#5ec285',
        yellow: '#d9a441',
        blue: '#5ea1ff',
        magenta: '#b48ead',
        cyan: '#56b6c2',
        white: '#adb6c4',
        brightBlack: '#4a5568',
        brightRed: '#e06c75',
        brightGreen: '#5ec285',
        brightYellow: '#d9a441',
        brightBlue: '#5ea1ff',
        brightMagenta: '#c678dd',
        brightCyan: '#56b6c2',
        brightWhite: '#eef2f6',
      },
    });

    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon();
    const searchAddon = new SearchAddon();

    term.loadAddon(fitAddon);
    term.loadAddon(webLinksAddon);
    term.loadAddon(searchAddon);

    term.open(containerRef.current);
    fitAddon.fit();

    termRef.current = term;
    fitRef.current = fitAddon;

    // Connect WebSocket
    const ws = new WebSocket(`ws://127.0.0.1:${wsPort}/ws/${sessionId}`);
    ws.binaryType = 'arraybuffer';
    wsRef.current = ws;

    // Sync terminal size with PTY
    const syncSize = () => {
      try {
        if (!containerRef.current || containerRef.current.clientWidth === 0 || containerRef.current.clientHeight === 0) return;
        fitAddon.fit();
        if (term.cols > 0 && term.rows > 0 && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: 'resize',
            cols: term.cols,
            rows: term.rows,
          }));
        }
      } catch (err) {
        // Container might not be visible
      }
    };

    ws.onopen = () => {
      if (disposed) return;
      syncSize();
      term.focus();
    };

    const rafId = requestAnimationFrame(() => {
      if (!disposed) syncSize();
    });

    // Re-fit once fonts are ready
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!disposed) syncSize();
      });
    }

    ws.onmessage = (event) => {
      if (disposed) return;
      if (event.data instanceof ArrayBuffer) {
        term.write(new Uint8Array(event.data));
      } else {
        term.write(event.data);
      }
    };

    ws.onclose = () => {
      if (disposed) return;
      term.write('\r\n\x1b[90m[Session ended]\x1b[0m\r\n');
    };

    ws.onerror = (err) => {
      if (disposed) return;
      console.error('WebSocket error:', err);
      term.write('\r\n\x1b[31m[Connection error]\x1b[0m\r\n');
    };

    // Terminal input -> WebSocket
    term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(new TextEncoder().encode(data));
      }
    });

    // Custom Key Event Handler for OS-standard terminal shortcuts
    term.attachCustomKeyEventHandler((e: KeyboardEvent) => {
      const mac = isMacRef.current;
      const key = e.key.toLowerCase();

      const copyWithShift = mac
        ? e.metaKey && !e.ctrlKey && !e.altKey && key === 'c'
        : e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && key === 'c';
      const copyWithCtrlSelection =
        !mac &&
        e.ctrlKey &&
        !e.shiftKey &&
        !e.altKey &&
        !e.metaKey &&
        key === 'c' &&
        term.hasSelection();

      if (copyWithShift || copyWithCtrlSelection) {
        e.preventDefault();
        e.stopPropagation();
        if (e.type === 'keydown' && !e.repeat && term.hasSelection()) {
          const selected = term.getSelection();
          if (selected) {
            copyTextToClipboard(selected).catch(() => {});
            if (copyWithCtrlSelection) {
              term.clearSelection();
            }
          }
        }
        return false;
      }

      const pasteTriggered = mac
        ? e.metaKey && !e.ctrlKey && !e.altKey && key === 'v'
        : e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && key === 'v';
      if (pasteTriggered) {
        e.preventDefault();
        e.stopPropagation();
        if (e.type === 'keydown' && !e.repeat) {
          readTextFromClipboard()
            .then((text) => {
              if (!disposed && text && ws.readyState === WebSocket.OPEN) {
                term.paste(text);
              }
            })
            .catch(() => {});
        }
        return false;
      }

      const clearTriggered = mac
        ? e.metaKey && !e.ctrlKey && !e.altKey && key === 'k'
        : e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && key === 'k';
      if (clearTriggered) {
        e.preventDefault();
        e.stopPropagation();
        if (e.type === 'keydown' && !e.repeat) {
          term.clear();
          term.reset();
        }
        return false;
      }

      return true;
    });

    // Handle resize with debouncing
    let resizeTimer: any = null;
    const handleResize = () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        syncSize();
      }, 50);
    };

    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });
    resizeObserver.observe(containerRef.current);

    // Cleanup
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeObserver.disconnect();
      ws.onopen = null;
      ws.onmessage = null;
      ws.onclose = null;
      ws.onerror = null;
      ws.close();
      term.dispose();
      initRef.current = false;
    };
  }, [sessionId, wsPort]);

  // Focus terminal and refit when active or visible
  useEffect(() => {
    if (!isVisible || !termRef.current) return;
    const timer = setTimeout(() => {
      if (isActive) {
        termRef.current?.focus();
      }
      try {
        if (!containerRef.current || containerRef.current.clientWidth === 0 || containerRef.current.clientHeight === 0) return;
        fitRef.current?.fit();
        const t = termRef.current;
        if (t && t.cols > 0 && t.rows > 0 && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({
            type: 'resize',
            cols: t.cols,
            rows: t.rows,
          }));
        }
      } catch (e) {}
    }, 40);
    return () => clearTimeout(timer);
  }, [isActive, isVisible]);

  return (
    <div
      ref={containerRef}
      className={`xterm-container ${isActive ? 'is-active' : ''}`}
      onClick={() => {
        onFocus?.();
        termRef.current?.focus();
      }}
    />
  );
};
