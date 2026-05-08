import { useState } from "react"

const SECTIONS = [
  {
    id: "canvas",
    icon: "✦",
    label: "THE CANVAS",
    color: "#c4b5fd",
    entries: [
      {
        title: "Pan & Zoom",
        body: "Click and drag empty space to pan across the canvas. Scroll to zoom in and out. Use the ＋ / − / ⌂ controls in the bottom-left to adjust zoom or snap back to center.",
      },
      {
        title: "Selecting a Node",
        body: "Click any node to select it and open the editor panel on the right. The active node is highlighted with a dashed purple ring.",
      },
      {
        title: "Dragging Nodes",
        body: "Drag nodes to reposition them freely. Layout is purely visual — story structure is defined by connections, not position.",
      },
    ],
  },
  {
    id: "nodes",
    icon: "◈",
    label: "NODES & BRANCHING",
    color: "#c4b5fd",
    entries: [
      {
        title: "Root Node",
        body: "Every story begins with a single root node (green ring). This is Scene 1 and cannot be deleted. Define your story premise here.",
      },
      {
        title: "Adding Branches",
        body: "Enter text into Choice A or Choice B. Once a choice has text, a ＋ button appears—click it to create a new branch node.",
      },
      {
        title: "A / B Indicators",
        body: "Each node displays two edge markers: A (cyan) and B (green). A filled marker means a branch exists. A dim marker means the choice is written but not yet expanded.",
      },
      {
        title: "Navigating the Tree",
        body: "Use the → button to jump to a child node. Use the breadcrumb trail at the top of the editor to move back through the story path.",
      },
    ],
  },
  {
    id: "merge",
    icon: "⇢",
    label: "MERGING NODES",
    color: "#c4b5fd",
    entries: [
      {
        title: "What is a Merge?",
        body: "Merging connects multiple branches into a single node, allowing story paths to reconverge. Merged connections appear as solid lines.",
      },
      {
        title: "How to Merge",
        body: "Add text to a branch without a child, then click ⇢. This activates Merge Mode. Click any existing node to link it. Press Escape to cancel.",
      },
      {
        title: "Merge Rules",
        body: "You cannot merge a node into itself or any of its descendants. This prevents loops and keeps the story structure valid.",
      },
    ],
  },
  {
    id: "editor",
    icon: "◉",
    label: "THE EDITOR PANEL",
    color: "#c4b5fd",
    entries: [
      {
        title: "Scene Text",
        body: "Use the SCENE field to describe what happens at this point in the story. This is the core narrative content.",
      },
      {
        title: "Scene Image",
        body: "Upload an image to represent the scene. It appears inside the node on the canvas and in full view within the Simulator.",
      },
      {
        title: "Player Choices",
        body: "Define the options presented to the player. Choice A and B determine how the story branches forward.",
      },
      {
        title: "Final Scene",
        body: "Enable ★ FINAL SCENE to mark an ending. Final nodes display a gold star and do not present further choices in the Simulator.",
      },
      {
        title: "Metadata",
        body: "Tone and Tags are optional organizational tools. Use Tone for mood (e.g. tense, eerie) and Tags for grouping or filtering.",
      },
    ],
  },
  {
    id: "story",
    icon: "✰",
    label: "STORY VIEW",
    color: "#c4b5fd",
    entries: [
      {
        title: "Opening Story View",
        body: "Select a node and click ✰ Story to generate a linear version of the path from the root to that node.",
      },
      {
        title: "Merge Points",
        body: "If a node has multiple incoming paths, Story View lets you choose which branch to follow.",
      },
      {
        title: "Export .txt",
        body: "Export the current path as a plain text file for sharing, editing, or proofreading outside the app.",
      },
    ],
  },
  {
    id: "simulator",
    icon: "▶",
    label: "SIMULATOR",
    color: "#c4b5fd",
    entries: [
      {
        title: "Playthrough Mode",
        body: "Launch the Simulator to experience your story as a player. It begins at the root and presents scenes, images, and choices sequentially.",
      },
      {
        title: "Navigation",
        body: "Select a choice to advance. Use the breadcrumb trail to revisit earlier scenes. Restart returns you to the beginning.",
      },
      {
        title: "Final Scenes",
        body: "Final nodes display a ★ ending card instead of choices. You can still navigate backward using breadcrumbs.",
      },
    ],
  },
  {
    id: "characters",
    icon: "♜",
    label: "CHARACTERS",
    color: "#c4b5fd",
    entries: [
      {
        title: "Character Roster",
        body: "Manage your cast with full character sheets including stats, traits, equipment, background, and more.",
      },
      {
        title: "Character Images",
        body: "Upload portrait images to visually represent each character in the roster and Campaign Mode.",
      },
      {
        title: "HP Tracker",
        body: "Adjust HP values in real time. The health bar updates dynamically, shifting color as HP decreases.",
      },
    ],
  },
  {
    id: "campaign",
    icon: "⬡",
    label: "CAMPAIGN MODE",
    color: "#c4b5fd",
    entries: [
      {
        title: "Overview",
        body: "Campaign Mode is a live session tool inspired by tabletop RPGs. Use it to guide scenes while keeping everything connected to your story graph.",
      },
      {
        title: "Injecting Nodes",
        body: "Create and inject new nodes directly into the canvas during a session—ideal for capturing improvised moments.",
      },
    ],
  },
  {
    id: "files",
    icon: "⇩",
    label: "EXPORT & IMPORT",
    color: "#c4b5fd",
    entries: [
      {
        title: "Export JSON",
        body: "Export your entire project—including nodes, characters, metadata, and images—as a single portable JSON file.",
      },
      {
        title: "Import JSON",
        body: "Load a previously exported file. This replaces your current project, so export first if needed.",
      },
      {
        title: "Auto-Save",
        body: "Changes are saved automatically after a short delay. The ● autosaved indicator confirms your latest save.",
      },
    ],
  },
]

