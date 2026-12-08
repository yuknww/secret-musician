package draw

import (
	"crypto/rand"
	"errors"
	"math/big"
)

var (
	ErrTooFewParticipants = errors.New("для жеребьёвки нужно минимум 2 участника")
	ErrNoValidAssignment  = errors.New("невозможно составить пары с текущими исключениями — ослабьте ограничения")
)

type Pair struct {
	GiverID     int64
	RecipientID int64
}

type Exclusion struct {
	A int64
	B int64
}

// Solve produces a randomized derangement where no participant gifts to themselves
// and no bilateral exclusion pair (A, B) is matched in either direction.
func Solve(userIDs []int64, exclusions []Exclusion) ([]Pair, error) {
	n := len(userIDs)
	if n < 2 {
		return nil, ErrTooFewParticipants
	}

	forbidden := make(map[int64]map[int64]bool, n)
	for _, id := range userIDs {
		forbidden[id] = map[int64]bool{id: true}
	}
	for _, ex := range exclusions {
		if m, ok := forbidden[ex.A]; ok {
			m[ex.B] = true
		}
		if m, ok := forbidden[ex.B]; ok {
			m[ex.A] = true
		}
	}

	// Build candidate list for each giver, shuffled with crypto/rand for unbiased results
	candidates := make(map[int64][]int64, n)
	for _, g := range userIDs {
		var list []int64
		for _, r := range userIDs {
			if !forbidden[g][r] {
				list = append(list, r)
			}
		}
		if len(list) == 0 {
			return nil, ErrNoValidAssignment
		}
		shuffle(list)
		candidates[g] = list
	}

	// Order givers randomly first so ties in MRV heuristic break randomly
	givers := make([]int64, n)
	copy(givers, userIDs)
	shuffle(givers)

	assigned := make(map[int64]int64, n)
	usedRecipient := make(map[int64]bool, n)
	unassigned := make(map[int64]bool, n)
	for _, g := range givers {
		unassigned[g] = true
	}

	// MRV backtracking with bounded step budget (handles even dense graphs cleanly)
	steps := 0
	const maxSteps = 200000

	var backtrack func() bool
	backtrack = func() bool {
		if len(unassigned) == 0 {
			return true
		}
		steps++
		if steps > maxSteps {
			return false
		}

		// Pick unassigned giver with Minimum Remaining Values (fewest available recipients)
		var bestGiver int64
		bestCount := n + 1
		for _, g := range givers {
			if !unassigned[g] {
				continue
			}
			cnt := 0
			for _, r := range candidates[g] {
				if !usedRecipient[r] {
					cnt++
				}
			}
			if cnt == 0 {
				return false
			}
			if cnt < bestCount {
				bestCount = cnt
				bestGiver = g
				if cnt == 1 {
					break
				}
			}
		}

		delete(unassigned, bestGiver)
		for _, r := range candidates[bestGiver] {
			if usedRecipient[r] {
				continue
			}
			assigned[bestGiver] = r
			usedRecipient[r] = true
			if backtrack() {
				return true
			}
			delete(assigned, bestGiver)
			delete(usedRecipient, r)
		}
		unassigned[bestGiver] = true
		return false
	}

	if !backtrack() {
		return nil, ErrNoValidAssignment
	}

	res := make([]Pair, 0, n)
	for _, g := range userIDs {
		res = append(res, Pair{GiverID: g, RecipientID: assigned[g]})
	}
	return res, nil
}

// CanSolve checks whether a valid assignment exists for the given users and exclusions.
func CanSolve(userIDs []int64, exclusions []Exclusion) error {
	_, err := Solve(userIDs, exclusions)
	return err
}

func shuffle(s []int64) {
	for i := len(s) - 1; i > 0; i-- {
		nBig, err := rand.Int(rand.Reader, big.NewInt(int64(i+1)))
		if err != nil {
			continue
		}
		j := int(nBig.Int64())
		s[i], s[j] = s[j], s[i]
	}
}
