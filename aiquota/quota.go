package aiquota

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"termdeck/claude"
	"termdeck/terminal"
)

// ProviderQuota holds authentication, plan, and local usage/quota metrics for an AI tool.
type ProviderQuota struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Status      string `json:"status"` // "active" | "expired" | "offline"
	Plan        string `json:"plan"`
	QuotaLabel  string `json:"quotaLabel"`
	Detail      string `json:"detail"`
	UsedPercent int    `json:"usedPercent"` // 0..100, or -1 if N/A
	Requests24h int    `json:"requests24h"`
	Tokens24h   int64  `json:"tokens24h"`
	CanImport   bool   `json:"canImport"`
}

// GetAllQuotas collects status & local quota/usage info for Claude, Antigravity, Codex, and Gemini CLI.
func GetAllQuotas() []ProviderQuota {
	home, _ := os.UserHomeDir()
	return []ProviderQuota{
		getClaudeQuota(home),
		getAntigravityQuota(home),
		getCodexQuota(home),
		getGeminiCLIQuota(home),
	}
}

func getClaudeQuota(home string) ProviderQuota {
	q := ProviderQuota{
		ID:          "claude",
		Name:        "Claude",
		Status:      "offline",
		Plan:        "Not signed in",
		QuotaLabel:  "No credentials",
		UsedPercent: -1,
		CanImport:   true,
	}

	status, err := claude.GetStatus()
	if err != nil || status == nil || !status.LoggedIn {
		return q
	}

	plan := formatClaudeTier(status.SubscriptionType, status.RateLimitTier)
	reqs, toks := scanClaudeUsage24h(filepath.Join(home, ".claude", "projects"))

	q.Plan = plan
	q.Requests24h = reqs
	q.Tokens24h = toks

	if status.IsExpired {
		q.Status = "expired"
		q.QuotaLabel = "Token expired"
		q.UsedPercent = 100
		if status.ExpiresAtHuman != "" {
			q.Detail = "Expired " + status.ExpiresAtHuman
		}
		return q
	}

	q.Status = "active"
	nowMs := time.Now().UnixMilli()
	remMs := status.ExpiresAt - nowMs
	if remMs > 0 {
		rem := time.Duration(remMs) * time.Millisecond
		q.QuotaLabel = formatDurationShort(rem) + " token left"
		// OAuth access token lifetime is typically 8h; estimate remaining fraction.
		const windowMs = int64(8 * time.Hour / time.Millisecond)
		pct := int(100 - (remMs*100)/windowMs)
		if pct < 0 {
			pct = 0
		}
		if pct > 100 {
			pct = 100
		}
		q.UsedPercent = pct
	} else {
		q.QuotaLabel = "Active session"
		q.UsedPercent = 0
	}

	if toks > 0 {
		q.Detail = fmt.Sprintf("%s tokens (%d msgs) / 24h", formatTokenCount(toks), reqs)
	} else if status.ExpiresAtHuman != "" {
		q.Detail = "Expires " + status.ExpiresAtHuman
	}
	return q
}

func getAntigravityQuota(home string) ProviderQuota {
	q := ProviderQuota{
		ID:          "antigravity",
		Name:        "Antigravity",
		Status:      "offline",
		Plan:        "Not installed",
		QuotaLabel:  "CLI not found",
		UsedPercent: -1,
	}

	cliPath, err := terminal.FindAgentCLI(terminal.KindAntigravity)
	agyDir := filepath.Join(home, ".gemini", "antigravity-cli")
	dirExists := false
	if info, statErr := os.Stat(agyDir); statErr == nil && info.IsDir() {
		dirExists = true
	}

	if err != nil && !dirExists {
		return q
	}

	q.Status = "active"
	q.Plan = readAntigravityModel(filepath.Join(agyDir, "settings.json"))
	if q.Plan == "" {
		q.Plan = "Connected"
	}

	prompts24h := countRecentJSONLLines(filepath.Join(agyDir, "history.jsonl"), 24*time.Hour)
	convCount := countEntries(filepath.Join(agyDir, "conversations"))
	q.Requests24h = prompts24h

	if prompts24h > 0 {
		q.QuotaLabel = fmt.Sprintf("%d prompts / 24h", prompts24h)
	} else if convCount > 0 {
		q.QuotaLabel = fmt.Sprintf("%d conversations", convCount)
	} else {
		q.QuotaLabel = "Ready"
	}

	if convCount > 0 {
		q.Detail = fmt.Sprintf("%d saved conversations", convCount)
	} else if cliPath != "" {
		q.Detail = cliPath
	}
	return q
}

