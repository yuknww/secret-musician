package draw

import (
	cryptorand "crypto/rand"
	"errors"
	"math/rand/v2"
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

	// Use a fresh cryptographic stream per draw. Shuffle the write order as
	// well as recipients so database IDs do not identify the giver.
	var seed [32]byte
	cryptorand.Read(seed[:])
	rng := rand.New(rand.NewChaCha8(seed))
	givers := append([]int64(nil), userIDs...)
	shuffle := func(ids []int64) { rng.Shuffle(len(ids), func(i, j int) { ids[i], ids[j] = ids[j], ids[i] }) }
	shuffle(givers)
	forbidden := make(map[int64]map[int64]bool, n)
	for _, id := range givers {
		if _, ok := forbidden[id]; ok {
			return nil, ErrNoValidAssignment
		}
		forbidden[id] = map[int64]bool{id: true}
	}
	for _, ex := range exclusions {
		if forbidden[ex.A] != nil && forbidden[ex.B] != nil {
			forbidden[ex.A][ex.B] = true
			forbidden[ex.B][ex.A] = true
		}
	}

	// Rejection sampling gives each legal permutation equal probability
	// when the constraints are sparse. Never loop forever on impossible input.
	recipients := append([]int64(nil), userIDs...)
	pairs := make([]Pair, n)
attempts:
	for range 64 {
		shuffle(recipients)
		for i, g := range givers {
			if forbidden[g][recipients[i]] {
				continue attempts
			}
			pairs[i] = Pair{g, recipients[i]}
		}
		return pairs, nil
	}

	// Dense constraints: augmenting paths find a perfect matching if one
	// exists. This fallback guarantees feasibility, not uniform sampling.
	candidates := make(map[int64][]int64, n)
	for _, g := range givers {
		for _, r := range recipients {
			if !forbidden[g][r] {
				candidates[g] = append(candidates[g], r)
			}
		}
		if len(candidates[g]) == 0 {
			return nil, ErrNoValidAssignment
		}
		shuffle(candidates[g])
	}
	owner := make(map[int64]int64, n)
	var augment func(int64, map[int64]bool) bool
	augment = func(g int64, seen map[int64]bool) bool {
		for _, r := range candidates[g] {
			if seen[r] {
				continue
			}
			seen[r] = true
			if prev, taken := owner[r]; !taken || augment(prev, seen) {
				owner[r] = g
				return true
			}
		}
		return false
	}
	for _, g := range givers {
		if !augment(g, make(map[int64]bool)) {
			return nil, ErrNoValidAssignment
		}
	}
	for i, r := range recipients {
		pairs[i] = Pair{owner[r], r}
	}
	return pairs, nil
}

// CanSolve checks whether a valid assignment exists for the given users and exclusions.
func CanSolve(userIDs []int64, exclusions []Exclusion) error {
	_, err := Solve(userIDs, exclusions)
	return err
}
