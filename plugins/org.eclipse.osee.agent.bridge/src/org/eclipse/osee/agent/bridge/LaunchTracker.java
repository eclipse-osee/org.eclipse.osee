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

import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.eclipse.debug.core.DebugException;
import org.eclipse.debug.core.ILaunch;
import org.eclipse.debug.core.IStreamListener;
import org.eclipse.debug.core.model.IProcess;
import org.eclipse.debug.core.model.IStreamMonitor;
import org.eclipse.debug.core.model.IStreamsProxy;
import org.eclipse.jdt.junit.JUnitCore;
import org.eclipse.jdt.junit.TestRunListener;
import org.eclipse.jdt.junit.model.ITestCaseElement;
import org.eclipse.jdt.junit.model.ITestElement;
import org.eclipse.jdt.junit.model.ITestRunSession;

/**
 * Tracks launches started through the bridge: captures console output and JUnit results.
 */
final class LaunchTracker {

   private static final int MAX_OUTPUT_CHARS = 4_000_000;
   /** Output may grow this far past the cap before it is trimmed, so the buffer is shifted rarely, not per chunk. */
   private static final int TRIM_SLACK_CHARS = 1_000_000;
   private static final int MAX_RESCAN_CHARS = 64_000;
   private static final int MAX_TRACE_CHARS = 8_000;
   private static final int MAX_TRACKED = 8;

   static final class Tracked {
      final int id;
      final String configName;
      final String mode;
      final ILaunch launch;
      final long startedAt = System.currentTimeMillis();
      private final StringBuilder output = new StringBuilder();
      private long dropped;
      ITestRunSession session;
      boolean sessionFinished;
      private Map<String, Object> override;
      final List<Map<String, Object>> testResults = new ArrayList<>();

      Tracked(int id, String configName, String mode, ILaunch launch) {
         this.id = id;
         this.configName = configName;
         this.mode = mode;
         this.launch = launch;
      }

      synchronized void append(String text) {
         output.append(text);
         if (output.length() > MAX_OUTPUT_CHARS + TRIM_SLACK_CHARS) {
            int over = output.length() - MAX_OUTPUT_CHARS;
            output.delete(0, over);
            dropped += over;
         }
         notifyAll();
      }

      /** Total characters ever written, i.e. the offset one past the last character. */
      synchronized long end() {
         return dropped + output.length();
      }

      synchronized Map<String, Object> read(long offset, int max) {
         long start = Math.max(offset, dropped);
         int from = (int) Math.min(start - dropped, output.length());
         int to = (int) Math.min((long) from + max, output.length());
         Map<String, Object> result = Json.obj();
         result.put("id", id);
         result.put("offset", dropped + from);
         result.put("nextOffset", dropped + to);
         result.put("end", end());
         result.put("truncatedBefore", offset < dropped);
         result.put("terminated", launch.isTerminated());
         result.put("text", output.substring(from, to));
         return result;
      }

      /**
       * Blocks until the regex matches output at or after offset, the launch terminates, or the timeout expires.
       */
      synchronized Map<String, Object> waitFor(Pattern pattern, long offset, long timeoutMs)
         throws InterruptedException {
         long deadline = System.currentTimeMillis() + timeoutMs;
         Map<String, Object> result = Json.obj();
         result.put("id", id);
         // Absolute offsets: where the next search starts, and the end of the text already searched.
         long scanFrom = offset;
         long scannedTo = -1;
         while (true) {
            if (pattern != null && end() != scannedTo) {
               int from = (int) Math.max(0, Math.min(scanFrom - dropped, output.length()));
               Matcher m = pattern.matcher(output);
               if (m.find(from)) {
                  result.put("matched", true);
                  result.put("match", lineAround(m.start()));
                  result.put("matchOffset", dropped + m.start());
                  break;
               }
               scannedTo = end();
               scanFrom = Math.max(scanFrom, nextScanStart());
            }
            if (launch.isTerminated()) {
               result.put("matched", false);
               break;
            }
            long remaining = deadline - System.currentTimeMillis();
            if (remaining <= 0) {
               result.put("matched", false);
               result.put("timedOut", true);
               break;
            }
            wait(Math.min(remaining, 1000));
         }
         result.put("terminated", launch.isTerminated());
         result.put("end", end());
         return result;
      }

