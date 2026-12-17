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

package org.eclipse.osee.framework.ui.skynet.widgets.util;

import java.util.Collection;
import java.util.HashSet;
import java.util.Set;
import org.eclipse.osee.framework.core.data.AttributeTypeId;
import org.eclipse.osee.framework.core.data.RelationTypeToken;
import org.eclipse.osee.framework.core.event.EventModType;
import org.eclipse.osee.framework.core.model.event.DefaultBasicGuidArtifact;
import org.eclipse.osee.framework.skynet.core.artifact.Artifact;
import org.eclipse.osee.framework.skynet.core.event.model.ArtifactEvent;
import org.eclipse.osee.framework.skynet.core.event.model.ArtifactTopicEvent;
import org.eclipse.osee.framework.skynet.core.event.model.AttributeChange;
import org.eclipse.osee.framework.skynet.core.event.model.EventBasicGuidArtifact;
import org.eclipse.osee.framework.skynet.core.event.model.EventBasicGuidRelation;
import org.eclipse.osee.framework.skynet.core.event.model.EventModifiedBasicGuidArtifact;
import org.eclipse.osee.framework.skynet.core.event.model.EventTopicArtifactTransfer;
import org.eclipse.osee.framework.skynet.core.event.model.EventTopicAttributeChangeTransfer;
import org.eclipse.osee.framework.skynet.core.event.model.EventTopicRelationTransfer;

/**
 * The attribute and relation types an artifact event changed on one artifact, so an editor reloads only the widgets
 * bound to those types. {@link #ALL} is used when the event does not say which types changed (reload, add, type
 * change); {@link #NONE} for refreshes not caused by a change to the artifact.
 */
public final class ArtifactChangeScope {

   public static final ArtifactChangeScope ALL = new ArtifactChangeScope(true);
   public static final ArtifactChangeScope NONE = new ArtifactChangeScope(false);

   private final boolean all;
   private final Set<Long> attrTypeIds = new HashSet<>();
   private final Set<Long> relTypeIds = new HashSet<>();

   private ArtifactChangeScope(boolean all) {
      this.all = all;
   }

   public static ArtifactChangeScope of(ArtifactEvent event, Artifact artifact) {
      if (event.isReloaded(artifact)) {
         return ALL;
      }
      DefaultBasicGuidArtifact guidArt = artifact.getBasicGuidArtifact();
      ArtifactChangeScope scope = new ArtifactChangeScope(false);
      for (EventBasicGuidArtifact eventArt : event.getArtifacts()) {
         if (!guidArt.equals(eventArt)) {
            continue;
         }
         if (!(eventArt instanceof EventModifiedBasicGuidArtifact)) {
            return ALL;
         }
         Collection<AttributeChange> attrChanges = ((EventModifiedBasicGuidArtifact) eventArt).getAttributeChanges();
         if (attrChanges.isEmpty()) {
            return ALL;
         }
         for (AttributeChange attrChange : attrChanges) {
            scope.attrTypeIds.add(attrChange.getAttrTypeGuid());
         }
      }
      for (EventBasicGuidRelation rel : event.getRelations()) {
         if (guidArt.equals(rel.getArtA()) || guidArt.equals(rel.getArtB())) {
            scope.relTypeIds.add(rel.getRelTypeGuid());
         }
      }
      return scope;
   }

   public static ArtifactChangeScope of(ArtifactTopicEvent event, Artifact artifact) {
      if (event.isReloaded(artifact)) {
         return ALL;
      }
      ArtifactChangeScope scope = new ArtifactChangeScope(false);
      for (EventTopicArtifactTransfer transfer : event.getArtifacts()) {
         if (!artifact.getId().equals(transfer.getArtifactId().getId())) {
            continue;
         }
         if (!transfer.is(EventModType.Modified) || transfer.getAttributeChanges().isEmpty()) {
            return ALL;
         }
         for (EventTopicAttributeChangeTransfer attrChange : transfer.getAttributeChanges()) {
            scope.attrTypeIds.add(attrChange.getAttrTypeId().getId());
         }
      }
      for (EventTopicRelationTransfer rel : event.getRelations()) {
         if (artifact.getId().equals(rel.getArtAId().getId()) || artifact.getId().equals(rel.getArtBId().getId())) {
            scope.relTypeIds.add(rel.getRelTypeId());
         }
      }
      return scope;
   }

   public boolean isAttributeChanged(AttributeTypeId attributeType) {
      return all || attrTypeIds.contains(attributeType.getId());
   }

   public boolean isRelationChanged(RelationTypeToken relationType) {
      return all || relTypeIds.contains(relationType.getId());
   }

   @Override
   public String toString() {
      return all ? "ALL" : String.format("attrTypes=%s relTypes=%s", attrTypeIds, relTypeIds);
   }
}
