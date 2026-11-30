package docker

import (
	"context"
	"testing"
)

func TestParseDockerPSJSON(t *testing.T) {
	input := `{"ID":"abc123456789","Names":"postgres-dev","Image":"postgres:16","State":"exited","Status":"Exited (0) 2 hours ago","Ports":"","RunningFor":"2 days ago"}
{"ID":"def987654321","Names":"/redis-cache","Image":"redis:7-alpine","State":"running","Status":"Up 3 hours","Ports":"0.0.0.0:6379->6379/tcp","RunningFor":"3 hours ago"}
`
	containers := parseDockerPSJSON(input)
	if len(containers) != 2 {
		t.Fatalf("expected 2 containers, got %d", len(containers))
	}
	// Running containers sort first
	if containers[0].Name != "redis-cache" || containers[0].State != "running" {
		t.Fatalf("expected redis-cache first, got %+v", containers[0])
	}
	if containers[1].Name != "postgres-dev" || containers[1].State != "exited" {
		t.Fatalf("expected postgres-dev second, got %+v", containers[1])
	}
}

func TestRunContainerActionValidation(t *testing.T) {
	if err := RunContainerAction(context.Background(), "exec", "abc123"); err == nil {
		t.Fatal("expected unsupported action error")
	}
	if err := RunContainerAction(context.Background(), "start", "abc; rm -rf /"); err == nil {
		t.Fatal("expected invalid container id error")
	}
}
