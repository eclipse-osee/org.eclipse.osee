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

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.Map;

final class Json {

   private static final ObjectMapper MAPPER = new ObjectMapper();

   private Json() {
      // do nothing
   }

   /** Insertion-ordered, so responses list fields in the order they are put. */
   static Map<String, Object> obj() {
      return new LinkedHashMap<>();
   }

   static String write(Object value) {
      try {
         return MAPPER.writeValueAsString(value);
      } catch (JsonProcessingException ex) {
         throw new IllegalStateException("Could not serialize bridge response", ex);
      }
   }
}
