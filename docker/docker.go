package docker

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"regexp"
	"runtime"
	"sort"
	"strings"
)

// Container represents a Docker container from `docker ps -a`.
type Container struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Image   string `json:"image"`
	State   string `json:"state"`
	Status  string `json:"status"`
	Ports   string `json:"ports"`
	Created string `json:"created"`
}

// EngineStatus describes Docker Engine availability and its containers.
type EngineStatus struct {
	Available    bool        `json:"available"`
	Running      bool        `json:"running"`
	Path         string      `json:"path"`
	Version      string      `json:"version"`
	Error        string      `json:"error,omitempty"`
	RunningCount int         `json:"runningCount"`
	TotalCount   int         `json:"totalCount"`
	Containers   []Container `json:"containers"`
}

var validContainerRef = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_.-]*$`)

// FindDocker locates the docker binary across macOS, Linux/Ubuntu, and Windows.
func FindDocker() (string, error) {
	if p, err := exec.LookPath("docker"); err == nil {
		return p, nil
	}
	var candidates []string
	if runtime.GOOS == "windows" {
		candidates = []string{
			`C:\Program Files\Docker\Docker\resources\bin\docker.exe`,
		}
	} else {
		candidates = []string{
			"/usr/local/bin/docker",
			"/opt/homebrew/bin/docker",
			"/Applications/Docker.app/Contents/Resources/bin/docker",
			"/usr/bin/docker",
		}
	}
	for _, c := range candidates {
		if info, err := os.Stat(c); err == nil && !info.IsDir() {
			return c, nil
		}
	}
	return "", fmt.Errorf("docker CLI not found")
}

func dockerEnv() []string {
	if runtime.GOOS == "windows" {
		return os.Environ()
	}
	extra := "/usr/local/bin:/opt/homebrew/bin:/Applications/Docker.app/Contents/Resources/bin:/usr/bin:/bin"
	env := os.Environ()
	out := make([]string, 0, len(env)+1)
	hasPath := false
	for _, kv := range env {
		if strings.HasPrefix(kv, "PATH=") {
			hasPath = true
			out = append(out, "PATH="+extra+":"+strings.TrimPrefix(kv, "PATH="))
		} else {
			out = append(out, kv)
		}
	}
	if !hasPath {
		out = append(out, "PATH="+extra)
	}
	return out
}

// Inspect checks Docker Engine health and returns all containers.
func Inspect(ctx context.Context) EngineStatus {
	dockerPath, err := FindDocker()
	if err != nil {
		return EngineStatus{
			Available:  false,
			Running:    false,
			Error:      "Docker CLI not installed",
			Containers: []Container{},
		}
	}

	psCmd := exec.CommandContext(ctx, dockerPath, "ps", "-a", "--no-trunc=false", "--format", "{{json .}}")
	psCmd.Env = dockerEnv()
	out, err := psCmd.CombinedOutput()
	if err != nil {
		msg := strings.TrimSpace(string(out))
		if strings.Contains(strings.ToLower(msg), "cannot connect to the docker daemon") ||
			strings.Contains(strings.ToLower(msg), "is the docker daemon running") ||
			strings.Contains(strings.ToLower(msg), "error during connect") {
			msg = "Docker daemon is not running"
		}
		if msg == "" {
			msg = err.Error()
		}
		return EngineStatus{
			Available:  true,
			Running:    false,
			Path:       dockerPath,
			Error:      msg,
			Containers: []Container{},
		}
	}

	containers := parseDockerPSJSON(string(out))
	runningCount := 0
	for _, c := range containers {
		if strings.EqualFold(c.State, "running") {
			runningCount++
		}
	}

	verCmd := exec.CommandContext(ctx, dockerPath, "version", "--format", "{{.Server.Version}}")
	verCmd.Env = dockerEnv()
	verOut, _ := verCmd.Output()
	version := strings.TrimSpace(string(verOut))

	return EngineStatus{
		Available:    true,
		Running:      true,
		Path:         dockerPath,
		Version:      version,
		RunningCount: runningCount,
		TotalCount:   len(containers),
		Containers:   containers,
	}
}

// RunContainerAction runs start, stop, restart, or rm on a container.
func RunContainerAction(ctx context.Context, action, containerID string) error {
	id := strings.TrimSpace(containerID)
	if !validContainerRef.MatchString(id) {
		return fmt.Errorf("invalid container id: %q", containerID)
	}

	var args []string
	switch action {
	case "start":
		args = []string{"start", id}
	case "stop":
		args = []string{"stop", id}
	case "restart":
		args = []string{"restart", id}
	case "remove":
		args = []string{"rm", "-f", id}
	default:
		return fmt.Errorf("unsupported docker action: %s", action)
	}

	dockerPath, err := FindDocker()
	if err != nil {
		return err
	}

	cmd := exec.CommandContext(ctx, dockerPath, args...)
	cmd.Env = dockerEnv()
	out, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("docker %s %s failed: %w (%s)", action, id, err, strings.TrimSpace(string(out)))
	}
	return nil
}

type dockerPSLine struct {
	ID         string `json:"ID"`
	Names      string `json:"Names"`
	Image      string `json:"Image"`
	State      string `json:"State"`
	Status     string `json:"Status"`
	Ports      string `json:"Ports"`
	RunningFor string `json:"RunningFor"`
}

func parseDockerPSJSON(output string) []Container {
	lines := strings.Split(strings.ReplaceAll(output, "\r\n", "\n"), "\n")
	containers := make([]Container, 0, len(lines))
	for _, raw := range lines {
		line := strings.TrimSpace(raw)
		if line == "" || !strings.HasPrefix(line, "{") {
			continue
		}
		var row dockerPSLine
		if err := json.Unmarshal([]byte(line), &row); err != nil {
			continue
		}
		containers = append(containers, Container{
			ID:      row.ID,
			Name:    strings.TrimPrefix(row.Names, "/"),
			Image:   row.Image,
			State:   strings.ToLower(row.State),
			Status:  row.Status,
			Ports:   row.Ports,
			Created: row.RunningFor,
		})
	}
	sort.Slice(containers, func(i, j int) bool {
		iRun := containers[i].State == "running"
		jRun := containers[j].State == "running"
		if iRun != jRun {
			return iRun
		}
		return containers[i].Name < containers[j].Name
	})
	return containers
}
