package sysinfo

import "testing"

func TestParseVMStat(t *testing.T) {
	sample := `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages active: 291240.
Pages wired down: 115195.
Pages purgeable: 20456.
Anonymous pages: 377193.
Pages occupied by compressor: 308884.
`
	used, err := parseVMStat(sample)
	if err != nil {
		t.Fatalf("parseVMStat failed: %v", err)
	}
	expected := uint64(377193-20456+115195+308884) * 16384
	if used != expected {
		t.Fatalf("expected %d bytes, got %d", expected, used)
	}
}

func TestParseProcMeminfo(t *testing.T) {
	sample := `MemTotal:       16384000 kB
MemFree:         2048000 kB
MemAvailable:    6144000 kB
`
	total, used, err := parseProcMeminfo(sample)
	if err != nil {
		t.Fatalf("parseProcMeminfo failed: %v", err)
	}
	if total != 16384000*1024 || used != (16384000-6144000)*1024 {
		t.Fatalf("unexpected total=%d used=%d", total, used)
	}
}

func TestGetMemoryStats(t *testing.T) {
	stats, err := GetMemoryStats()
	if err != nil {
		t.Fatalf("GetMemoryStats failed: %v", err)
	}
	if stats.TotalBytes == 0 || stats.UsedHuman == "" || stats.TotalHuman == "" {
		t.Fatalf("unexpected stats: %+v", stats)
	}
}
