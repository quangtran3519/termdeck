package brew

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"os"
	"os/exec"
	"regexp"
	"sort"
	"strings"
	"sync"
)

// Kind identifies whether a Homebrew package is a formula or a cask.
type Kind string

const (
	KindFormula Kind = "formula"
	KindCask    Kind = "cask"
)

// Status describes Homebrew availability on the host.
type Status struct {
	Available bool   `json:"available"`
	Path      string `json:"path"`
	Version   string `json:"version"`
	Error     string `json:"error,omitempty"`
}

// BrewPackage represents an installed or searchable Homebrew package.
type BrewPackage struct {
	Name    string `json:"name"`
	Version string `json:"version"`
	Kind    Kind   `json:"kind"`
}

// SearchResult holds matching formulae and casks from `brew search`.
type SearchResult struct {
	Formulae []BrewPackage `json:"formulae"`
	Casks    []BrewPackage `json:"casks"`
}

var validPackageName = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9._/@+-]*$`)

// FindBrew locates the brew binary, checking common macOS locations beyond minimal GUI PATH.
func FindBrew() (string, error) {
	if p, err := exec.LookPath("brew"); err == nil {
		return p, nil
	}
	candidates := []string{
		"/opt/homebrew/bin/brew",
		"/usr/local/bin/brew",
		"/home/linuxbrew/.linuxbrew/bin/brew",
	}
	for _, c := range candidates {
		if info, err := os.Stat(c); err == nil && !info.IsDir() {
			return c, nil
		}
	}
	return "", fmt.Errorf("homebrew (brew) not found in PATH or standard locations")
}

func brewEnv() []string {
	extra := "/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
	env := os.Environ()
	out := make([]string, 0, len(env)+2)
	hasPath := false
	for _, kv := range env {
		if strings.HasPrefix(kv, "PATH=") {
			hasPath = true
			cur := strings.TrimPrefix(kv, "PATH=")
			out = append(out, "PATH="+extra+":"+cur)
		} else {
			out = append(out, kv)
		}
	}
	if !hasPath {
		out = append(out, "PATH="+extra)
	}
	out = append(out, "HOMEBREW_NO_COLOR=1", "HOMEBREW_NO_EMOJI=1")
	return out
}

func runBrewOutput(ctx context.Context, brewPath string, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, brewPath, args...)
	cmd.Env = brewEnv()
	out, err := cmd.CombinedOutput()
	if err != nil {
		return string(out), fmt.Errorf("brew %s failed: %w (%s)", strings.Join(args, " "), err, strings.TrimSpace(string(out)))
	}
	return string(out), nil
}

// GetStatus checks if Homebrew is installed and reports its version.
func GetStatus(ctx context.Context) Status {
	brewPath, err := FindBrew()
	if err != nil {
		return Status{Available: false, Error: err.Error()}
	}
	out, err := runBrewOutput(ctx, brewPath, "--version")
	if err != nil {
		return Status{Available: true, Path: brewPath, Error: err.Error()}
	}
	firstLine := strings.TrimSpace(strings.Split(out, "\n")[0])
	return Status{
		Available: true,
		Path:      brewPath,
		Version:   firstLine,
	}
}

// ListInstalled returns installed Homebrew formulae and casks via `brew list`.
func ListInstalled(ctx context.Context) ([]BrewPackage, error) {
	brewPath, err := FindBrew()
	if err != nil {
		return nil, err
	}

	formulaOut, err := runBrewOutput(ctx, brewPath, "list", "--formula", "--versions")
	if err != nil {
		return nil, err
	}
	caskOut, err := runBrewOutput(ctx, brewPath, "list", "--cask", "--versions")
	if err != nil {
		return nil, err
	}

	pkgs := append(parseBrewListOutput(formulaOut, KindFormula), parseBrewListOutput(caskOut, KindCask)...)
	sort.Slice(pkgs, func(i, j int) bool {
		if pkgs[i].Name == pkgs[j].Name {
			return pkgs[i].Kind < pkgs[j].Kind
		}
		return pkgs[i].Name < pkgs[j].Name
	})
	return pkgs, nil
}

// Search searches Homebrew formulae and casks matching query.
func Search(ctx context.Context, query string) (SearchResult, error) {
	q := strings.TrimSpace(query)
	if q == "" {
		return SearchResult{Formulae: []BrewPackage{}, Casks: []BrewPackage{}}, nil
	}
	if !validPackageName.MatchString(q) {
		return SearchResult{}, fmt.Errorf("invalid search query %q", q)
	}

	brewPath, err := FindBrew()
	if err != nil {
		return SearchResult{}, err
	}

	out, err := runBrewOutput(ctx, brewPath, "search", q)
	if err != nil && !strings.Contains(out, "==>") {
		// `brew search` exits non-zero when no formulae/casks match.
		if strings.Contains(out, "No formulae or casks found") {
			return SearchResult{Formulae: []BrewPackage{}, Casks: []BrewPackage{}}, nil
		}
		return SearchResult{}, err
	}

	return parseBrewSearchOutput(out), nil
}

// RunAction executes `brew install|upgrade|uninstall` and streams output lines.
func RunAction(ctx context.Context, action, name string, kind Kind, onLine func(string)) error {
	switch action {
	case "install", "upgrade", "uninstall":
	default:
		return fmt.Errorf("unsupported brew action: %s", action)
	}

	pkg := strings.TrimSpace(name)
	if !validPackageName.MatchString(pkg) {
		return fmt.Errorf("invalid package name: %q", name)
	}

	brewPath, err := FindBrew()
	if err != nil {
		return err
	}

	args := []string{action}
	if kind == KindCask {
		args = append(args, "--cask")
	} else if kind == KindFormula {
		args = append(args, "--formula")
	}
	args = append(args, pkg)

	cmd := exec.CommandContext(ctx, brewPath, args...)
	cmd.Env = brewEnv()

	pr, pw := io.Pipe()
	cmd.Stdout = pw
	cmd.Stderr = pw

	if err := cmd.Start(); err != nil {
		_ = pw.Close()
		_ = pr.Close()
		return fmt.Errorf("failed to start brew %s: %w", action, err)
	}

	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		scanner := bufio.NewScanner(pr)
		scanner.Buffer(make([]byte, 0, 64*1024), 512*1024)
		for scanner.Scan() {
			if onLine != nil {
				onLine(scanner.Text())
			}
		}
	}()

	waitErr := cmd.Wait()
	_ = pw.Close()
	wg.Wait()
	_ = pr.Close()

	if waitErr != nil {
		return fmt.Errorf("brew %s %s failed: %w", action, pkg, waitErr)
	}
	return nil
}

func parseBrewListOutput(output string, kind Kind) []BrewPackage {
	lines := strings.Split(output, "\n")
	pkgs := make([]BrewPackage, 0, len(lines))
	for _, line := range lines {
		fields := strings.Fields(line)
		if len(fields) == 0 {
			continue
		}
		version := ""
		if len(fields) > 1 {
			version = strings.Join(fields[1:], ", ")
		}
		pkgs = append(pkgs, BrewPackage{
			Name:    fields[0],
			Version: version,
			Kind:    kind,
		})
	}
	return pkgs
}

func parseBrewSearchOutput(output string) SearchResult {
	res := SearchResult{
		Formulae: []BrewPackage{},
		Casks:    []BrewPackage{},
	}
	var section Kind
	for _, rawLine := range strings.Split(output, "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" {
			continue
		}
		if strings.HasPrefix(line, "==> Formulae") {
			section = KindFormula
			continue
		}
		if strings.HasPrefix(line, "==> Casks") {
			section = KindCask
			continue
		}
		if strings.HasPrefix(line, "==>") || strings.HasPrefix(line, "Error:") {
			section = ""
			continue
		}
		if section == "" {
			continue
		}
		for _, name := range strings.Fields(line) {
			pkg := BrewPackage{Name: name, Kind: section}
			if section == KindFormula {
				res.Formulae = append(res.Formulae, pkg)
			} else {
				res.Casks = append(res.Casks, pkg)
			}
		}
	}
	return res
}
