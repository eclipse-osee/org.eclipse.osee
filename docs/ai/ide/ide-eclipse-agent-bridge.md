---
summary: "Optional Eclipse agent bridge: how an agent builds, reads problems, launches the demo server and runs full, quick or single-class integration tests through the developer's running Eclipse"
tags: [ide, eclipse, build, test, launch, integration-tests, agent, kiro, bridge, junit]
fileMatch: "tools/eclipse-bridge/**,plugins/org.eclipse.osee.agent.bridge/**,features/org.eclipse.osee.agent.bridge.feature/**,plugins/org.eclipse.osee.ats.ide.integration.tests/*.launch,plugins/org.eclipse.osee.ats.ide.integration.tests/**/*TestSuite.java,plugins/org.eclipse.osee.ats.ide.integration.tests/**/*_Suite.java,plugins/org.eclipse.osee.ats.ide.integration.tests/**/DevTest*.java,plugins/org.eclipse.osee.support.config/launchConfig/**"
---

# Eclipse Agent Bridge

The bridge is a developer-only Eclipse plugin (`plugins/org.eclipse.osee.agent.bridge`, published on the devdeps update site, never in the product) that a developer installs in their
own Eclipse. With it running, an agent can build, read compile errors, start the demo server and run
integration tests through that Eclipse. Install steps for people are in `tools/eclipse-bridge/README.md`.

## When It Applies

- **Check First** - run `tools\eclipse-bridge\eclipse-bridge.ps1 status`. If it reports a workspace,
  the bridge is available and this doc applies. This is the exception to "Do not build or run this
  repository" in `docs/ai/CONTRIBUTING.md`.
- **No Bridge, No Build** - if `status` fails, do not build or run anything. Verify by reading code,
  and mention that the bridge exists if the user wants an agent-driven test loop.
- **Never Bypass It** - do not run Maven/Tycho, start Java directly, edit the Eclipse install, or
  change launch configurations. Use only the commands below.

## Development Loop

1. **Edit Files** - Eclipse picks up changes when auto refresh is on; `build` refreshes anyway.
2. **Build** - `eclipse-bridge.ps1 build` (optionally `-Project <bundle>`). Returns error count and
   the first errors. Fix errors before launching; the server runs against Eclipse's `bin/` output.
3. **Start The Server** - `launch -Name server`, then
   `wait -Id <id> -Pattern "Registered servlet '/osee/console'" -TimeoutSec 240`. Port 8089.
   `launch` returns 409 if it is already running; reuse it, or pass `-Restart` after server code changes.
4. **Run Tests** - pick the smallest scope that covers the change (see below).
5. **Read Results** - `info -Id <id>` for counts, `tests -Id <id> -FailuresOnly` for traces,
   `output -Id <id>` for console text.

## Test Scopes

- **Single Class (Default While Developing)** -
  `launch -Name tests -TestClass TransitionManagerTest[,OtherTest] [-TestMethod name]`.
  Runs `AtsIdeDevTestSuite` (runner `util.DevTestSuiteRunner`) via an unsaved working copy of
  `AtsIde_Integration_TestSuite`. Short names resolve against the integration test bundle's `src`.
  - **DB Init Always Runs** - the demo DB init and populate suites run first, then `DevTestSetup`
    (client settings from `AtsTest_AllAts_Suite`), then the requested classes. Every other test
    depends on a freshly populated demo DB, so this is not optional.
  - **`-TestMethod`** - filters the requested classes only; DB init and `DevTestSetup` still run.
- **Quick Suite** - `launch -Name quick`. `AtsIdeQuickTestSuite`: demo DB init/populate and server
  checks, `AtsTest_QuickAts_Suite` (query, `AtsApiServiceTest`, `TransitionManagerTest`, action,
  `AtsRestCoverageTest`), then framework access/core and ORCS rest/services/health. Use it before
  handing work back.
- **Full Suite** - `launch -Name tests`. `AtsIdeIntegrationTestSuite`, roughly 6 minutes of tests plus
  startup. Run when the user asks or before a merge.

<blockquote>
<b>Note</b> - Do not block on one long call while a suite runs. Poll <code>info -Id &lt;id&gt;</code>
every minute or two so the user can interrupt. Stop a run with <code>terminate -Id &lt;id&gt;</code>.
</blockquote>

## Suite Ordering Rule

- **ATS Right After Populate** - `AtsTest_AllAts_Suite` and `AtsTest_QuickAts_Suite` must run directly
  after `DemoDbPopulateSuite`. The query tests assert search counts from populate, and later suites
  create artifacts that change them.

## Known Behavior

- **`wait -Pattern` Matches Within A Line** - each search resumes at the start of the last line
  already searched, so a pattern that spans several lines can be missed.
- **Timeouts Are Capped** - `wait` is capped at 1800 seconds and `build`/`refresh` at 3600.
- **Restart And Terminate Confirm The Stop** - `launch -Restart` checks the whole request first, and
  returns 409 without starting anything if the old launch has not stopped after 30 seconds.
  `terminate` returns 409 in the same case.
- **PDE Dialogs** - plug-in validation or "errors in workspace" prompts appear in the user's Eclipse
  and the launch waits. If a launch makes no progress, ask the user to check Eclipse.
- **ServletConfig Errors At Startup** - the server may log many `ServletConfig has not been
  initialized` errors and still serve REST and pass the suites. See `ide-compile-and-launch.md`.
- **Demo Auth** - REST calls need the `osee.account.id` header, e.g. `61106791` (Joe Smith); without
  it the server returns 401.

## Key Sources

- **Updating The Bridge** - after changing bridge source, ask the user to close Eclipse, then run
  `tools\eclipse-bridge\install.ps1` (local override). It refuses to run while that Eclipse is open.
  The devdeps build (`plugins/org.eclipse.osee.devdeps.parent`) packages the same bundle for the
  developer update site; it is never part of the client product.
- **Plugin** - `plugins/org.eclipse.osee.agent.bridge/src/org/eclipse/osee/agent/bridge/BridgeServer.java`
  (endpoints, `ALLOWED_LAUNCHES`, test override) and `LaunchTracker.java` (console and JUnit capture).
- **Scripts** - `tools/eclipse-bridge/install.ps1` (build and install or update with the p2
  director), `build.ps1` (build and publish update site only), `eclipse-bridge.ps1` (client),
  `smoke-test.ps1` (checks rejections without launching).
- **Suites** - `AtsIdeQuickTestSuite`, `AtsTest_QuickAts_Suite`, `AtsIdeDevTestSuite`,
  `util/DevTestSuiteRunner`, `util/DevTestSetup` in `org.eclipse.osee.ats.ide.integration.tests`.
