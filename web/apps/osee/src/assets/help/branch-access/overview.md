# Branch Access

The Branch Access page shows who can read and edit a branch, and lets OSEE admins change it. Access is stored as a list of entries on the branch. Each entry gives one user or group a permission. In the web, entries decide whether you can edit a branch: the artifact explorer turns editing on or off from them.

> Entries are not yet enforced by the server on every save. They control what the web lets you edit, but a change made outside the web is not blocked by them. Server-side enforcement is planned.

## Your Access

This line shows the permission you currently have on the selected branch, and whether that lets you edit it in the web. It is the same answer the artifact explorer uses, and it updates as soon as someone changes the branch's entries.

## Default Access

A branch with no entries uses its default access.

- **Working Branches** - open to everyone with full access.
- **Baseline Branches** - read only in the web for everyone, including administrators.
- **Common Branch** - see The Common Branch below.

As soon as a branch has one entry, the default no longer applies. Anyone who is not listed, directly or through a group, is denied. Before adding the first entry, make sure everyone who still needs access is covered, for example by adding a group they belong to.

## Who Can Change Access

Only users with the **Osee Admin** role can view a branch's entries or change them. Everyone else sees only their own access on this page. The server checks the role on every request, so the page cannot be bypassed.

> The **Osee Access Admin** role does not grant this in the web. If you need to manage branch access, ask to be added to the **Osee Admin** role.

## Permissions

Each entry has one permission. When a user matches several entries, such as their own and one from each group they belong to, the highest-ranked permission applies. Deny ranks highest, so a Deny on any matching entry blocks the user.

| Permission | Meaning |
| :-- | :-- |
| **Read** | View the branch only. |
| **Write** | View and edit the branch. |
| **Full Access** | View and edit the branch. Branch access itself is still managed only by OSEE admins. |
| **Deny** | Blocks all access. |

An entry set elsewhere, for example from the desktop client, can show another value such as Lock or None. It is listed as is and can be changed to one of the values above.

## Adding an Entry

1. Type in the **User or Group** field to search. Groups are listed first. Users appear once you type at least two characters.
2. Pick the user or group from the list.
3. Choose a **Permission**.
4. Click **Add**.

The **Add** button stays disabled until a user or group is selected. Adding a user or group that already has an entry changes its permission. If the add fails, your selection is kept so you can try again.

## Changing or Removing an Entry

Use the permission dropdown in a row to change that entry. Click <span class="material-icons" style="font-size:14px;vertical-align:middle">delete</span> to remove it. Removing the last entry returns the branch to its default access.

Removing an entry always asks for confirmation. Lowering a permission asks first when it affects your own entry or the last Full Access entry. Adding someone who already has an entry changes that entry, and asks first in the same cases. The confirmation lists what you may lose, for example your own ability to edit the branch.

## The Common Branch

Access cannot be set on the Common branch, so this page shows no entries for it. The server leaves Common open to every user because workflow data is stored there. The artifact explorer adds one more rule on top: only users with the **Osee Admin** role can edit Common there. This rule applies only in the artifact explorer.

## Effect on the Artifact Explorer

The artifact explorer asks the server whether you can write to each branch you have open. If you cannot, editing is disabled and a tooltip gives the reason.

- **Working Branches** - editable when you have Write or Full Access.
- **Baseline Branches** - read only unless an entry grants you write access. Granting Write or higher makes the baseline editable for that user or group.
- **Common Branch** - editable only for Osee Admins.

Changes made here apply right away. An explorer that is already open switches between read only and editable without a reload, including editor tabs that are already open.
