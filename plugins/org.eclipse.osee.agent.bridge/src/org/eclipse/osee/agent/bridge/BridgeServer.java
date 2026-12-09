/*********************************************************************
 * Copyright (c) 2026 Boeing
 *
 * This program and the accompanying materials are made
 * available under the terms of the Eclipse Public License 2.0
 * which is available at https://www.eclipse.org/legal/epl-2.0/
 *
 * SPDX-License-Identifier: EPL-2.0
 *
 * Contributors:
 *     Boeing - initial API and implementation
 **********************************************************************/

package org.eclipse.osee.agent.bridge;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;
import java.util.regex.PatternSyntaxException;
import org.eclipse.core.resources.IMarker;
import org.eclipse.core.resources.IProject;
import org.eclipse.core.resources.IResource;
import org.eclipse.core.resources.IWorkspace;
import org.eclipse.core.resources.IncrementalProjectBuilder;
import org.eclipse.core.resources.ResourcesPlugin;
import org.eclipse.core.runtime.CoreException;
import org.eclipse.core.runtime.ILog;
import org.eclipse.core.runtime.IPath;
import org.eclipse.core.runtime.NullProgressMonitor;
import org.eclipse.core.runtime.OperationCanceledException;
import org.eclipse.core.runtime.Platform;
import org.eclipse.core.runtime.jobs.Job;
import org.eclipse.debug.core.DebugPlugin;
import org.eclipse.debug.core.ILaunch;
import org.eclipse.debug.core.ILaunchConfiguration;
import org.eclipse.debug.core.ILaunchConfigurationWorkingCopy;
import org.eclipse.debug.core.ILaunchManager;

/**
 * Localhost-only HTTP bridge. Every request needs "Authorization: Bearer &lt;token&gt;". The port and token are written
 * to %USERPROFILE%\.osee-agent-bridge\&lt;pid&gt;.json while the server runs.
 */
final class BridgeServer {

   /**
    * The only launch configurations the bridge will start, matched by name. This limits what is launched, not what
    * runs: the configs and the code they run are workspace files a client can edit, so a client has code execution as
    * the user.
    */
   static final Set<String> ALLOWED_LAUNCHES =
      new LinkedHashSet<>(Arrays.asList("OSEE_Application_Server_[PostGreSQL]", "AtsIde_Integration_TestSuite",
         "AtsIde_Quick_TestSuite"));

   /** Launch type of the JUnit plug-in test configs; only these accept a test class override. */
   private static final String JUNIT_PLUGIN_TYPE = "org.eclipse.pde.ui.JunitLaunchConfig";
   private static final String DEV_SUITE = "org.eclipse.osee.ats.ide.integration.tests.AtsIdeDevTestSuite";
   private static final String ATTR_MAIN_TYPE = "org.eclipse.jdt.launching.MAIN_TYPE";
   private static final String ATTR_VM_ARGS = "org.eclipse.jdt.launching.VM_ARGUMENTS";
   private static final String ATTR_TEST_NAME = "org.eclipse.jdt.junit.TESTNAME";
   private static final String ATTR_CONTAINER = "org.eclipse.jdt.junit.CONTAINER";
   private static final Pattern CLASS_NAME = Pattern.compile("[A-Za-z_$][\\w$]*(\\.[A-Za-z_$][\\w$]*)*");
   private static final Pattern METHOD_NAME = Pattern.compile("[A-Za-z_$][\\w$]*");

   private static final int MAX_WAIT_SEC = 1800;
   private static final int MAX_BUILD_SEC = 3600;
   private static final long TERMINATE_WAIT_MS = 30_000;

   private static final String VERSION = "1";
   private static BridgeServer instance;

   private final LaunchTracker tracker = new LaunchTracker();
   private HttpServer http;
   private ExecutorService executor;
   private byte[] token;
   private Path connectionFile;

   static synchronized void startInstance() throws IOException {
      if (instance == null) {
         BridgeServer s = new BridgeServer();
         s.start();
         instance = s;
      }
   }

   static synchronized void stopInstance() {
      if (instance != null) {
         instance.stop();
         instance = null;
      }
   }

