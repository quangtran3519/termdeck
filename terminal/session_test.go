package terminal

import (
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestSessionAttachReplayAndSafeClose(t *testing.T) {
	mgr := NewManager()
	defer mgr.CloseAll()

	s, err := mgr.Create("/bin/sh", t.TempDir())
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	// Emit output before any WebSocket reader attaches.
	if _, err := s.Write([]byte("echo TERMDECK_READY\n")); err != nil {
		t.Fatalf("Write failed: %v", err)
	}

	var ch chan []byte
	var replay []byte
	var isClosed bool

	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		ch, replay, isClosed = s.AttachReader()
		if strings.Contains(string(replay), "TERMDECK_READY") {
			break
		}
		s.RemoveReader(ch)
		time.Sleep(30 * time.Millisecond)
	}

	if isClosed {
		t.Fatalf("expected session to be open")
	}
	if !strings.Contains(string(replay), "TERMDECK_READY") {
		t.Fatalf("expected replay buffer to contain TERMDECK_READY, got %q", string(replay))
	}

	// Closing session and then calling RemoveReader must not panic.
	if err := s.Close(); err != nil && !strings.Contains(err.Error(), "killed") {
		t.Fatalf("unexpected Close error: %v", err)
	}
	s.RemoveReader(ch)
}

func TestWebSocketReplayAndIO(t *testing.T) {
	mgr := NewManager()
	defer mgr.CloseAll()

	s, err := mgr.Create("/bin/sh", t.TempDir())
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	if _, err := s.Write([]byte("echo EARLY_OUTPUT\n")); err != nil {
		t.Fatalf("Write failed: %v", err)
	}
	time.Sleep(150 * time.Millisecond)

	srv := httptest.NewServer(NewWSMux(mgr))
	defer srv.Close()

	wsURL := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws/" + s.Info().ID
	conn, _, err := websocket.DefaultDialer.Dial(wsURL, nil)
	if err != nil {
		t.Fatalf("WebSocket dial failed: %v", err)
	}
	defer conn.Close()

	// Send resize control message and live command.
	if err := conn.WriteJSON(map[string]any{"type": "resize", "cols": 100, "rows": 30}); err != nil {
		t.Fatalf("WriteJSON resize failed: %v", err)
	}
	if err := conn.WriteMessage(websocket.BinaryMessage, []byte("echo LIVE_OUTPUT\n")); err != nil {
		t.Fatalf("WriteMessage failed: %v", err)
	}

	var received strings.Builder
	_ = conn.SetReadDeadline(time.Now().Add(3 * time.Second))
	for !strings.Contains(received.String(), "EARLY_OUTPUT") || !strings.Contains(received.String(), "LIVE_OUTPUT") {
		_, msg, err := conn.ReadMessage()
		if err != nil {
			t.Fatalf("ReadMessage failed (received %q): %v", received.String(), err)
		}
		received.Write(msg)
	}
}

func TestCreateWithOptionsAndAgents(t *testing.T) {
	mgr := NewManager()
	defer mgr.CloseAll()

	s, err := mgr.CreateWithOptions(KindClaude, "/bin/sh", t.TempDir(), "My Claude", "echo AGENT_SESSION")
	if err != nil {
		t.Fatalf("CreateWithOptions failed: %v", err)
	}
	info := s.Info()
	if info.Kind != KindClaude || info.Title != "My Claude" || info.Status != "running" {
		t.Fatalf("unexpected session info: %+v", info)
	}

	statuses := GetAgentStatuses()
	if len(statuses) != 2 {
		t.Fatalf("expected 2 agent tool statuses, got %d", len(statuses))
	}
}