export default function HelpModal({ onClose }) {
  const [activeSection, setActiveSection] = useState("canvas")
  const section = SECTIONS.find((s) => s.id === activeSection)

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 600,
        background: "rgba(0,0,0,0.85)",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div style={{
        width: 820, maxWidth: "95vw", height: "85vh",
        background: "rgba(6,0,16,0.99)", border: "1px solid #37025a",
        borderRadius: 14, overflow: "hidden",
        display: "flex", flexDirection: "column",
        boxShadow: "0 0 80px rgba(165,90,255,0.15), 0 0 30px rgba(103,254,189,0.05)",
      }}>

        {/* HEADER */}
        <div style={{
          padding: "14px 18px", borderBottom: "1px solid #1a0030",
          display: "flex", alignItems: "center", gap: 10, flexShrink: 0,
        }}>
          <span style={{ fontSize: 16, color: "#A55AFF" }}>✦</span>
          <span style={{
            color: "#c4b5fd", fontSize: 11, letterSpacing: 2.5, flex: 1,
            fontFamily: "SpaceLetters, monospace",
          }}>
            BRANCHFORGE · HOW TO USE
          </span>
          <button onClick={onClose} style={{
            width: 30, height: 30, background: "rgba(23,0,50,0.85)",
            border: "1px solid #cc0000be", borderRadius: 6,
            color: "#cc0000be", cursor: "pointer", fontSize: 15,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontFamily: "SpaceLetters, monospace",
          }} className="glow-sweep">✕</button>
        </div>

        {/* BODY */}
        <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>

          {/* LEFT NAV */}
          <div style={{
            width: 200, borderRight: "1px solid #1a0030",
            display: "flex", flexDirection: "column", flexShrink: 0,
            overflowY: "auto", padding: "10px 8px", gap: 3,
          }}>
            {SECTIONS.map((s) => {
              const isActive = s.id === activeSection
              return (
                <button
                  key={s.id}
                  onClick={() => setActiveSection(s.id)}
                  style={{
                    display: "flex", alignItems: "center", gap: 8,
                    padding: "8px 10px", borderRadius: 7, cursor: "pointer",
                    background: isActive ? `${s.color}18` : "transparent",
                    border: isActive ? `1px solid ${s.color}45` : "1px solid transparent",
                    color: isActive ? s.color : "#9090C0",
                    fontSize: 10, letterSpacing: 1.2,
                    fontFamily: "SpaceLetters, monospace",
                    textAlign: "left", transition: "all 0.15s",
                  }}
                >
                  <span style={{ fontSize: 12, opacity: isActive ? 1 : 0.5 }}>{s.icon}</span>
                  {s.label}
                </button>
              )
            })}
          </div>

          {/* RIGHT CONTENT */}
          <div style={{ flex: 1, overflowY: "auto", padding: "24px 28px" }}>
            {section && (
              <>
                {/* SECTION HEADER */}
                <div style={{
                  display: "flex", alignItems: "center", gap: 10, marginBottom: 24,
                  paddingBottom: 14, borderBottom: `1px solid ${section.color}25`,
                }}>
                  <span style={{ fontSize: 20, color: section.color }}>{section.icon}</span>
                  <span style={{
                    color: section.color, fontSize: 13, letterSpacing: 2.5,
                    fontFamily: "SpaceLetters, monospace",
                  }}>
                    {section.label}
                  </span>
                </div>

                {/* ENTRIES */}
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  {section.entries.map((entry, i) => (
                    <div
                      key={i}
                      style={{
                        background: "rgba(55,2,90,0.12)",
                        border: `1px solid ${section.color}20`,
                        borderLeft: `3px solid ${section.color}80`,
                        borderRadius: 8, padding: "14px 16px",
                      }}
                    >
                      <div style={{
                        color: section.color, fontSize: 10, letterSpacing: 2,
                        fontFamily: "SpaceLetters, monospace", marginBottom: 8,
                      }}>
                        {entry.title.toUpperCase()}
                      </div>
                      <div style={{
                        color: "#c4b5fd", fontSize: 13, lineHeight: 1.85,
                        fontFamily: "monospace",
                      }}>
                        {entry.body}
                      </div>
                    </div>
                  ))}
                </div>

                {/* SECTION FOOTER NAV */}
                <div style={{
                  display: "flex", justifyContent: "space-between",
                  marginTop: 28, paddingTop: 16, borderTop: "1px solid #1a0030",
                }}>
                  {(() => {
                    const idx = SECTIONS.findIndex(s => s.id === activeSection)
                    const prev = SECTIONS[idx - 1]
                    const next = SECTIONS[idx + 1]
                    return (
                      <>
                        {prev ? (
                          <button onClick={() => setActiveSection(prev.id)} style={{
                            background: "rgba(23,0,50,0.85)", border: "1px solid #37025a",
                            borderRadius: 6, color: "#9090C0", cursor: "pointer",
                            fontSize: 10, letterSpacing: 1, padding: "6px 12px",
                            fontFamily: "SpaceLetters, monospace",
                          }} className="glow-sweep">‹ {prev.label}</button>
                        ) : <span />}
                        {next ? (
                          <button onClick={() => setActiveSection(next.id)} style={{
                            background: "rgba(23,0,50,0.85)", border: "1px solid #37025a",
                            borderRadius: 6, color: "#9090C0", cursor: "pointer",
                            fontSize: 10, letterSpacing: 1, padding: "6px 12px",
                            fontFamily: "SpaceLetters, monospace",
                          }} className="glow-sweep">{next.label} ›</button>
                        ) : (
                          <button onClick={onClose} style={{
                            background: "rgba(23,0,50,0.85)", border: "1px solid #A55AFF60",
                            borderRadius: 6, color: "#A55AFF", cursor: "pointer",
                            fontSize: 10, letterSpacing: 1, padding: "6px 12px",
                            fontFamily: "SpaceLetters, monospace",
                          }} className="glow-sweep">✦ Let's go</button>
                        )}
                      </>
                    )
                  })()}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}