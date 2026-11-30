package main

import (
	"context"
	"embed"
	"fmt"
	"net"
	"net/http"
	"os"
	"runtime"
	"sync"
	"time"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	wailsruntime "github.com/wailsapp/wails/v2/pkg/runtime"

	"termdeck/aiquota"
	"termdeck/brew"
	"termdeck/claude"
	"termdeck/docker"
	"termdeck/notify"
	"termdeck/sysinfo"
	"termdeck/terminal"
)

//go:embed all:frontend/dist
var assets embed.FS

// Build metadata, optionally overridden at link time via -ldflags.
var (
	AppVersion  = "1.0.2"
	BuildNumber = "dev"
	BuildTime   = ""
)

// BuildInfo holds version and build metadata for the application.
type BuildInfo struct {
	Version     string `json:"version"`
	BuildNumber string `json:"buildNumber"`
	BuildTime   string `json:"buildTime"`
	Platform    string `json:"platform"`
	Arch        string `json:"arch"`
}

// App struct
type App struct {
	ctx        context.Context
	mgr        *terminal.Manager
	mu         sync.RWMutex
	wsPort     int
	wsServer   *http.Server
	brewMu     sync.Mutex
	notifyMu   sync.Mutex
	lastNotify map[string]time.Time
}

// SessionInfo is returned by CreateSession and ListSessions
type SessionInfo struct {
	ID        string `json:"id"`
	Kind      string `json:"kind"`
	Title     string `json:"title"`
	Shell     string `json:"shell"`
	Cwd       string `json:"cwd"`
	Command   string `json:"command"`
	Status    string `json:"status"`
	CreatedAt int64  `json:"createdAt"`
}

func toSessionInfo(info terminal.SessionInfo) SessionInfo {
	return SessionInfo{
		ID:        info.ID,
		Kind:      string(info.Kind),
		Title:     info.Title,
		Shell:     info.Shell,
		Cwd:       info.Cwd,
		Command:   info.Command,
		Status:    info.Status,
		CreatedAt: info.CreatedAt,
	}
}

// NewApp creates a new App application instance
func NewApp() *App {
	a := &App{
		mgr:        terminal.NewManager(),
		wsPort:     19876,
		lastNotify: make(map[string]time.Time),
	}
	a.mgr.SetHooks(a.handleSessionOutput, a.handleSessionExit)
	return a
}

func (a *App) emitAttention(info terminal.SessionInfo, ev notify.AttentionEvent) {
	if a.ctx == nil {
		return
	}
	now := time.Now()
	a.notifyMu.Lock()
	if prev, ok := a.lastNotify[info.ID]; ok && ev.Reason != "exit" && now.Sub(prev) < 6*time.Second {
		a.notifyMu.Unlock()
		return
	}
	a.lastNotify[info.ID] = now
	a.notifyMu.Unlock()

	wailsruntime.EventsEmit(a.ctx, "session:attention", map[string]interface{}{
		"sessionId":    info.ID,
		"sessionTitle": info.Title,
		"kind":         string(info.Kind),
		"reason":       ev.Reason,
		"title":        ev.Title,
		"message":      ev.Message,
		"timestamp":    now.UnixMilli(),
	})
}

func (a *App) handleSessionOutput(info terminal.SessionInfo, chunk []byte) {
	isAgent := info.Kind == terminal.KindClaude || info.Kind == terminal.KindAntigravity
	if ev, ok := notify.DetectAttention(chunk, isAgent); ok {
		a.emitAttention(info, ev)
	}
}

func (a *App) handleSessionExit(info terminal.SessionInfo) {
	a.emitAttention(info, notify.AttentionEvent{
		Reason:  "exit",
		Title:   "Session exited",
		Message: fmt.Sprintf("%s finished", info.Title),
	})
}

// startup is called when the app starts.
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx

	ln, err := net.Listen("tcp", "127.0.0.1:19876")
	if err != nil {
		// Fall back to an ephemeral port if 19876 is already in use.
		ln, err = net.Listen("tcp", "127.0.0.1:0")
	}
	if err != nil {
		fmt.Printf("Failed to start WebSocket listener: %v\n", err)
		return
	}

	port := ln.Addr().(*net.TCPAddr).Port
	srv := terminal.ServeWS(ln, a.mgr)

	a.mu.Lock()
	a.wsPort = port
	a.wsServer = srv
	a.mu.Unlock()
}

// domReady is called after the front-end dom has been loaded.
func (a *App) domReady(ctx context.Context) {
}