      /**
       * Absolute offset to resume a failed search from: the start of the last, possibly incomplete, line, so a match
       * split across output chunks is still found. Backs up at most MAX_RESCAN_CHARS, so a match that starts on an
       * earlier line or further back than that is not found.
       */
      private long nextScanStart() {
         int len = output.length();
         int lineStart = output.lastIndexOf("\n", len - 1) + 1;
         return dropped + Math.max(lineStart, len - MAX_RESCAN_CHARS);
      }

      private String lineAround(int index) {
         int s = output.lastIndexOf("\n", index);
         int e = output.indexOf("\n", index);
         return output.substring(s < 0 ? 0 : s + 1, e < 0 ? output.length() : e).strip();
      }

      synchronized void setOverride(Map<String, Object> override) {
         this.override = override;
      }

      synchronized void wake() {
         notifyAll();
      }

      synchronized Map<String, Object> describe() {
         Map<String, Object> d = Json.obj();
         d.put("id", id);
         d.put("name", configName);
         d.put("mode", mode);
         d.put("startedAt", startedAt);
         d.put("terminated", launch.isTerminated());
         if (override != null) {
            d.put("override", override);
         }
         List<Object> exits = new ArrayList<>();
         for (IProcess p : launch.getProcesses()) {
            Map<String, Object> pe = Json.obj();
            pe.put("label", p.getLabel());
            pe.put("terminated", p.isTerminated());
            if (p.isTerminated()) {
               try {
                  pe.put("exitCode", p.getExitValue());
               } catch (DebugException ex) {
                  pe.put("exitCode", null);
               }
            }
            exits.add(pe);
         }
         d.put("processes", exits);
         d.put("outputEnd", end());
         if (session != null || !testResults.isEmpty()) {
            d.put("tests", testSummary());
         }
         return d;
      }

      synchronized Map<String, Object> testSummary() {
         Map<String, Integer> counts = new LinkedHashMap<>();
         for (String k : new String[] {"OK", "FAILURE", "ERROR", "IGNORED", "UNDEFINED"}) {
            counts.put(k, 0);
         }
         for (Map<String, Object> r : testResults) {
            counts.merge(String.valueOf(r.get("result")), 1, Integer::sum);
         }
         Map<String, Object> s = Json.obj();
         s.put("sessionSeen", session != null);
         s.put("finished", sessionFinished);
         s.put("run", testResults.size());
         s.put("counts", counts);
         if (session != null && sessionFinished) {
            s.put("overall", String.valueOf(session.getTestResult(true)).toUpperCase(Locale.ROOT));
            s.put("elapsedSec", session.getElapsedTimeInSeconds());
         }
         return s;
      }

      synchronized Map<String, Object> tests(boolean failuresOnly) {
         Map<String, Object> t = Json.obj();
         t.put("id", id);
         t.put("summary", testSummary());
         List<Object> list = new ArrayList<>();
         for (Map<String, Object> r : testResults) {
            Object res = r.get("result");
            if (!failuresOnly || "FAILURE".equals(res) || "ERROR".equals(res)) {
               list.add(r);
            }
         }
         t.put("tests", list);
         return t;
      }
   }

   private final List<Tracked> tracked = new ArrayList<>();
   private final Map<ITestRunSession, Tracked> bySession = new IdentityHashMap<>();
   private int nextId = 1;
   private TestRunListener junitListener;

   synchronized void install() {
      junitListener = new TestRunListener() {
         @Override
         public void sessionLaunched(ITestRunSession session) {
            bind(session);
         }

         @Override
         public void sessionStarted(ITestRunSession session) {
            bind(session);
         }

         @Override
         public void testCaseFinished(ITestCaseElement tc) {
            Tracked t = bind(tc.getTestRunSession());
            if (t != null) {
               record(t, tc);
            }
         }

         @Override
         public void sessionFinished(ITestRunSession session) {
            Tracked t = bind(session);
            if (t != null) {
               synchronized (t) {
                  t.sessionFinished = true;
               }
               t.wake();
            }
         }
      };
      JUnitCore.addTestRunListener(junitListener);
   }

