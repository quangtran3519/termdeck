package claude

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"runtime"
	"time"
)

const (
	credentialsFileName = ".credentials.json"
	backupDirName       = "backups"
)

// Credentials represents the structure of ~/.claude/.credentials.json
type Credentials struct {
	ClaudeAiOauth ClaudeAiOauth `json:"claudeAiOauth"`
	McpOAuth      map[string]any `json:"mcpOAuth,omitempty"`
}

// ClaudeAiOauth holds the OAuth tokens for Claude AI
type ClaudeAiOauth struct {
	AccessToken         string   `json:"accessToken"`
	RefreshToken        string   `json:"refreshToken"`
	ExpiresAt           int64    `json:"expiresAt"`
	RefreshTokenExpiresAt int64  `json:"refreshTokenExpiresAt"`
	Scopes              []string `json:"scopes"`
	SubscriptionType    string   `json:"subscriptionType"`
	SubscriptionTypeSource string `json:"subscriptionTypeSource,omitempty"`
	RateLimitTier       string   `json:"rateLimitTier"`
}


// Status holds the current credential status information
type Status struct {
	LoggedIn          bool    `json:"loggedIn"`
	SubscriptionType  string  `json:"subscriptionType"`
	RateLimitTier     string  `json:"rateLimitTier"`
	ExpiresAt         int64   `json:"expiresAt"`
	ExpiresAtHuman    string  `json:"expiresAtHuman"`
	IsExpired         bool    `json:"isExpired"`
	RefreshTokenLeft  bool    `json:"refreshTokenLeft"`
	RefreshTokenHuman string  `json:"refreshTokenHuman"`
}

// claudeDir returns the path to ~/.claude/
func claudeDir() (string, error) {
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		return filepath.Join(home, ".claude"), nil
	}
	u, err := user.Current()
	if err != nil {
		return "", fmt.Errorf("cannot get current user: %w", err)
	}
	return filepath.Join(u.HomeDir, ".claude"), nil
}

// credentialsPath returns the path to ~/.claude/.credentials.json
func credentialsPath() (string, error) {
	dir, err := claudeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, credentialsFileName), nil
}

// ReadCredentials reads and parses the credentials file
func ReadCredentials() (*Credentials, error) {
	path, err := credentialsPath()
	if err != nil {
		return nil, err
	}

	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("cannot read credentials file: %w", err)
	}

	var creds Credentials
	if err := json.Unmarshal(data, &creds); err != nil {
		return nil, fmt.Errorf("cannot parse credentials file: %w", err)
	}

	return &creds, nil
}

// WriteCredentials writes credentials to the file atomically (write to .tmp, then rename)
func WriteCredentials(creds *Credentials) error {
	path, err := credentialsPath()
	if err != nil {
		return err
	}

	data, err := json.MarshalIndent(creds, "", "  ")
	if err != nil {
		return fmt.Errorf("cannot marshal credentials: %w", err)
	}

	tmpPath := path + ".tmp"
	if err := os.WriteFile(tmpPath, data, 0600); err != nil {
		return fmt.Errorf("cannot write credentials file: %w", err)
	}

	if err := os.Rename(tmpPath, path); err != nil {
		return fmt.Errorf("cannot rename credentials file: %w", err)
	}

	return nil
}

// BackupCredentials creates a timestamped backup of the current credentials
func BackupCredentials() (string, error) {
	path, err := credentialsPath()
	if err != nil {
		return "", err
	}

	data, err := os.ReadFile(path)
	if err != nil {
		return "", fmt.Errorf("cannot read credentials for backup: %w", err)
	}

	dir, err := claudeDir()
	if err != nil {
		return "", err
	}
	backupDir := filepath.Join(dir, backupDirName)
	if err := os.MkdirAll(backupDir, 0700); err != nil {
		return "", fmt.Errorf("cannot create backup directory: %w", err)
	}

	timestamp := time.Now().Format("20060102-150405")
	backupPath := filepath.Join(backupDir, fmt.Sprintf(".claude.json.backup.%s", timestamp))

	if err := os.WriteFile(backupPath, data, 0600); err != nil {
		return "", fmt.Errorf("cannot write backup: %w", err)
	}

	return backupPath, nil
}


// GetStatus returns the current credential status
func GetStatus() (*Status, error) {
	creds, err := ReadCredentials()
	if err != nil {
		return &Status{LoggedIn: false}, nil
	}

	now := time.Now().UnixMilli()
	expiresAt := creds.ClaudeAiOauth.ExpiresAt
	refreshExpiresAt := creds.ClaudeAiOauth.RefreshTokenExpiresAt

	return &Status{
		LoggedIn:          true,
		SubscriptionType:  creds.ClaudeAiOauth.SubscriptionType,
		RateLimitTier:     creds.ClaudeAiOauth.RateLimitTier,
		ExpiresAt:         expiresAt,
		ExpiresAtHuman:    time.UnixMilli(expiresAt).Format("2006-01-02 15:04:05"),
		IsExpired:         now > expiresAt,
		RefreshTokenLeft:  now < refreshExpiresAt,
		RefreshTokenHuman: time.UnixMilli(refreshExpiresAt).Format("2006-01-02 15:04:05"),
	}, nil
}

