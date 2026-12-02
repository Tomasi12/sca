// Light concurrency checks: no thread model, only the two shapes that are local to one file.
//
//   runtime-bugfinder:missing-unlock  a function returns while a lock it takes is still held on that path,
//                                     although the same function gives the lock back elsewhere
//   runtime-bugfinder:data-race       an interrupt handler writes a file-level object that other code of the
//                                     file updates (read-modify-write) with no lock or critical section held
//
// Lock calls are found by name pairs: a call `..take..` is a lock when `..give..` (the same name with the
// partner word) is also called in the file: take/give, lock/unlock, acquire/release, enter/exit,
// enter/leave, disable/enable. Try-locks are not locks (they may fail). The lock object is the first
// argument without & and parentheses; no argument means one lock per pair (interrupts off).
//
// Lock state is a forward data-flow on the CFG of the locks held on *every* path (must-held). Must-held
// keeps correlated conditions quiet (`if (x) take(); ... if (x) give();`).

import { Node } from "web-tree-sitter";
import { SourceContext } from "../analyzer";
import { buildCfg, Cfg, functionName } from "../engine/cfg";
import { createFinding, Finding } from "../finding";
import { nodeRange } from "../parser/parser";
import { codeOnly, declaredName, functionsOf, nodesOf, nodesWithin } from "./ruleKit";
import { stripParens } from "./syntax";

export const MISSING_UNLOCK_RULE = "runtime-bugfinder:missing-unlock";
export const DATA_RACE_RULE = "runtime-bugfinder:data-race";
export const CONCURRENCY_RULES = [MISSING_UNLOCK_RULE, DATA_RACE_RULE];

/** Take word -> give word. Order matters: "unlock" contains "lock", so pairs are tried on whole words first. */
const PAIRS: readonly (readonly [string, string])[] = [
  ["take", "give"],
  ["lock", "unlock"],
  ["acquire", "release"],
  ["enter", "exit"],
  ["enter", "leave"],
  ["disable", "enable"],
];

/** Names that mark an interrupt handler (the same test as sca-own:missing-volatile). */
const ISR_NAME = /(^|_)(isr|irq)(_|$)|(^|_)interrupt(_|$)/i;
const HANDLER_NAME = /IRQHandler$|[A-Za-z0-9]_Handler$/;

type LockCall = { kind: "take" | "give"; lock: string };
type Held = ReadonlySet<string>;

export function checkConcurrency(source: SourceContext): Finding[] {
  if (!source.parsed) {
    return [];
  }
  const calls = new Set(nodesOf(source, "call_expression").map((c) => calleeName(c)).filter((n): n is string => !!n));
  const locks = lockClassifier(calls);
  const out: Finding[] = [];
  const fns = functionsOf(source);
  const flows = new Map<number, Flow>();
  const flowOf = (fn: Node): Flow | undefined => {
    if (!flows.has(fn.id)) {
      const f = lockFlow(fn, (c) => locks(c));
      if (f) {
        flows.set(fn.id, f);
      }
    }
    return flows.get(fn.id);
  };
  if (locks.any) {
    for (const fn of fns) {
      const flow = flowOf(fn);
      if (flow) {
        missingUnlock(source, fn, flow, out);
      }
    }
  }
  dataRace(source, fns, flowOf, out);
  return out;
}

// ---------------------------------------------------------------------------------------------- locks

function calleeName(call: Node): string | undefined {
  const f = call.childForFieldName("function");
  return f && f.type === "identifier" ? f.text : undefined;
}

