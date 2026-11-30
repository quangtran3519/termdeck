//go:build !windows

package terminal

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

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

func enrichedUnixEnv() []string {
	home, _ := os.UserHomeDir()
	extraDirs := []string{"/opt/homebrew/bin", "/opt/homebrew/sbin", "/usr/local/bin", "/home/linuxbrew/.linuxbrew/bin"}
	if home != "" {
		extraDirs = append([]string{
			filepath.Join(home, ".local", "bin"),
			filepath.Join(home, ".npm-global", "bin"),
		}, extraDirs...)
	}
	extraPrefix := strings.Join(extraDirs, ":")

	env := os.Environ()
	out := make([]string, 0, len(env)+3)
	hasPath := false
	for _, kv := range env {
		if strings.HasPrefix(kv, "PATH=") {
			hasPath = true
			out = append(out, "PATH="+extraPrefix+":"+strings.TrimPrefix(kv, "PATH="))
		} else {
			out = append(out, kv)
		}
	}
	if !hasPath {
		out = append(out, "PATH="+extraPrefix+":/usr/bin:/bin")
	}
	out = append(out, "TERM=xterm-256color", "COLORTERM=truecolor")
	return out
}

func startPTY(shell, cwd, initialCmd string) (ptyBackend, string, string, error) {
	resolvedShell := defaultShell(shell)
	resolvedCwd := defaultCwd(cwd)

	base := filepath.Base(resolvedShell)
	var args []string
	if strings.TrimSpace(initialCmd) != "" {
		cmdLine := fmt.Sprintf("%s; exec %s", initialCmd, quotePosixSingle(resolvedShell))
		if base == "zsh" || base == "bash" {
			cmdLine = fmt.Sprintf("%s; exec %s -l", initialCmd, quotePosixSingle(resolvedShell))
			args = []string{"-il", "-c", cmdLine}
		} else {
			args = []string{"-i", "-c", cmdLine}
		}
	} else if base == "zsh" || base == "bash" {
		args = []string{"--login"}
	}

	cmd := exec.Command(resolvedShell, args...)
	cmd.Dir = resolvedCwd
	cmd.Env = enrichedUnixEnv()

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
