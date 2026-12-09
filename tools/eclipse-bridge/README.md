# OSEE Agent Bridge

A developer-only Eclipse plugin that lets an AI coding agent (such as Kiro) use your running Eclipse
for the build and test loop: edit, build, read errors, start the server, run tests, read results.
It uses your own workspace, target platform and launch configurations, so the agent sees the same
build you do.

Agent-facing usage is in [docs/ai/ide/ide-eclipse-agent-bridge.md](../../docs/ai/ide/ide-eclipse-agent-bridge.md).

## Where It Lives

- **Bundle** - `plugins/org.eclipse.osee.agent.bridge`.
- **Feature** - `features/org.eclipse.osee.agent.bridge.feature`.
- **Developer Update Site Only** - built by `plugins/org.eclipse.osee.devdeps.parent` and published
  on the devdeps p2 site (`org.eclipse.osee.devdeps.p2`) next to SpotBugs. No OSEE product or client
  feature includes it, so it never ships to end users.
- **Local Scripts** - this folder: `install.ps1`, `build.ps1`, `eclipse-bridge.ps1`, `smoke-test.ps1`.

## What It Does

- **Localhost Only** - an HTTP server on `127.0.0.1`, random port, started with the workbench.
- **Token Protected** - every request needs a random bearer token. The port and token are written
  to `<user home>/.osee-agent-bridge/<pid>.json` while Eclipse runs and deleted on exit.
- **Build And Problems** - refresh from disk, run an incremental/full/clean build, wait for it, and
  return error and warning markers (file, line, message).
- **Allowlisted Launches Only** - it can start only these launch configurations, and rejects any
  other with HTTP 403:
  - `OSEE_Application_Server_[PostGreSQL]` - demo application server on port 8089.
  - `AtsIde_Integration_TestSuite` - full integration suite.
  - `AtsIde_Quick_TestSuite` - reduced development suite (`AtsIdeQuickTestSuite`).
  - **Names Only, Not A Sandbox** - the check is by configuration name. The configurations, and the
    code they run, are workspace files the agent can edit, so the agent can run any code as you.
- **Single Test Class Runs** - runs chosen test classes through the integration test configuration
  using `AtsIdeDevTestSuite`. The saved launch configuration is not changed.
- **Console And JUnit Results** - captures console output and per-test JUnit results for launches.

It never changes your Eclipse install, preferences or launch configurations.

## Requirements

- **OSEE Developer Eclipse 4.36 Or Newer** - with this repo's projects imported. The bundle needs
  Jackson, JDT JUnit and Debug, which OSEE developer packages already contain.
- **Windows And PowerShell 7** - for the scripts in this folder.
- **JDK 21** - local builds use the install's bundled JDK when there is one, else `JAVA_HOME` or
  `javac` on `PATH`.

## Install From The Developer Update Site

Install **OSEE Agent Bridge (developer only)** from the devdeps update site, the same way as
SpotBugs, and restart. **Help > Check for Updates** keeps it current with each devdeps build.

## Local Override (Try A Change Without A New Build)

1. **Close Eclipse** - p2 cannot change an install that is running.
2. **Build And Install From Your Working Tree** - from the repo root:
   ```powershell
   tools\eclipse-bridge\install.ps1 -EclipseHome 'C:\path\to\eclipse'   # first time
   tools\eclipse-bridge\install.ps1                                     # later runs remember the install
   ```
   It compiles the bundle against that install's plugins, publishes a p2 site to
   `tools\eclipse-bridge\out\repo`, and replaces whatever bridge version is installed, newer or
   older, in one p2 operation. `-VerifyOnly` checks without changing anything.
3. **Start Eclipse** and run `tools\eclipse-bridge\eclipse-bridge.ps1 status`.

- **Versions** - devdeps builds are `1.0.0.v<UTC timestamp>-dev`, local builds
  `1.0.0.v<UTC timestamp>-local`. The newest build wins, and Installation Details shows which one
  you have.
- **Going Back** - after your change is merged, the next devdeps build is newer, so **Check for
  Updates** replaces the local build. Do not run Check for Updates while you are still testing a
  local build if a newer devdeps build exists.
- **Uninstall** - close Eclipse and run `install.ps1 -Uninstall`, or use **Help > About >
  Installation Details**.
- **Turn Off Without Uninstalling** - start Eclipse with `-Dosee.agent.bridge.disabled=true`, or
  uncheck it under **Preferences > General > Startup and Shutdown**.

## After Installing

- **Auto Build And Refresh** - turn on **Project > Build Automatically**, and **Preferences >
  General > Workspace > Refresh using native hooks or polling**, so agent edits are picked up.
- **Check It** - `tools\eclipse-bridge\eclipse-bridge.ps1 status` prints the workspace and the
  allowlisted launch configurations it found. `tools\eclipse-bridge\smoke-test.ps1` checks that it
  rejects what it should.

## Notes

<blockquote>
<b>Note</b> - An agent using the bridge gets code execution as your user. It can edit test code,
server code or a launch configuration's VM arguments and then launch it. Use the bridge only with
agents you would let run commands in your shell. Anyone who can run programs as your user can also
read the token file and use the bridge; that is the same access they already have to your
workspace. The bridge does not listen on any network interface other than loopback.
</blockquote>

- **Several Eclipse Instances** - each one writes its own connection file. Pass `-Workspace` or set
  `OSEE_BRIDGE_WORKSPACE` to choose one.
- **Launch Dialogs** - PDE plug-in validation or "errors in workspace" prompts still appear in
  Eclipse, and a launch waits until they are answered.
- **Changing The Allowlist** - edit `ALLOWED_LAUNCHES` in
  `plugins/org.eclipse.osee.agent.bridge/src/org/eclipse/osee/agent/bridge/BridgeServer.java`, then
  use the local override.
- **Maven Build** - `mvn verify` in `plugins/org.eclipse.osee.devdeps.parent` builds the devdeps
  site, including the bridge. Use Maven 3.9.x; Tycho 4.0.10 failed to start under Maven 3.10.0.
