# Branch Access

The Branch Access page shows who can read and edit a branch, and lets authorized users change it. Access is stored as a list of entries on the branch. Each entry gives one user or group a permission. In the web, entries decide whether you can edit a branch: the artifact explorer turns editing on or off from them.

> Entries are not yet enforced by the server on every save. They control what the web lets you edit, but a change made outside the web is not blocked by them. Server-side enforcement is planned.

## Your Access

This line shows the permission you currently have on the selected branch, and whether that lets you edit it in the web. It is the same answer the artifact explorer uses, and it updates as soon as someone changes the branch's entries.

## Default Access

A branch with no entries uses its default access.

- **Working Branches** - open to everyone with full access.
- **Baseline Branches** - read only in the web for everyone, including administrators.
- **Common Branch** - see The Common Branch below.

As soon as a branch has one entry, the default no longer applies. Anyone who is not listed, directly or through a group, is denied. Add yourself, or a group you belong to, before adding anyone else, or you will lock yourself out of editing the branch.

## Who Can Change Access

Viewing this page is open to everyone. Changing entries is checked by the server, and the page only mirrors that result by enabling or disabling the controls.

| Role | Can change access |
| :-- | :-- |
| **Osee Access Admin** | Always. This is the only role that can add the first entry to a branch. |
| **Anyone with Full Access on the branch** | Yes, but only once the branch already has entries. |
| **Osee Admin** | No. Osee Admin is a different role and does not grant the right to change branch access. |
| **Everyone else** | No. The controls are disabled and a tooltip explains why. |

An Osee Admin who also needs to change branch access must be added to the **Osee Access Admin** group. Ask an existing Osee Access Admin to add you.

## Permissions

Each entry has one permission. When a user matches several entries, such as their own and one from each group they belong to, the highest-ranked permission applies. Deny ranks highest, so a Deny on any matching entry blocks the user.

| Permission | Meaning |
| :-- | :-- |
| **None** | Grants no access. |
| **Read** | View the branch only. |
| **Write** | View and edit the branch. |
| **Lock** | Write access, ranked between Write and Full Access. |
| **Full Access** | View, edit, and change access. |
| **Deny** | Blocks all access. |

## Adding an Entry

1. Type in the **User or Group** field to search. Groups are listed first. Users appear once you type at least two characters.
2. Pick the user or group from the list.
3. Choose a **Permission**.
4. Click **Add**.

The **Add** button stays disabled until a user or group is selected. Adding a user or group that already has an entry changes its permission.

## Changing or Removing an Entry

Use the permission dropdown in a row to change that entry. Click <span class="material-icons" style="font-size:14px;vertical-align:middle">delete</span> to remove it. Removing the last entry returns the branch to its default access.

## The Common Branch

Access cannot be set on the Common branch, so this page shows no entries for it. The server leaves Common open to every user because workflow data is stored there. The artifact explorer adds one more rule on top: only users with the **Osee Admin** role can edit Common there. This rule applies only in the artifact explorer.

## Effect on the Artifact Explorer

The artifact explorer asks the server whether you can write to the selected branch. If you cannot, editing is disabled and a tooltip gives the reason.

- **Working Branches** - editable when the server grants you Write, Lock, or Full Access.
- **Baseline Branches** - read only unless an entry grants you write access. Granting Write or higher makes the baseline editable for that user or group.
- **Common Branch** - editable only for Osee Admins.

An explorer window that is already open picks up changes made here when you switch branches or reload it.
