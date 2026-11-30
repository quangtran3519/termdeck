package notify

import (
	"fmt"
	"os"
	"os/exec"
	"regexp"
	"runtime"
	"strings"
)

var (
	osc777Re = regexp.MustCompile(`\x1b\]777;notify;([^;\x07\x1b]*);([^\x07\x1b]*)(?:\x07|\x1b\\)`)
	osc9Re   = regexp.MustCompile(`\x1b\]9;([^\x07\x1b]+)(?:\x07|\x1b\\)`)
	osc99Re  = regexp.MustCompile(`\x1b\]99;[^;]*;([^\x07\x1b]+)(?:\x07|\x1b\\)`)
	anyOSCRe = regexp.MustCompile(`\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)`)
	ansiCSI  = regexp.MustCompile(`\x1b\[[0-9;?]*[ -/]*[@-~]`)
)

var agentPromptPhrases = []string{
	"do you want to proceed",
	"allow this tool",
	"allow once",
	"approve this",
	"waiting for your input",
	"waiting for input",
	"press enter to continue",
	"confirmation required",
	"[y/n]",
	"(y/n)",
}

// AttentionEvent describes a terminal event that requires the user's attention.
type AttentionEvent struct {
	Reason  string `json:"reason"` // "osc" | "bell" | "prompt" | "exit"
	Title   string `json:"title"`
	Message string `json:"message"`
}

// DetectAttention inspects a raw PTY output chunk for OSC notifications, BEL, or agent approval prompts.
func DetectAttention(chunk []byte, isAgent bool) (AttentionEvent, bool) {
	if len(chunk) == 0 {
		return AttentionEvent{}, false
	}
	raw := string(chunk)

	// 1. OSC 777: \x1b]777;notify;title;body\x07
	if m := osc777Re.FindStringSubmatch(raw); len(m) == 3 {
		title := sanitizeText(m[1])
		body := sanitizeText(m[2])
		if title == "" {
			title = "Terminal notification"
		}
		if body == "" {
			body = "Needs your attention"
		}
		return AttentionEvent{Reason: "osc", Title: title, Message: body}, true
	}

	// 2. OSC 9: \x1b]9;body\x07 (ignore ConEmu/Windows Terminal progress sequences 9;4;...)
	if m := osc9Re.FindStringSubmatch(raw); len(m) == 2 {
		payload := strings.TrimSpace(m[1])
		if !strings.HasPrefix(payload, "4;") && payload != "" {
			return AttentionEvent{
				Reason:  "osc",
				Title:   "Terminal notification",
				Message: sanitizeText(payload),
			}, true
		}
	}

	// 3. OSC 99 (Kitty notification protocol): \x1b]99;meta;body\x07
	if m := osc99Re.FindStringSubmatch(raw); len(m) == 2 {
		body := sanitizeText(m[1])
		if body != "" {
			return AttentionEvent{
				Reason:  "osc",
				Title:   "Terminal notification",
				Message: body,
			}, true
		}
	}

	// 4. Standalone BEL (\x07) after stripping all OSC sequences so window-title OSCs don't false-trigger.
	withoutOSC := anyOSCRe.ReplaceAllString(raw, "")
	if strings.ContainsRune(withoutOSC, '\x07') {
		return AttentionEvent{
			Reason:  "bell",
			Title:   "Attention needed",
			Message: "Terminal bell triggered",
		}, true
	}

	// 5. Interactive approval/input prompts for AI agent sessions (Claude / Antigravity).
	if isAgent {
		clean := strings.ToLower(stripANSI(withoutOSC))
		for _, phrase := range agentPromptPhrases {
			if strings.Contains(clean, phrase) {
				return AttentionEvent{
					Reason:  "prompt",
					Title:   "Waiting for input",
					Message: "Agent is waiting for your approval or response",
				}, true
			}
		}
	}

	return AttentionEvent{}, false
}

// SendOSNotification delivers a native desktop notification on macOS, Ubuntu/Linux, or Windows.
func SendOSNotification(title, body string) error {
	cleanTitle := sanitizeText(title)
	cleanBody := sanitizeText(body)
	if cleanTitle == "" {
		cleanTitle = "TermDeck"
	}
	if cleanBody == "" {
		cleanBody = "Needs your attention"
	}

	switch runtime.GOOS {
	case "darwin":
		script := `display notification (system attribute "TERMDECK_BODY") with title (system attribute "TERMDECK_TITLE") sound name "Glass"`
		cmd := exec.Command("/usr/bin/osascript", "-e", script)
		cmd.Env = append(os.Environ(),
			"TERMDECK_TITLE="+cleanTitle,
			"TERMDECK_BODY="+cleanBody,
		)
		if out, err := cmd.CombinedOutput(); err != nil {
			return fmt.Errorf("osascript notification failed: %w (%s)", err, strings.TrimSpace(string(out)))
		}
		return nil

	case "linux":
		bin, err := exec.LookPath("notify-send")
		if err != nil {
			return nil
		}
		cmd := exec.Command(bin, "--app-name=TermDeck", cleanTitle, cleanBody)
		if out, err := cmd.CombinedOutput(); err != nil {
			return fmt.Errorf("notify-send failed: %w (%s)", err, strings.TrimSpace(string(out)))
		}
		return nil

	case "windows":
		psScript := `
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$t = [System.Security.SecurityElement]::Escape($env:TERMDECK_TITLE)
$b = [System.Security.SecurityElement]::Escape($env:TERMDECK_BODY)
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml("<toast><visual><binding template='ToastText02'><text id='1'>$t</text><text id='2'>$b</text></binding></visual></toast>")
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('TermDeck').Show($toast)
`
		cmd := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", psScript)
		cmd.Env = append(os.Environ(),
			"TERMDECK_TITLE="+cleanTitle,
			"TERMDECK_BODY="+cleanBody,
		)
		if out, err := cmd.CombinedOutput(); err != nil {
			return fmt.Errorf("windows toast failed: %w (%s)", err, strings.TrimSpace(string(out)))
		}
		return nil

	default:
		return nil
	}
}

func stripANSI(s string) string {
	return ansiCSI.ReplaceAllString(s, "")
}

func sanitizeText(s string) string {
	s = strings.ReplaceAll(s, "\r", " ")
	s = strings.ReplaceAll(s, "\n", " ")
	s = strings.TrimSpace(s)
	if len(s) > 160 {
		s = s[:157] + "..."
	}
	return s
}
