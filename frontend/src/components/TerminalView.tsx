import React, { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { SearchAddon } from '@xterm/addon-search';
import '@xterm/xterm/css/xterm.css';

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
        background: '#1a1b26',
        foreground: '#c0caf5',
        cursor: '#c0caf5',
        cursorAccent: '#1a1b26',
        selectionBackground: '#33467c',
        selectionForeground: '#c0caf5',
        black: '#15161e',
        red: '#f7768e',
        green: '#9ece6a',
        yellow: '#e0af68',
        blue: '#7aa2f7',
        magenta: '#bb9af7',
        cyan: '#7dcfff',
        white: '#a9b1d6',
        brightBlack: '#414868',
        brightRed: '#f7768e',
        brightGreen: '#9ece6a',
        brightYellow: '#e0af68',
        brightBlue: '#7aa2f7',
        brightMagenta: '#bb9af7',
        brightCyan: '#7dcfff',
        brightWhite: '#c0caf5',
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
      const copyTriggered = mac
        ? e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'c'
        : e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'c';
      if (copyTriggered && term.hasSelection()) {
        const selected = term.getSelection();
        navigator.clipboard.writeText(selected);
        return false;
      }

      const pasteTriggered = mac
        ? e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'v'
        : e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'v';
      if (pasteTriggered) {
        navigator.clipboard.readText().then((text) => {
          if (text && ws.readyState === WebSocket.OPEN) {
            ws.send(new TextEncoder().encode(text));
          }
        });
        return false;
      }

      const clearTriggered = mac
        ? e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'k'
        : e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'k';
      if (clearTriggered) {
        term.clear();
        term.reset();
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
