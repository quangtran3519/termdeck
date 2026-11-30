package brew

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"os"
	"os/exec"
	"regexp"
	"runtime"
	"sort"
	"strings"
	"sync"
)

// Kind identifies whether a package is a formula, cask, winget, or apt package.
type Kind string

const (
	KindFormula Kind = "formula"
	KindCask    Kind = "cask"
	KindWinget  Kind = "winget"
	KindApt     Kind = "apt"
)

// Status describes package manager availability on the host.
type Status struct {
	Available bool   `json:"available"`
	Manager   string `json:"manager"`
	Path      string `json:"path"`
	Version   string `json:"version"`
	Error     string `json:"error,omitempty"`
}

// BrewPackage represents an installed or searchable package.
type BrewPackage struct {
	Name    string `json:"name"`
	Version string `json:"version"`
	Kind    Kind   `json:"kind"`
}

// SearchResult holds matching formulae and casks (or winget/apt packages).
type SearchResult struct {
	Formulae []BrewPackage `json:"formulae"`
	Casks    []BrewPackage `json:"casks"`
}

var validPackageName = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9._/@+-]*$`)

// FindBrew locates the brew binary, checking common macOS and Linuxbrew locations.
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

func findWinget() (string, error) {
	if p, err := exec.LookPath("winget"); err == nil {
		return p, nil
	}
	return "", fmt.Errorf("winget not found in PATH")
}

func findApt() (string, error) {
	if p, err := exec.LookPath("apt-get"); err == nil {
		return p, nil
	}
	return "", fmt.Errorf("apt-get not found in PATH")
}

func detectManager() string {
	switch runtime.GOOS {
	case "windows":
		return "winget"
	case "linux":
		if _, err := FindBrew(); err == nil {
			return "brew"
		}
		if _, err := findApt(); err == nil {
			return "apt"
		}
		return "brew"
	default:
		return "brew"
	}
}

func brewEnv() []string {
	sep := string(os.PathListSeparator)
	extra := strings.Join([]string{
		"/opt/homebrew/bin",
		"/opt/homebrew/sbin",
		"/usr/local/bin",
		"/home/linuxbrew/.linuxbrew/bin",
		"/usr/bin",
		"/bin",
		"/usr/sbin",
		"/sbin",
	}, sep)

	env := os.Environ()
	out := make([]string, 0, len(env)+2)
	hasPath := false
	for _, kv := range env {
		if strings.HasPrefix(kv, "PATH=") || (runtime.GOOS == "windows" && strings.EqualFold(kv[:min(5, len(kv))], "PATH=")) {
			hasPath = true
			cur := kv[5:]
			if runtime.GOOS == "windows" {
				out = append(out, "PATH="+cur)
			} else {
				out = append(out, "PATH="+extra+sep+cur)
			}
		} else {
			out = append(out, kv)
		}
	}
	if !hasPath && runtime.GOOS != "windows" {
		out = append(out, "PATH="+extra)
	}
	out = append(out, "HOMEBREW_NO_COLOR=1", "HOMEBREW_NO_EMOJI=1", "DEBIAN_FRONTEND=noninteractive")
	return out
}

func runCmdOutput(ctx context.Context, bin string, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, bin, args...)
	cmd.Env = brewEnv()
	out, err := cmd.CombinedOutput()
	if err != nil {
		return string(out), fmt.Errorf("%s %s failed: %w (%s)", bin, strings.Join(args, " "), err, strings.TrimSpace(string(out)))
	}
	return string(out), nil
}

// GetStatus checks package manager availability and reports its version.
func GetStatus(ctx context.Context) Status {
	switch detectManager() {
	case "winget":
		wingetPath, err := findWinget()
		if err != nil {
			return Status{Available: false, Manager: "winget", Error: err.Error()}
		}
		out, err := runCmdOutput(ctx, wingetPath, "--version")
		if err != nil {
			return Status{Available: true, Manager: "winget", Path: wingetPath, Error: err.Error()}
		}
		firstLine := strings.TrimSpace(strings.Split(out, "\n")[0])
		return Status{
			Available: true,
			Manager:   "winget",
			Path:      wingetPath,
			Version:   "winget " + firstLine,
		}

	case "apt":
		aptPath, err := findApt()
		if err != nil {
			return Status{Available: false, Manager: "apt", Error: err.Error()}
		}
		out, err := runCmdOutput(ctx, aptPath, "--version")
		if err != nil {
			return Status{Available: true, Manager: "apt", Path: aptPath, Error: err.Error()}
		}
		firstLine := strings.TrimSpace(strings.Split(out, "\n")[0])
		return Status{
			Available: true,
			Manager:   "apt",
			Path:      aptPath,
			Version:   firstLine,
		}

	default:
		brewPath, err := FindBrew()
		if err != nil {
			return Status{Available: false, Manager: "brew", Error: err.Error()}
		}
		out, err := runCmdOutput(ctx, brewPath, "--version")
		if err != nil {
			return Status{Available: true, Manager: "brew", Path: brewPath, Error: err.Error()}
		}
		firstLine := strings.TrimSpace(strings.Split(out, "\n")[0])
		return Status{
			Available: true,
			Manager:   "brew",
			Path:      brewPath,
			Version:   firstLine,
		}
	}
}

// ListInstalled returns installed packages via brew, apt (Ubuntu/Debian), or winget (Windows).
func ListInstalled(ctx context.Context) ([]BrewPackage, error) {
	switch detectManager() {
	case "winget":
		wingetPath, err := findWinget()
		if err != nil {
			return nil, err
		}
		out, err := runCmdOutput(ctx, wingetPath, "list", "--disable-interactivity")
		if err != nil {
			return nil, err
		}
		pkgs := parseWingetTable(out, KindWinget)
		sortPackages(pkgs)
		return pkgs, nil

	case "apt":
		out, err := runCmdOutput(ctx, "dpkg-query", "-W", "-f=${Package}\t${Version}\t${db:Status-Abbrev}\n")
		if err != nil {
			return nil, err
		}
		pkgs := parseDpkgQueryOutput(out)
		sortPackages(pkgs)
		return pkgs, nil

	default:
		brewPath, err := FindBrew()
		if err != nil {
			return nil, err
		}
		formulaOut, err := runCmdOutput(ctx, brewPath, "list", "--formula", "--versions")
		if err != nil {
			return nil, err
		}
		caskOut, err := runCmdOutput(ctx, brewPath, "list", "--cask", "--versions")
		if err != nil {
			return nil, err
		}
		pkgs := append(parseBrewListOutput(formulaOut, KindFormula), parseBrewListOutput(caskOut, KindCask)...)
		sortPackages(pkgs)
		return pkgs, nil
	}
}

// Search searches packages matching query.
func Search(ctx context.Context, query string) (SearchResult, error) {
	q := strings.TrimSpace(query)
	if q == "" {
		return SearchResult{Formulae: []BrewPackage{}, Casks: []BrewPackage{}}, nil
	}
	if !validPackageName.MatchString(q) {
		return SearchResult{}, fmt.Errorf("invalid search query %q", q)
	}

	switch detectManager() {
	case "winget":
		wingetPath, err := findWinget()
		if err != nil {
			return SearchResult{}, err
		}
		out, err := runCmdOutput(ctx, wingetPath, "search", q, "--disable-interactivity")
		if err != nil && !strings.Contains(out, "---") {
			if strings.Contains(out, "No package found") {
				return SearchResult{Formulae: []BrewPackage{}, Casks: []BrewPackage{}}, nil
			}
			return SearchResult{}, err
		}
		return SearchResult{
			Formulae: parseWingetTable(out, KindWinget),
			Casks:    []BrewPackage{},
		}, nil

	case "apt":
		out, err := runCmdOutput(ctx, "apt-cache", "search", q)
		if err != nil {
			return SearchResult{}, err
		}
		return SearchResult{
			Formulae: parseAptSearchOutput(out),
			Casks:    []BrewPackage{},
		}, nil

	default:
		brewPath, err := FindBrew()
		if err != nil {
			return SearchResult{}, err
		}
		out, err := runCmdOutput(ctx, brewPath, "search", q)
		if err != nil && !strings.Contains(out, "==>") {
			if strings.Contains(out, "No formulae or casks found") {
				return SearchResult{Formulae: []BrewPackage{}, Casks: []BrewPackage{}}, nil
			}
			return SearchResult{}, err
		}
		return parseBrewSearchOutput(out), nil
	}
}

// RunAction executes install|upgrade|uninstall and streams output lines.
func RunAction(ctx context.Context, action, name string, kind Kind, onLine func(string)) error {
	switch action {
	case "install", "upgrade", "uninstall":
	default:
		return fmt.Errorf("unsupported package action: %s", action)
	}

	pkg := strings.TrimSpace(name)
	if !validPackageName.MatchString(pkg) {
		return fmt.Errorf("invalid package name: %q", name)
	}

	var binPath string
	var args []string
	var err error

	switch detectManager() {
	case "winget":
		binPath, err = findWinget()
		if err != nil {
			return err
		}
		args = []string{action, "--id", pkg, "--exact", "--disable-interactivity"}
		if action == "install" || action == "upgrade" {
			args = append(args, "--accept-package-agreements", "--accept-source-agreements")
		}

	case "apt":
		aptAction := action
		if action == "uninstall" {
			aptAction = "remove"
		} else if action == "upgrade" {
			aptAction = "install"
		}
		aptArgs := []string{"apt-get", aptAction, "-y", pkg}
		if os.Geteuid() == 0 {
			binPath = "apt-get"
			args = aptArgs[1:]
		} else if pkexecPath, pErr := exec.LookPath("pkexec"); pErr == nil {
			binPath = pkexecPath
			args = aptArgs
		} else if sudoPath, sErr := exec.LookPath("sudo"); sErr == nil {
			binPath = sudoPath
			args = append([]string{"-n"}, aptArgs...)
		} else {
			return fmt.Errorf("root permission required; use 'Run in Terminal' to run sudo apt-get %s -y %s", aptAction, pkg)
		}

	default:
		binPath, err = FindBrew()
		if err != nil {
			return err
		}
		args = []string{action}
		if kind == KindCask {
			args = append(args, "--cask")
		} else if kind == KindFormula {
			args = append(args, "--formula")
		}
		args = append(args, pkg)
	}

	cmd := exec.CommandContext(ctx, binPath, args...)
	cmd.Env = brewEnv()

	pr, pw := io.Pipe()
	cmd.Stdout = pw
	cmd.Stderr = pw

	if err := cmd.Start(); err != nil {
		_ = pw.Close()
		_ = pr.Close()
		return fmt.Errorf("failed to start %s %s: %w", binPath, action, err)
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
		return fmt.Errorf("%s %s failed: %w", action, pkg, waitErr)
	}
	return nil
}

func sortPackages(pkgs []BrewPackage) {
	sort.Slice(pkgs, func(i, j int) bool {
		if pkgs[i].Name == pkgs[j].Name {
			return pkgs[i].Kind < pkgs[j].Kind
		}
		return pkgs[i].Name < pkgs[j].Name
	})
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

func parseDpkgQueryOutput(output string) []BrewPackage {
	lines := strings.Split(output, "\n")
	pkgs := make([]BrewPackage, 0, len(lines))
	for _, line := range lines {
		if strings.TrimSpace(line) == "" {
			continue
		}
		parts := strings.Split(line, "\t")
		if len(parts) < 2 {
			continue
		}
		if len(parts) >= 3 && !strings.HasPrefix(strings.TrimSpace(parts[2]), "ii") {
			continue
		}
		pkgs = append(pkgs, BrewPackage{
			Name:    strings.TrimSpace(parts[0]),
			Version: strings.TrimSpace(parts[1]),
			Kind:    KindApt,
		})
	}
	return pkgs
}

func parseAptSearchOutput(output string) []BrewPackage {
	lines := strings.Split(output, "\n")
	pkgs := make([]BrewPackage, 0, len(lines))
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		idx := strings.Index(line, " - ")
		if idx <= 0 {
			continue
		}
		name := strings.TrimSpace(line[:idx])
		desc := strings.TrimSpace(line[idx+3:])
		if name == "" {
			continue
		}
		pkgs = append(pkgs, BrewPackage{
			Name:    name,
			Version: desc,
			Kind:    KindApt,
		})
		if len(pkgs) >= 60 {
			break
		}
	}
	return pkgs
}

// parseWingetTable parses `winget list` / `winget search` output after the dashed separator line.
func parseWingetTable(output string, kind Kind) []BrewPackage {
	lines := strings.Split(strings.ReplaceAll(output, "\r\n", "\n"), "\n")
	headerIdx := -1
	for i, line := range lines {
		trimmed := strings.TrimSpace(line)
		if len(trimmed) >= 10 && strings.Trim(trimmed, "-") == "" {
			headerIdx = i
			break
		}
	}
	if headerIdx <= 0 {
		return []BrewPackage{}
	}

	header := lines[headerIdx-1]
	idCol := strings.Index(header, "Id")
	verCol := strings.Index(header, "Version")

	pkgs := make([]BrewPackage, 0)
	for _, raw := range lines[headerIdx+1:] {
		if strings.TrimSpace(raw) == "" {
			continue
		}
		var id, version string
		if idCol >= 0 && len(raw) > idCol {
			endID := len(raw)
			if verCol > idCol && len(raw) > verCol {
				endID = verCol
			}
			id = strings.TrimSpace(raw[idCol:endID])
			if verCol >= 0 && len(raw) > verCol {
				rest := strings.Fields(raw[verCol:])
				if len(rest) > 0 {
					version = rest[0]
				}
			}
		} else {
			fields := strings.Fields(raw)
			if len(fields) >= 2 {
				id = fields[1]
				if len(fields) >= 3 {
					version = fields[2]
				}
			}
		}
		if id != "" {
			pkgs = append(pkgs, BrewPackage{
				Name:    id,
				Version: version,
				Kind:    kind,
			})
		}
	}
	return pkgs
}
