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
