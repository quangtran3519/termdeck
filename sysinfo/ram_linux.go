//go:build linux

package sysinfo

import (
	"fmt"
	"os"
)

// GetMemoryStats returns current Linux/Ubuntu RAM usage from /proc/meminfo.
func GetMemoryStats() (MemoryStats, error) {
	data, err := os.ReadFile("/proc/meminfo")
	if err != nil {
		return MemoryStats{}, fmt.Errorf("read /proc/meminfo: %w", err)
	}
	total, used, err := parseProcMeminfo(string(data))
	if err != nil {
		return MemoryStats{}, err
	}
	return buildMemoryStats(total, used), nil
}
