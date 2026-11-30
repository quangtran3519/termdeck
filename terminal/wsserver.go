package terminal

import (
	"encoding/json"
	"errors"
	"log"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  32 * 1024,
	WriteBufferSize: 32 * 1024,
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
}

// NewWSMux builds the HTTP handler for terminal WebSocket connections.
func NewWSMux(mgr *Manager) *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("/ws/", func(w http.ResponseWriter, r *http.Request) {
		// Extract session ID from URL path: /ws/{sessionId}
		sessionID := strings.TrimPrefix(r.URL.Path, "/ws/")
		if sessionID == "" {
			http.Error(w, "missing session ID", http.StatusBadRequest)
			return
		}

		s, ok := mgr.Get(sessionID)
		if !ok {
			http.Error(w, "session not found", http.StatusNotFound)
			return
		}

		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			log.Printf("WS upgrade error: %v", err)
			return
		}
		defer conn.Close()

		// Attach reader and replay any startup output emitted before WS connected.
		readerCh, replay, isClosed := s.AttachReader()
		if len(replay) > 0 {
			if err := conn.WriteMessage(websocket.BinaryMessage, replay); err != nil {
				s.RemoveReader(readerCh)
				return
			}
		}
		if isClosed {
			_ = conn.WriteControl(
				websocket.CloseMessage,
				websocket.FormatCloseMessage(websocket.CloseNormalClosure, ""),
				time.Now().Add(time.Second),
			)
			return
		}
		defer s.RemoveReader(readerCh)

		// PTY output → WebSocket (goroutine)
		stop := make(chan struct{})
		defer close(stop)

		go func() {
			for {
				select {
				case data, ok := <-readerCh:
					if !ok {
						_ = conn.WriteControl(
							websocket.CloseMessage,
							websocket.FormatCloseMessage(websocket.CloseNormalClosure, ""),
							time.Now().Add(time.Second),
						)
						return
					}
					if err := conn.WriteMessage(websocket.BinaryMessage, data); err != nil {
						return
					}
				case <-stop:
					return
				}
			}
		}()

		// WebSocket → PTY (user typing)
		for {
			msgType, data, err := conn.ReadMessage()
			if err != nil {
				if websocket.IsUnexpectedCloseError(err, websocket.CloseNormalClosure, websocket.CloseGoingAway) {
					log.Printf("WS read error: %v", err)
				}
				break
			}

			if msgType == websocket.TextMessage {
				// Check for control messages (resize)
				var ctrl struct {
					Type string `json:"type"`
					Cols uint16 `json:"cols"`
					Rows uint16 `json:"rows"`
				}
				if json.Unmarshal(data, &ctrl) == nil && ctrl.Type == "resize" && ctrl.Cols > 0 && ctrl.Rows > 0 {
					_ = s.Resize(ctrl.Cols, ctrl.Rows)
					continue
				}
			}

			// Write to PTY (user typing)
			_, err = s.Write(data)
			if err != nil {
				log.Printf("WS write to PTY error: %v", err)
				break
			}
		}
	})
	return mux
}

// ServeWS serves terminal WebSocket connections on the provided listener.
func ServeWS(ln net.Listener, mgr *Manager) *http.Server {
	srv := &http.Server{
		Handler: NewWSMux(mgr),
	}
	go func() {
		defer func() {
			if r := recover(); r != nil {
				log.Printf("ServeWS panic: %v", r)
			}
		}()
		log.Printf("WebSocket server listening on %s", ln.Addr().String())
		if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Printf("WS server error: %v", err)
		}
	}()
	return srv
}

// WSProtocol starts the WebSocket server for terminal I/O on :19876.
func WSProtocol(mgr *Manager) {
	ln, err := net.Listen("tcp", "127.0.0.1:19876")
	if err != nil {
		log.Printf("WS server listen error: %v", err)
		return
	}
	srv := &http.Server{Handler: NewWSMux(mgr)}
	log.Println("WebSocket server listening on :19876")
	if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Printf("WS server error: %v", err)
	}
}