func getCodexQuota(home string) ProviderQuota {
	q := ProviderQuota{
		ID:          "codex",
		Name:        "Codex",
		Status:      "offline",
		Plan:        "Not connected",
		QuotaLabel:  "Not configured",
		UsedPercent: -1,
	}

	codexDir := filepath.Join(home, ".codex")
	authPath := filepath.Join(codexDir, "auth.json")
	_, authErr := os.Stat(authPath)
	_, binErr := exec.LookPath("codex")
	hasEnv := os.Getenv("OPENAI_API_KEY") != ""

	if authErr != nil && binErr != nil && !hasEnv {
		return q
	}

	if authErr == nil {
		q.Status = "active"
		q.Plan = "OAuth / Auth"
	} else if hasEnv {
		q.Status = "active"
		q.Plan = "API key"
	} else {
		q.Status = "offline"
		q.Plan = "CLI installed"
		q.QuotaLabel = "Sign in required"
		return q
	}

	sessions24h := countRecentFiles(filepath.Join(codexDir, "sessions"), 24*time.Hour)
	q.Requests24h = sessions24h
	if sessions24h > 0 {
		q.QuotaLabel = fmt.Sprintf("%d sessions / 24h", sessions24h)
	} else {
		q.QuotaLabel = "Ready"
	}
	q.Detail = "OpenAI Codex"
	return q
}

func getGeminiCLIQuota(home string) ProviderQuota {
	q := ProviderQuota{
		ID:          "gemini",
		Name:        "Gemini CLI",
		Status:      "offline",
		Plan:        "Not connected",
		QuotaLabel:  "Not configured",
		UsedPercent: -1,
	}

	oauthPath := filepath.Join(home, ".gemini", "oauth_creds.json")
	_, oauthErr := os.Stat(oauthPath)
	_, binErr := exec.LookPath("gemini")
	hasEnv := os.Getenv("GEMINI_API_KEY") != "" || os.Getenv("GOOGLE_API_KEY") != ""

	if oauthErr != nil && binErr != nil && !hasEnv {
		return q
	}

	if oauthErr == nil {
		q.Status = "active"
		q.Plan = "Google OAuth"
		q.QuotaLabel = "Connected"
		q.Detail = "~/.gemini/oauth_creds.json"
	} else if hasEnv {
		q.Status = "active"
		q.Plan = "API key"
		q.QuotaLabel = "Environment key"
		q.Detail = "GEMINI_API_KEY"
	} else {
		q.Status = "offline"
		q.Plan = "CLI installed"
		q.QuotaLabel = "Sign in required"
	}
	return q
}

func formatClaudeTier(subType, tier string) string {
	t := strings.ToLower(tier)
	switch {
	case strings.Contains(t, "max_20x"):
		return "Max 20x"
	case strings.Contains(t, "max_5x"):
		return "Max 5x"
	case strings.Contains(t, "max"):
		return "Max"
	case strings.Contains(t, "pro"):
		return "Pro"
	case strings.Contains(t, "team"):
		return "Team"
	case strings.Contains(t, "enterprise"):
		return "Enterprise"
	}
	if subType != "" {
		return strings.ToUpper(subType[:1]) + subType[1:]
	}
	return "Claude"
}

func formatDurationShort(d time.Duration) string {
	if d < time.Minute {
		return "<1m"
	}
	h := int(d.Hours())
	m := int(d.Minutes()) % 60
	if h >= 24 {
		days := h / 24
		remH := h % 24
		return fmt.Sprintf("%dd %dh", days, remH)
	}
	if h > 0 {
		return fmt.Sprintf("%dh %dm", h, m)
	}
	return fmt.Sprintf("%dm", m)
}

func formatTokenCount(n int64) string {
	switch {
	case n >= 1_000_000:
		return fmt.Sprintf("%.1fM", float64(n)/1_000_000)
	case n >= 1_000:
		return fmt.Sprintf("%.1fk", float64(n)/1_000)
	default:
		return fmt.Sprintf("%d", n)
	}
}

