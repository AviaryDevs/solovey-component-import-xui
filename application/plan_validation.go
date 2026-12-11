// Package application defines the choices an Import proposal may carry into Apply.
package application

import (
	"bytes"
	"errors"
	"fmt"
	"slices"
	"strings"

	identity "github.com/AviaryDevs/solovey-backend/storage/entityidentity"
	"github.com/AviaryDevs/solovey-component-import-xui/preview"
)

var (
	ErrPlanInvalid = errors.New("plan_invalid")
	ErrPlanStale   = errors.New("plan_stale")
)

// ApplyChoices overlays operator choices onto a freshly rebuilt proposal. The
// caller supplies destination conflict facts for changes to a proposed identity.
func ApplyChoices[U any](canonical, submitted preview.Plan[U], conflicts func(kind, tag string) (bool, error)) (preview.Plan[U], error) {
	if submitted.Source.Hash != canonical.Source.Hash {
		return preview.Plan[U]{}, ErrPlanStale
	}
	if len(submitted.Items) != len(canonical.Items) {
		return preview.Plan[U]{}, ErrPlanInvalid
	}

	choices := make(map[string]preview.Item[U], len(submitted.Items))
	for _, item := range submitted.Items {
		key := ChoiceKey(item.Kind, item.SrcID)
		if _, duplicate := choices[key]; duplicate {
			return preview.Plan[U]{}, ErrPlanInvalid
		}
		choices[key] = item
	}

	canonical.Items = slices.Clone(canonical.Items)
	destinations := make(map[string]string)
	for index := range canonical.Items {
		base := canonical.Items[index]
		key := ChoiceKey(base.Kind, base.SrcID)
		choice, ok := choices[key]
		if !ok {
			return preview.Plan[U]{}, ErrPlanInvalid
		}
		target, err := validatePlanDestination(base, choice.DstTag)
		if err != nil {
			return preview.Plan[U]{}, err
		}
		conflict := base.Conflict
		if target != base.DstTag {
			if conflicts == nil {
				return preview.Plan[U]{}, ErrPlanInvalid
			}
			conflict, err = conflicts(base.Kind, target)
			if err != nil {
				return preview.Plan[U]{}, err
			}
		}
		if err := validatePlanAction(base, choice.Action, conflict); err != nil {
			return preview.Plan[U]{}, err
		}
		if choice.Action != preview.ActionSkip && renameablePlanKind(base.Kind) {
			namespace := destinationNamespace(base.Kind) + ":" + target
			if previous, duplicate := destinations[namespace]; duplicate && previous != key {
				return preview.Plan[U]{}, ErrPlanInvalid
			}
			destinations[namespace] = key
		}
		base.DstTag = target
		base.Action = choice.Action
		base.Conflict = conflict
		canonical.Items[index] = base
		delete(choices, key)
	}
	if len(choices) != 0 {
		return preview.Plan[U]{}, ErrPlanInvalid
	}
	return canonical, nil
}

func validatePlanDestination[U any](base preview.Item[U], submitted string) (string, error) {
	target := strings.TrimSpace(submitted)
	if target != submitted {
		return "", ErrPlanInvalid
	}
	if !renameablePlanKind(base.Kind) {
		if target != base.DstTag {
			return "", ErrPlanInvalid
		}
		return target, nil
	}
	var err error
	switch base.Kind {
	case preview.KindInbound, preview.KindEndpoint:
		err = identity.ValidateTag(target)
	case preview.KindTLS, preview.KindClient, preview.KindAdmin:
		err = identity.ValidateName(target)
	default:
		err = ErrPlanInvalid
	}
	if err != nil {
		return "", fmt.Errorf("%w: invalid destination", ErrPlanInvalid)
	}
	return target, nil
}

func renameablePlanKind(kind string) bool {
	switch kind {
	case preview.KindTLS, preview.KindInbound, preview.KindEndpoint, preview.KindClient, preview.KindAdmin:
		return true
	default:
		return false
	}
}

func destinationNamespace(kind string) string {
	if kind == preview.KindEndpoint {
		return "outbound"
	}
	return kind
}

func validatePlanAction[U any](base preview.Item[U], action string, conflict bool) error {
	switch action {
	case preview.ActionCreate, preview.ActionMerge, preview.ActionReplace, preview.ActionSkip:
	default:
		return ErrPlanInvalid
	}
	if base.Action == preview.ActionSkip && bytes.Equal(bytes.TrimSpace(base.PreviewJSON), []byte("null")) {
		if action == preview.ActionSkip {
			return nil
		}
		return ErrPlanInvalid
	}
	if base.Kind == preview.KindHistory || base.Kind == preview.KindRouting {
		if action == preview.ActionCreate || action == preview.ActionSkip {
			return nil
		}
		return ErrPlanInvalid
	}
	if conflict {
		if action == preview.ActionMerge || action == preview.ActionReplace || action == preview.ActionSkip {
			return nil
		}
		return ErrPlanStale
	}
	if action == preview.ActionCreate || action == preview.ActionSkip {
		return nil
	}
	return ErrPlanStale
}

// ChoiceKey is the source identity shared by proposal overlays and execution.
func ChoiceKey(kind string, id any) string { return kind + ":" + fmt.Sprint(id) }
