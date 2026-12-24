package apispec

import (
	"bytes"
	"os"
	"testing"
)

// TestContractFileUpToDate fails when docs/api-contract.json has drifted
// from the registry. Regenerate with `make apispec`.
func TestContractFileUpToDate(t *testing.T) {
	want, err := ContractJSON()
	if err != nil {
		t.Fatalf("render contract: %v", err)
	}
	got, err := os.ReadFile("../../../docs/api-contract.json")
	if err != nil {
		t.Fatalf("read docs/api-contract.json (run `make apispec`): %v", err)
	}
	if !bytes.Equal(got, want) {
		t.Fatal("docs/api-contract.json is stale — run `make apispec` and commit the result")
	}
}
