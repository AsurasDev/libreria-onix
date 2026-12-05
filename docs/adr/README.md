# Architecture decision records

Record decisions that change modules, APIs, schemas, data, public contracts, important dependencies or critical paths. Large changes (`needs-design`) link their ADR or design note from the issue.

## Process

1. Copy the template below into `docs/adr/NNNN-short-title.md`, using the next free number.
2. Open it in the same PR as the change, or in a design PR before implementation.
3. A responsible person approves it. Status moves from `proposed` to `accepted`.
4. Never edit an accepted ADR's decision. Supersede it with a new ADR and link both ways.

## Template

```markdown
# NNNN. Title

- Status: proposed | accepted | superseded by NNNN
- Date: YYYY-MM-DD
- Issue: #<n>

## Problem and constraints

## Options considered

1. Option A: pros, cons
2. Option B: pros, cons

## Decision

## Staged plan

## Data and compatibility

<!-- Expand and contract steps; how old and new versions coexist; rollback does not revert data. -->

## Verification and exit

<!-- How we know it works, what we watch in production, how we back out. -->
```

## Index

| # | Title | Status |
|---|---|---|
| [0001](0001-clasificacion-thema-con-claude.md) | Clasificación Thema asistida por Claude desde n8n | proposed |
| [0002](0002-un-backend-por-tienda.md) | Un backend Medusa por tienda | proposed |
