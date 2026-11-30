package terminal

import (
	"io"
	"os"
	"sync"
	"sync/atomic"
	"time"
)

type ptyBackend interface {
	io.ReadWriteCloser
	Resize(cols, rows uint16) error
}

// SessionInfo holds metadata about a terminal session.
type SessionInfo struct {
	ID        string      `json:"id"`
	Kind      SessionKind `json:"kind"`
	Title     string      `json:"title"`
	Shell     string      `json:"shell"`
	Cwd       string      `json:"cwd"`
	Command   string      `json:"command"`
	Status    string      `json:"status"`
	CreatedAt int64       `json:"createdAt"`
}

const maxHistoryBytes = 64 * 1024

// Session represents a PTY terminal session.
type Session struct {
	id         string
	kind       SessionKind
	title      string
	shell      string
	cwd        string
	command    string
	createdAt  int64
	pty        ptyBackend
	closed     atomic.Bool
	mu         sync.RWMutex
	readers    []chan []byte
	history    []byte
	onOutput   func(SessionInfo, []byte)
	onExit     func(SessionInfo)
}

// New creates a new shell PTY session.
func New(id, shell, cwd string) (*Session, error) {
	return NewWithOptions(id, KindShell, shell, cwd, "", "")
}

// NewWithOptions creates a new PTY session with explicit kind, title, and optional startup command.
func NewWithOptions(id string, kind SessionKind, shell, cwd, title, initialCmd string) (*Session, error) {
	if kind == "" {
		kind = KindShell
	}
	if title == "" {
		switch kind {
		case KindClaude:
			title = "Claude Code"
		case KindAntigravity:
			title = "Antigravity"
		default:
			title = "Terminal"
		}
	}

	backend, resolvedShell, resolvedCwd, err := startPTY(shell, cwd, initialCmd)
	if err != nil {
		return nil, err
	}

	s := &Session{
		id:        id,
		kind:      kind,
		title:     title,
		shell:     resolvedShell,
		cwd:       resolvedCwd,
		command:   initialCmd,
		createdAt: time.Now().UnixMilli(),
		pty:       backend,
		readers:   make([]chan []byte, 0),
	}

	// Start reading from PTY in a goroutine
	go s.readLoop()

	return s, nil
}

// readLoop continuously reads from the PTY and broadcasts to all registered readers.
func (s *Session) readLoop() {
	buf := make([]byte, 32*1024)
	for {
		if s.closed.Load() {
			break
		}
		n, err := s.pty.Read(buf)
		if n > 0 {
			data := make([]byte, n)
			copy(data, buf[:n])
			s.mu.Lock()
			s.history = append(s.history, data...)
			if len(s.history) > maxHistoryBytes {
				s.history = append([]byte(nil), s.history[len(s.history)-maxHistoryBytes:]...)
			}
			for _, ch := range s.readers {
				// Non-blocking send
				select {
				case ch <- data:
				default:
				}
			}
			s.mu.Unlock()
			s.mu.RLock()
			hook := s.onOutput
			s.mu.RUnlock()
			if hook != nil {
				hook(s.Info(), data)
			}
		}
		if err != nil {
			// Session closed or PTY error
			break
		}
	}
	wasOpen := !s.closed.Load()
	if wasOpen {
		_ = s.Close()
		s.mu.RLock()
		exitHook := s.onExit
		s.mu.RUnlock()
		if exitHook != nil {
			exitHook(s.Info())
		}
	}
}

// SetHooks attaches optional output and exit callbacks to the session.
func (s *Session) SetHooks(onOutput func(SessionInfo, []byte), onExit func(SessionInfo)) {
	s.mu.Lock()
	s.onOutput = onOutput
	s.onExit = onExit
	s.mu.Unlock()
}

// AttachReader registers a channel to receive live PTY output and returns a snapshot
// of recent buffered output so early startup prompts are not lost before WebSocket connects.
func (s *Session) AttachReader() (chan []byte, []byte, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()

	var replay []byte
	if len(s.history) > 0 {
		replay = make([]byte, len(s.history))
		copy(replay, s.history)
	}

	if s.closed.Load() {
		return nil, replay, true
	}

	ch := make(chan []byte, 64)
	s.readers = append(s.readers, ch)
	return ch, replay, false
}

// AddReader registers a channel to receive PTY output.
func (s *Session) AddReader() chan []byte {
	ch, _, _ := s.AttachReader()
	return ch
}

// RemoveReader unregisters a channel and closes it if still registered.
func (s *Session) RemoveReader(ch chan []byte) {
	if ch == nil {
		return
	}
	s.mu.Lock()
	removed := false
	for i, r := range s.readers {
		if r == ch {
			s.readers = append(s.readers[:i], s.readers[i+1:]...)
			removed = true
			break
		}
	}
	s.mu.Unlock()
	if removed {
		close(ch)
	}
}

// Write sends data to the PTY (user typing).
func (s *Session) Write(data []byte) (int, error) {
	if s.closed.Load() {
		return 0, os.ErrClosed
	}
	return s.pty.Write(data)
}

// Resize changes the PTY window size.
func (s *Session) Resize(cols, rows uint16) error {
	if s.closed.Load() {
		return os.ErrClosed
	}
	return s.pty.Resize(cols, rows)
}

// Close terminates the session.
func (s *Session) Close() error {
	if s.closed.Swap(true) {
		return nil
	}
	var err error
	if s.pty != nil {
		err = s.pty.Close()
	}
	s.mu.Lock()
	for _, ch := range s.readers {
		close(ch)
	}
	s.readers = nil
	s.mu.Unlock()
	return err
}

// Info returns session metadata.
func (s *Session) Info() SessionInfo {
	s.mu.RLock()
	title := s.title
	s.mu.RUnlock()
	status := "running"
	if s.closed.Load() {
		status = "exited"
	}
	return SessionInfo{
		ID:        s.id,
		Kind:      s.kind,
		Title:     title,
		Shell:     s.shell,
		Cwd:       s.cwd,
		Command:   s.command,
		Status:    status,
		CreatedAt: s.createdAt,
	}
}

// SetTitle updates the session title.
func (s *Session) SetTitle(title string) {
	s.mu.Lock()
	s.title = title
	s.mu.Unlock()
}

// IsClosed returns whether the session is closed.
func (s *Session) IsClosed() bool {
	return s.closed.Load()
}
