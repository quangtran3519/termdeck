//go:build !windows

package terminal

import (
	"os"
	"os/exec"
	"path/filepath"

	"github.com/creack/pty"
)

type unixPTY struct {
	cmd *exec.Cmd
	ptx *os.File
}

func defaultShell(shell string) string {
	if shell != "" {
		return shell
	}
	if s := os.Getenv("SHELL"); s != "" {
		return s
	}
	for _, candidate := range []string{"/bin/zsh", "/bin/bash", "/bin/sh"} {
		if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
			return candidate
		}
	}
	return "/bin/sh"
}

func defaultCwd(cwd string) string {
	if cwd != "" {
		return cwd
	}
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		return home
	}
	return "/"
}

func startPTY(shell, cwd string) (ptyBackend, string, string, error) {
	resolvedShell := defaultShell(shell)
	resolvedCwd := defaultCwd(cwd)

	base := filepath.Base(resolvedShell)
	var args []string
	if base == "zsh" || base == "bash" {
		args = []string{"--login"}
	}

	cmd := exec.Command(resolvedShell, args...)
	cmd.Dir = resolvedCwd
	cmd.Env = append(os.Environ(), "TERM=xterm-256color", "COLORTERM=truecolor")

	ptx, err := pty.Start(cmd)
	if err != nil {
		return nil, "", "", err
	}

	return &unixPTY{cmd: cmd, ptx: ptx}, resolvedShell, resolvedCwd, nil
}

func (u *unixPTY) Read(p []byte) (int, error) {
	return u.ptx.Read(p)
}

func (u *unixPTY) Write(p []byte) (int, error) {
	return u.ptx.Write(p)
}

func (u *unixPTY) Resize(cols, rows uint16) error {
	return pty.Setsize(u.ptx, &pty.Winsize{
		Rows: rows,
		Cols: cols,
	})
}

func (u *unixPTY) Close() error {
	if u.ptx != nil {
		_ = u.ptx.Close()
	}
	if u.cmd != nil && u.cmd.Process != nil {
		_ = u.cmd.Process.Kill()
	}
	if u.cmd != nil {
		return u.cmd.Wait()
	}
	return nil
}