   synchronized void uninstall() {
      if (junitListener != null) {
         JUnitCore.removeTestRunListener(junitListener);
         junitListener = null;
      }
   }

   synchronized Tracked track(String configName, String mode, ILaunch launch) {
      Tracked t = new Tracked(nextId++, configName, mode, launch);
      tracked.add(t);
      while (tracked.size() > MAX_TRACKED) {
         Tracked old = tracked.remove(0);
         bySession.values().remove(old);
      }
      for (IProcess p : launch.getProcesses()) {
         attach(t, p);
      }
      return t;
   }

   synchronized Tracked get(int id) {
      for (Tracked t : tracked) {
         if (t.id == id) {
            return t;
         }
      }
      return null;
   }

   synchronized List<Tracked> all() {
      return new ArrayList<>(tracked);
   }

   synchronized Tracked runningFor(String configName) {
      for (Tracked t : tracked) {
         if (t.configName.equals(configName) && !t.launch.isTerminated()) {
            return t;
         }
      }
      return null;
   }

   private static void attach(Tracked t, IProcess p) {
      IStreamsProxy proxy = p.getStreamsProxy();
      if (proxy == null) {
         return;
      }
      attach(t, proxy.getOutputStreamMonitor(), "");
      attach(t, proxy.getErrorStreamMonitor(), "");
   }

   private static void attach(Tracked t, IStreamMonitor monitor, String prefix) {
      if (monitor == null) {
         return;
      }
      IStreamListener listener = (text, m) -> t.append(prefix + text);
      // OutputStreamMonitor reads, stores and delivers output while holding its own lock, so holding it here means no
      // output arrives between the snapshot and the listener: nothing is duplicated and the order is kept.
      synchronized (monitor) {
         String existing = monitor.getContents();
         if (existing != null && !existing.isEmpty()) {
            t.append(prefix + existing);
         }
         monitor.addListener(listener);
      }
   }

   private synchronized Tracked bind(ITestRunSession session) {
      if (session == null) {
         return null;
      }
      Tracked t = bySession.get(session);
      if (t != null) {
         return t;
      }
      ILaunch sessionLaunch = launchOf(session);
      for (int i = tracked.size() - 1; i >= 0; i--) {
         Tracked c = tracked.get(i);
         if (c.session != null) {
            continue;
         }
         boolean match = sessionLaunch != null ? sessionLaunch == c.launch : c.configName.equals(
            session.getTestRunName());
         if (match) {
            synchronized (c) {
               c.session = session;
            }
            bySession.put(session, c);
            return c;
         }
      }
      return null;
   }

   /** TestRunSession.getLaunch() is internal API, so it is called reflectively and is optional. */
   private static ILaunch launchOf(ITestRunSession session) {
      try {
         Method m = session.getClass().getMethod("getLaunch");
         Object o = m.invoke(session);
         return o instanceof ILaunch l ? l : null;
      } catch (ReflectiveOperationException | RuntimeException ex) {
         return null;
      }
   }

   private static void record(Tracked t, ITestCaseElement tc) {
      Map<String, Object> r = Json.obj();
      r.put("class", tc.getTestClassName());
      r.put("method", tc.getTestMethodName());
      ITestElement.Result result = tc.getTestResult(false);
      // Result.toString() is mixed case ("OK", "Failure", "Ignored"); normalize for counting and filtering.
      r.put("result", String.valueOf(result).toUpperCase(Locale.ROOT));
      r.put("elapsedSec", tc.getElapsedTimeInSeconds());
      ITestElement.FailureTrace trace = tc.getFailureTrace();
      if (trace != null) {
         String s = trace.getTrace();
         if (s != null && s.length() > MAX_TRACE_CHARS) {
            s = s.substring(0, MAX_TRACE_CHARS) + "\n...[truncated]";
         }
         r.put("trace", s);
         if (trace.getExpected() != null) {
            r.put("expected", trace.getExpected());
            r.put("actual", trace.getActual());
         }
      }
      synchronized (t) {
         t.testResults.add(r);
      }
      t.wake();
   }
}
