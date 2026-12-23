// Command goja-replay runs dist/duel-sim.server.js on goja (the JavaScript engine in Nakama's
// TypeScript runtime) and replays golden logs, checking each result against the expected one.
//
//	go run . -bundle ../../dist/duel-sim.server.js -goldens ../../tests/golden
//
// More flags, for measuring:
//
//	-slice 120      also replay with startReplay and stepReplay, 120 ticks a step: the result must be
//	                the same, and the cost of the start and of the longest step is printed
//	-base old.js    also time another bundle, turn about with -bundle
//	-only quick-    only the goldens whose name contains this
//	-profile f.pb   write a profile of the JavaScript (read it with `go tool pprof -top f.pb`)
//
// Times are wall-clock and, after them, CPU time of the process (goja's garbage collector included).
// On a busy machine only the CPU time means much.
//
// Each golden file is {"name", "log", "expect": {ok, winnerSeat, wins, rounds, ticks, endHash}}.
// Logs carry simVersion "any": the runner substitutes the bundle's DUEL_SIM_VERSION.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"syscall"
	"time"

	"github.com/dop251/goja"
)

type golden struct {
	Name   string                 `json:"name"`
	Log    map[string]interface{} `json:"log"`
	Expect map[string]interface{} `json:"expect"`
}

// cost is how long something took: wall-clock and CPU time.
type cost struct{ wall, cpu time.Duration }

func (c cost) String() string { return fmt.Sprintf("%8.1f ms (cpu %8.1f)", ms(c.wall), ms(c.cpu)) }

// best keeps the lower of two costs, each clock on its own.
func (c cost) best(d cost) cost {
	if c.cpu == 0 && c.wall == 0 {
		return d
	}
	return cost{min(c.wall, d.wall), min(c.cpu, d.cpu)}
}

// timed runs f and says what it cost.
func timed(f func()) cost {
	t0, c0 := time.Now(), cpuTime()
	f()
	return cost{time.Since(t0), cpuTime() - c0}
}

func cpuTime() time.Duration {
	var u syscall.Rusage
	must(syscall.Getrusage(syscall.RUSAGE_SELF, &u))
	return time.Duration(u.Utime.Nano() + u.Stime.Nano())
}

// sim is one loaded bundle, in a VM of its own.
type sim struct {
	vm      *goja.Runtime
	version string
}

func load(file string) *sim {
	src, err := os.ReadFile(file)
	must(err)
	s := &sim{vm: goja.New()}
	start := time.Now()
	_, err = s.vm.RunScript(filepath.Base(file), string(src))
	must(err)
	fmt.Printf("loaded %s in %v\n", file, time.Since(start).Round(time.Millisecond))
	s.version = s.vm.Get("DUEL_SIM_VERSION").String()
	return s
}

// fn is one of the bundle's functions. None of them may throw.
func (s *sim) fn(name string) func(args ...goja.Value) *goja.Object {
	f, ok := goja.AssertFunction(s.vm.Get("DuelSim").ToObject(s.vm).Get(name))
	if !ok {
		fail("DuelSim." + name + " is not a function")
	}
	return func(args ...goja.Value) *goja.Object {
		v, err := f(goja.Undefined(), args...)
		if err != nil {
			fail(fmt.Sprintf("%s threw: %v", name, err))
		}
		return v.ToObject(s.vm)
	}
}

// value parses JSON into a value of this VM.
func (s *sim) value(json string) goja.Value {
	v, err := s.vm.RunString("(" + json + ")")
	must(err)
	return v
}

// logOf is a golden's log as this bundle expects it.
func (s *sim) logOf(g golden) goja.Value {
	g.Log["simVersion"] = s.version
	b, err := json.Marshal(g.Log)
	must(err)
	return s.value(string(b))
}

// sliced replays `log` in steps of `ticks`: the result, and what the start and the longest step cost.
func (s *sim) sliced(log goja.Value, ticks int) (result string, steps int, start, longest cost) {
	startReplay, stepReplay := s.fn("startReplay"), s.fn("stepReplay")
	budget := s.vm.ToValue(ticks)
	var run *goja.Object
	start = timed(func() { run = startReplay(log) })
	for {
		var step *goja.Object
		c := timed(func() { step = stepReplay(run, budget) })
		steps++
		longest = cost{max(longest.wall, c.wall), max(longest.cpu, c.cpu)}
		if step.Get("done").ToBoolean() {
			return text(step.Get("result")), steps, start, longest
		}
	}
}

// checkCutOff interrupts a step in the middle, as a host's time limit would: the run must end there
// with an error, never with a result.
func (s *sim) checkCutOff(log goja.Value) {
	run := s.fn("startReplay")(log)
	step, _ := goja.AssertFunction(s.vm.Get("DuelSim").ToObject(s.vm).Get("stepReplay"))
	limit := time.AfterFunc(20*time.Millisecond, func() { s.vm.Interrupt("time limit") })
	_, err := step(goja.Undefined(), run, s.vm.ToValue(1e9))
	limit.Stop()
	s.vm.ClearInterrupt()
	if err == nil {
		fmt.Println("cut-off check skipped: the replay ended before the time limit")
		return
	}
	after := s.fn("stepReplay")(run, s.vm.ToValue(1e9))
	if !after.Get("done").ToBoolean() || after.Get("result").ToObject(s.vm).Get("error").String() != "replay was interrupted" {
		fail("a step that was cut off went on: " + text(after))
	}
}

