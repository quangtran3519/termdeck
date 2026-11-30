//go:build darwin

package sysinfo

import (
	"fmt"
	"os/exec"
	"strconv"
	"strings"
)

// GetMemoryStats returns current macOS RAM usage.
func GetMemoryStats() (MemoryStats, error) {
	totalOut, err := exec.Command("/usr/sbin/sysctl", "-n", "hw.memsize").Output()
	if err != nil {
		return MemoryStats{}, fmt.Errorf("sysctl hw.memsize failed: %w", err)
	}
	total, err := strconv.ParseUint(strings.TrimSpace(string(totalOut)), 10, 64)
	if err != nil {
		return MemoryStats{}, fmt.Errorf("parse hw.memsize: %w", err)
	}

	vmOut, err := exec.Command("/usr/bin/vm_stat").Output()
	if err != nil {
		return MemoryStats{}, fmt.Errorf("vm_stat failed: %w", err)
	}
	used, err := parseVMStat(string(vmOut))
	if err != nil {
		return MemoryStats{}, err
	}

	return buildMemoryStats(total, used), nil
}
