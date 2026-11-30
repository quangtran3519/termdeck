package notify

import "testing"

func TestDetectAttentionOSCAndBell(t *testing.T) {
	// Window title OSC ending with \x07 must NOT trigger bell attention.
	if ev, ok := DetectAttention([]byte("\x1b]0;zsh — termdeck\x07prompt % "), false); ok {
		t.Fatalf("window title OSC should not trigger attention, got %+v", ev)
	}

	// ConEmu progress OSC 9;4;... must NOT trigger notification.
	if ev, ok := DetectAttention([]byte("\x1b]9;4;1;50\x07"), false); ok {
		t.Fatalf("progress OSC 9;4 should not trigger attention, got %+v", ev)
	}

	// OSC 9 notification
	ev, ok := DetectAttention([]byte("\x1b]9;Build finished\x07"), false)
	if !ok || ev.Reason != "osc" || ev.Message != "Build finished" {
		t.Fatalf("expected OSC 9 notification, got ok=%v ev=%+v", ok, ev)
	}

	// OSC 777 notification
	ev, ok = DetectAttention([]byte("\x1b]777;notify;Claude;Needs approval\x1b\\"), false)
	if !ok || ev.Title != "Claude" || ev.Message != "Needs approval" {
		t.Fatalf("expected OSC 777 notification, got ok=%v ev=%+v", ok, ev)
	}

	// Standalone BEL
	ev, ok = DetectAttention([]byte("done\x07"), false)
	if !ok || ev.Reason != "bell" {
		t.Fatalf("expected bell notification, got ok=%v ev=%+v", ok, ev)
	}

	// Agent approval prompt
	ev, ok = DetectAttention([]byte("\x1b[33mDo you want to proceed? [y/n]\x1b[0m"), true)
	if !ok || ev.Reason != "prompt" {
		t.Fatalf("expected prompt notification for agent, got ok=%v ev=%+v", ok, ev)
	}

	// Regular shell text should not trigger agent prompt heuristic
	if ev, ok := DetectAttention([]byte("Do you want to proceed?"), false); ok {
		t.Fatalf("non-agent shell should not trigger prompt heuristic, got %+v", ev)
	}
}
