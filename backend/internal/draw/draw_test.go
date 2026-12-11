package draw

import "testing"

func TestSolveRespectsExclusionsAndDerangement(t *testing.T) {
	users := []int64{1, 2, 3, 4, 5, 6}
	exclusions := []Exclusion{
		{A: 1, B: 2},
		{A: 3, B: 4},
		{A: 5, B: 6},
	}

	for iter := 0; iter < 100; iter++ {
		pairs, err := Solve(users, exclusions)
		if err != nil {
			t.Fatalf("expected valid draw on iter %d, got error: %v", iter, err)
		}
		if len(pairs) != len(users) {
			t.Fatalf("expected %d pairs, got %d", len(users), len(pairs))
		}
		seenG := map[int64]bool{}
		seenR := map[int64]bool{}
		for _, p := range pairs {
			if p.GiverID == p.RecipientID {
				t.Fatalf("self-assignment detected: %d", p.GiverID)
			}
			for _, ex := range exclusions {
				if (p.GiverID == ex.A && p.RecipientID == ex.B) || (p.GiverID == ex.B && p.RecipientID == ex.A) {
					t.Fatalf("violated exclusion (%d,%d) with pair %+v", ex.A, ex.B, p)
				}
			}
			seenG[p.GiverID] = true
			seenR[p.RecipientID] = true
		}
		if len(seenG) != len(users) || len(seenR) != len(users) {
			t.Fatalf("not a valid bijection: givers=%d recipients=%d", len(seenG), len(seenR))
		}
	}
}

func TestSolveImpossibleExclusions(t *testing.T) {
	users := []int64{1, 2, 3}
	exclusions := []Exclusion{
		{A: 1, B: 2},
		{A: 1, B: 3},
	}
	if _, err := Solve(users, exclusions); err != ErrNoValidAssignment {
		t.Fatalf("expected ErrNoValidAssignment, got %v", err)
	}
}

func TestSolveTooFewParticipants(t *testing.T) {
	if _, err := Solve([]int64{1}, nil); err != ErrTooFewParticipants {
		t.Fatalf("expected ErrTooFewParticipants, got %v", err)
	}
}

// Compare existence and every returned assignment with a brute-force oracle
// for all undirected exclusion graphs on two through six players.
func TestAllSmallExclusionGraphs(t *testing.T) {
	for n := 2; n <= 6; n++ {
		ids := make([]int64, n)
		for i := range ids {
			ids[i] = int64(i + 1)
		}
		for mask := 0; mask < 1<<(n*(n-1)/2); mask++ {
			var exclusions []Exclusion
			var blocked [7][7]bool
			bit := 1
			for i := 1; i <= n; i++ {
				blocked[i][i] = true
				for j := i + 1; j <= n; j++ {
					if mask&bit != 0 {
						blocked[i][j], blocked[j][i] = true, true
						exclusions = append(exclusions, Exclusion{A: int64(i), B: int64(j)})
					}
					bit <<= 1
				}
			}
			var possible func(int, int) bool
			possible = func(giver, used int) bool {
				if giver > n {
					return true
				}
				for recipient := 1; recipient <= n; recipient++ {
					if !blocked[giver][recipient] && used&(1<<recipient) == 0 && possible(giver+1, used|(1<<recipient)) {
						return true
					}
				}
				return false
			}
			pairs, err := Solve(ids, exclusions)
			if !possible(1, 0) {
				if err != ErrNoValidAssignment {
					t.Fatalf("impossible graph n=%d mask=%d: %v", n, mask, err)
				}
				continue
			}
			if err != nil || len(pairs) != n {
				t.Fatalf("n=%d mask=%d: %v %v", n, mask, err, pairs)
			}
			var seenG, seenR [7]bool
			for _, p := range pairs {
				g, r := p.GiverID, p.RecipientID
				if g < 1 || g > int64(n) || r < 1 || r > int64(n) || seenG[g] || seenR[r] || blocked[g][r] {
					t.Fatalf("n=%d mask=%d: %v", n, mask, pairs)
				}
				seenG[g], seenR[r] = true, true
			}
		}
	}
}