// shutdown is called when the app is about to exit.
func (a *App) shutdown(ctx context.Context) {
	a.mgr.CloseAll()

	a.mu.RLock()
	srv := a.wsServer
	a.mu.RUnlock()
	if srv != nil {
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutdownCtx)
	}
}

// CreateSession creates a new shell terminal session.
func (a *App) CreateSession(cwd string) (SessionInfo, error) {
	return a.CreateSessionWithOptions(string(terminal.KindShell), cwd, "", "")
}

// CreateSessionWithOptions creates a shell, Claude Code, Antigravity, or custom command session.
func (a *App) CreateSessionWithOptions(kind, cwd, title, initialCmd string) (SessionInfo, error) {
	sessionKind := terminal.SessionKind(kind)
	if sessionKind == "" {
		sessionKind = terminal.KindShell
	}

	resolvedCmd := initialCmd
	if resolvedCmd == "" && (sessionKind == terminal.KindClaude || sessionKind == terminal.KindAntigravity) {
		cmd, err := terminal.BuildAgentLaunchCommand(sessionKind)
		if err != nil {
			return SessionInfo{}, err
		}
		resolvedCmd = cmd
	}

	s, err := a.mgr.CreateWithOptions(sessionKind, "", cwd, title, resolvedCmd)
	if err != nil {
		return SessionInfo{}, err
	}
	return toSessionInfo(s.Info()), nil
}

// GetAgentStatuses returns installation status for Claude Code and Antigravity CLIs.
func (a *App) GetAgentStatuses() []terminal.AgentToolStatus {
	return terminal.GetAgentStatuses()
}

// CloseSession closes a terminal session
func (a *App) CloseSession(id string) error {
	return a.mgr.Close(id)
}

// ListSessions lists all terminal sessions
func (a *App) ListSessions() []SessionInfo {
	list := a.mgr.List()
	result := make([]SessionInfo, len(list))
	for i, info := range list {
		result[i] = toSessionInfo(info)
	}
	return result
}

// RenameSession renames a session
func (a *App) RenameSession(id string, title string) {
	if s, ok := a.mgr.Get(id); ok {
		s.SetTitle(title)
	}
}

// WSPort returns the WebSocket port
func (a *App) WSPort() int {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return a.wsPort
}

// GetBuildInfo returns the application's version and build metadata.
func (a *App) GetBuildInfo() BuildInfo {
	return BuildInfo{
		Version:     AppVersion,
		BuildNumber: BuildNumber,
		BuildTime:   BuildTime,
		Platform:    runtime.GOOS,
		Arch:        runtime.GOARCH,
	}
}

// SelectDirectory opens a native directory picker
func (a *App) SelectDirectory() (string, error) {
	folder, err := wailsruntime.OpenDirectoryDialog(a.ctx, wailsruntime.OpenDialogOptions{
		Title: "Select Directory",
	})
	if err != nil {
		return "", err
	}
	if folder == "" {
		return "", fmt.Errorf("no directory selected")
	}
	return folder, nil
}

// ClaudeStatus returns the current Claude credentials status
func (a *App) ClaudeStatus() (map[string]interface{}, error) {
	status, err := claude.GetStatus()
	if err != nil {
		return nil, err
	}
	return map[string]interface{}{
		"loggedIn":          status.LoggedIn,
		"subscriptionType":  status.SubscriptionType,
		"rateLimitTier":     status.RateLimitTier,
		"expiresAt":         status.ExpiresAt,
		"expiresAtHuman":    status.ExpiresAtHuman,
		"isExpired":         status.IsExpired,
		"refreshTokenLeft":  status.RefreshTokenLeft,
		"refreshTokenHuman": status.RefreshTokenHuman,
	}, nil
}

// OpenFile opens a native file picker dialog and returns the file content
func (a *App) OpenFile() (string, error) {
	file, err := wailsruntime.OpenFileDialog(a.ctx, wailsruntime.OpenDialogOptions{
		Title: "Select Claude Credentials JSON",
		Filters: []wailsruntime.FileFilter{
			{DisplayName: "JSON Files", Pattern: "*.json"},
			{DisplayName: "All Files", Pattern: "*"},
		},
	})
	if err != nil {
		return "", err
	}
	if file == "" {
		return "", fmt.Errorf("no file selected")
	}
	// Read the file content
	data, err := os.ReadFile(file)
	if err != nil {
		return "", fmt.Errorf("cannot read file: %w", err)
	}
	return string(data), nil
}

