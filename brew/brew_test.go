package brew

import (
	"context"
	"testing"
)

func TestParseBrewListOutput(t *testing.T) {
	input := "git 2.46.0\nbrotli 1.1.0 1.2.0\n\ngh 2.102.0\n"
	pkgs := parseBrewListOutput(input, KindFormula)
	if len(pkgs) != 3 {
		t.Fatalf("expected 3 packages, got %d", len(pkgs))
	}
	if pkgs[0].Name != "git" || pkgs[0].Version != "2.46.0" || pkgs[0].Kind != KindFormula {
		t.Fatalf("unexpected first package: %+v", pkgs[0])
	}
	if pkgs[1].Name != "brotli" || pkgs[1].Version != "1.1.0, 1.2.0" {
		t.Fatalf("unexpected multi-version package: %+v", pkgs[1])
	}
}

func TestParseBrewSearchOutput(t *testing.T) {
	input := `==> Formulae
ripgrep    ripgrep-all
ugrep

==> Casks
raycast    rectangle
`
	res := parseBrewSearchOutput(input)
	if len(res.Formulae) != 3 {
		t.Fatalf("expected 3 formulae, got %d (%+v)", len(res.Formulae), res.Formulae)
	}
	if len(res.Casks) != 2 {
		t.Fatalf("expected 2 casks, got %d (%+v)", len(res.Casks), res.Casks)
	}
	if res.Formulae[1].Name != "ripgrep-all" || res.Formulae[1].Kind != KindFormula {
		t.Fatalf("unexpected formula: %+v", res.Formulae[1])
	}
	if res.Casks[0].Name != "raycast" || res.Casks[0].Kind != KindCask {
		t.Fatalf("unexpected cask: %+v", res.Casks[0])
	}
}

func TestParseWingetTable(t *testing.T) {
	input := `Name                  Id                     Version  Source
---------------------------------------------------------------
Git                   Git.Git                2.47.1   winget
BurntSushi ripgrep    BurntSushi.ripgrep     14.1.1   winget
`
	pkgs := parseWingetTable(input, KindWinget)
	if len(pkgs) != 2 {
		t.Fatalf("expected 2 winget packages, got %d", len(pkgs))
	}
	if pkgs[0].Name != "Git.Git" || pkgs[0].Version != "2.47.1" || pkgs[0].Kind != KindWinget {
		t.Fatalf("unexpected first winget package: %+v", pkgs[0])
	}
	if pkgs[1].Name != "BurntSushi.ripgrep" || pkgs[1].Version != "14.1.1" {
		t.Fatalf("unexpected second winget package: %+v", pkgs[1])
	}
}

func TestParseDpkgAndAptSearch(t *testing.T) {
	dpkgOut := "git\t1:2.43.0-1\tii \nremoved-pkg\t1.0\trc \nripgrep\t14.1.0\tii \n"
	pkgs := parseDpkgQueryOutput(dpkgOut)
	if len(pkgs) != 2 {
		t.Fatalf("expected 2 installed apt packages, got %d", len(pkgs))
	}
	if pkgs[0].Name != "git" || pkgs[0].Kind != KindApt {
		t.Fatalf("unexpected first apt pkg: %+v", pkgs[0])
	}

	searchOut := "ripgrep - recursively searches directories for a regex pattern\nugrep - faster grep\n"
	found := parseAptSearchOutput(searchOut)
	if len(found) != 2 || found[0].Name != "ripgrep" {
		t.Fatalf("unexpected apt search results: %+v", found)
	}
}

func TestRunActionValidation(t *testing.T) {
	if err := RunAction(context.Background(), "rm", "git", KindFormula, nil); err == nil {
		t.Fatal("expected unsupported action error")
	}
	if err := RunAction(context.Background(), "install", "git; rm -rf /", KindFormula, nil); err == nil {
		t.Fatal("expected invalid package name error")
	}
}