func readAntigravityModel(settingsPath string) string {
	data, err := os.ReadFile(settingsPath)
	if err != nil {
		return ""
	}
	var m map[string]any
	if err := json.Unmarshal(data, &m); err != nil {
		return ""
	}
	for _, key := range []string{"model", "defaultModel", "selectedModel"} {
		if v, ok := m[key].(string); ok && strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

func countEntries(dir string) int {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return 0
	}
	return len(entries)
}

func countRecentFiles(root string, window time.Duration) int {
	cutoff := time.Now().Add(-window)
	count := 0
	_ = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		if info, statErr := d.Info(); statErr == nil && info.ModTime().After(cutoff) {
			count++
		}
		return nil
	})
	return count
}

func countRecentJSONLLines(path string, window time.Duration) int {
	f, err := os.Open(path)
	if err != nil {
		return 0
	}
	defer f.Close()

	cutoff := time.Now().Add(-window)
	count := 0
	scanner := bufio.NewScanner(f)
	scanner.Buffer(make([]byte, 0, 64*1024), 512*1024)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var obj map[string]any
		if json.Unmarshal([]byte(line), &obj) != nil {
			continue
		}
		if ts, ok := parseAnyTimestamp(obj); ok {
			if ts.After(cutoff) {
				count++
			}
		}
	}
	return count
}

func parseAnyTimestamp(obj map[string]any) (time.Time, bool) {
	for _, k := range []string{"timestamp", "createdAt", "created_at", "time"} {
		raw, exists := obj[k]
		if !exists {
			continue
		}
		switch v := raw.(type) {
		case string:
			if t, err := time.Parse(time.RFC3339Nano, v); err == nil {
				return t, true
			}
			if t, err := time.Parse(time.RFC3339, v); err == nil {
				return t, true
			}
		case float64:
			if v > 1e12 {
				return time.UnixMilli(int64(v)), true
			}
			if v > 1e9 {
				return time.Unix(int64(v), 0), true
			}
		}
	}
	return time.Time{}, false
}

func scanClaudeUsage24h(projectsDir string) (int, int64) {
	cutoff := time.Now().Add(-24 * time.Hour)
	type fileEntry struct {
		path string
		mod  time.Time
	}
	var recent []fileEntry

	_ = filepath.WalkDir(projectsDir, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(d.Name(), ".jsonl") {
			return nil
		}
		if info, statErr := d.Info(); statErr == nil && info.ModTime().After(cutoff) {
			recent = append(recent, fileEntry{path: path, mod: info.ModTime()})
		}
		return nil
	})

	sort.Slice(recent, func(i, j int) bool {
		return recent[i].mod.After(recent[j].mod)
	})
	if len(recent) > 20 {
		recent = recent[:20]
	}

	var reqs int
	var tokens int64
	for _, fe := range recent {
		r, t := parseClaudeJSONLUsage(fe.path, cutoff)
		reqs += r
		tokens += t
	}
	return reqs, tokens
}

func parseClaudeJSONLUsage(path string, cutoff time.Time) (int, int64) {
	f, err := os.Open(path)
	if err != nil {
		return 0, 0
	}
	defer f.Close()

	var reqs int
	var tokens int64
	scanner := bufio.NewScanner(f)
	scanner.Buffer(make([]byte, 0, 64*1024), 2*1024*1024)
	for scanner.Scan() {
		line := scanner.Bytes()
		if !strings.Contains(string(line), `"usage"`) {
			continue
		}
		var rec struct {
			Timestamp string `json:"timestamp"`
			Message   struct {
				Usage struct {
					InputTokens         int64 `json:"input_tokens"`
					OutputTokens        int64 `json:"output_tokens"`
					CacheReadInput      int64 `json:"cache_read_input_tokens"`
					CacheCreationInput  int64 `json:"cache_creation_input_tokens"`
				} `json:"usage"`
			} `json:"message"`
		}
		if json.Unmarshal(line, &rec) != nil {
			continue
		}
		if rec.Timestamp != "" {
			if ts, err := time.Parse(time.RFC3339Nano, rec.Timestamp); err == nil && ts.Before(cutoff) {
				continue
			}
		}
		u := rec.Message.Usage
		sum := u.InputTokens + u.OutputTokens + u.CacheReadInput + u.CacheCreationInput
		if sum > 0 {
			reqs++
			tokens += sum
		}
	}
	return reqs, tokens
}
