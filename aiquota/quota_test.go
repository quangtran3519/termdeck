package aiquota

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestFormatHelpers(t *testing.T) {
	if got := formatClaudeTier("max", "default_claude_max_5x"); got != "Max 5x" {
		t.Fatalf("expected Max 5x, got %q", got)
	}
	if got := formatTokenCount(1_250_000); got != "1.2M" && got != "1.3M" {
		t.Fatalf("unexpected token count formatting: %q", got)
	}
	if got := formatDurationShort(3*time.Hour + 15*time.Minute); got != "3h 15m" {
		t.Fatalf("expected 3h 15m, got %q", got)
	}
}

func TestParseClaudeJSONLUsage(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "session.jsonl")
	now := time.Now().UTC().Format(time.RFC3339Nano)
	old := time.Now().Add(-48 * time.Hour).UTC().Format(time.RFC3339Nano)
	content := `{"timestamp":"` + now + `","message":{"usage":{"input_tokens":100,"output_tokens":50}}}
{"timestamp":"` + old + `","message":{"usage":{"input_tokens":999,"output_tokens":999}}}
`
	if err := os.WriteFile(p, []byte(content), 0600); err != nil {
		t.Fatal(err)
	}

	reqs, toks := parseClaudeJSONLUsage(p, time.Now().Add(-24*time.Hour))
	if reqs != 1 || toks != 150 {
		t.Fatalf("expected 1 req / 150 tokens, got %d / %d", reqs, toks)
	}
}
