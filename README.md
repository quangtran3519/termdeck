# TermDeck

Multi-session terminal workspace for managing **Shell**, **Claude Code**, and **Antigravity (`agy`)** sessions side-by-side on **macOS**, **Windows**, and **Ubuntu**.

## Features

- **Multi-Session AI & Shell Workspace**: Launch, rename, filter, duplicate, and split `Shell`, `Claude`, and `Antigravity` sessions in single, split-column, split-row, or 2×2 grid layouts.
- **Native Package Manager Integration**:
  - **macOS**: Homebrew (`brew list`, search, install, upgrade, uninstall)
  - **Ubuntu / Debian**: `apt` / `dpkg-query` (or Linuxbrew if installed) + 1-click *Run in Terminal*
  - **Windows**: `winget` (`winget list`, search, install, upgrade, uninstall)
- **Claude Auth Manager**: Inspect token status and import credentials JSON (`~/.claude/.credentials.json` on all OSes + Keychain sync on macOS).

## Building from Source

### Prerequisites
- Go 1.24+
- Node.js 20+
- Wails CLI v2: `go install github.com/wailsapp/wails/v2/cmd/wails@latest`

### macOS
```bash
wails build
```

### Windows (10/11 with ConPTY + WebView2)
```powershell
wails build -platform windows/amd64
```

### Ubuntu (22.04 / 24.04)
Install GTK3 and WebKit2GTK development headers:
```bash
sudo apt-get update
sudo apt-get install -y libgtk-3-dev libwebkit2gtk-4.1-dev build-essential
wails build -platform linux/amd64 -tags webkit2_41
```
*(On older Ubuntu 20.04/22.04 using `libwebkit2gtk-4.0-dev`, omit `-tags webkit2_41`.)*
