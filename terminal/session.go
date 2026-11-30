package terminal

import (
	"os"
	"os/exec"
	"sync"
	"sync/atomic"

	"github.com/creack/pty"
)

// SessionInfo holds metadata about a terminal session.
type SessionInfo struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Shell string `json:"shell"`
	Cwd   string `json:"cwd"`
}

const maxHistoryBytes = 64 * 1024

// Session represents a PTY terminal session.
type Session struct {
	id      string
	title   string
	shell   string
	cwd     string
	cmd     *exec.Cmd
	pty     *os.File
	closed  atomic.Bool
	mu      sync.RWMutex
	readers []chan []byte
	history []byte
}

// New creates a new PTY session.
func New(id, shell, cwd string) (*Session, error) {
	if shell == "" {
		shell = os.Getenv("SHELL")
	}
	if shell == "" {
		shell = "/bin/zsh"
	}
	if cwd == "" {
		cwd = os.Getenv("HOME")
	}
	if cwd == "" {
		cwd = "/"
	}

	cmd := exec.Command(shell, "--login")
	cmd.Dir = cwd
	cmd.Env = append(os.Environ(), "TERM=xterm-256color", "COLORTERM=truecolor")

	pty, err := pty.Start(cmd)
	if err != nil {
		return nil, err
	}

	s := &Session{
		id:      id,
		title:   "Terminal",
		shell:   shell,
		cwd:     cwd,
		cmd:     cmd,
		pty:     pty,
		readers: make([]chan []byte, 0),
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
		}
		if err != nil {
			// Session closed or PTY error
			break
		}
	}
	if !s.closed.Load() {
		_ = s.Close()
	}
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
	return pty.Setsize(s.pty, &pty.Winsize{
		Rows: rows,
		Cols: cols,
	})
}

// Close terminates the session.
func (s *Session) Close() error {
	if s.closed.Swap(true) {
		return nil
	}
	if s.pty != nil {
		_ = s.pty.Close()
	}
	if s.cmd != nil && s.cmd.Process != nil {
		_ = s.cmd.Process.Kill()
	}
	s.mu.Lock()
	for _, ch := range s.readers {
		close(ch)
	}
	s.readers = nil
	s.mu.Unlock()
	if s.cmd != nil {
		return s.cmd.Wait()
	}
	return nil
}

// Info returns session metadata.
func (s *Session) Info() SessionInfo {
	s.mu.RLock()
	title := s.title
	s.mu.RUnlock()
	return SessionInfo{
		ID:    s.id,
		Title: title,
		Shell: s.shell,
		Cwd:   s.cwd,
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
