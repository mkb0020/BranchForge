# ⬡ BranchForge

BranchForge is a **visual, node-based storytelling editor** for building branching and merging narrative structures in real time.

Instead of writing linear stories, you design interactive narrative graphs where each node represents a scene and each choice creates new paths, branches, or merges between storylines.

### Features
* Node-based narrative graph
* Branching + Merging paths
* Progress is automatically saved locally
* Create and manage character sheets inside the app
* Interactive Canvas - Pan, zoom, and freely position nodes

### Story Navigation
* Breadcrumb ancestry trail for any node
* Quickly trace narrative paths

### Import / Export
* Export full story as JSON
* Import existing story files

### Merge Mode
* Link choices to existing nodes
* Avoid duplication and enable converging storylines

### Concept

**Each node represents a scene state:**

* A prompt defines the **current narrative situation**
* Each node has 4 choices: **A, B, C, D**
* **Each choice can:**
    * Create a new node (branch)
    * Connect to an existing node (merge)

* **This allows you to build:**

    * branching storylines
    * converging narratives
    * looping structures
    * multi-path story graphs

### Characters

**Each character can store:**

* Name & species
* Alignment
* Personality traits
* Skills
* Background
* Flaws
* Motivations
* Portrait image


### Import/Export Format

{
  "rootId": "n1_abc",
  "premise": "Your story premise...",
  "characters": [],
  "nodes": {
    "n1_abc": {
      "prompt": "Start of story...",
      "choices": { "A": "", "B": "", "C": "", "D": "" },
      "childIds": { "A": null, "B": null, "C": null, "D": null },
      "metadata": { "tone": "", "tags": "" }
    }
  }
}

### Tech Stack
* React
* SVG-based canvas rendering
* LocalStorage persistence
* Vanilla state management

### Vision

BranchForge explores non-linear storytelling systems inspired by:

* interactive fiction
* narrative games
* procedural storytelling

**The goal is to make complex narrative structures intuitive, visual, and fast to build.**

### 📄 License

MIT License © 2026 MK