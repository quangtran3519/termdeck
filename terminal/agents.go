package terminal

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// SessionKind identifies the type of terminal session.
type SessionKind string

const (
	KindShell       SessionKind = "shell"
	KindClaude      SessionKind = "claude"
	KindAntigravity SessionKind = "antigravity"
)

// AgentToolStatus describes whether an AI agent CLI is installed on this host.
type AgentToolStatus struct {
	Kind      SessionKind `json:"kind"`
	Name      string      `json:"name"`
	Binary    string      `json:"binary"`
	Available bool        `json:"available"`
	Path      string      `json:"path"`
}

func agentBinaryName(kind SessionKind) string {
	switch kind {
	case KindClaude:
		return "claude"
	case KindAntigravity:
		return "agy"
	default:
		return ""
	}
}

// FindAgentCLI locates the binary for Claude Code or Antigravity across macOS, Linux/Ubuntu, and Windows.
func FindAgentCLI(kind SessionKind) (string, error) {
	bin := agentBinaryName(kind)
	if bin == "" {
		return "", fmt.Errorf("unknown agent kind: %s", kind)
	}

	if p, err := exec.LookPath(bin); err == nil {
		return p, nil
	}

	home, _ := os.UserHomeDir()
	var candidates []string

	if runtime.GOOS == "windows" {
		names := []string{bin + ".exe", bin + ".cmd", bin + ".bat", bin}
		appData := os.Getenv("APPDATA")
		localAppData := os.Getenv("LOCALAPPDATA")
		dirs := []string{}
		if home != "" {
			dirs = append(dirs,
				filepath.Join(home, ".local", "bin"),
				filepath.Join(home, ".gemini", "antigravity-cli", "bin"),
			)
		}
		if appData != "" {
			dirs = append(dirs, filepath.Join(appData, "npm"))
		}
		if localAppData != "" {
			dirs = append(dirs,
				filepath.Join(localAppData, "Programs", bin),
				filepath.Join(localAppData, "Microsoft", "WinGet", "Links"),
			)
		}
		for _, d := range dirs {
			for _, n := range names {
				candidates = append(candidates, filepath.Join(d, n))
			}
		}
	} else {
		dirs := []string{"/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"}
		if home != "" {
			dirs = append([]string{
				filepath.Join(home, ".local", "bin"),
				filepath.Join(home, ".gemini", "antigravity-cli", "bin"),
				filepath.Join(home, ".npm-global", "bin"),
				filepath.Join(home, ".nvm", "current", "bin"),
			}, dirs...)
		}
		for _, d := range dirs {
			candidates = append(candidates, filepath.Join(d, bin))
		}
	}

	for _, c := range candidates {
		if info, err := os.Stat(c); err == nil && !info.IsDir() {
			return c, nil
		}
	}

	return "", fmt.Errorf("%s CLI not found in PATH or standard install locations", bin)
}

// GetAgentStatuses returns installation status for supported AI CLI tools.
func GetAgentStatuses() []AgentToolStatus {
	tools := []struct {
		kind SessionKind
		name string
		bin  string
	}{
		{KindClaude, "Claude Code", "claude"},
		{KindAntigravity, "Antigravity", "agy"},
	}

	statuses := make([]AgentToolStatus, 0, len(tools))
	for _, t := range tools {
		p, err := FindAgentCLI(t.kind)
		statuses = append(statuses, AgentToolStatus{
			Kind:      t.kind,
			Name:      t.name,
			Binary:    t.bin,
			Available: err == nil,
			Path:      p,
		})
	}
	return statuses
}

func quotePosixSingle(s string) string {
	return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
}

func quotePowerShellSingle(s string) string {
	return "'" + strings.ReplaceAll(s, "'", "''") + "'"
}

// BuildAgentLaunchCommand locates the agent CLI and returns a shell-safe command to run it.
func BuildAgentLaunchCommand(kind SessionKind) (string, error) {
	cliPath, err := FindAgentCLI(kind)
	if err != nil {
		return "", err
	}
	if runtime.GOOS == "windows" {
		return "& " + quotePowerShellSingle(cliPath), nil
	}
	return quotePosixSingle(cliPath), nil
}
