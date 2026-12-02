# SCA — Static Code Analyzer

SCA checks C/C++ code **as you write it** and reports likely run-time errors
(division by zero, overflow, out-of-bounds, null dereference, uninitialized reads, ...)
and coding-rule violations.

SCA is a **VS Code extension**.

> Status: early development. Activates on C/C++ files, shows the **SCA → Issue Monitor** view; files and folders can be added to the monitor and are analyzed on every save. Checks: possible division by zero, `switch` without `default`, `goto`. A headless benchmark compares the results with an answer key.

## Contents
- [Quick install with `installer.ps1`](#quick-install-with-installerps1) ← start here
- [Walkthrough presentation (14 Nov 2026)](docs/14112026/index.html): purpose, how it works, step-by-step screenshots and recordings
- [Installation for development — step by step](#installation-for-development--step-by-step)
- [Benchmark](#benchmark)
- [Commands (reference)](#commands-reference)
- [Layout](#layout)

## Quick install with `installer.ps1`

`installer.ps1` builds SCA and installs it into your normal VS Code with **one command**.
After it finishes, SCA is available in every VS Code window — no F5, no development window.

### 1. Requirements (install once)
- **Git** — https://git-scm.com/downloads
- **Node.js 22 or newer** — https://nodejs.org
- **VS Code 1.100 or newer** — https://code.visualstudio.com (keep *"Add to PATH"* checked during setup)

Restart PowerShell after installing them.

### 2. Download SCA
Open **PowerShell** in the folder where you keep projects:
```powershell
git clone https://github.com/Tomasi12/sca.git
```
```powershell
cd sca
```

### 3. Run the installer
```powershell
powershell -ExecutionPolicy Bypass -File .\installer.ps1
```
`-ExecutionPolicy Bypass` allows this one script to run. It only applies to this run and does **not** change your Windows settings.

What the script does, in order:

| # | Step | What you see |
|---|---|---|
| 1 | Checks Node.js, npm and VS Code (`code`) | `OK  Node.js v24...`, `OK  npm ...`, `OK  VS Code ...` |
| 2 | Installs dependencies (`npm ci`) | `OK  Dependencies installed` |
| 3 | *(only with `-RunTests`)* runs unit + integration tests | `OK  All tests passed` |
| 4 | Builds the extension file `sca.vsix` | `OK  Created ...\sca.vsix` |
| 5 | Installs `sca.vsix` into VS Code and verifies it | `OK  Installed tomasi12.sca@0.0.1` |

It ends with **`SCA is installed.`** If any step fails, it stops and prints a red `ERROR:` line telling you what to fix.

### 4. Use SCA in VS Code
1. If VS Code was already open: `Ctrl+Shift+P` → **Developer: Reload Window** (or restart VS Code).
2. Open any `.c` or `.cpp` file.
3. `Ctrl+Shift+P` → **SCA: Show Info** → message *"SCA is active. Languages: c, cpp."* ✅

You can also check it in the Extensions view (`Ctrl+Shift+X`): search **SCA**.

### 5. The Issue Monitor
Click the **shield icon** in the Activity Bar to open **SCA → Issue Monitor**.

| To… | Do this |
|---|---|
| Monitor a file or folder | Right-click it in the Explorer → **SCA: Add to Monitor** (works with a multi-selection too) |
| Monitor the open file | Right-click in the editor or on its tab → **SCA: Add to Monitor**, or the **+** button in the Issue Monitor |
| Stop monitoring | **SCA: Remove from Monitor** (same menus), or the **×** next to a file in the Issue Monitor |
| Start over | The **Remove All** button in the Issue Monitor title bar |
| Analyze all monitored files now | **SCA: Analyze Now** (command palette), or the **▶** button in the Issue Monitor title bar |
| See what SCA knows inside a function | Right-click in the function → **SCA: Show Control-Flow Graph** |

- Only C/C++ files are monitored (`.c .h .cpp .cc .cxx .hpp .hh .hxx`). A monitored folder includes all of them below it.
- Folders matching `sca.monitor.exclude` are skipped (default: `node_modules`, `.git`, `third_party`, `build`, `out`).
- A file monitored through its folder is removed by removing the folder.
- The monitor is remembered per workspace.
- Findings appear in the Issue Monitor (definite = error, possible = warning) and as squiggles in the Problems panel.
  See [Checks](#checks) for what is checked today.

#### Checks
| Rule ID | Reports | Certainty |
|---|---|---|
| `runtime-bugfinder:div-zero` | `/` or `%` (also `/=`, `%=`) by the constant 0, or by a value that is always 0 at that point | definite (error) |
| `runtime-bugfinder:div-zero` | `/` or `%` by a value that can be 0, when SCA can name where the 0 comes from | possible (warning) |
| `runtime-bugfinder:null-deref` | `*p`, `p->f`, `p[i]` where `p` can be NULL (set to NULL, or from a function in the file that can return NULL) | definite / possible |
| `runtime-bugfinder:uninit-read` | a local variable read before it is set on every path (definite) or on some path (possible) | definite / possible |
| `runtime-bugfinder:out-of-bounds` | `a[i]` with `i` outside the array; an unsigned index below 0 that wraps to a huge value; `memcpy` / `memset` / `memmove` past the end of an array | definite / possible |
| `runtime-bugfinder:overflow` | signed `+ - *` or unary `-` outside its type; a cast to a narrower signed type that does not fit | definite / possible |
| `runtime-bugfinder:uint-wrap` | `x++`, `x--`, `x += k`, `x -= k` on an unsigned variable that wraps around | definite / possible |
| `runtime-bugfinder:invalid-shift` | a shift by a negative amount or by the bit width or more | definite / possible |
| `runtime-bugfinder:conversion` | a cast of a possibly negative variable to an unsigned type (not in a comparison) | definite / possible |
| `runtime-bugfinder:dead-code` | an if branch that never runs; code no path reaches (after `return`, `break`, ...) | definite |
| `runtime-bugfinder:endless-loop` | a loop whose condition is always true; a wait loop with an empty body and no timeout | definite / possible |
| `runtime-bugfinder:stack-escape` | returning the address of a local variable | definite |
| `runtime-bugfinder:memory-leak` | a return (or the end of the function) while the function still owns memory it allocated and no pointer to it is kept | definite / possible |
| `runtime-bugfinder:double-free` | `free()` of memory that was already freed (on every path: definite; on some: possible) | definite / possible |
| `runtime-bugfinder:use-after-free` | `*p`, `p->f`, `p[i]` on freed memory, also through a copy of the pointer | definite / possible |
| `runtime-bugfinder:bad-free` | `free()` of an array, the address of a variable or a string literal | definite |
| `runtime-bugfinder:dangling-pointer` | a pointer to a local array used after the block that declares the array has ended | definite / possible |
| `runtime-bugfinder:unchecked-alloc` | the result of `malloc()`, `calloc()`, `realloc()`, `strdup()` used without a NULL test | possible (warning) |
| `runtime-bugfinder:alloc-size` | `(T *)malloc(n)` where `n` is not a multiple of `sizeof(T)` and has no `sizeof` in it | definite / possible |
| `runtime-bugfinder:sizeof-pointer` | `sizeof(p)` of a pointer used as the size of the memory `p` points to (`memset(p, 0, sizeof(p))`) | definite |
| `runtime-bugfinder:pointer-arith` | `a + n`, `&a[i] + n` that gives a pointer before the start or more than one past the end of the array `a` | definite / possible |
| `runtime-bugfinder:missing-return` | a function with a return type where a path reaches the end of the body without `return` (not `main`) | definite |
| `runtime-bugfinder:invalid-enum` | a cast `(E)x` where `x` can be outside the range of the enum's constants | definite / possible |
| `runtime-bugfinder:no-return-call` | a call to a function of the file that can never return but is not declared `_Noreturn`; code after such calls is treated as never reached | definite (warning) |
| `runtime-bugfinder:bad-function-pointer` | a call through a function pointer made by casting a data object (`(Fn)(uintptr_t)buffer`, `(Fn)&x`); fixed integer addresses are not reported | definite / possible |
| `runtime-bugfinder:string-overflow` | `strcpy` / `strcat` / `sprintf` into a char array of known size with a source or `%s` of unchecked length, a literal that does not fit, or `strncpy` with a count above the size | definite / possible |
| `runtime-bugfinder:missing-terminator` | `strncpy(dst, src, n)` where `n` can be the full size of `dst`, without `dst[k] = '\0'` on the next line | definite / possible |
| `runtime-bugfinder:overlapping-copy` | `memcpy` between overlapping parts of one array (rows of a 2-D array); `strcpy` / `sprintf` that read their own destination | definite / possible |
| `runtime-bugfinder:format-mismatch` | a printf-family conversion that does not fit its argument (`%d` with a float, `%f` with an integer, `%s` with a number) or has no argument | definite |
| `runtime-bugfinder:uncontrolled-format` | a printf-family format that is a variable, with no further arguments (not inside a `...` wrapper) | possible (warning) |
| `runtime-bugfinder:float-overflow` | `expf` / `exp` / `exp2` with an argument that can pass the overflow limit (about 88.7 for float) | definite / possible |
| `runtime-bugfinder:float-invalid` | `sqrt` of a possibly negative value, `log` of a value that can be 0 or negative, `acos` / `asin` outside [-1, 1] | definite / possible |
| `runtime-bugfinder:float-conversion` | a cast of a float to an integer type that cannot hold it (a float with no known bound only against types below 32 bits) | definite / possible |
| `runtime-bugfinder:missing-unlock` | a `return` (or the end of the function) where a lock or critical section is still held on every path, when the function releases it elsewhere. Lock calls are name pairs present in the file: take/give, lock/unlock, acquire/release, enter/exit, enter/leave, disable/enable (`os_lock_take`/`os_lock_give`, `pthread_mutex_lock`/`pthread_mutex_unlock`, `__disable_irq`/`__enable_irq`); try-locks are not followed | definite |
| `runtime-bugfinder:data-race` | an interrupt handler (`*_isr`, `*_IRQHandler`, `*_Handler`, `__interrupt`) writes a file-level object that another function of the same file updates (`x++`, `x -= n`, `x = x | m`) with no lock or critical section held. `volatile` does not help; `_Atomic` objects and plain stores (`x = 0`) are not reported | possible |
| `sca-own:switch-default` | `switch` without a `default` clause (a nested switch needs its own) | definite (warning) |
| `sca-own:goto` | every `goto` statement | definite (warning) |
| `sca-own:switch-fallthrough` | a case with statements that falls into the next one (no `break`; a `/* fallthrough */` comment marks it as intended) | definite (warning) |
| `sca-own:unchecked-return` | the result of a function that returns a value is ignored (write `(void)f();` when intended); common library functions are exempt | definite (warning) |
| `sca-own:invariant-condition` | an if condition that is always true or always false | definite (warning) |

**Coding rules and metrics.** Besides the rules above, SCA has 33 more coding rules in four groups and 7 code metrics.
All are definite; coding rules are warnings, metrics are info. The full list, with why each rule exists, how to fix a
finding and a bad / good example for each, is in the **[rule reference](docs/rules.md)**.

| Group | Rules (`sca-own:...`) |
|---|---|
| Expressions | `float-equality`, `assignment-in-condition`, `assignment-as-value`, `side-effect-in-logical`, `increment-in-expression` (off by default), `comma-operator`, `operator-precedence`, `sizeof-side-effect` |
| Control flow | `missing-braces`, `empty-body`, `else-if-without-else`, `loop-float-counter`, `loop-counter-modified`, `switch-too-few-cases`, `switch-on-boolean`, `recursion` (direct and indirect, through the file's call graph) |
| Types and literals | `octal-constant`, `lowercase-suffix`, `unsigned-suffix`, `implicit-conversion`, `signed-unsigned-compare`, `signed-bitwise`, `vla`, `bitfield-type`, `int-division-to-float` |
| Declarations | `unused-variable`, `unused-parameter`, `shadowing`, `missing-volatile` (data shared with an interrupt handler), `internal-linkage`, `dynamic-memory`, `magic-number` (off by default), `empty-parameter-list` |
| Metrics (`his-metrics:...`) | `cyclomatic` (limit 10), `nesting` (4), `statements` (50), `parameters` (5), `returns` (1), `calls` (7), `comment-density` (at least 0.2) |

Type rules (`implicit-conversion`, `signed-unsigned-compare`, `signed-bitwise`) use the type a value really has
before C's integer promotion: `u8 + u8` stays `u8` and a constant takes the type of the other operand, so `x + 1U` is
not a mixed-type expression. `internal-linkage` only runs when every quoted `#include` was found.

**Rule help.** Hover a finding to see what its rule means and how to fix it, with an **Explain rule** link. **SCA:
Explain Rule** (editor context menu, the **?** next to a finding in the Issue Monitor, or the command palette) opens
the rule's full page.

**Evidence first.** Every run-time finding needs a reason SCA can show. For 0 and NULL it is a named source
(an unchecked parameter, a constant, a memset, a function that can return 0 / NULL, a caller that passes NULL, an
initializer that puts 0 into a struct field). For bounds, overflow, shifts, wrap-around and conversions only range
bounds that come from the code count: constants, a parameter's type (the caller can pass any value), a check like
`i <= 16`, or an **input's type**: a volatile object (a hardware register) and a field behind a pointer-to-const
parameter (`const CanFrame *frame`) can hold any value of their type, like an unchecked parameter. Bounds of other
values SCA knows nothing about (globals from other files, fields behind other pointer parameters) and bounds that grew
in a loop never give a finding; "unknown" is not "can be anything bad". That is why SCA reads headers: struct field
array sizes, enum values, typedefs, prototypes, `volatile` and register macros like `#define ADC1 (&hw_adc1)` come
from there.

**Across files.** With a project (the CLI, the benchmark and the extension all have one), SCA keeps an index over the
project's source files: return values of functions defined in other files, the values and array lengths the callers
in the whole project pass, and explicit 0 values that initializers put into struct fields. Facts of a file are
computed once per file content and reused; saving a source file starts them again. Only facts the code backs are
used: a NULL that only some arguments lead to (`return (i < n) ? &t[i] : NULL;`) is no evidence for a caller, and a
function defined in several files gives no facts at all. Example project:
[tests/samples/cross_file](tests/samples/cross_file).

div-zero runs on the **value engine** (see [How the value engine works](#how-the-value-engine-works)): it follows
every path through the function and knows the divisor's range at the division. Where a 0 can come from:

| Source of the 0 | Example |
|---|---|
| a parameter not checked first | `int avg(int s, int n) { return s / n; }` |
| a 0 still there on some path | `d = 0; if (m > 3) d = m; ... x / d` |
| a loop counter's first value | `for (i = 0; i < n; i++) s += a / i;` |
| a `static` object that some code in the file sets to 0 | `memset(tab, 0, ...)`; a store of an unchecked parameter |
| a function in the same file that can return 0 | `return a / count_or_zero(x);` |
| a function in another file of the project that can return 0 | `x / other_file_count()` |
| a struct field that an initializer somewhere in the project sets to 0, read from a copy of unknown origin | `erased = {0U, 1950U}` in main.c; `wcal = *calib; ... / wcal.ticks_per_rev` |

Conditions narrow the value: `if` / `else`, loops, `switch`, `?:`, `&&` / `||`, early `return` / `break` /
`continue` / `goto` / `abort()`, `assert(...)`. Values SCA knows nothing about (globals from other files, fields
behind pointer parameters, functions it cannot see) never give a finding: "unknown" is not "can be 0". Inputs
(volatile registers, fields behind pointer-to-const parameters) get the bounds of their type, but no zero witness.
A `static` function whose callers in the file all pass a non-zero constant is not reported.

Not covered: functions with statements the engine cannot model yet (some C++: `try`, range-`for`) or that exceed the
time budget, and functions tree-sitter cannot fully parse (often because of macros). Only constant-0 divisors are
reported there. Examples: [tests/samples/div_by_zero_cases.c](tests/samples/div_by_zero_cases.c),
[tests/samples/div_by_zero_engine.c](tests/samples/div_by_zero_engine.c), [tests/samples/coding_rules.c](tests/samples/coding_rules.c).

#### How the value engine works
`src/core/engine/`, for C functions:

1. **Control-flow graph** (`cfg.ts`): blocks and edges for `if`, loops, `switch` (with fall-through), `goto`,
   `break`, `continue` and `return`. The first round of a loop is kept apart ("peeled"), so "the loop ran at least once"
   and "the loop never ran" do not mix.
2. **Values** (`value.ts`): each tracked variable has a range `[lo, hi]`, a *zero witness* (where a 0 can come from),
   whether it is set on all paths, some, or none, and for pointers: null, not null, or maybe null, and the memory
   block they point to (an allocation in this function, what a `static` pointer held at the start, or a local array).
   The state keeps each block's status: allocated, freed, freed on some paths, or handed on (stored in an object,
   passed to a function, returned). Handed-on memory is never reported as leaked; a call to a function the engine does
   not know also forgets what it knew about `static` pointers. A same-file function that returns memory it allocated
   gives the caller a new block to own.
3. **Solver** (`interpreter.ts`): runs the graph until nothing changes; loops are widened to the type's limits after a few
   rounds, so they always end, then a few narrowing rounds take back what the loop conditions bound (`i < n - 1`).
   Conditions narrow values on each branch (`if (n > 0)` gives `n ∈ [1, max]` inside). Fields behind pointer
   parameters that the function sets (`out->dlc = ...`) are followed until a call or a new pointer value.
4. **File summaries** (`summaries.ts`): stores to `static` objects, return values of functions in the file, and the
   constant arguments of `static` functions. They are computed only when a finding depends on them.
5. **Project index** (`src/core/project/projectIndex.ts`, interface `knowledge.ts`): what the other files tell this
   one (see "Across files" above). A text scan finds the files that can define or call a name; only those are parsed,
   once per file content. Time spent on other files does not count against the budget below.
6. **Accumulators** (`src/core/checks/accumulate.ts`): `value = value * 10 + digit` in a loop that stops only at a data
   value, and a field that lives across calls and adds a full-width step on every call (`p->integral += error * p->ki`)
   while nothing in the project compares or limits it, are possible overflows.
7. **Time budget**: at most 4,000 block visits and 60 ms per function, 1.5 s per file. Code over budget is skipped quietly,
   so the editor never waits for it.

**SCA: Show Control-Flow Graph** (editor context menu, or the command palette with the cursor in a function) opens the
graph of that function with the values at the start of every block, e.g.
`d = [0, 2147483647] (0: the constant 0)`. Useful to understand a finding or a missed one.

#### When files are analyzed
- When a file is added to the monitor.
- **Every time a monitored file is saved** — by `Ctrl+S` or by autosave (`File → Auto Save`).
  SCA waits a short time after the save (`sca.analysis.debounceMs`, default 300 ms); another save within that time restarts the wait,
  so a burst of autosaves gives one analysis. A newer analysis of the same file cancels the older one.
- On **SCA: Analyze Now**.
- Turn off analysis on save with `sca.analysis.runOnSave: false`.

The status bar shows **SCA: analyzing…** while it works and **SCA: N issues** when done; click it to open the Issue Monitor.

#### Icons
The icon of a finding follows its **severity**, as in the Problems panel (red = error, yellow = warning).
The text next to it says the **certainty** (*definite* / *possible*) or *justified*.

### 6. Project setup: compile database and `.sca.json`
SCA reads the project like the compiler does, so `#if` branches and macros are right:

- **`compile_commands.json`** (written by CMake with `-DCMAKE_EXPORT_COMPILE_COMMANDS=ON`, or by Bear) gives each file its
  include paths and `-D` defines. SCA looks in `compile_commands.json`, `build/`, `out/` and `cmake-build-debug/`.
- **`#if` / `#ifdef` / `#elif`** are evaluated; code in inactive branches is not checked. Without a compile database an
  `#ifdef` on an unknown macro keeps both branches (include guards are still recognized).
- **Macro constants** from the file and its headers are known to the checks: `x / CELLS` with `#define CELLS 0U` is reported.

An optional **`.sca.json`** in the workspace root sets up the project (VS Code completes the keys):

```json
{
  "ruleSets": { "sca-own": true },
  "rules": { "sca-own:goto": false, "runtime-bugfinder:div-zero": { "severity": "error" } },
  "exclude": ["**/generated/**"],
  "compileCommands": "build/compile_commands.json",
  "includePaths": ["include"],
  "defines": { "UNIT_TEST": "1" },
  "deviations": [{ "rule": "sca-own:goto", "file": "src/util.c", "line": 74, "reason": "Single cleanup exit." }],
  "metrics": { "cyclomatic": 15, "returns": 3 },
  "backends": { "cppcheck": true, "clang-tidy": { "args": ["--checks=-*,bugprone-*,clang-analyzer-*"] } }
}
```

Everything is on by default except `sca-own:magic-number` and `sca-own:increment-in-expression`, which are on only when
named in `"rules"` (e.g. `"sca-own:magic-number": true`). A single rule wins over its rule set. `"metrics"` changes the
limits of the `his-metrics` rules (keys `cyclomatic`, `nesting`, `statements`, `parameters`, `returns`, `calls`,
`comment-density`). Changes to `.sca.json`, the compile database or a header re-check the monitored files. Problems in
the setup are shown in **View → Output → SCA**.

#### External backends (optional)
SCA can also run **cppcheck** and **clang-tidy** on each monitored source file and merge their findings with its own.
They are off until `"backends"` in `.sca.json` turns them on (`true`, or an object with `path`, `args`, `timeoutMs`).
Each tool runs as a separate process with the file's include paths and defines (clang-tidy uses the compile database
when there is one). Headers are checked through the source files that include them.

- SCA's own findings appear first; the merged list follows when the tools are done.
- When a tool reports the same problem as an SCA rule on the same line (e.g. cppcheck `shadowVariable` and
  `sca-own:shadowing`), you get **one** finding: SCA's, with the tool named in its source (`sca-native+cppcheck`).
- Other tool findings keep the tool's ID, e.g. `cppcheck:doubleFree` or `clang-tidy:clang-analyzer-unix.Malloc`. They go
  through the same rule on/off settings, justifications and deviations as SCA's own.
- **SCA: Check Backends** shows which tools are installed, their versions, and whether the project uses them. Tool
  problems (not installed, time-outs, compile errors) are written to **View → Output → SCA** once.
- `npm run analyze` runs the backends the project turns on (`--no-backends` to skip them); `npm run benchmark` runs
  SCA's own checks only, unless you add `--backends`.

### 7. Review: justify, baseline, report
- **Justify a finding** (reviewed and accepted): a comment on the same line, or on a comment line directly above it —
  `/* sca-justify(runtime-bugfinder:div-zero): n is checked by every caller */`. The rule can also be `sca-own:*` or `*`.
  The reason is required. Justified findings get a green check and do not count as issues. Without touching the code:
  `deviations` in `.sca.json`.
- **Baseline** for old code: **SCA: Save Baseline** writes `.sca-baseline.json`; from then on only **new** findings are shown
  (the Issue Monitor shows how many are hidden). A finding is recognized by its file, rule and line text, so it stays hidden when
  lines above it change. **SCA: Clear Baseline** shows everything again. Setting `sca.baseline.enabled`.
- **SCA: Export Report** writes all findings as **HTML** (to read or share), **CSV** (spreadsheets) or **SARIF** (CI and
  code-scanning tools). Also in the `…` menu of the Issue Monitor.

### Options
| Command | What it does |
|---|---|
| `powershell -ExecutionPolicy Bypass -File .\installer.ps1` | Build and install (normal use) |
| `powershell -ExecutionPolicy Bypass -File .\installer.ps1 -RunTests` | Run all tests first, install only if they pass (slower; first run downloads a test VS Code, ~1 GB on disk) |
| `powershell -ExecutionPolicy Bypass -File .\installer.ps1 -Uninstall` | Remove SCA from VS Code |
| `powershell -ExecutionPolicy Bypass -File .\installer.ps1 -CodeCommand code-insiders` | Install into VS Code Insiders instead |

Show the built-in help:
```powershell
Get-Help .\installer.ps1 -Detailed
```

### Update to a new version
```powershell
git pull
```
```powershell
powershell -ExecutionPolicy Bypass -File .\installer.ps1
```
The installer replaces the old version (`--force`). Reload VS Code afterwards.

### Installer troubleshooting
| Message | Fix |
|---|---|
| `running scripts is disabled on this system` | You started it as `.\installer.ps1`. Use the full command with `-ExecutionPolicy Bypass`. |
| `ERROR: Node.js not found` / `too old` | Install Node.js 22+ from https://nodejs.org, restart PowerShell. |
| `ERROR: 'code' not found` | Reinstall VS Code with *"Add to PATH"* checked, restart PowerShell. |
| `ERROR: package.json not found` | Run the script from inside the `sca` folder (`cd sca`). |
| `ERROR: npm ci failed` | Check your internet / proxy, then run the installer again. |
| SCA not visible after install | Reload the VS Code window (`Developer: Reload Window`). |

> Not on Windows? Use the development steps below, or run `npm ci`, `npm run package` and
> `code --install-extension sca.vsix` manually.

## Installation for development — step by step

SCA is not on the VS Code Marketplace yet. These steps run it from source in a development window.

### Step 1 — Install the prerequisites
| Tool | Version | Download | Check it works |
|---|---|---|---|
| Git | any recent | https://git-scm.com/downloads | `git --version` |
| Node.js | 22 LTS or newer (tested with 24) | https://nodejs.org | `node --version` |
| VS Code | 1.100 or newer | https://code.visualstudio.com | `code --version` |

npm comes with Node.js (`npm --version`).
Restart your terminal after installing, so the commands are found.

### Step 2 — Get the code
Open a terminal in the folder where you keep projects, then:
```bash
git clone https://github.com/Tomasi12/sca.git
```
```bash
cd sca
```

### Step 3 — Install the dependencies
```bash
npm install
```
This creates a `node_modules/` folder. It takes under a minute.

### Step 4 — Build
```bash
npm run compile
```
TypeScript is compiled into the `out/` folder. No output means no errors.

### Step 5 — Check everything works (optional, recommended)
```bash
npm run test:unit
```
Fast unit tests — you should see `129 passing`.
```bash
npm test
```
Lint + integration tests. The first run downloads a separate copy of VS Code
into `.vscode-test/` (about 1 GB on disk after unpacking), then you should see `25 passing`.

### Step 6 — Open the project in VS Code
```bash
code .
```
If VS Code suggests the recommended extensions (ESLint, Extension Test Runner), click **Install**.

### Step 7 — Run the extension
1. Press **F5** (or *Run → Start Debugging*, configuration **Run Extension**).
2. A second VS Code window opens, titled **[Extension Development Host]**, with the sample folder `tests/samples/`.
3. In that window, open `div_by_zero.c` — this starts SCA.

### Step 8 — Try it
1. Press **Ctrl+Shift+P** (macOS: **Cmd+Shift+P**).
2. Type **SCA: Show Info** and press Enter.
3. A message appears: *"SCA is active. Languages: c, cpp."* ✅
4. Optional: *View → Output*, choose **SCA** in the dropdown — you see `SCA activated.`

### Step 9 — Make changes
- Run `npm run watch` in a terminal: it recompiles on every save.
- In the Extension Development Host window press **Ctrl+R** to reload with your changes.

### Troubleshooting
| Problem | Fix |
|---|---|
| `node`, `npm` or `code` not found | Reinstall / restart the terminal. For `code`: in VS Code, Ctrl+Shift+P → *Shell Command: Install 'code' command in PATH* (macOS) — on Windows it is added by the installer. |
| `npm install` fails | Check `node --version` is 22+; delete `node_modules/` and run `npm install` again. |
| F5 does nothing / "Cannot find out/extension.js" | Run `npm run compile` first, then F5 again. |
| `SCA: Show Info` is not in the list | Make sure you are in the **[Extension Development Host]** window, not the main one. |
| `npm test` hangs on the first run | It is downloading VS Code — wait, or check your internet / proxy. |

## Benchmark
Runs every check on a C/C++ project **without VS Code** and compares the findings with the project's answer key
(`expected_findings.csv`, one row per planted issue: `file, line, kind, category, description`).
The test project [car-control](https://github.com/Tomasi12/car-control) has such a key.

```bash
npm run benchmark -- ../dummy_project
npm run benchmark -- ../dummy_project --json bench.json --fail-on-fp
```

| Column | Meaning |
|---|---|
| expected | `DEFECT` / `RULE` rows of the category: should be reported |
| found / missed | expected rows with / without a matching finding (same file, same line, rule of that category) |
| false pos. | findings on a `SAFE` row of the category (correct code that was reported) |
| unmarked | findings on lines without a marker: review them by hand, then add a marker to the project |

Categories in the key that no check covers yet are listed at the end. Which rule IDs answer which category is set in
`CATEGORY_RULES` (`src/core/checks/index.ts`). `--fail-on-fp` returns exit code 1 when there is a false positive (for CI).

Result on car-control today: **87 of 87** expected issues found in all 60 categories (100 %), **0 false positives**.
Run-time: `div_zero` 6/6, `null_deref` 2/2, `uninit_var` 1/1, `uninit_ptr` 1/1, `out_of_bounds` 9/9, `overflow` 8/8,
`uint_wrap` 1/1, `shift` 2/2, `conversion` 1/1, `dead_code` 2/2, `unreachable_code` 1/1, `non_terminating_loop` 1/1,
`stack_escape` 1/1. Memory lifetime: all 9 found (`memory_leak`, `double_free`, `use_after_free`, `bad_free`,
`dangling_ptr`, `unchecked_alloc`, `alloc_size`, `wrong_sizeof`, `ptr_arith`), no finding on their 8 SAFE lines. Functions
and values: all 4 found (`missing_return`, `invalid_enum`, `non_terminating_call`, `bad_func_ptr`). Strings and formats:
all 6 found (`string_overflow` 2/2, `missing_null_terminator`, `overlapping_copy`, `format_string`, `uncontrolled_format`).
Floating point: all 3 found (`float_overflow`, `float_invalid`, `float_conversion`). Concurrency: both found
(`missing_unlock`, no finding on its SAFE line; `data_race`). Coding rules: all 27 issues in the 24 coding-rule categories found (`switch_default`, `goto` 3/3,
`missing_break`, `unchecked_return`, `invariant_condition` 2/2, `float_equality`, `assignment_in_condition`,
`side_effect_in_condition`, `operator_precedence`, `missing_braces`, `empty_body`, `octal_constant`, `implicit_conversion`,
`signed_unsigned_compare`, `signed_bitwise`, `vla`, `integer_division_in_float`, `unused_variable`, `unused_parameter`,
`shadowing`, `missing_volatile`, `dynamic_memory`, `magic_number`, `recursion`). Eight of the run-time issues need the
project index or inputs: a NULL from `nvm_wheel_calib()` passed in main.c, a 0 from an erased calibration initializer,
a DLC read from a CAN register, an id from a `const CanFrame *`, the 8-byte buffers callers pass, a table length
parameter, a digit loop and an integrator without anti-windup. One new unmarked run-time finding comes with them:
`can.c:62` (`data[offset]` with an unchecked `offset`, the same defect as line 63 for offsets of 8 and more).
Unmarked findings are mostly metrics and
magic numbers (car-control turns `sca-own:magic-number` on in its `.sca.json`).

## Commands (reference)
```bash
npm install           # install dependencies
npm run compile       # TypeScript -> out/
npm run watch         # recompile on save
npm run lint          # ESLint
npm run test:unit     # unit tests (seconds, no VS Code)
npm test              # compile + lint + integration tests in a downloaded VS Code
npm run package       # build sca.vsix (installable extension file)
npm run benchmark -- <project> [--backends]   # run all checks headless and compare with <project>/expected_findings.csv
npm run analyze -- <project> [--format text|csv|sarif|html] [--out file] [--baseline] [--fail-on definite|possible|any] [--no-backends]
npm run catalog [-- --check]   # regenerate catalog/rules.json, the catalog status and docs/rules.md from the rule registry
npm run perf -- [files=5000] [template-project] [--max-seconds s]   # speed test
```
See [docs/tech-stack.md](docs/tech-stack.md) for tools and versions.

## Continuous integration
[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push and pull request:
unit and integration tests on Linux and Windows; on Linux also the car-control benchmark (fails on a false positive),
a 2,000-file speed test, a SARIF report and the `.vsix` package (both kept as build artifacts).

## Speed
2,000 copies of car-control (~204,000 lines) take about **16 s** on a laptop the first time (project index included),
about 8 ms per file with all
run-time checks, coding rules and metrics (about 4 ms per file with the run-time checks only); unchanged files come from a
cache (about 0.4 ms per file). On save only the saved file is analyzed. The coding rules and metrics share one index of the
syntax tree per file. External backends are not part of these numbers. Measure with `npm run perf`.

## Layout
```
installer.ps1             one-step build + install into VS Code (Windows)
catalog/                  rule catalog (rule sets, ISO 26262 mapping) + coverage presentation
src/extension.ts          extension entry point (VS Code API)
src/core/                 pure analyzer logic, no VS Code dependency (Finding model, issue store, scheduler)
src/core/parser/          C/C++ parser (tree-sitter, WASM) and syntax-tree helpers for checks
src/core/checks/          native checks: run-time, coding rules (expressions, control flow, types, declarations), recursion, metrics; list + category map in index.ts
src/core/rules/           rule registry (descriptions in our own words, examples) and rule help text
src/core/backends/        optional cppcheck / clang-tidy: command lines, output parsers, process runner, merge
src/core/engine/          value engine: control-flow graph, value ranges, solver, file summaries, Show CFG text, cross-file knowledge interface
src/core/preprocess/      #if evaluation and macro table (small preprocessor for analysis)
src/core/project/         compile_commands.json, .sca.json, per-project context, project index (cross-file facts)
src/core/                 also: justify.ts, baseline.ts, report.ts (CSV / SARIF / HTML)
src/cli/                  headless analysis (npm run analyze)
schemas/                  JSON schema for .sca.json
src/bench/                benchmark vs. answer key, speed test (not shipped in the extension)
src/tools/catalog.ts      generates catalog/rules.json, the catalog status and docs/rules.md (npm run catalog)
src/monitor/              Issue Monitor view, editor diagnostics, status bar, save trigger (VS Code wiring)
scripts/copy-wasm.mjs     copies the parser .wasm files to out/parsers during `npm run compile`
media/                    icons
src/test/unit/            fast Mocha tests for src/core (no VS Code)
src/test/integration/     tests inside a real VS Code instance
tests/samples/            C/C++ inputs with expected findings (also the integration test workspace)
docs/                     user documentation; docs/rules.md is the generated rule reference
.vscode-test.mjs          integration test config (@vscode/test-cli)
```

## Goals
- Fast, incremental feedback inside the editor (LSP).
- Low false-positive rate; every false positive becomes a regression test.
- Standard output format (SARIF) for CI integration.

## Coding rules
Rules are described in our own words and referenced by ID only.
Official rule texts (e.g. MISRA) are copyrighted and are not included here.
