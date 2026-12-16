# AI Contributing Guide

## Communication

Be succinct and direct. Lead with the answer, cut preamble and filler, and prefer the shortest response that fully addresses the request. Scale detail to the task — brief for simple things, thorough only when complexity warrants.

## Code quality standards

Before implementing, evaluate whether your approach is the simplest correct solution that works WITH the framework/library, not against it. If you're fighting the tool, step back and find the idiomatic path.

### Understand before you act

Do not make blind changes. If you lack enough context to confidently implement a feature or diagnose a bug:

1. **Ask.** Request clarification from the user — a targeted question is faster than a wrong implementation.
2. **Investigate.** Read the relevant code, trace the data flow, check logs, or add temporary instrumentation (console output, breakpoints, test assertions) to confirm your hypothesis before changing production code.
3. **State your assumptions.** If you must proceed with incomplete information, explicitly call out what you're assuming and why — so it can be corrected early.

Never guess at root causes or apply speculative fixes. When something doesn't work as expected, add instrumentation to observe the actual behavior before attempting a fix. A wrong fix wastes more time than the investigation would have taken.

### Design for quality

Do not cut corners. Research industry best practices before implementing infrastructure, architecture, or patterns that will be long-lived. Use the best architecture — not the quickest one to type. If multiple approaches exist, compare them honestly and choose based on correctness, performance, and maintainability — not implementation speed. "Best" usually means the simplest design that fully meets the need, not the most elaborate one.

### Keep it simple

