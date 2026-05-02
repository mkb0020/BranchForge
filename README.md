# ⬡ BranchForge

BranchForge is a visual, node-based storytelling editor for building branching and merging narrative structures in real time.

Instead of writing linear stories, you design interactive narrative graphs where each node represents a scene and each choice creates new paths, branches, or merges between storylines.

---

## Features

- Node-based branching narrative system
- Mergeable story paths
- Interactive canvas with pan + zoom
- Choice-driven node generation
- Breadcrumb navigation for story ancestry
- Export / import story JSON

---

## Concept

Each node represents a **scene state**:

- A prompt defines the narrative moment
- Each node has 4 choices (A, B, C, D)
- Each choice can:
  - Create a new node (branch)
  - Link to an existing node (merge)

---


## Data Format

Stories are stored as JSON:

{
  "rootId": "n1_abc",
  "nodes": {
    "n1_abc": {
      "prompt": "Start of story...",
      "choices": { "A": "", "B": "", "C": "", "D": "" },
      "childIds": { "A": null, "B": null, "C": null, "D": null }
    }
  }
}
## Tech Stack
React
SVG-based canvas rendering
Vanilla state management 

## Vision

BranchForge explores non-linear storytelling systems inspired by:

narrative games
interactive fiction
procedural story graphs

## 📄 License

MIT License © 2026 MK