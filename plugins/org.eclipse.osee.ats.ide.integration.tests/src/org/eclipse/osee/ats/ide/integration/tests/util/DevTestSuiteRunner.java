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

package org.eclipse.osee.ats.ide.integration.tests.util;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.osee.ats.ide.integration.tests.demo.dbinit.DemoDbInitTestSuite;
import org.eclipse.osee.ats.ide.integration.tests.demo.dbpopulate.DemoDbPopulateSuite;
import org.eclipse.osee.ats.ide.integration.tests.demo.postcheck.DemoDbInitPostTestSuite;
import org.eclipse.osee.ats.ide.integration.tests.demo.precheck.DemoDbInitPreTestSuite;
import org.eclipse.osee.framework.jdk.core.util.Strings;
import org.junit.runner.Description;
import org.junit.runner.Runner;
import org.junit.runner.manipulation.Filter;
import org.junit.runner.manipulation.NoTestsRemainException;
import org.junit.runners.Suite;
import org.junit.runners.model.InitializationError;
import org.junit.runners.model.RunnerBuilder;

/**
 * Suite whose classes come from system properties, so one launch configuration can run any test class:
 * <ul>
 * <li>{@value #CLASSES} - comma-separated fully qualified test or suite class names (required)</li>
 * <li>{@value #METHOD} - optional test method name; only matching methods run</li>
 * </ul>
 * The demo DB init and populate suites always run first, as in {@code AtsIdeIntegrationTestSuite}; the other tests
 * depend on a freshly populated demo DB. {@link DevTestSetup} then applies the same client settings as
 * {@code AtsTest_AllAts_Suite}.
 *
 * @author David W. Miller
 */
public class DevTestSuiteRunner extends Suite {

   public static final String CLASSES = "osee.dev.test.classes";
   public static final String METHOD = "osee.dev.test.method";

   public DevTestSuiteRunner(Class<?> klass, RunnerBuilder builder) throws InitializationError {
      super(builder, klass, suiteClasses(klass));
      String method = System.getProperty(METHOD);
      if (Strings.isValid(method)) {
         try {
            filter(new MethodNameFilter(method.trim()));
         } catch (NoTestsRemainException ex) {
            throw new InitializationError(
               "No test method named [" + method + "] in " + System.getProperty(CLASSES) + " (-D" + METHOD + ")");
         }
      }
   }

   private static Class<?>[] suiteClasses(Class<?> klass) throws InitializationError {
      String names = System.getProperty(CLASSES);
      if (!Strings.isValid(names)) {
         throw new InitializationError(
            "Set -D" + CLASSES + "=<fully qualified test class>[,...] to choose the classes " + klass.getSimpleName() + " runs");
      }
      List<Class<?>> classes = new ArrayList<>();
      classes.add(DemoDbInitPreTestSuite.class);
      classes.add(DemoDbInitTestSuite.class);
      classes.add(DemoDbPopulateSuite.class);
      classes.add(DemoDbInitPostTestSuite.class);
      classes.add(DevTestSetup.class);
      List<String> missing = new ArrayList<>();
      for (String name : names.split(",")) {
         String className = name.trim();
         if (className.isEmpty()) {
            continue;
         }
         try {
            classes.add(Class.forName(className, false, klass.getClassLoader()));
         } catch (ClassNotFoundException ex) {
            missing.add(className);
         }
      }
      if (!missing.isEmpty()) {
         throw new InitializationError("Test classes not found from the " + klass.getPackageName() + " bundle: " + missing);
      }
      return classes.toArray(new Class<?>[classes.size()]);
   }

   /**
    * Keeps test methods with the given name (parameterized variants such as {@code name[0]} included) and every
    * container that holds one. DB init suites and {@link DevTestSetup} always run.
    */
   private static final class MethodNameFilter extends Filter {
      private static final Set<String> ALWAYS_RUN = Set.of(DevTestSetup.class.getName(),
         DemoDbInitPreTestSuite.class.getName(), DemoDbInitTestSuite.class.getName(),
         DemoDbPopulateSuite.class.getName(), DemoDbInitPostTestSuite.class.getName());
      private final String method;

      private MethodNameFilter(String method) {
         this.method = method;
      }

      @Override
      public boolean shouldRun(Description description) {
         if (isAlwaysRun(description)) {
            return true;
         }
         if (description.isTest()) {
            String name = description.getMethodName();
            return name != null && (name.equals(method) || name.startsWith(method + "["));
         }
         for (Description child : description.getChildren()) {
            if (shouldRun(child)) {
               return true;
            }
         }
         return false;
      }

      /**
       * ParentRunner.filter passes this filter on to each kept child runner. Stop at the always-run suites, whose test
       * classes and methods would otherwise be filtered out by method name.
       */
      @Override
      public void apply(Object child) throws NoTestsRemainException {
         if (child instanceof Runner runner && isAlwaysRun(runner.getDescription())) {
            return;
         }
         super.apply(child);
      }

      /** Compares class names: Description.getTestClass() can be null when JUnit cannot see the bundle's classes. */
      private static boolean isAlwaysRun(Description description) {
         return ALWAYS_RUN.contains(description.getClassName());
      }

      @Override
      public String describe() {
         return "method " + method;
      }
   }
}
