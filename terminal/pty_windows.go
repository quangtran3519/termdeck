//go:build windows

package terminal

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"github.com/UserExistsError/conpty"
)

type windowsPTY struct {
	cpty *conpty.ConPty
}

func defaultShell(shell string) string {
	if shell != "" {
		return shell
	}
	for _, candidate := range []string{"pwsh.exe", "powershell.exe"} {
		if path, err := exec.LookPath(candidate); err == nil {
			return path
		}
	}
	if comspec := os.Getenv("COMSPEC"); comspec != "" {
		return comspec
	}
	return "cmd.exe"
}

func defaultCwd(cwd string) string {
	if cwd != "" {
		return cwd
	}
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		return home
	}
	return `C:\`
}

func startPTY(shell, cwd, initialCmd string) (ptyBackend, string, string, error) {
	resolvedShell := defaultShell(shell)
	resolvedCwd := defaultCwd(cwd)

	commandLine := resolvedShell
	if strings.TrimSpace(initialCmd) != "" {
		base := strings.ToLower(filepath.Base(resolvedShell))
		if strings.Contains(base, "powershell") || strings.Contains(base, "pwsh") {
			commandLine = fmt.Sprintf(`"%s" -NoExit -Command %s`, resolvedShell, quotePowerShellSingle(initialCmd))
		} else {
			cmdForCmd := strings.TrimPrefix(initialCmd, "& ")
			commandLine = fmt.Sprintf(`"%s" /K %s`, resolvedShell, cmdForCmd)
		}
	}

	env := append(os.Environ(), "TERM=xterm-256color", "COLORTERM=truecolor")
	cpty, err := conpty.Start(
		commandLine,
		conpty.ConPtyDimensions(120, 32),
		conpty.ConPtyWorkDir(resolvedCwd),
		conpty.ConPtyEnv(env),
	)
	if err != nil {
		return nil, "", "", err
	}

	return &windowsPTY{cpty: cpty}, resolvedShell, resolvedCwd, nil
}

func (w *windowsPTY) Read(p []byte) (int, error) {
	return w.cpty.Read(p)
}

func (w *windowsPTY) Write(p []byte) (int, error) {
	return w.cpty.Write(p)
}

func (w *windowsPTY) Resize(cols, rows uint16) error {
	return w.cpty.Resize(int(cols), int(rows))
}

func (w *windowsPTY) Close() error {
	if w.cpty == nil {
		return nil
	}
	err := w.cpty.Close()
	_, _ = w.cpty.Wait(context.Background())
	return err
}