// ImportClaudeCredentials imports credentials from JSON data and writes to file + Keychain
func (a *App) ImportClaudeCredentials(jsonData string) (map[string]interface{}, error) {
	result, err := claude.ImportAndActivate(jsonData)
	if err != nil {
		return nil, err
	}
	return result, nil
}

// BrewStatus returns Homebrew availability and version info.
func (a *App) BrewStatus() brew.Status {
	ctx, cancel := context.WithTimeout(a.baseContext(), 10*time.Second)
	defer cancel()
	return brew.GetStatus(ctx)
}

// BrewList returns all installed Homebrew formulae and casks.
func (a *App) BrewList() ([]brew.BrewPackage, error) {
	ctx, cancel := context.WithTimeout(a.baseContext(), 30*time.Second)
	defer cancel()
	return brew.ListInstalled(ctx)
}

// BrewSearch searches Homebrew formulae and casks matching query.
func (a *App) BrewSearch(query string) (brew.SearchResult, error) {
	ctx, cancel := context.WithTimeout(a.baseContext(), 20*time.Second)
	defer cancel()
	return brew.Search(ctx, query)
}

// BrewInstall installs a Homebrew formula or cask and streams logs via events.
func (a *App) BrewInstall(name string, kind string) error {
	return a.runBrewAction("install", name, brew.Kind(kind))
}

// BrewUpgrade upgrades an installed Homebrew formula or cask and streams logs via events.
func (a *App) BrewUpgrade(name string, kind string) error {
	return a.runBrewAction("upgrade", name, brew.Kind(kind))
}

// BrewUninstall uninstalls a Homebrew formula or cask and streams logs via events.
func (a *App) BrewUninstall(name string, kind string) error {
	return a.runBrewAction("uninstall", name, brew.Kind(kind))
}

// DockerStatus returns Docker Engine availability and its containers.
func (a *App) DockerStatus() docker.EngineStatus {
	ctx, cancel := context.WithTimeout(a.baseContext(), 10*time.Second)
	defer cancel()
	return docker.Inspect(ctx)
}

// DockerAction runs start, stop, restart, or remove on a Docker container.
func (a *App) DockerAction(action, containerID string) error {
	ctx, cancel := context.WithTimeout(a.baseContext(), 30*time.Second)
	defer cancel()
	return docker.RunContainerAction(ctx, action, containerID)
}

// AIQuotas returns authentication and local usage/quota info across AI providers.
func (a *App) AIQuotas() []aiquota.ProviderQuota {
	return aiquota.GetAllQuotas()
}

// MemoryStats returns current host RAM usage across macOS, Linux, and Windows.
func (a *App) MemoryStats() (sysinfo.MemoryStats, error) {
	return sysinfo.GetMemoryStats()
}

// SendNotification delivers a native OS desktop notification.
func (a *App) SendNotification(title, body string) error {
	return notify.SendOSNotification(title, body)
}

func (a *App) baseContext() context.Context {
	if a.ctx != nil {
		return a.ctx
	}
	return context.Background()
}

func (a *App) runBrewAction(action, name string, kind brew.Kind) error {
	a.brewMu.Lock()
	defer a.brewMu.Unlock()

	ctx, cancel := context.WithTimeout(a.baseContext(), 10*time.Minute)
	defer cancel()

	emit := func(event string, payload interface{}) {
		if a.ctx != nil {
			wailsruntime.EventsEmit(a.ctx, event, payload)
		}
	}

	emit("brew:log", fmt.Sprintf("$ brew %s %s", action, name))
	err := brew.RunAction(ctx, action, name, kind, func(line string) {
		emit("brew:log", line)
	})
	if err != nil {
		emit("brew:log", "Error: "+err.Error())
		emit("brew:done", map[string]interface{}{
			"action": action,
			"name":   name,
			"ok":     false,
			"error":  err.Error(),
		})
		return err
	}

	emit("brew:done", map[string]interface{}{
		"action": action,
		"name":   name,
		"ok":     true,
	})
	return nil
}

func main() {
	app := NewApp()

	opts := &options.App{
		Title:  "TermDeck",
		Width:  1200,
		Height: 800,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		Bind: []interface{}{
			app,
		},
		OnStartup:  app.startup,
		OnDomReady: app.domReady,
		OnShutdown: app.shutdown,
	}

	err := wails.Run(opts)
	if err != nil {
		println("Error:", err.Error())
	}
}