/** Replaces the first `from` in `name` (any case) by `to`, in the case `from` was written in. */
function swapWord(name: string, from: string, to: string): string | undefined {
  const i = name.toLowerCase().indexOf(from);
  if (i < 0) {
    return undefined;
  }
  const written = name.slice(i, i + from.length);
  const cased = written === written.toUpperCase() ? to.toUpperCase() : written[0] === written[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to;
  return name.slice(0, i) + cased + name.slice(i + from.length);
}

type Classifier = ((call: Node) => LockCall | undefined) & { any: boolean };

/** Which call names are takes / gives, judged by the call names present in the file. */
function lockClassifier(calls: ReadonlySet<string>): Classifier {
  const takeOf = new Map<string, string>(); // call name -> take name it belongs to
  const kindOf = new Map<string, "take" | "give">();
  for (const name of calls) {
    if (/try/i.test(name)) {
      continue;
    }
    for (const [t, g] of PAIRS) {
      const partner = swapWord(name, t, g);
      // "unlock" must not count as a take of the lock/unlock pair
      if (partner && calls.has(partner) && !(t === "lock" && /unlock/i.test(name))) {
        kindOf.set(name, "take");
        takeOf.set(name, name);
        kindOf.set(partner, "give");
        takeOf.set(partner, name);
        break;
      }
    }
  }
  const classify = ((call: Node) => {
    const name = calleeName(call);
    const kind = name ? kindOf.get(name) : undefined;
    if (!name || !kind) {
      return undefined;
    }
    const arg = call.childForFieldName("arguments")?.namedChildren.find((c) => c !== null && c.type !== "comment");
    return { kind, lock: `${takeOf.get(name)}(${arg ? lockObject(arg) : ""})` };
  }) as Classifier;
  classify.any = kindOf.size > 0;
  return classify;
}

function lockObject(arg: Node): string {
  let n = stripParens(arg);
  while (n.type === "pointer_expression" && n.text.startsWith("&")) {
    const inner = n.childForFieldName("argument");
    if (!inner) {
      break;
    }
    n = stripParens(inner);
  }
  return n.text.replace(/\s+/g, "");
}

/** Shown in messages: `os_lock_take(g_dbuf_lock)` -> "g_dbuf_lock", `__disable_irq()` -> "the effect of __disable_irq()". */
function lockLabel(lock: string): string {
  const m = /^(.*)\((.*)\)$/.exec(lock);
  return m && m[2] ? m[2] : `the effect of ${lock}`;
}

// ---------------------------------------------------------------------------------------------- data-flow

interface Flow {
  readonly cfg: Cfg;
  /** Must-held locks at the start of each reachable block. */
  readonly entry: Map<number, Held>;
  readonly classify: (call: Node) => LockCall | undefined;
  /** Locks the function gives somewhere. */
  readonly gives: ReadonlySet<string>;
}

function lockFlow(fn: Node, classify: (call: Node) => LockCall | undefined): Flow | undefined {
  const cfg = buildCfg(fn);
  if (cfg.unsupported) {
    return undefined;
  }
  const gives = new Set<string>();
  const body = fn.childForFieldName("body");
  for (const c of body ? body.descendantsOfType("call_expression") : []) {
    const l = c ? classify(c) : undefined;
    if (l?.kind === "give") {
      gives.add(l.lock);
    }
  }
  const entry = new Map<number, Held>([[cfg.entry, new Set()]]);
  const todo = [cfg.entry];
  while (todo.length > 0) {
    const id = todo.shift()!;
    const out = blockOut(cfg, id, entry.get(id)!, classify);
    for (const e of cfg.blocks[id].succ) {
      const old = entry.get(e.to);
      const next = old ? new Set([...old].filter((l) => out.has(l))) : out;
      if (!old || next.size !== old.size) {
        entry.set(e.to, next);
        todo.push(e.to);
      }
    }
  }
  return { cfg, entry, classify, gives };
}

function blockOut(cfg: Cfg, id: number, held: Held, classify: (call: Node) => LockCall | undefined): Held {
  let h = held;
  for (const item of cfg.blocks[id].items) {
    h = apply(item.node, h, classify);
  }
  return h;
}

/** The lock calls in a statement, in source order. */
function apply(node: Node, held: Held, classify: (call: Node) => LockCall | undefined): Held {
  const calls = node.type === "call_expression" ? [node] : node.descendantsOfType("call_expression");
  let h: Set<string> | undefined;
  for (const c of calls) {
    const l = c ? classify(c) : undefined;
    if (!l) {
      continue;
    }
    h ??= new Set(held);
    if (l.kind === "take") {
      h.add(l.lock);
    } else {
      h.delete(l.lock);
    }
  }
  return h ?? held;
}

// ---------------------------------------------------------------------------------------------- missing-unlock

function missingUnlock(source: SourceContext, fn: Node, flow: Flow, out: Finding[]): void {
  const { cfg } = flow;
  const name = functionName(fn);
  for (const [id, start] of flow.entry) {
    if (id === cfg.exit) {
      continue;
    }
    let h = start;
    const block = cfg.blocks[id];
    for (const item of block.items) {
      h = apply(item.node, h, flow.classify);
      if (item.kind === "return") {
        report(item.node, h, "returns");
      }
    }
    const last = block.items[block.items.length - 1];
    if (block.succ.some((e) => e.to === cfg.exit) && last?.kind !== "return") {
      const close = fn.childForFieldName("body")?.lastChild;
      if (close) {
        report(close, h, "reaches its end");
      }
    }
  }

  function report(at: Node, held: Held, what: string): void {
    for (const lock of held) {
      if (flow.gives.has(lock)) {
        out.push(
          createFinding({
            ruleId: MISSING_UNLOCK_RULE,
            message: `${name}() ${what} here with ${lockLabel(lock)} still held; on other paths it is released. Release it before this ${what === "returns" ? "return" : "point"}, or use a single exit.`,
            file: source.file,
            range: nodeRange(at),
            certainty: "definite",
          })
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------- data-race

function isInterruptHandler(f: Node): boolean {
  const body = f.childForFieldName("body");
  const head = body ? f.text.slice(0, body.startIndex - f.startIndex) : f.text;
  return ISR_NAME.test(functionName(f)) || HANDLER_NAME.test(functionName(f)) || /\b(__interrupt|interrupt|__irq)\b/.test(head);
}

/** File-level objects that are not atomic, by name. */
function sharedObjects(source: SourceContext): Set<string> {
  const names = new Set<string>();
  for (const c of source.parsed?.root.namedChildren ?? []) {
    if (c?.type !== "declaration" || /\b_Atomic\b|\batomic_\w+/.test(c.text)) {
      continue;
    }
    for (const d of c.childrenForFieldName("declarator")) {
      if (d && !d.descendantsOfType("function_declarator").length && d.type !== "function_declarator") {
        const id = declaredName(d);
        if (id) {
          names.add(id.text);
        }
      }
    }
  }
  return names;
}

/** The written object of an update / assignment when it is a plain identifier. */
function writtenName(n: Node): string | undefined {
  const target = n.type === "update_expression" ? n.childForFieldName("argument") : n.childForFieldName("left");
  const t = target ? stripParens(target) : undefined;
  return t?.type === "identifier" ? t.text : undefined;
}

/** `x++`, `x += e`, `x = x + e`: the new value depends on the old one. */
function isReadModifyWrite(n: Node, name: string): boolean {
  if (n.type === "update_expression") {
    return true;
  }
  const op = n.childForFieldName("operator")?.text;
  if (op && op !== "=") {
    return true;
  }
  const right = n.childForFieldName("right");
  return !!right && new RegExp(`\\b${name}\\b`).test(codeOnly(right.text));
}

function declaresLocally(body: Node, name: string): boolean {
  return body.descendantsOfType("declaration").some((d) => d !== null && d.childrenForFieldName("declarator").some((x) => declaredName(x)?.text === name));
}

function dataRace(source: SourceContext, fns: readonly Node[], flowOf: (fn: Node) => Flow | undefined, out: Finding[]): void {
  const isr = fns.filter(isInterruptHandler);
  if (isr.length === 0) {
    return;
  }
  const shared = sharedObjects(source);
  const writes = (fn: Node) => {
    const body = fn.childForFieldName("body");
    return body ? nodesWithin(source, body, "update_expression", "assignment_expression").map((n) => ({ n, name: writtenName(n) })).filter((w) => w.name && shared.has(w.name) && !declaresLocally(body, w.name)) : [];
  };
  const isrIds = new Set(isr.map((f) => f.id));
  // first write per object in the handlers
  const isrWrite = new Map<string, { n: Node; fn: Node }>();
  for (const fn of isr) {
    for (const w of writes(fn)) {
      if (!isrWrite.has(w.name!)) {
        isrWrite.set(w.name!, { n: w.n, fn });
      }
    }
  }
  if (isrWrite.size === 0) {
    return;
  }
  const reported = new Set<string>();
  for (const fn of fns) {
    if (isrIds.has(fn.id)) {
      continue;
    }
    for (const w of writes(fn)) {
      const hit = isrWrite.get(w.name!);
      if (!hit || reported.has(w.name!) || !isReadModifyWrite(w.n, w.name!)) {
        continue;
      }
      const flow = flowOf(fn);
      const held = flow ? heldAt(flow, w.n) : undefined;
      if (!held || held.size > 0) {
        continue; // protected, or not on a path the graph knows
      }
      reported.add(w.name!);
      const line = w.n.startPosition.row + 1;
      out.push(
        createFinding({
          ruleId: DATA_RACE_RULE,
          message: `Data race: the interrupt handler ${functionName(hit.fn)}() writes ${w.name}, and ${functionName(fn)}() updates it (line ${line}: ${oneLine(w.n.text)}) without disabling interrupts or holding a lock; an interrupt between its read and write loses an update.`,
          file: source.file,
          range: nodeRange(hit.n),
          certainty: "possible",
        })
      );
    }
  }
}

/** Must-held locks just before the statement / condition that contains `node`; undefined when unknown. */
function heldAt(flow: Flow, node: Node): Held | undefined {
  const inside = (outer: Node) => node.startIndex >= outer.startIndex && node.endIndex <= outer.endIndex;
  for (const [id, start] of flow.entry) {
    let h = start;
    const block = flow.cfg.blocks[id];
    for (const item of block.items) {
      if (inside(item.node)) {
        return h;
      }
      h = apply(item.node, h, flow.classify);
    }
    for (const e of block.succ) {
      const a = e.assume;
      if (a && ((a.kind === "cond" && inside(a.node)) || (a.kind !== "cond" && inside(a.subject)))) {
        return h;
      }
    }
  }
  return undefined;
}

function oneLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}
