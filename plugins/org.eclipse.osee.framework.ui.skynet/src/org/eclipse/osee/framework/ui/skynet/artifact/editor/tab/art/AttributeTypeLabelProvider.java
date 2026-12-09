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

package org.eclipse.osee.framework.ui.skynet.artifact.editor.tab.art;

import org.eclipse.jface.viewers.LabelProvider;
import org.eclipse.jface.viewers.Viewer;
import org.eclipse.jface.viewers.ViewerComparator;
import org.eclipse.osee.framework.core.data.AttributeTypeToken;
import org.eclipse.osee.framework.jdk.core.util.Strings;

/**
 * Displays attribute types as "UnqualifiedName - (namespace) - description" and sorts by unqualified name. For example,
 * "ats.closure.Closure State" is displayed as "Closure State - (ats.closure) - The closure state".
 *
 * @author Donald G. Dunne
 */
public class AttributeTypeLabelProvider extends LabelProvider {

   private final boolean includeDescription;

   public AttributeTypeLabelProvider() {
      this(true);
   }

   public AttributeTypeLabelProvider(boolean includeDescription) {
      this.includeDescription = includeDescription;
   }

   @Override
   public String getText(Object element) {
      return getDisplayName(element, includeDescription);
   }

   /** Returns the attribute type label with its namespace and description when available. */
   public static String getDisplayName(Object element) {
      return getDisplayName(element, true);
   }

   public static String getDisplayName(Object element, boolean includeDescription) {
      if (element instanceof AttributeTypeToken) {
         AttributeTypeToken attrType = (AttributeTypeToken) element;
         String name = attrType.getName();
         int dotIndex = name.lastIndexOf('.');
         String unqualifiedName = name;
         String namespace = null;
         if (dotIndex > 0) {
            namespace = name.substring(0, dotIndex);
            unqualifiedName = name.substring(dotIndex + 1);
         }
         StringBuilder label = new StringBuilder(unqualifiedName);
         if (namespace != null) {
            label.append(" - (").append(namespace).append(')');
         }
         if (includeDescription && Strings.isValid(attrType.getDescription())) {
            label.append(" - ").append(attrType.getDescription());
         }
         return label.toString();
      }
      return String.valueOf(element);
   }

   private static String getUnqualifiedName(Object element) {
      if (element instanceof AttributeTypeToken) {
         String name = ((AttributeTypeToken) element).getName();
         int dotIndex = name.lastIndexOf('.');
         if (dotIndex > 0) {
            return name.substring(dotIndex + 1);
         }
         return name;
      }
      return String.valueOf(element);
   }

   /**
    * ViewerComparator that sorts by unqualified name.
    */
   public static class Comparator extends ViewerComparator {
      @Override
      public int compare(Viewer viewer, Object e1, Object e2) {
         return getUnqualifiedName(e1).compareToIgnoreCase(getUnqualifiedName(e2));
      }
   }
}
