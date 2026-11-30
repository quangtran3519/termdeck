package sysinfo

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

// MemoryStats holds host RAM usage information.
type MemoryStats struct {
	TotalBytes  uint64  `json:"totalBytes"`
	UsedBytes   uint64  `json:"usedBytes"`
	FreeBytes   uint64  `json:"freeBytes"`
	UsedPercent float64 `json:"usedPercent"`
	TotalHuman  string  `json:"totalHuman"`
	UsedHuman   string  `json:"usedHuman"`
}

func buildMemoryStats(total, used uint64) MemoryStats {
	if used > total && total > 0 {
		used = total
	}
	var free uint64
	if total >= used {
		free = total - used
	}
	pct := 0.0
	if total > 0 {
		pct = math.Round((float64(used)/float64(total))*1000) / 10
	}
	return MemoryStats{
		TotalBytes:  total,
		UsedBytes:   used,
		FreeBytes:   free,
		UsedPercent: pct,
		TotalHuman:  formatBytes(total),
		UsedHuman:   formatBytes(used),
	}
}

func formatBytes(b uint64) string {
	const (
		kb = 1024.0
		mb = kb * 1024
		gb = mb * 1024
	)
	v := float64(b)
	switch {
	case v >= gb:
		return fmt.Sprintf("%.1fG", v/gb)
	case v >= mb:
		return fmt.Sprintf("%.0fM", v/mb)
	default:
		return fmt.Sprintf("%.0fK", v/kb)
	}
}

// parseVMStat parses macOS `vm_stat` output and returns used bytes matching Activity Monitor.
func parseVMStat(output string) (uint64, error) {
	var pageSize uint64 = 4096
	values := make(map[string]uint64)

	for _, raw := range strings.Split(output, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" {
			continue
		}
		if strings.Contains(line, "page size of") {
			fields := strings.Fields(line)
			for i, f := range fields {
				if f == "of" && i+1 < len(fields) {
					if ps, err := strconv.ParseUint(fields[i+1], 10, 64); err == nil && ps > 0 {
						pageSize = ps
					}
					break
				}
			}
			continue
		}
		idx := strings.Index(line, ":")
		if idx <= 0 {
			continue
		}
		key := strings.TrimSpace(strings.Trim(line[:idx], `"`))
		valStr := strings.TrimRight(strings.TrimSpace(line[idx+1:]), ".")
		if n, err := strconv.ParseUint(valStr, 10, 64); err == nil {
			values[key] = n
		}
	}

	wired := values["Pages wired down"]
	compressed := values["Pages occupied by compressor"]
	var usedPages uint64
	if anon, ok := values["Anonymous pages"]; ok {
		purgeable := values["Pages purgeable"]
		appPages := anon
		if appPages > purgeable {
			appPages -= purgeable
		}
		usedPages = appPages + wired + compressed
	} else {
		usedPages = values["Pages active"] + wired + compressed
	}

	if usedPages == 0 {
		return 0, fmt.Errorf("could not parse vm_stat pages")
	}
	return usedPages * pageSize, nil
}

// parseProcMeminfo parses Linux `/proc/meminfo` and returns total and used bytes.
func parseProcMeminfo(output string) (uint64, uint64, error) {
	values := make(map[string]uint64)
	for _, raw := range strings.Split(output, "\n") {
		idx := strings.Index(raw, ":")
		if idx <= 0 {
			continue
		}
		key := strings.TrimSpace(raw[:idx])
		fields := strings.Fields(raw[idx+1:])
		if len(fields) == 0 {
			continue
		}
		if kb, err := strconv.ParseUint(fields[0], 10, 64); err == nil {
			values[key] = kb * 1024
		}
	}
	total := values["MemTotal"]
	if total == 0 {
		return 0, 0, fmt.Errorf("MemTotal not found in /proc/meminfo")
	}
	avail, hasAvail := values["MemAvailable"]
	if !hasAvail {
		avail = values["MemFree"] + values["Buffers"] + values["Cached"]
	}
	var used uint64
	if total > avail {
		used = total - avail
	}
	return total, used, nil
}
