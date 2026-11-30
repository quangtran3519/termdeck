package terminal

import (
	"sync"

	"github.com/google/uuid"
)

// Manager manages terminal sessions.
type Manager struct {
	sessions map[string]*Session
	mu       sync.RWMutex
	onOutput func(SessionInfo, []byte)
	onExit   func(SessionInfo)
}

// NewManager creates a new session manager.
func NewManager() *Manager {
	return &Manager{
		sessions: make(map[string]*Session),
	}
}

// SetHooks sets callbacks invoked on PTY output and natural session exit.
func (m *Manager) SetHooks(onOutput func(SessionInfo, []byte), onExit func(SessionInfo)) {
	m.mu.Lock()
	m.onOutput = onOutput
	m.onExit = onExit
	m.mu.Unlock()
}

// Create creates a new terminal session.
func (m *Manager) Create(shell, cwd string) (*Session, error) {
	return m.CreateWithOptions(KindShell, shell, cwd, "", "")
}

// CreateWithOptions creates a new terminal session with explicit kind, title, and startup command.
func (m *Manager) CreateWithOptions(kind SessionKind, shell, cwd, title, initialCmd string) (*Session, error) {
	id := uuid.New().String()
	s, err := NewWithOptions(id, kind, shell, cwd, title, initialCmd)
	if err != nil {
		return nil, err
	}
	m.mu.Lock()
	s.SetHooks(m.onOutput, m.onExit)
	m.sessions[id] = s
	m.mu.Unlock()
	return s, nil
}

// Get returns a session by ID.
func (m *Manager) Get(id string) (*Session, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	s, ok := m.sessions[id]
	return s, ok
}

// Close closes and removes a session.
func (m *Manager) Close(id string) error {
	m.mu.Lock()
	s, ok := m.sessions[id]
	if ok {
		delete(m.sessions, id)
	}
	m.mu.Unlock()
	if !ok {
		return nil
	}
	return s.Close()
}

// List returns info for all sessions.
func (m *Manager) List() []SessionInfo {
	m.mu.RLock()
	defer m.mu.RUnlock()
	result := make([]SessionInfo, 0, len(m.sessions))
	for _, s := range m.sessions {
		result = append(result, s.Info())
	}
	return result
}

// Count returns the number of sessions.
func (m *Manager) Count() int {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return len(m.sessions)
}

// CloseAll closes and removes all sessions.
func (m *Manager) CloseAll() {
	m.mu.Lock()
	sessions := make([]*Session, 0, len(m.sessions))
	for id, s := range m.sessions {
		sessions = append(sessions, s)
		delete(m.sessions, id)
	}
	m.mu.Unlock()

	for _, s := range sessions {
		_ = s.Close()
	}
}
