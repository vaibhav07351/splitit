package account

import (
	"context"
	"errors"
	"reflect"
	"testing"
)

type recorder struct {
	steps   []string
	failAt  string
	members []string
}

func (r *recorder) step(name string) error {
	r.steps = append(r.steps, name)
	if r.failAt == name {
		return errors.New("boom")
	}
	return nil
}

func (r *recorder) MemberIDsOfUser(context.Context, string) ([]string, error) {
	return r.members, r.step("find")
}
func (r *recorder) ForgetUser(context.Context, string) error      { return r.step("forget") }
func (r *recorder) ErasePersonal(context.Context, []string) error { return r.step("erase") }
func (r *recorder) DeleteAccount(context.Context, string) error   { return r.step("delete") }

func TestDeleteRunsEveryStepInOrder(t *testing.T) {
	rec := &recorder{members: []string{"m_1"}}
	if err := NewService(rec, rec, rec).Delete(context.Background(), "u_1"); err != nil {
		t.Fatal(err)
	}
	if want := []string{"find", "erase", "forget", "delete"}; !reflect.DeepEqual(rec.steps, want) {
		t.Fatalf("steps = %v, want %v", rec.steps, want)
	}
}

// If a step fails the sign-in is kept, so the person can retry and finish the deletion.
func TestDeleteStopsBeforeRemovingSignInWhenAStepFails(t *testing.T) {
	rec := &recorder{failAt: "forget"}
	if err := NewService(rec, rec, rec).Delete(context.Background(), "u_1"); err == nil {
		t.Fatal("expected the failure to surface")
	}
	for _, s := range rec.steps {
		if s == "delete" {
			t.Fatal("the account must not be removed after a failed step")
		}
	}
}