// ImportAndActivate reads credentials from a JSON file and writes to
// ~/.claude/.credentials.json and macOS Keychain. Returns the backup path and status.
func ImportAndActivate(jsonData string) (map[string]interface{}, error) {
	var creds Credentials
	if err := json.Unmarshal([]byte(jsonData), &creds); err != nil {
		return nil, fmt.Errorf("invalid credentials JSON: %w", err)
	}

	// Validate basic structure
	if creds.ClaudeAiOauth.AccessToken == "" && creds.ClaudeAiOauth.RefreshToken == "" {
		return nil, fmt.Errorf("credentials must contain accessToken or refreshToken")
	}

	// Backup current credentials
	backupPath := ""
	path, _ := credentialsPath()
	if _, err := os.Stat(path); err == nil {
		p, err := BackupCredentials()
		if err != nil {
			return nil, fmt.Errorf("backup failed (continuing anyway): %w", err)
		}
		backupPath = p
	}

	result := map[string]interface{}{
		"backup": backupPath,
	}

	// Write credentials to file
	if err := WriteCredentials(&creds); err != nil {
		return nil, fmt.Errorf("cannot write credentials: %w", err)
	}

	// Write to macOS Keychain so Claude CLI picks it up on macOS.
	if runtime.GOOS == "darwin" {
		if keychainErr := WriteToKeychain(&creds); keychainErr != nil {
			result["keychainError"] = keychainErr.Error()
		} else {
			result["keychainWritten"] = true
		}
	} else {
		result["keychainSkipped"] = true
	}

	// Clear old session files so Claude CLI creates a new session
	if err := ClearSessions(); err != nil {
		result["sessionClearError"] = err.Error()
	}

	return result, nil
}

// ClearSessions removes old session key files so Claude CLI starts fresh
func ClearSessions() error {
	dir, err := claudeDir()
	if err != nil {
		return err
	}
	sessionsDir := filepath.Join(dir, "sessions")
	if _, err := os.Stat(sessionsDir); os.IsNotExist(err) {
		return nil
	}
	return os.RemoveAll(sessionsDir)
}

// WriteToKeychain writes credentials JSON to macOS Keychain so Claude CLI picks them up.
// Claude Code CLI on macOS reads from Keychain service "Claude Code-credentials".
func WriteToKeychain(creds *Credentials) error {
	if runtime.GOOS != "darwin" {
		return nil
	}
	data, err := json.Marshal(creds)
	if err != nil {
		return fmt.Errorf("cannot marshal credentials for keychain: %w", err)
	}

	u, err := user.Current()
	if err != nil {
		return fmt.Errorf("cannot get current user: %w", err)
	}

	// Use 'security add-generic-password' to write to Keychain
	// -U: update if exists (or create new)
	// -s: service name
	// -a: account name (username)
	// -w: password/secret data
	// -T: allowed application
	cmd := exec.Command("security", "add-generic-password",
		"-U",
		"-s", "Claude Code-credentials",
		"-a", u.Username,
		"-T", "/usr/bin/security",
		"-w", string(data),
	)

	if output, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("keychain write failed: %w (output: %s)", err, string(output))
	}
	return nil
}

// ReadFromKeychain reads credentials from macOS Keychain.
// The security command returns hex-encoded data, so we decode it first.
func ReadFromKeychain() (*Credentials, error) {
	if runtime.GOOS != "darwin" {
		return nil, fmt.Errorf("keychain is only supported on macOS")
	}
	u, err := user.Current()
	if err != nil {
		return nil, fmt.Errorf("cannot get current user: %w", err)
	}

	cmd := exec.Command("security", "find-generic-password",
		"-a", u.Username,
		"-s", "Claude Code-credentials",
		"-w",
	)

	output, err := cmd.CombinedOutput()
	if err != nil {
		return nil, fmt.Errorf("keychain read failed: %w (output: %s)", err, string(output))
	}

	hexStr := string(bytes.TrimSpace(output))
	if hexStr == "" {
		return nil, fmt.Errorf("keychain returned empty data")
	}

	// Decode hex-encoded keychain data
	jsonData, err := hex.DecodeString(hexStr)
	if err != nil {
		// Fallback: if not hex-encoded, try as plain JSON
		jsonData = []byte(hexStr)
	}

	var creds Credentials
	if err := json.Unmarshal(jsonData, &creds); err != nil {
		return nil, fmt.Errorf("cannot parse keychain data: %w", err)
	}

	return &creds, nil
}