// text is a value as JSON with its keys sorted.
func text(v goja.Value) string {
	b, err := json.Marshal(v.Export())
	must(err)
	return string(b)
}

func main() {
	bundle := flag.String("bundle", "dist/duel-sim.server.js", "server bundle")
	dir := flag.String("goldens", "tests/golden", "golden log directory")
	runs := flag.Int("runs", 3, "timed runs per golden (best is reported)")
	slice := flag.Int("slice", 0, "also replay in steps of this many ticks, and compare")
	basePath := flag.String("base", "", "another bundle to time next to this one")
	only := flag.String("only", "", "only goldens whose name contains this")
	profile := flag.String("profile", "", "write a profile of the JavaScript to this file")
	flag.Parse()

	s := load(*bundle)
	var base *sim
	if *basePath != "" {
		base = load(*basePath)
	}

	// Garbage never throws.
	for _, junk := range []string{"null", "{}", `{"schema":1}`, `"not json"`, `{"schema":1,"simVersion":"x","seed":1,"rules":"online","staffs":[null,null],"ticks":5,"inputs":["@@",""]}`} {
		r := s.fn("replay")(s.value(junk))
		if r.Get("ok").ToBoolean() || r.Get("endHash").String() == "" {
			fail("garbage accepted: " + junk)
		}
		if *slice > 0 {
			if got, _, _, _ := s.sliced(s.value(junk), *slice); got != text(r) {
				fail("garbage replays differently in slices: " + junk)
			}
		}
	}

	if *profile != "" {
		f, err := os.Create(*profile)
		must(err)
		must(goja.StartProfile(f))
		defer func() {
			goja.StopProfile()
			must(f.Close())
		}()
	}

	files, err := filepath.Glob(filepath.Join(*dir, "*.json"))
	must(err)
	sort.Strings(files)
	count, failed := 0, 0
	var worst, longest, total, baseTotal cost
	for _, f := range files {
		raw, err := os.ReadFile(f)
		must(err)
		var g golden
		must(json.Unmarshal(raw, &g))
		if !strings.Contains(g.Name, *only) {
			continue
		}
		count++
		var took, baseTook, start, step cost
		var result string
		steps := 0
		bad := []string{}
		for i := 0; i < *runs; i++ {
			if base != nil {
				log, replay := base.logOf(g), base.fn("replay")
				baseTook = baseTook.best(timed(func() { replay(log) }))
			}
			log, replay := s.logOf(g), s.fn("replay")
			var res *goja.Object
			took = took.best(timed(func() { res = replay(log) }))
			result = text(res)
			if *slice > 0 {
				if count == 1 && i == 0 {
					s.checkCutOff(s.logOf(g))
				}
				got, n, st, lo := s.sliced(s.logOf(g), *slice)
				if got != result {
					bad = append(bad, "in slices: "+got)
				}
				steps, start, step = n, start.best(st), step.best(lo)
			}
		}
		out := map[string]interface{}{}
		must(json.Unmarshal([]byte(result), &out))
		for k, want := range g.Expect {
			w, _ := json.Marshal(want)
			h, _ := json.Marshal(out[k])
			if string(w) != string(h) {
				bad = append(bad, fmt.Sprintf("%s: want %s got %s", k, w, h))
			}
		}
		status := "ok  "
		if len(bad) > 0 {
			status = "FAIL"
			failed++
		}
		fmt.Printf("%s %-28s %6d ticks %v", status, g.Name, int(toF(out["ticks"])), took)
		if base != nil {
			fmt.Printf("  base %v", baseTook)
		}
		if *slice > 0 {
			fmt.Printf("  start %v  %4d slices, longest %v", start, steps, step)
		}
		fmt.Println("", strings.Join(bad, "; "))
		worst = cost{max(worst.wall, took.wall), max(worst.cpu, took.cpu)}
		longest = cost{max(longest.wall, step.wall), max(longest.cpu, step.cpu)}
		total = cost{total.wall + took.wall, total.cpu + took.cpu}
		baseTotal = cost{baseTotal.wall + baseTook.wall, baseTotal.cpu + baseTook.cpu}
	}
	fmt.Printf("%d goldens, %d failed, slowest replay %v, all %v (goja, version %s)\n", count, failed, worst, total, s.version)
	if base != nil {
		fmt.Printf("base: all %v (version %s)\n", baseTotal, base.version)
	}
	if *slice > 0 {
		fmt.Printf("longest slice of %d ticks: %v\n", *slice, longest)
	}
	if failed > 0 || count == 0 {
		os.Exit(1)
	}
}

func ms(d time.Duration) float64 { return float64(d.Microseconds()) / 1000 }

func toF(v interface{}) float64 {
	if f, ok := v.(float64); ok {
		return f
	}
	return 0
}

func must(err error) {
	if err != nil {
		fail(err.Error())
	}
}

func fail(msg string) {
	fmt.Fprintln(os.Stderr, "goja-replay:", msg)
	os.Exit(1)
}
