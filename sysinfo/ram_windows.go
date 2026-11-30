//go:build windows

package sysinfo

import (
	"fmt"
	"unsafe"

	"golang.org/x/sys/windows"
)

type memoryStatusEx struct {
	dwLength                uint32
	dwMemoryLoad            uint32
	ullTotalPhys            uint64
	ullAvailPhys            uint64
	ullTotalPageFile        uint64
	ullAvailPageFile        uint64
	ullTotalVirtual         uint64
	ullAvailVirtual         uint64
	ullAvailExtendedVirtual uint64
}

var (
	modKernel32            = windows.NewLazySystemDLL("kernel32.dll")
	procGlobalMemoryStatus = modKernel32.NewProc("GlobalMemoryStatusEx")
)

// GetMemoryStats returns current Windows RAM usage via GlobalMemoryStatusEx.
func GetMemoryStats() (MemoryStats, error) {
	var mem memoryStatusEx
	mem.dwLength = uint32(unsafe.Sizeof(mem))
	ret, _, err := procGlobalMemoryStatus.Call(uintptr(unsafe.Pointer(&mem)))
	if ret == 0 {
		return MemoryStats{}, fmt.Errorf("GlobalMemoryStatusEx failed: %w", err)
	}
	var used uint64
	if mem.ullTotalPhys > mem.ullAvailPhys {
		used = mem.ullTotalPhys - mem.ullAvailPhys
	}
	return buildMemoryStats(mem.ullTotalPhys, used), nil
}