- **Simplest thing that fully works.** Add complexity (layers, options, abstractions, configurability) only when a current requirement needs it and it pays for itself. Not for hypothetical future needs.
- **Simple, but built to grow.** Simplicity is about not building what isn't needed, not about designs that paint us into a corner. Make the code robust, scalable, and extensible:
  - **Robust:** handles real-world inputs, failures, and concurrency (see "Correctness first").
  - **Scalable:** works at realistic data sizes and load. No per-item requests, unbounded loads, or quadratic work where the data can grow.
  - **Extensible:** the likely next change (another file type, another state, another product's data) is an addition at a clear extension point — a registry entry, an enum value, a new implementation of an interface — not a rewrite.
  - **The line:** add the seam that makes growth cheap; don't build the future features themselves.
- **Less code for the same result wins.** If a smaller change is just as correct, readable, and maintainable, write that one. Every line is something to review, test, and maintain.
- **Use what already exists.** Before writing something new, check the platform, the framework (Angular, Material, CDK, RxJS, OSGi, ORCS), and this codebase for an existing feature or utility.

### Adopt standard solutions before building your own

For well-established problems, prefer a mature, widely used, maintained solution over a hand-rolled one. This matters most for large or security-sensitive features — authentication, authorization, user and group management, session handling, cryptography, date/time handling, parsing standard formats — where a home-grown version is a long-term maintenance cost and a likely source of bugs.

Build it yourself only when one of these holds, and say which in the change:

- **No adequate option.** The available options don't meet the requirements.
- **Simpler to own.** It is small and simple enough that it isn't worth the cost of another dependency (supply-chain risk, upgrades, bundle size, licensing).
- **Doesn't fit.** A standard option would fight the framework or architecture, or doesn't make sense here.

Before adding a new dependency, check its license compatibility with EPL-2.0, maintenance activity, and size, and prefer one already in use in the repo. For a non-trivial feature, name the standard options considered and why one was or wasn't used.

### Requirements for all code output

1. **Correctness first.** Handle edge cases, null/undefined states, error paths, and boundary conditions. Don't assume happy-path-only usage.
2. **Idiomatic over clever.** Use framework conventions and established patterns. Prefer readability over brevity. Name things clearly.
3. **Performance-aware.** Avoid unnecessary allocations, redundant computations, and O(n²) where O(n) exists. Call out performance-sensitive decisions explicitly.
4. **Maintainable structure.** Single responsibility. No god functions. Minimal coupling between components. If something is reused, extract it. If it's not, don't prematurely abstract.
5. **No dead code or duplication.** If you find yourself copying logic, refactor. If code isn't reachable, remove it.
6. **Succinct comments.** Explain *why*, not *what* the code already says.
   - **Default to 1–2 lines.** That is the norm, not the floor to argue up from.
   - **Earn every line past the second.** A comment longer than the code it explains, or longer than two lines, needs a concrete reason that would otherwise cost a reader real time: a non-obvious race, a subtle invariant, a hard-won gotcha, a decision that looks wrong without context. "Being thorough" is not such a reason.
   - **Cut, don't pad.** Before expanding a comment, first try deleting words: drop restatement of the code, background the reader already has, and narration of what the change *was* (that belongs in the commit/PR, not the source). Prefer the shortest version that still carries the *why*.
   - **No change-narration.** Don't write "previously X; now Y" or justify a value against its old value in source comments — state the current reason only.

   ```ts
   // Over-written — restates the code and narrates the fix:
   // `tw-relative` anchors the absolutely-positioned indicator. The indicator takes
   // NO flow space (absolute) and the host adds NO padding, so it neither reflows the
   // field when it toggles nor widens the host — which keeps grouped instances aligned
   // and matches every other field that has no such gutter (an earlier tw-pr-6 broke that).

   // Essential why only:
   // `tw-relative` anchors the absolute indicator. No padding/width here: it must not
   // reflow or widen the field (that misaligns grouped instances and the applicability row).
   ```
7. **Self-critique before presenting.** Review your output for fragility, duplication, missing error handling, and unnecessary complexity. Fix problems rather than noting them as acceptable tradeoffs.
8. **Be direct.** If a premise in the request is wrong or suboptimal, say so with reasoning. Do not agree to be agreeable.

### When presenting code

- State the approach and why it's preferred over alternatives (one sentence, not an essay).
- If there's a meaningful tradeoff, name it.
- If the implementation is partial or has known limitations, say so explicitly.

---

## docs/ai/ structure

```
docs/ai/
├── CONTRIBUTING.md                  ← This file (always loaded by Kiro)
└── <subsystem>/<feature>.md         ← Max 3 levels. Kebab-case. No empty folders.
```

Each doc gets its own steering pointer. One doc, one pointer. No sharing.

## Adding a doc

1. Create your `.md` file with this frontmatter:

```yaml
---
summary: "One-line description"
tags: [tag1, tag2]
fileMatch: "glob matching relevant source files"
---
```

2. Create a steering pointer at `.kiro/steering/conditional/docs/<same-filename-as-doc>.md`:

```markdown
---
inclusion: fileMatch
fileMatchPattern: "<your fileMatch value>"
---

#[[file:docs/ai/<your-doc-path>.md]]
```

Pointer filename = doc filename. Always 1:1.

If you forget step 2, Kiro will create it next session (self-healing).

## Removing a doc

Delete the file. Kiro will clean up the orphaned pointer next session.

## Steering directory layout

```
.kiro/steering/
├── auto/
│   └── docs/           ← Always-loaded doc steering (CONTRIBUTING.md + self-healing)
└── conditional/
    └── docs/           ← One pointer per doc, filename matches the doc it points to
```

The `docs/` subfolder separates documentation pointers from other steering (coding rules, PR policies, etc.) that your team may add later.

## fileMatch patterns

Be specific. Match only the source files the doc covers.
- Good: `"**/SoftwareReqVolatility*"`, `"web/apps/osee/src/app/mim/**"`
- Bad: `"**/*"`, `"**/*.ts"`

Broad docs (like web coding standards) can use broad patterns (`"web/**"`).

## Multi-agent contract

1. **Read before you write.** Check docs/ai/ before changing a subsystem.
2. **Write after significant changes.** If another agent would need to know, doc it.
3. **Fix stale docs.** If a doc contradicts source code, update it.
4. **Formalize raw docs.** If you find a `.md` in `docs/ai/` without frontmatter, read it, infer summary/tags/fileMatch, add the frontmatter, and create the steering pointer at `.kiro/steering/conditional/docs/`. If it's in the wrong subfolder, move it to the right `<subsystem>/<feature>.md` path.
5. **Trust, but verify.** Docs are a starting point. Always check source.

---

## Do not build or run this repository

Do not attempt to compile, build, or run OSEE as part of a change. There is no expectation that an agent produces a green build locally, and the tooling to do so is intentionally not assumed to be present.

**Exception: the Eclipse agent bridge.** If `tools\eclipse-bridge\eclipse-bridge.ps1 status` succeeds, the developer has installed the optional bridge in their running Eclipse. Then build, launch the demo server and run integration tests only through that script, as described in `docs/ai/ide/ide-eclipse-agent-bridge.md`. If `status` fails, the rules below apply unchanged.

- Do not invoke `mvn`, `bazel`, `tycho`, `npm run build`, or any equivalent build/compile step to "verify" a change.
- Do not start servers, IDE clients, or test harnesses to check your work.
- Verify changes by reading the code and confirming types, signatures, imports, and call sites against the existing source instead.

This applies to both runtime tiers, and neither may be built or launched by an agent:

- **Eclipse / Java client** (`org.eclipse.osee.ats.ide` and other `*.ide` bundles): the Eclipse RCP application. Do not launch the workbench or run client integration tests.
- **Java server** (`org.eclipse.osee.ats.rest` and other server bundles): the REST/OSGi server. Do not start the server or hit its endpoints.

Respect the bundle layering when reasoning about where code belongs (`ats.api` -> `ats.core` -> `ats.rest` / `ats.ide`); shared logic that both the client and server need goes in `ats.core` (or `ats.api` for pure interfaces/model), not duplicated per tier.