   private void start() throws IOException {
      byte[] raw = new byte[32];
      new SecureRandom().nextBytes(raw);
      String tokenText = HexFormat.of().formatHex(raw);
      token = tokenText.getBytes(StandardCharsets.US_ASCII);

      int port = Integer.getInteger("osee.agent.bridge.port", 0);
      http = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), port), 0);
      // Cached, not fixed: wait, build and launch requests block for minutes, and status, output and terminate
      // must still get a thread while they do. Clients are token holders on loopback only.
      executor = Executors.newCachedThreadPool(r -> {
         Thread t = new Thread(r, "osee-agent-bridge");
         t.setDaemon(true);
         return t;
      });
      http.setExecutor(executor);
      http.createContext("/", this::handle);
      try {
         // The socket is bound by create, so the port is known; write the file before serving anything.
         writeConnectionFile(tokenText);
         http.start();
         tracker.install();
      } catch (IOException | RuntimeException ex) {
         stop();
         throw ex;
      }
   }

   private void stop() {
      tracker.uninstall();
      if (http != null) {
         http.stop(0);
      }
      if (executor != null) {
         executor.shutdownNow();
      }
      if (connectionFile != null) {
         try {
            Files.deleteIfExists(connectionFile);
         } catch (IOException ex) {
            // do nothing - best-effort cleanup on shutdown
         }
      }
   }

   private void writeConnectionFile(String tokenText) throws IOException {
      Path dir = Paths.get(System.getProperty("user.home"), ".osee-agent-bridge");
      Files.createDirectories(dir);
      connectionFile = dir.resolve(ProcessHandle.current().pid() + ".json");
      Map<String, Object> c = Json.obj();
      c.put("version", VERSION);
      c.put("port", http.getAddress().getPort());
      c.put("token", tokenText);
      c.put("pid", ProcessHandle.current().pid());
      c.put("workspace", workspaceLocation());
      Files.writeString(connectionFile, Json.write(c), StandardCharsets.UTF_8);
   }

   // ---------------------------------------------------------------- dispatch

   private void handle(HttpExchange ex) throws IOException {
      try (ex) {
         dispatch(ex);
      }
   }

   /** Error responses are sent here, inside handle's try, so the exchange is still open. */
   private void dispatch(HttpExchange ex) throws IOException {
      try {
         if (!authorized(ex)) {
            send(ex, 401, error("missing or bad bearer token"));
            return;
         }
         String method = ex.getRequestMethod();
         String path = ex.getRequestURI().getPath();
         Map<String, String> q = query(ex);
         String[] parts = path.replaceAll("^/+|/+$", "").split("/");

         if (path.equals("/status") && method.equals("GET")) {
            send(ex, 200, status());
         } else if (path.equals("/refresh") && method.equals("POST")) {
            send(ex, 200, build(q, false));
         } else if (path.equals("/build") && method.equals("POST")) {
            send(ex, 200, build(q, true));
         } else if (path.equals("/problems") && method.equals("GET")) {
            send(ex, 200, problems(q));
         } else if (path.equals("/launches") && method.equals("GET")) {
            send(ex, 200, launches());
         } else if (path.equals("/launch") && method.equals("POST")) {
            launch(ex, q);
         } else if (parts.length >= 2 && parts[0].equals("launch")) {
            launchItem(ex, method, parts, q);
         } else {
            send(ex, 404, error("unknown endpoint " + method + " " + path));
         }
      } catch (IllegalArgumentException e) {
         send(ex, 400, error(e.getMessage()));
      } catch (Exception e) {
         ILog.of(BridgeServer.class).error(
            "Agent bridge request failed: " + ex.getRequestMethod() + " " + ex.getRequestURI().getPath(), e);
         send(ex, 500, error(e.getClass().getSimpleName() + ": " + e.getMessage()));
      }
   }

   private boolean authorized(HttpExchange ex) {
      String h = ex.getRequestHeaders().getFirst("Authorization");
      if (h == null || !h.startsWith("Bearer ")) {
         return false;
      }
      return MessageDigest.isEqual(token, h.substring(7).trim().getBytes(StandardCharsets.US_ASCII));
   }

   private void launchItem(HttpExchange ex, String method, String[] parts, Map<String, String> q)
      throws Exception {
      int id;
      try {
         id = Integer.parseInt(parts[1]);
      } catch (NumberFormatException e) {
         throw new IllegalArgumentException("bad launch id " + parts[1]);
      }
      LaunchTracker.Tracked t = tracker.get(id);
      if (t == null) {
         send(ex, 404, error("no tracked launch " + id));
         return;
      }
      String action = parts.length > 2 ? parts[2] : "";
      switch (action) {
         case "" -> send(ex, 200, t.describe());
         case "output" -> send(ex, 200, t.read(longParam(q, "offset", 0), intParam(q, "max", 200_000)));
         case "wait" -> {
            Pattern p = null;
            String regex = q.get("pattern");
            if (regex != null && !regex.isEmpty()) {
               try {
                  p = Pattern.compile(regex);
               } catch (PatternSyntaxException e) {
                  throw new IllegalArgumentException("bad pattern: " + e.getDescription());
               }
            }
            long timeoutMs = 1000L * timeoutSecParam(q, 300, MAX_WAIT_SEC);
            send(ex, 200, t.waitFor(p, longParam(q, "offset", 0), timeoutMs));
         }
         case "tests" -> send(ex, 200, t.tests(Boolean.parseBoolean(q.getOrDefault("failuresOnly", "false"))));
         case "terminate" -> {
            if (!method.equals("POST")) {
               send(ex, 405, error("use POST"));
               return;
            }
            if (!terminate(t.launch, TERMINATE_WAIT_MS)) {
               Map<String, Object> e = error("launch did not terminate within " + TERMINATE_WAIT_MS / 1000 + "s");
               e.put("id", t.id);
               send(ex, 409, e);
               return;
            }
            send(ex, 200, t.describe());
         }
         default -> send(ex, 404, error("unknown launch action " + action));
      }
   }

   // ---------------------------------------------------------------- status / build / problems

   private Map<String, Object> status() {
      IWorkspace ws = ResourcesPlugin.getWorkspace();
      Map<String, Object> s = Json.obj();
      s.put("bridgeVersion", VERSION);
      s.put("workspace", workspaceLocation());
      s.put("eclipseBuildId", System.getProperty("eclipse.buildId"));
      s.put("autoBuilding", ws.isAutoBuilding());
      s.put("projects", ws.getRoot().getProjects().length);
      s.put("buildJobsRunning", Job.getJobManager().find(ResourcesPlugin.FAMILY_AUTO_BUILD).length + Job.getJobManager().find(
         ResourcesPlugin.FAMILY_MANUAL_BUILD).length);
      s.put("allowedLaunches", new ArrayList<>(ALLOWED_LAUNCHES));
      List<Object> found = new ArrayList<>();
      for (String name : ALLOWED_LAUNCHES) {
         found.add(Map.of("name", name, "found", findConfig(name) != null));
      }
      s.put("launchConfigs", found);
      return s;
   }

   /**
    * Refreshes the workspace (or one project) from disk, then optionally builds, waiting for all build jobs.
    */
   private Map<String, Object> build(Map<String, String> q, boolean doBuild) throws CoreException {
      long start = System.currentTimeMillis();
      long deadline = start + 1000L * timeoutSecParam(q, 1800, MAX_BUILD_SEC);
      DeadlineMonitor monitor = new DeadlineMonitor(deadline);
      IWorkspace ws = ResourcesPlugin.getWorkspace();
      String projectName = q.get("project");
      IProject project = null;
      if (projectName != null && !projectName.isEmpty()) {
         project = ws.getRoot().getProject(projectName);
         if (!project.exists()) {
            throw new IllegalArgumentException("no project " + projectName);
         }
      }
      String kind = q.getOrDefault("kind", "incremental");
      int buildKind = switch (kind) {
         case "incremental" -> IncrementalProjectBuilder.INCREMENTAL_BUILD;
         case "full" -> IncrementalProjectBuilder.FULL_BUILD;
         case "clean" -> IncrementalProjectBuilder.CLEAN_BUILD;
         default -> throw new IllegalArgumentException("kind must be incremental, full or clean");
      };

      boolean timedOut = false;
      try {
         IResource target = project != null ? project : ws.getRoot();
         target.refreshLocal(IResource.DEPTH_INFINITE, monitor);
         if (doBuild) {
            if (project != null) {
               project.build(buildKind, monitor);
               if (buildKind == IncrementalProjectBuilder.CLEAN_BUILD) {
                  project.build(IncrementalProjectBuilder.FULL_BUILD, monitor);
               }
            } else {
               ws.build(buildKind, monitor);
               if (buildKind == IncrementalProjectBuilder.CLEAN_BUILD) {
                  ws.build(IncrementalProjectBuilder.FULL_BUILD, monitor);
               }
            }
         }
         // Let auto-refresh and auto-build triggered by the refresh drain too.
         Job.getJobManager().join(ResourcesPlugin.FAMILY_AUTO_REFRESH, monitor);
         Job.getJobManager().join(ResourcesPlugin.FAMILY_MANUAL_REFRESH, monitor);
         if (doBuild) {
            Job.getJobManager().join(ResourcesPlugin.FAMILY_AUTO_BUILD, monitor);
            Job.getJobManager().join(ResourcesPlugin.FAMILY_MANUAL_BUILD, monitor);
         }
      } catch (OperationCanceledException e) {
         timedOut = true;
      } catch (InterruptedException e) {
         Thread.currentThread().interrupt();
         timedOut = true;
      }

      Map<String, Object> r = Json.obj();
      r.put("action", doBuild ? "build" : "refresh");
      if (doBuild) {
         r.put("kind", kind);
      }
      r.put("project", projectName);
      r.put("durationMs", System.currentTimeMillis() - start);
      r.put("timedOut", timedOut);
      Map<String, String> pq = new HashMap<>();
      pq.put("severity", "error");
      pq.put("limit", q.getOrDefault("limit", "50"));
      if (projectName != null) {
         pq.put("project", projectName);
      }
      r.put("errors", problems(pq));
      return r;
   }

   private Map<String, Object> problems(Map<String, String> q) throws CoreException {
      String severity = q.getOrDefault("severity", "error");
      int minSeverity = switch (severity) {
         case "error" -> IMarker.SEVERITY_ERROR;
         case "warning" -> IMarker.SEVERITY_WARNING;
         case "all" -> IMarker.SEVERITY_INFO;
         default -> throw new IllegalArgumentException("severity must be error, warning or all");
      };
      int limit = intParam(q, "limit", 200);
      String projectName = q.get("project");
      IResource scope = ResourcesPlugin.getWorkspace().getRoot();
      if (projectName != null && !projectName.isEmpty()) {
         scope = ResourcesPlugin.getWorkspace().getRoot().getProject(projectName);
         if (!scope.exists()) {
            throw new IllegalArgumentException("no project " + projectName);
         }
      }
      IMarker[] markers = scope.findMarkers(IMarker.PROBLEM, true, IResource.DEPTH_INFINITE);
      List<IMarker> kept = new ArrayList<>();
      int errors = 0;
      int warnings = 0;
      for (IMarker m : markers) {
         int sev = m.getAttribute(IMarker.SEVERITY, IMarker.SEVERITY_INFO);
         if (sev == IMarker.SEVERITY_ERROR) {
            errors++;
         } else if (sev == IMarker.SEVERITY_WARNING) {
            warnings++;
         }
         if (sev >= minSeverity) {
            kept.add(m);
         }
      }
      kept.sort(Comparator.<IMarker>comparingInt(m -> -m.getAttribute(IMarker.SEVERITY, 0)).thenComparing(
         m -> m.getResource().getFullPath().toString()).thenComparingInt(m -> m.getAttribute(IMarker.LINE_NUMBER, 0)));

      List<Object> list = new ArrayList<>();
      for (IMarker m : kept) {
         if (list.size() >= limit) {
            break;
         }
         IResource res = m.getResource();
         Map<String, Object> p = Json.obj();
         int sev = m.getAttribute(IMarker.SEVERITY, IMarker.SEVERITY_INFO);
         p.put("severity", sev == IMarker.SEVERITY_ERROR ? "error" : sev == IMarker.SEVERITY_WARNING ? "warning" : "info");
         p.put("project", res.getProject() != null ? res.getProject().getName() : null);
         p.put("path", res.getFullPath().toString());
         IPath loc = res.getLocation();
         p.put("file", loc != null ? loc.toOSString() : null);
         int line = m.getAttribute(IMarker.LINE_NUMBER, -1);
         p.put("line", line >= 0 ? line : null);
         p.put("message", m.getAttribute(IMarker.MESSAGE, ""));
         p.put("type", m.getType());
         list.add(p);
      }
      Map<String, Object> r = Json.obj();
      r.put("errorCount", errors);
      r.put("warningCount", warnings);
      r.put("returned", list.size());
      r.put("problems", list);
      return r;
   }

   // ---------------------------------------------------------------- launches

   private Map<String, Object> launches() {
      List<Object> list = new ArrayList<>();
      for (LaunchTracker.Tracked t : tracker.all()) {
         list.add(t.describe());
      }
      Map<String, Object> r = Json.obj();
      r.put("allowedLaunches", new ArrayList<>(ALLOWED_LAUNCHES));
      r.put("launches", list);
      return r;
   }

   private void launch(HttpExchange ex, Map<String, String> q) throws Exception {
      String name = q.get("name");
      if (name == null || !ALLOWED_LAUNCHES.contains(name)) {
         send(ex, 403, error("launch not allowed: " + name + ". Allowed: " + ALLOWED_LAUNCHES));
         return;
      }
      String mode = q.getOrDefault("mode", ILaunchManager.RUN_MODE);
      if (!mode.equals(ILaunchManager.RUN_MODE) && !mode.equals(ILaunchManager.DEBUG_MODE)) {
         throw new IllegalArgumentException("mode must be run or debug");
      }
      ILaunchConfiguration config = findConfig(name);
      if (config == null) {
         send(ex, 404, error("launch configuration not found in workspace: " + name));
         return;
      }
      // Validate the whole request before touching a running launch, so a bad request never stops it.
      Map<String, Object> override = Json.obj();
      ILaunchConfiguration toLaunch = withTestOverride(config, q, override);
      LaunchTracker.Tracked running = tracker.runningFor(name);
      if (running == null) {
         running = untrackedRunning(config);
      }
      if (running != null) {
         if (!Boolean.parseBoolean(q.getOrDefault("restart", "false"))) {
            Map<String, Object> e = error("already running; pass restart=true to stop it first");
            e.put("id", running.id);
            send(ex, 409, e);
            return;
         }
         if (!terminate(running.launch, TERMINATE_WAIT_MS)) {
            Map<String, Object> e =
               error("previous launch did not terminate within " + TERMINATE_WAIT_MS / 1000 + "s; not restarted");
            e.put("id", running.id);
            send(ex, 409, e);
            return;
         }
      }
      ILaunch launch = toLaunch.launch(mode, new NullProgressMonitor(), false, true);
      LaunchTracker.Tracked t = tracker.track(name, mode, launch);
      if (!override.isEmpty()) {
         t.setOverride(override);
      }
      send(ex, 200, t.describe());
   }

   /**
    * When testClasses is given, returns an unsaved working copy that runs AtsIdeDevTestSuite with the classes passed
    * as system properties. The saved launch configuration is never changed.
    */
   private static ILaunchConfiguration withTestOverride(ILaunchConfiguration config, Map<String, String> q,
      Map<String, Object> override) throws CoreException {
      String classes = q.get("testClasses");
      String method = q.get("testMethod");
      if (classes == null || classes.isBlank()) {
         if (method != null && !method.isBlank()) {
            throw new IllegalArgumentException("testMethod needs testClasses");
         }
         return config;
      }
      if (!JUNIT_PLUGIN_TYPE.equals(config.getType().getIdentifier())) {
         throw new IllegalArgumentException(config.getName() + " is not a JUnit plug-in test launch");
      }
      List<String> names = new ArrayList<>();
      for (String c : classes.split(",")) {
         String n = c.trim();
         if (!CLASS_NAME.matcher(n).matches()) {
            throw new IllegalArgumentException("bad test class name: " + n);
         }
         names.add(n);
      }
      if (method != null && !method.isBlank() && !METHOD_NAME.matcher(method.trim()).matches()) {
         throw new IllegalArgumentException("bad test method name: " + method);
      }
      StringBuilder vmArgs = new StringBuilder(config.getAttribute(ATTR_VM_ARGS, ""));
      vmArgs.append("\n-Dosee.dev.test.classes=").append(String.join(",", names));
      if (method != null && !method.isBlank()) {
         vmArgs.append("\n-Dosee.dev.test.method=").append(method.trim());
      }
      ILaunchConfigurationWorkingCopy wc = config.getWorkingCopy();
      wc.setAttribute(ATTR_MAIN_TYPE, DEV_SUITE);
      wc.setAttribute(ATTR_TEST_NAME, "");
      wc.setAttribute(ATTR_CONTAINER, "");
      wc.setAttribute(ATTR_VM_ARGS, vmArgs.toString());
      override.put("suite", DEV_SUITE);
      override.put("testClasses", names);
      override.put("testMethod", method != null && !method.isBlank() ? method.trim() : null);
      return wc;
   }

   /** A launch of this config started by hand in Eclipse; tracked so it can be stopped or restarted. */
   private LaunchTracker.Tracked untrackedRunning(ILaunchConfiguration config) {
      for (ILaunch l : DebugPlugin.getDefault().getLaunchManager().getLaunches()) {
         ILaunchConfiguration c = l.getLaunchConfiguration();
         if (!l.isTerminated() && c != null && c.getName().equals(config.getName())) {
            return tracker.track(config.getName(), l.getLaunchMode(), l);
         }
      }
      return null;
   }

   private static ILaunchConfiguration findConfig(String name) {
      try {
         for (ILaunchConfiguration c : DebugPlugin.getDefault().getLaunchManager().getLaunchConfigurations()) {
            if (c.getName().equals(name)) {
               return c;
            }
         }
      } catch (CoreException e) {
         // do nothing - treated as not found
      }
      return null;
   }

   /** Returns whether the launch has terminated within waitMs. */
   private static boolean terminate(ILaunch launch, long waitMs) throws Exception {
      if (!launch.isTerminated()) {
         launch.terminate();
      }
      long deadline = System.currentTimeMillis() + waitMs;
      while (!launch.isTerminated() && System.currentTimeMillis() < deadline) {
         Thread.sleep(200);
      }
      return launch.isTerminated();
   }

   // ---------------------------------------------------------------- helpers

   private static String workspaceLocation() {
      IPath loc = ResourcesPlugin.getWorkspace().getRoot().getLocation();
      return loc != null ? loc.toOSString() : Platform.getInstanceLocation().getURL().toString();
   }

   private static Map<String, Object> error(String message) {
      Map<String, Object> e = Json.obj();
      e.put("error", message);
      return e;
   }

   private static void send(HttpExchange ex, int code, Map<String, Object> body) throws IOException {
      byte[] bytes = Json.write(body).getBytes(StandardCharsets.UTF_8);
      ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
      ex.sendResponseHeaders(code, bytes.length);
      try (OutputStream os = ex.getResponseBody()) {
         os.write(bytes);
      }
   }

   private static Map<String, String> query(HttpExchange ex) {
      Map<String, String> q = new HashMap<>();
      String raw = ex.getRequestURI().getRawQuery();
      if (raw == null || raw.isEmpty()) {
         return q;
      }
      for (String pair : raw.split("&")) {
         int i = pair.indexOf('=');
         String k = i < 0 ? pair : pair.substring(0, i);
         String v = i < 0 ? "" : pair.substring(i + 1);
         q.put(URLDecoder.decode(k, StandardCharsets.UTF_8), URLDecoder.decode(v, StandardCharsets.UTF_8));
      }
      return q;
   }

   private static int intParam(Map<String, String> q, String key, int def) {
      return Math.toIntExact(Math.min(longParam(q, key, def), Integer.MAX_VALUE));
   }

   private static int timeoutSecParam(Map<String, String> q, int def, int max) {
      return Math.min(intParam(q, "timeoutSec", def), max);
   }

   /** Every numeric query parameter is a count, offset or timeout, so negatives are rejected with a 400. */
   private static long longParam(Map<String, String> q, String key, long def) {
      String v = q.get(key);
      if (v == null || v.isEmpty()) {
         return def;
      }
      long value;
      try {
         value = Long.parseLong(v);
      } catch (NumberFormatException e) {
         throw new IllegalArgumentException(key + " must be an integer");
      }
      if (value < 0) {
         throw new IllegalArgumentException(key + " must not be negative");
      }
      return value;
   }

   /** Progress monitor that reports cancellation once a deadline passes. */
   private static final class DeadlineMonitor extends NullProgressMonitor {
      private final long deadline;

      DeadlineMonitor(long deadline) {
         this.deadline = deadline;
      }

      @Override
      public boolean isCanceled() {
         return super.isCanceled() || System.currentTimeMillis() > deadline;
      }
   }
}
