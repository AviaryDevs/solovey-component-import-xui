package application

import (
	"encoding/json"
	"errors"
	"reflect"
	"testing"

	"github.com/AviaryDevs/solovey-component-import-xui/preview"
)

func TestApplyChoicesUsesCanonicalSourceFieldsAndLiveConflictFacts(t *testing.T) {
	canonical := preview.Plan[string]{
		Source: preview.PlanSource{Hash: "current", Path: "accepted"},
		Items:  []preview.Item[string]{{Kind: preview.KindInbound, SrcID: 2, SrcTag: "accepted-inbound", DstTag: "inbound", Action: preview.ActionCreate, PreviewJSON: json.RawMessage(`{"expected":true}`)}},
	}
	submitted := preview.Plan[string]{
		Source: preview.PlanSource{Hash: "current", Path: "untrusted"},
		Items:  []preview.Item[string]{{Kind: preview.KindInbound, SrcID: float64(2), SrcTag: "untrusted", DstTag: "existing", Action: preview.ActionCreate}},
	}
	lookup := func(kind, tag string) (bool, error) {
		if kind != preview.KindInbound || tag != "existing" {
			t.Fatalf("wrong conflict lookup: %s %s", kind, tag)
		}
		return true, nil
	}
	if _, err := ApplyChoices(canonical, submitted, lookup); !errors.Is(err, ErrPlanStale) {
		t.Fatalf("stale create: %v", err)
	}
	submitted.Items[0].Action = preview.ActionMerge
	applied, err := ApplyChoices(canonical, submitted, lookup)
	if err != nil {
		t.Fatal(err)
	}
	want := canonical.Items[0]
	want.DstTag, want.Action, want.Conflict = "existing", preview.ActionMerge, true
	if applied.Source != canonical.Source || !reflect.DeepEqual(applied.Items[0], want) || canonical.Items[0].Action != preview.ActionCreate {
		t.Fatalf("unexpected overlay: %+v", applied)
	}
}
