---
name: dox
description: Set up or maintain a DOX tree, the hierarchical AGENTS.md framework from agent0ai/dox, in a project. Use when the user asks to initialize DOX, build or refresh a Child DOX Index, add a child AGENTS.md for a folder, or when a project's root AGENTS.md says it follows DOX and you are about to edit files there.
license: MIT
metadata:
  origin: Wraps agent0ai/dox@765ae4a AGENTS.md (MIT), copied unchanged to references/DOX-AGENTS.md
---

# DOX: hierarchical AGENTS.md contracts

DOX keeps project context in a tree of AGENTS.md files. The root AGENTS.md holds
project-wide rules and a Child DOX Index. Each child AGENTS.md owns the rules for
its folder and lists its own children. Agents read the chain of AGENTS.md files
before editing and update the closest owning file after editing.

The full upstream contract is in [references/DOX-AGENTS.md](references/DOX-AGENTS.md).
That file is the source of truth; this skill only says when and how to apply it.

## When to Use

- The user asks to initialize DOX, or says "Initialize DOX tree for this project now".
- The user asks to add, refresh, or check a Child DOX Index or a child AGENTS.md.
- The project's root AGENTS.md says it follows DOX and you are about to change files.

Do not install DOX into a project the user did not name. DOX changes how every
later agent session works in that project, so it is the user's choice.

## How It Works

### Initialize DOX in a project

1. Read the project's existing root AGENTS.md (and CLAUDE.md, if any). Keep every
   rule the user already wrote; DOX adds structure, it does not replace their rules.
2. Merge the sections of `references/DOX-AGENTS.md` into the root AGENTS.md:
   Core Contract, Read Before Editing, Update After Editing, Hierarchy, Child Doc
   Shape, Style, Closeout, User Preferences and Child DOX Index.
3. Scan the project recursively. Create a child AGENTS.md only for folders that are
   durable boundaries with their own purpose, rules, workflow or quality standards.
   Use the default section order: Purpose, Ownership, Local Contracts, Work
   Guidance, Verification, Child DOX Index.
4. Leave Work Guidance and Verification empty where the project has no stated
   standard or existing check yet. Do not invent rules or checks.
5. Replace the "not yet indexed" placeholder in every Child DOX Index with the real
   list of direct children and what each covers.
6. Show the user the new and changed AGENTS.md files before committing.

### Work in a DOX project

1. Before editing, walk from the repository root to each target path and read every
   AGENTS.md on the way, following the Child DOX Index entries.
2. The closest AGENTS.md controls local details; no child may weaken a parent rule.
3. After a meaningful change, update the closest owning AGENTS.md and any affected
   parent or child, refresh each affected Child DOX Index, and delete stale text.
4. In the closeout, say which AGENTS.md files you changed and which you left as
   they are, and why.

## Examples

- "Initialize DOX tree for this project now." Merge the contract into the root
  AGENTS.md, create child files for durable folders, and fill every index.
- "Add a scripts/ folder for the export tools." After adding it, decide whether it
  needs its own AGENTS.md, then update the parent's Child DOX Index.
- "Is our DOX tree current?" Compare each Child DOX Index with the folders on disk
  and list missing, stale or contradictory entries.

## Related Skills

- `okf-generate` and `okf-consume` for knowledge bundles kept as Markdown with frontmatter
- `codebase-onboarding` for a one-off map of an unfamiliar codebase
