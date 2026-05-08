import { useState, useRef, useCallback, useEffect, useMemo } from "react"
import { writeTextFile, readTextFile, writeFile, readFile, exists, mkdir, remove } from "@tauri-apps/plugin-fs"
import { appDataDir, join } from "@tauri-apps/api/path"
import SimulatorModal from "./SimulatorModal"
import SessionForgeModal from "./SessionForgeModal"
import HelpModal from "./HelpModal"

const CHOICE_COLORS = { A: "#00ffffd5", B: "#67febdce" }
const BRANCHFORGE_DIR = "branchforge"
const STORY_FILE = "story.json"
const IMAGES_DIR = "images"
const SCENE_IMAGES_DIR = "scene-images"
const NODE_R = 54
const SPOKE = 280
let _uid = 1
const genId = () => `n${_uid++}_${Math.random().toString(36).slice(2, 6)}`
function makeNode(parentId = null, parentChoice = null, x = 0, y = 0) {
  return {
    id: genId(), prompt: "", parentId, parentChoice,
    choices: { A: "", B: "" },
    childIds: { A: null, B: null },
    metadata: { tone: "", tags: "" },
    image: null,
    isFinal: false,
    x, y,
  }
}
function childPos(parent, choice) {
  const a = { A: (2 * Math.PI) / 3, B: Math.PI / 3 }[choice]
  return { x: parent.x + Math.cos(a) * SPOKE, y: parent.y + Math.sin(a) * SPOKE }
}
function getAncestry(nodes, nodeId) {
  const path = []
  let cur = nodeId
  while (cur && nodes[cur]) { path.unshift(nodes[cur]); cur = nodes[cur].parentId }
  return path
}
function getReachable(rootId, nodes) {
  const reachable = new Set()
  const stack = [rootId]
  while (stack.length) {
    const id = stack.pop()
    if (reachable.has(id)) continue
    reachable.add(id)
    const node = nodes[id]
    if (node) {
      for (const childId of Object.values(node.childIds)) {
        if (childId && !reachable.has(childId)) stack.push(childId)
      }
    }
  }
  return reachable
}
function isDescendant(fromId, targetId, nodes) {
  if (fromId === targetId) return true
  const stack = [fromId]
  const visited = new Set()
  while (stack.length) {
    const id = stack.pop()
    if (id === targetId) return true
    if (visited.has(id)) continue
    visited.add(id)
    const node = nodes[id]
    if (node) {
      for (const childId of Object.values(node.childIds)) {
        if (childId) stack.push(childId)
      }
    }
  }
  return false
}
function nodeLabel(prompt) {
  if (!prompt) return ["(empty)"]
  const t = prompt.length > 46 ? prompt.slice(0, 46) + "…" : prompt
  if (t.length <= 23) return [t]
  let s = 23
  for (let i = 0; i < 8; i++) {
    if (t[23 - i] === " ") { s = 23 - i; break }
    if (t[23 + i] === " ") { s = 23 + i; break }
  }
  return [t.slice(0, s).trim(), t.slice(s).trim()]
}
function makeInitial() {
  const root = makeNode()
  return { nodes: { [root.id]: root }, rootId: root.id, premise: "", characters: [] }
}
function findAllParents(nodes, nodeId) {
  return Object.values(nodes).filter((n) =>
    Object.values(n.childIds).includes(nodeId)
  )
}
function computeStoryPath(nodes, startId, mergeResolutions) {
  const path = []
  let cur = startId
  const visited = new Set()
  while (cur && nodes[cur] && !visited.has(cur)) {
    visited.add(cur)
    const node = nodes[cur]
    path.unshift(node)
    const parents = findAllParents(nodes, cur)
    if (parents.length > 1) {
      cur = mergeResolutions[cur] ?? node.parentId
    } else {
      cur = node.parentId
    }
  }
  return path
}
// ── TAURI FS HELPERS ──────────────────────────────────────────────────────────
async function getBranchForgeDir() {
  const appData = await appDataDir()
  const dir = await join(appData, BRANCHFORGE_DIR)
  await mkdir(dir, { recursive: true })
  return dir
}
async function getStoryPath() {
  const dir = await getBranchForgeDir()
  return join(dir, STORY_FILE)
}
async function loadStoryFromDisk() {
  try {
    const path = await getStoryPath()
    const fileExists = await exists(path)
    if (!fileExists) return null
    const json = await readTextFile(path)
    return JSON.parse(json)
  } catch (e) {
    console.error("Failed to load story:", e)
    return null
  }
}
async function saveStoryToDisk(data) {
  try {
    const path = await getStoryPath()
    await writeTextFile(path, JSON.stringify(data))
  } catch (e) {
    console.error("Failed to save story:", e)
  }
}
async function saveImageToDisk(charId, file) {
  const dir = await getBranchForgeDir()
  const imagesDir = await join(dir, IMAGES_DIR)
  await mkdir(imagesDir, { recursive: true })
  const ext = file.name.split(".").pop()?.toLowerCase() || "png"
  const filePath = await join(imagesDir, `${charId}.${ext}`)
  const buffer = await file.arrayBuffer()
  await writeFile(filePath, new Uint8Array(buffer))
  return filePath
}
async function deleteImageFromDisk(imagePath) {
  try { await remove(imagePath) } catch {}
}
async function saveSceneImageToDisk(nodeId, file) {
  const dir = await getBranchForgeDir()
  const sceneDir = await join(dir, SCENE_IMAGES_DIR)
  await mkdir(sceneDir, { recursive: true })
  const ext = file.name.split(".").pop()?.toLowerCase() || "png"
  const filePath = await join(sceneDir, `${nodeId}_${Date.now()}.${ext}`)
  const buffer = await file.arrayBuffer()
  await writeFile(filePath, new Uint8Array(buffer))
  return filePath
}
async function base64ToSceneImageFile(nodeId, dataUrl) {
  const dir = await getBranchForgeDir()
  const sceneDir = await join(dir, SCENE_IMAGES_DIR)
  await mkdir(sceneDir, { recursive: true })
  const [header, base64] = dataUrl.split(",")
  const ext = header.includes("jpeg") || header.includes("jpg") ? "jpg" : header.includes("webp") ? "webp" : "png"
  const filePath = await join(sceneDir, `${nodeId}_${Date.now()}.${ext}`)
  const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0))
  await writeFile(filePath, bytes)
  return filePath
}
async function imagePathToBase64(imagePath) {
  try {
    const bytes = await readFile(imagePath)
    const ext = imagePath.split(".").pop()?.toLowerCase() || "png"
    const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "image/png"
    const base64 = btoa(String.fromCharCode(...bytes))
    return `data:${mime};base64,${base64}`
  } catch { return null }
}
async function base64ToImageFile(charId, dataUrl) {
  const dir = await getBranchForgeDir()
  const imagesDir = await join(dir, IMAGES_DIR)
  await mkdir(imagesDir, { recursive: true })
  const [header, base64] = dataUrl.split(",")
  const ext = header.includes("jpeg") || header.includes("jpg") ? "jpg" : header.includes("webp") ? "webp" : "png"
  const filePath = await join(imagesDir, `${charId}.${ext}`)
  const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0))
  await writeFile(filePath, bytes)
  return filePath
}

// ── REPLACEMENT FOR convertFileSrc ───────────────────────────────────────────
async function filePathToObjectUrl(filePath) {
  try {
    const bytes = await readFile(filePath)
    const ext = filePath.split(".").pop()?.toLowerCase() || "png"
    const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg"
      : ext === "webp" ? "image/webp"
      : "image/png"
    const blob = new Blob([bytes], { type: mime })
    return URL.createObjectURL(blob)
  } catch { return null }
}

function useObjectUrl(filePath) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (!filePath) { setUrl(null); return }
    let revoked = false
    filePathToObjectUrl(filePath).then((u) => {
      if (!revoked) setUrl(u)
    })
    return () => {
      revoked = true
      setUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null })
    }
  }, [filePath])
  return url
}

// ── HELPER COMPONENTS FOR IMAGES ─────────────────────────────────────────────
function NodeImage({ path, nodeId, nodeR }) {
  const url = useObjectUrl(path)
  if (!url) return null
  return (
    <>
      <image href={url} x={-nodeR} y={-nodeR}
        width={nodeR * 2} height={nodeR * 2}
        clipPath={`url(#clip-${nodeId})`}
        preserveAspectRatio="xMidYMid slice"
        opacity={0.45} style={{ pointerEvents: "none" }} />
      <circle r={nodeR - 1.5} fill="url(#bf-ng)" opacity={0.55}
        clipPath={`url(#clip-${nodeId})`} style={{ pointerEvents: "none" }} />
    </>
  )
}

function CharacterImage({ path, style }) {
  const url = useObjectUrl(path)
  if (!url) return null
  return <img src={url} alt="character" style={style} />
}

function SceneImage({ path }) {
  const url = useObjectUrl(path)
  if (!url) return null
  return <img src={url} alt="scene" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
}

const ALIGNMENTS = [
  "", "Lawful Good", "Neutral Good", "Chaotic Good",
  "Lawful Neutral", "True Neutral", "Chaotic Neutral",
  "Lawful Evil", "Neutral Evil", "Chaotic Evil",
]
function makeCharacter() {
  return {
    id: genId(), name: "", alignment: "", species: "", charClass: "",
    skills: "", equipment: "", traits: "", background: "", flaws: "", motivations: "",
    image: null,
    stats: { STR: 10, DEX: 10, CON: 10, INT: 10, WIS: 10, CHA: 10 },
    hp: 20, maxHp: 20, status: "",
  }
}
function StoryModal({ startNodeId, nodes, rootId, premise, onClose }) {
  const [mergeResolutions, setMergeResolutions] = useState({})
  const path = computeStoryPath(nodes, startNodeId, mergeResolutions)

  const exportTxt = () => {
    const lines = []
    if (premise) { lines.push("PREMISE", "=".repeat(60), premise, "") }
    path.forEach((node, i) => {
      lines.push(`SCENE ${i + 1}${node.id === rootId ? " [ROOT]" : ""}`)
      lines.push("─".repeat(40))
      if (i > 0) {
        const parentNode = nodes[node.parentId] || findAllParents(nodes, node.id).find((p) => p.id === (mergeResolutions[node.id] ?? node.parentId))
        const choiceText = parentNode?.choices[node.parentChoice]
        if (choiceText) lines.push(`Choice taken: ${node.parentChoice} — ${choiceText}`)
      }
      lines.push(node.prompt || "(no scene text)")
      if (node.metadata?.tone) lines.push(`[Tone: ${node.metadata.tone}]`)
      lines.push("")
    })
    const blob = new Blob([lines.join("\n")], { type: "text/plain" })
    const a = Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(blob), download: "story-path.txt",
    })
    a.click()
  }

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 600,
      background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center",
    }} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div style={{
        width: 680, maxWidth: "95vw", height: "85vh",
        background: "rgba(6,0,16,0.99)", border: "1px solid #37025a",
        borderRadius: 14, overflow: "hidden", display: "flex", flexDirection: "column",
        boxShadow: "0 0 80px rgba(103,254,189,0.1), 0 0 30px rgba(165,90,255,0.2)",
      }}>
        {/* HEADER */}
        <div style={{
          padding: "14px 18px", borderBottom: "1px solid #1a0030",
          display: "flex", alignItems: "center", gap: 10,
        }}>
          <span style={{ color: "#c4b5fd", fontSize: 11, letterSpacing: 2, flex: 1, fontFamily: "SpaceLetters, monospace" }}>
            ◎ STORYLINE · {path.length} {path.length === 1 ? "SCENE" : "SCENES"}
          </span>
          <button onClick={exportTxt} style={{ ...S.btn("#9090C0"), fontSize: 10 }} className="glow-sweep">↓ Export .txt</button>
          <button onClick={onClose} style={S.closeIcon} className="glow-sweep">✕</button>
        </div>
        {/* BODY */}
        <div style={{ flex: 1, overflowY: "auto", padding: "20px 24px", display: "flex", flexDirection: "column", gap: 0 }}>
          {premise && (
            <div style={{
              background: "rgba(196,181,253,0.05)", border: "1px solid rgba(196,181,253,0.2)",
              borderRadius: 8, padding: "12px 14px", marginBottom: 24,
            }}>
              <div style={{ ...S.label, color: "#9090C0", marginBottom: 6 }}>PREMISE</div>
              <div style={{ color: "#c4b5fd", fontSize: 13, lineHeight: 1.7, fontFamily: "monospace" }}>{premise}</div>
            </div>
          )}
          {path.map((node, i) => {
            const isRoot = node.id === rootId
            const parents = findAllParents(nodes, node.id)
            const isMergePoint = parents.length > 1
            const resolvedParentId = mergeResolutions[node.id] ?? node.parentId
            const resolvedParent = nodes[resolvedParentId]
            const choiceColor = node.parentChoice ? CHOICE_COLORS[node.parentChoice] : null
            const choiceText = resolvedParent?.choices[node.parentChoice]
            return (
              <div key={node.id}>
                {/* CONNECTOR LINE */}
                {i > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", margin: "0 0 0 28px" }}>
                    <div style={{ width: 1.5, height: 16, background: choiceColor ? choiceColor + "50" : "#37025a" }} />
                  </div>
                )}
                {/* MERGE DISAMBIGUATION BANNER */}
                {isMergePoint && i > 0 && (
                  <div style={{
                    background: "rgba(220,76,232,0.08)", border: "1px solid rgba(220,76,232,0.3)",
                    borderRadius: 8, padding: "10px 14px", marginBottom: 8, marginLeft: 0,
                  }}>
                    <div style={{ color: "#830cde", fontSize: 10, letterSpacing: 1.5, marginBottom: 8, fontFamily: "SpaceLetters, monospace" }}>
                      ⇢ MERGE POINT · Multiple branches converge here. Choose which path to trace:
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {parents.map((p) => {
                        const linkChoice = Object.entries(p.childIds).find(([, cid]) => cid === node.id)?.[0]
                        const col = linkChoice ? CHOICE_COLORS[linkChoice] : "#9090C0"
                        const isChosen = resolvedParentId === p.id
                        const label = p.id === rootId ? "ROOT" : (p.prompt?.slice(0, 28) || "(empty)")
                        return (
                          <button key={p.id} onClick={() => setMergeResolutions((r) => ({ ...r, [node.id]: p.id }))}
                            style={{
                              padding: "5px 11px", borderRadius: 6, fontSize: 10, cursor: "pointer",
                              fontFamily: "SpaceLetters, monospace", letterSpacing: 0.8,
                              background: isChosen ? col + "22" : "rgba(23,0,50,0.6)",
                              border: `1px solid ${isChosen ? col : col + "50"}`,
                              color: isChosen ? col : col + "99",
                              boxShadow: isChosen ? `0 0 10px ${col}33` : "none",
                            }}
                            className="glow-sweep">
                            {linkChoice && <span style={{ marginRight: 5, fontWeight: "bold" }}>{linkChoice}</span>}
                            {label}{label.length >= 28 ? "…" : ""}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
                {/* SCENE CARD */}
                <div style={{
                  display: "flex", gap: 12, alignItems: "flex-start",
                }}>
                  {/* STEP INDICATOR */}
                  <div style={{
                    flexShrink: 0, width: 26, height: 26, borderRadius: "50%",
                    background: isRoot ? "rgba(88, 232, 76,0.15)" : "rgba(55,2,90,0.5)",
                    border: `1.5px solid ${isRoot ? "#58e84c7b" : (choiceColor || "#37025a")}`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 10, color: isRoot ? "#58e84c82" : (choiceColor || "#9090C0"),
                    fontFamily: "SpaceLetters, monospace", fontWeight: "bold", marginTop: 2,
                  }}>
                    {isRoot ? "R" : (i + 1)}
                  </div>
                  <div style={{ flex: 1 }}>
                    {/* CHOICE TAKEN LABEL */}
                    {!isRoot && choiceText && (
                      <div style={{
                        fontSize: 12, color: choiceColor, fontFamily: "monospace",
                        letterSpacing: 0.8, marginBottom: 5, fontStyle: "italic",
                        borderLeft: `2px solid ${choiceColor}`, paddingLeft: 8,
                      }}>
                        {node.parentChoice} · {choiceText}
                      </div>
                    )}
                    {/* SCENE IMAGE */}
                    {node.image && (
                      <div style={{
                        width: "100%", aspectRatio: "16/9", borderRadius: 7, overflow: "hidden",
                        border: "1px solid rgba(165,90,255,0.2)", marginBottom: 8,
                      }}>
                        <SceneImage path={node.image} />
                      </div>
                    )}
                    {/* SCENE TEXT */}
                    <div style={{
                      background: isRoot ? "rgba(103,254,189,0.04)" : "rgba(55,2,90,0.18)",
                      border: `1px solid ${isRoot ? "rgba(144, 144, 192,0.15)" : "rgba(165,90,255,0.15)"}`,
                      borderRadius: 8, padding: "11px 14px", marginBottom: 4,
                    }}>
                      {node.prompt
                        ? <div style={{ color: "#c4b5fd", fontSize: 13, lineHeight: 1.8, fontFamily: "monospace", whiteSpace: "pre-wrap" }}>{node.prompt}</div>
                        : <div style={{ color: "#37025a", fontSize: 13, fontFamily: "monospace", fontStyle: "italic" }}>(no scene text)</div>
                      }
                    </div>
                    {/* METADATA ROW */}
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                      <span style={{ fontSize: 10, color: node.metadata?.tone ? "#9090C0" : "#37025a", fontFamily: "SpaceLetters, monospace", letterSpacing: 0.5 }}>
                        ◈ {node.metadata?.tone || "null"}
                      </span>
                      {node.metadata?.tags
                        ? node.metadata.tags.split(",").map((t) => t.trim()).filter(Boolean).map((tag) => (
                            <span key={tag} style={{
                              fontSize: 9, color: "#A55AFF88", border: "1px solid #37025a",
                              borderRadius: 4, padding: "1px 6px", fontFamily: "SpaceLetters, monospace",
                            }}>{tag}</span>
                          ))
                        : <span style={{ fontSize: 9, color: "#37025a", fontFamily: "SpaceLetters, monospace" }}>null</span>
                      }
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
          <div style={{ height: 24 }} />
        </div>
      </div>
    </div>
  )
}
function CharacterModal({ characters, onChange, onClose }) {
  const [selId, setSelId] = useState(characters.length ? characters[0].id : null)
  const sel = characters.find((c) => c.id === selId) ?? null
  const upd = (patch) => {
    onChange(characters.map((c) => c.id === selId ? { ...c, ...patch } : c))
  }
  const addChar = () => {
    const c = makeCharacter()
    onChange([...characters, c])
    setSelId(c.id)
  }
  const delChar = async (id) => {
    const char = characters.find((c) => c.id === id)
    if (char?.image) await deleteImageFromDisk(char.image)
    const next = characters.filter((c) => c.id !== id)
    onChange(next)
    if (selId === id) setSelId(next.length ? next[0].id : null)
  }
  const onImg = async (e) => {
    const f = e.target.files[0]
    if (!f || !sel) return
    e.target.value = ""
    try {
      if (sel.image) await deleteImageFromDisk(sel.image)
      const path = await saveImageToDisk(sel.id, f)
      upd({ image: path })
    } catch (err) {
      console.error("Failed to save character image:", err)
    }
  }
  const removeImg = async () => {
    if (!sel) return
    if (sel.image) await deleteImageFromDisk(sel.image)
    upd({ image: null })
  }
  const fieldStyle = { ...S.ta, height: 60, resize: "vertical" }
  const alignColor = {
    "Lawful Good": "#c4b5fd", "Neutral Good": "#c4b5fd", "Chaotic Good": "#c4b5fd",
    "Lawful Neutral": "#c4b5fd", "True Neutral": "#c4b5fd", "Chaotic Neutral": "#c4b5fd",
    "Lawful Evil": "#c4b5fd", "Neutral Evil": "#c4b5fd", "Chaotic Evil": "#c4b5fd",
  }
  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 500,
      background: "rgba(0,0,0,0.75)", display: "flex", alignItems: "center", justifyContent: "center",
    }} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div style={{
        width: 820, maxWidth: "95vw", height: "82vh", display: "flex",
        background: "rgba(8,0,20,0.99)", border: "1px solid #37025a",
        borderRadius: 12, overflow: "hidden", boxShadow: "0 0 60px rgba(165,90,255,0.25)",
      }}>
        {/* LEFT: CHARACTER LIST */}
        <div style={{
          width: 200, borderRight: "1px solid #1a0030", display: "flex",
          flexDirection: "column", flexShrink: 0,
        }}>
          <div style={{ padding: "14px 14px 10px", borderBottom: "1px solid #1a0030" }}>
            <span style={{ ...S.label, marginBottom: 0 }}>CHARACTERS</span>
          </div>
          <div style={{ flex: 1, overflowY: "auto", padding: 8, display: "flex", flexDirection: "column", gap: 4 }}>
            {characters.map((c) => (
              <div key={c.id} onClick={() => setSelId(c.id)} style={{
                display: "flex", alignItems: "center", gap: 8, padding: "8px 10px",
                borderRadius: 7, cursor: "pointer",
                background: selId === c.id ? "rgba(165,90,255,0.18)" : "transparent",
                border: selId === c.id ? "1px solid rgba(165,90,255,0.35)" : "1px solid transparent",
              }}>
                {c.image
                  ? <CharacterImage path={c.image} style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                  : <div style={{ width: 28, height: 28, borderRadius: "50%", background: "rgba(55,2,90,0.5)", border: "1px solid #37025a", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, color: "#9090C0" }}>?</div>
                }
                <span style={{ color: c.name ? "#c4b5fd" : "#9090C0", fontSize: 11, fontFamily: "SpaceLetters, monospace", letterSpacing: 0.5, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {c.name || "(unnamed)"}
                </span>
              </div>
            ))}
          </div>
          <div style={{ padding: 10, borderTop: "1px solid #1a0030" }}>
            <button onClick={addChar} style={{ ...S.btn("#06bc6dd4"), width: "100%", textAlign: "center" }} className="glow-sweep">+ New Character</button>
          </div>
        </div>
        {/* RIGHT: CHARACTER SHEET  */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          <div style={{ padding: "13px 18px", borderBottom: "1px solid #1a0030", display: "flex", alignItems: "center" }}>
            <span style={{ color: "#A55AFF", fontSize: 11, letterSpacing: 2, flex: 1, fontFamily: "SpaceLetters, monospace" }}>
              {sel ? "◈ CHARACTER SHEET" : "◉ CHARACTER ROSTER"}
            </span>
            {sel && (
              <button onClick={() => delChar(sel.id)}
                style={{ ...S.icon, width: "auto", padding: "0 10px", color: "#cc0000be", border: "1px solid #550015", marginRight: 8 }}
                title="Delete character" className="glow-sweep">DELETE</button>
            )}
            <button onClick={onClose} style={S.closeIcon} className="glow-sweep">✕</button>
          </div>
          {sel ? (
            <div style={{ flex: 1, overflowY: "auto", padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
              {/* TOP: IMAGE + NAME + ALIGNMENT */}
              <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
                <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 88, height: 88, borderRadius: 10, overflow: "hidden", border: "2px solid #37025a", background: "rgba(55,2,90,0.4)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {sel.image
                      ? <CharacterImage path={sel.image} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      : <span style={{ fontSize: 30, color: "#37025a" }}>?</span>
                    }
                  </div>
                  <label style={{ ...S.btn("#9090C0"), fontSize: 10, cursor: "pointer", textAlign: "center" }}>
                    {sel.image ? "Change" : "Upload"}
                    <input type="file" accept="image/*" onChange={onImg} style={{ display: "none" }} />
                  </label>
                  {sel.image && (
                    <button onClick={removeImg} style={{ ...S.btn("#cc0000be"), fontSize: 10, padding: "4px 10px" }} className="glow-sweep">Remove</button> // IMAGE FOR CHARACTER SHEET
                  )}
                </div>
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
                  <Field label="NAME">
                    <input value={sel.name} onChange={(e) => upd({ name: e.target.value })}
                      placeholder="Character name…" style={S.inp} />
                  </Field>
                  <Field label="ALIGNMENT">
                    <select value={sel.alignment} onChange={(e) => upd({ alignment: e.target.value })}
                      style={{ ...S.inp, color: alignColor[sel.alignment] || "#c4b5fd" }}>
                      {ALIGNMENTS.map((a) => (
                        <option key={a} value={a} style={{ background: "#0b001c", color: alignColor[a] || "#c4b5fd" }}>
                          {a || "— select alignment —"}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="SPECIES">
                    <input value={sel.species} onChange={(e) => upd({ species: e.target.value })}
                      placeholder="Human, Elf, Tiefling…" style={S.inp} />
                  </Field>
                  <Field label="CLASS">
                    <input value={sel.charClass ?? ""} onChange={(e) => upd({ charClass: e.target.value })}
                      placeholder="Fighter, Wizard, Rogue…" style={S.inp} />
                  </Field>
                </div>
              </div>
              {/* D&D STATS */}
              <div style={{ background: "rgba(55,2,90,0.12)", border: "1px solid #1a0030", borderRadius: 9, padding: "12px 14px" }}>
                <span style={{ ...S.label, marginBottom: 10, color: "#9090C0" }}>STATS</span>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 8, marginBottom: 12 }}>
                  {["STR","DEX","CON","INT","WIS","CHA"].map(sk => {
                    const val = sel.stats?.[sk] ?? 10
                    const mod = Math.floor((val - 10) / 2)
                    return (
                      <div key={sk} style={{ textAlign: "center" }}>
                        <div style={{ fontSize: 9, color: "#9090C0", fontFamily: "SpaceLetters, monospace", letterSpacing: 1, marginBottom: 3 }}>{sk}</div>
                        <input
                          type="number" min={1} max={30} value={val}
                          onChange={e => upd({ stats: { ...(sel.stats ?? {}), [sk]: Number(e.target.value) } })}
                          style={{ ...S.inp, padding: "4px 2px", textAlign: "center", fontSize: 12 }}
                        />
                        <div style={{ fontSize: 10, color: mod >= 0 ? "#06bc6dd4" : "#cc0000be", fontFamily: "SpaceLetters, monospace", marginTop: 3, fontWeight: "bold" }}>
                          {mod >= 0 ? `+${mod}` : `${mod}`}
                        </div>
                      </div>
                    )
                  })}
                </div>
                {/* HP row */}
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span style={{ ...S.label, marginBottom: 0, whiteSpace: "nowrap" }}>HP</span>
                    <input type="number" value={sel.hp ?? 20}
                      onChange={e => upd({ hp: Number(e.target.value) })}
                      style={{ ...S.inp, width: 55, textAlign: "center", padding: "4px" }} />
                    <span style={{ color: "#37025a", fontSize: 12, fontFamily: "SpaceLetters, monospace" }}>/</span>
                    <input type="number" value={sel.maxHp ?? 20}
                      onChange={e => upd({ maxHp: Number(e.target.value) })}
                      style={{ ...S.inp, width: 55, textAlign: "center", padding: "4px" }} />
                  </div>
                  {/* HP BAR */}
                  <div style={{ flex: 1, height: 5, borderRadius: 3, background: "#0d0020", overflow: "hidden" }}>
                    <div style={{
                      height: "100%",
                      width: `${Math.max(0, Math.min(100, ((sel.hp ?? 20) / (sel.maxHp ?? 20)) * 100))}%`,
                      background: (sel.hp ?? 20) / (sel.maxHp ?? 20) > 0.5 ? "#06bc6dd4"
                        : (sel.hp ?? 20) / (sel.maxHp ?? 20) > 0.25 ? "#fecd39af" : "#ff6200a8",
                      transition: "width 0.3s, background 0.3s",
                    }} />
                  </div>
                  <div>
                    <input value={sel.status ?? ""}
                      onChange={e => upd({ status: e.target.value })}
                      placeholder="Status effects…"
                      style={{ ...S.inp, width: 160, fontSize: 10 }} />
                  </div>
                </div>
              </div>
              {[
                ["SPECIAL SKILLS", "skills", "Combat, magic, stealth…"],
                ["EQUIPMENT", "equipment", "Weapons, armor, tools, and items carried…"],
                ["PERSONALITY TRAITS", "traits", "How they act, speak, carry themselves…"],
                ["BACKGROUND", "background", "History, origin, formative events…"],
                ["FLAWS", "flaws", "Vices, weaknesses, blind spots…"],
                ["MOTIVATIONS", "motivations", "What drives them, what they want…"],
              ].map(([label, key, placeholder]) => (
                <Field key={key} label={label}>
                  <textarea value={sel[key]} onChange={(e) => upd({ [key]: e.target.value })}
                    placeholder={placeholder} style={fieldStyle} />
                </Field>
              ))}
              <div style={{ height: 10 }} />
            </div>
          ) : (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#37025a", fontSize: 12, letterSpacing: 2, fontFamily: "SpaceLetters, monospace" }}>
              ADD A CHARACTER TO BEGIN
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
const S = {
  btn: (color) => ({
    padding: "7px 14px", background: "rgba(23,0,50,0.85)", border: `1px solid ${color}`,
    borderRadius: 6, color, fontSize: 11, fontFamily: "SpaceLetters, monospace", cursor: "pointer",
    letterSpacing: 1, whiteSpace: "nowrap",
  }),
  icon: {
    width: 30, height: 30, background: "rgba(23,0,50,0.85)", border: "1px solid #37025a",
    borderRadius: 6, color: "#9090C0", cursor: "pointer", fontSize: 15,
    display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "SpaceLetters, monospace",
  },
  closeIcon: {
      width: 30, height: 30,
      background: "rgba(23,0,50,0.85)",
      border: "1px solid #cc0000be",
      borderRadius: 6,
      color: "#cc0000be",
      cursor: "pointer",
      fontSize: 15,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontFamily: "SpaceLetters, monospace",
  },
  ta: {
    width: "100%", background: "rgba(55,2,90,0.25)", border: "1px solid rgba(165,90,255,0.3)",
    borderRadius: 6, color: "#c4b5fd", padding: "8px 10px", fontSize: 13,
    fontFamily: "monospace", resize: "vertical",
  },
  inp: {
    display: "block", width: "100%", background: "rgba(55,2,90,0.25)",
    border: "1px solid rgba(165,90,255,0.3)", borderRadius: 6, color: "#c4b5fd",
    padding: "7px 10px", fontSize: 13, fontFamily: "monospace",
  },
  label: { display: "block", color: "#7d7da5", fontSize: 10, letterSpacing: 2, marginBottom: 7, fontFamily: "SpaceLetters, monospace" },
}
const Field = ({ label, children }) => (
  <div>
    <span style={S.label}>{label}</span>
    {children}
  </div>
)
export default function BranchForge() {
  const [data, setData] = useState(makeInitial)
  const [fsReady, setFsReady] = useState(false)
  const [selectedId, setSelectedId] = useState(null)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [scale, setScale] = useState(1)
  const [drag, setDrag] = useState(null)
  const [mergeMode, setMergeMode] = useState(null) // { fromId, choice }
  const [showCharacters, setShowCharacters] = useState(false)
  const [showStory, setShowStory] = useState(false)
  const [showSimulator,    setShowSimulator]    = useState(false)
  const [showSessionForge, setShowSessionForge] = useState(false)
  const [showHelp,         setShowHelp]         = useState(false)
  const [savedAt, setSavedAt] = useState(null) // TIMESTAMP OF LAST SAVE
  const [showMenu, setShowMenu] = useState(false)
  const svgRef = useRef()
  const menuRef = useRef()
  const { nodes, rootId } = data
  const selected = selectedId ? nodes[selectedId] : null
  // LOAD FROM DISK ON MOUNT
  useEffect(() => {
    loadStoryFromDisk().then((loaded) => {
      if (loaded) setData(loaded)
      setFsReady(true)
    })
  }, [])
  useEffect(() => {
    if (svgRef.current) {
      const r = svgRef.current.getBoundingClientRect()
      setPan({ x: r.width / 2, y: r.height / 2 })
    }
  }, [])
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const onWheel = (e) => {
      e.preventDefault()
      setScale((s) => Math.min(Math.max(s * (e.deltaY < 0 ? 1.1 : 0.9), 0.15), 4))
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [])
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && mergeMode) setMergeMode(null)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [mergeMode])
  useEffect(() => {
    if (!showMenu) return
    const handler = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setShowMenu(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [showMenu])
  // AUTO-SAVE TO DISK (DEBOUNCED 800ms, ONLY AFTER INITIAL LOAD)
  useEffect(() => {
    if (!fsReady) return
    const timer = setTimeout(() => {
      saveStoryToDisk(data).then(() => setSavedAt(Date.now()))
    }, 800)
    return () => clearTimeout(timer)
  }, [data, fsReady])
  const pruneUnreachable = useCallback((currentData, removedLinkInfo = null) => {
    const reachable = getReachable(currentData.rootId, currentData.nodes)
    const newNodes = {}
    let anyDeleted = false
    for (const [id, node] of Object.entries(currentData.nodes)) {
      if (reachable.has(id)) {
        newNodes[id] = node
      } else {
        anyDeleted = true
      }
    }
    if (!anyDeleted) return currentData
    return { ...currentData, nodes: newNodes }
  }, [])
  const deleteNode = useCallback((id) => {
    if (id === rootId) return
    setData((d) => {
      const node = d.nodes[id]
      if (!node) return d
      const parentId = node.parentId
      const parentChoice = node.parentChoice
      let newNodes = { ...d.nodes }
      if (parentId && newNodes[parentId] && parentChoice) {
        newNodes[parentId] = {
          ...newNodes[parentId],
          childIds: { ...newNodes[parentId].childIds, [parentChoice]: null }
        }
      }
      const intermediateData = { ...d, nodes: newNodes }
      const pruned = pruneUnreachable(intermediateData)
      const prunedIds = Object.keys(d.nodes).filter((nid) => !pruned.nodes[nid])
      prunedIds.forEach((nid) => {
        if (d.nodes[nid]?.image) deleteImageFromDisk(d.nodes[nid].image)
      })
      if (selectedId && !pruned.nodes[selectedId]) setSelectedId(null)
      return pruned
    })
  }, [rootId, selectedId, pruneUnreachable])
  const mergeNode = useCallback((fromId, choice, targetId) => {
    if (fromId === targetId) {
      alert("Cannot merge a node to itself")
      return false
    }
    if (isDescendant(fromId, targetId, nodes)) {
      alert("That would create a cycle – merge only to non‑descendant nodes")
      return false
    }
    setData((d) => {
      const fromNode = d.nodes[fromId]
      if (!fromNode) return d
      const updatedFrom = {
        ...fromNode,
        childIds: { ...fromNode.childIds, [choice]: targetId }
      }
      return {
        ...d,
        nodes: { ...d.nodes, [fromId]: updatedFrom }
      }
    })
    return true
  }, [nodes])
  const edges = useMemo(() => {
    const inDegree = {}
    Object.values(nodes).forEach(node => {
      Object.values(node.childIds).forEach(cid => {
        if (cid) inDegree[cid] = (inDegree[cid] || 0) + 1
      })
    })
    return Object.values(nodes).flatMap((node) =>
      Object.entries(node.childIds)
        .filter(([, cid]) => cid && nodes[cid])
        .map(([choice, cid]) => ({
          from: node,
          to: nodes[cid],
          choice,
          isMerge: (inDegree[cid] || 0) > 1 
        }))
    )
  }, [nodes])
  const stars = useMemo(() => {
    const out = []
    for (let i = 0; i < 110; i++) {
      out.push(
        <circle key={i}
          cx={`${(i * 137.5) % 100}%`} cy={`${(i * 91.3) % 100}%`}
          r={i % 5 === 0 ? 1.3 : 0.7}
          fill={i % 7 === 0 ? "#A55AFF" : i % 11 === 0 ? "#67FEBD" : "#fff"}
          opacity={0.15 + (i % 5) * 0.08}
          style={{ pointerEvents: "none" }}
        />
      )
    }
    return out
  }, [])
  const onSvgDown = (e) => {
    if (mergeMode) {
      return
    }
    if (e.target === svgRef.current || e.target.dataset.bg) {
      setDrag({ type: "pan", sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y })
    }
  }
  const onNodeDown = (e, nodeId) => {
    e.stopPropagation()
    if (mergeMode) {
      const { fromId, choice } = mergeMode
      if (mergeNode(fromId, choice, nodeId)) {
        setMergeMode(null) 
      }
      return
    }
    setSelectedId(nodeId)
    const n = nodes[nodeId]
    setDrag({ type: "node", id: nodeId, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y })
  }
  const onMove = (e) => {
    if (!drag) return
    const dx = e.clientX - drag.sx
    const dy = e.clientY - drag.sy
    if (drag.type === "pan") {
      setPan({ x: drag.ox + dx, y: drag.oy + dy })
    } else {
      setData((d) => ({
        ...d,
        nodes: {
          ...d.nodes,
          [drag.id]: { ...d.nodes[drag.id], x: drag.ox + dx / scale, y: drag.oy + dy / scale },
        },
      }))
    }
  }
  const upd = (id, patch) =>
    setData((d) => ({ ...d, nodes: { ...d.nodes, [id]: { ...d.nodes[id], ...patch } } }))
  const updChoice = (id, ch, val) =>
    setData((d) => ({
      ...d,
      nodes: { ...d.nodes, [id]: { ...d.nodes[id], choices: { ...d.nodes[id].choices, [ch]: val } } },
    }))
  const updMeta = (id, key, val) =>
    setData((d) => ({
      ...d,
      nodes: { ...d.nodes, [id]: { ...d.nodes[id], metadata: { ...d.nodes[id].metadata, [key]: val } } },
    }))
  const addChild = (parentId, choice) => {
    const parent = nodes[parentId]
    const pos = childPos(parent, choice)
    const child = makeNode(parentId, choice, pos.x, pos.y)
    setData((d) => ({
      ...d,
      nodes: {
        ...d.nodes,
        [child.id]: child,
        [parentId]: { ...d.nodes[parentId], childIds: { ...d.nodes[parentId].childIds, [choice]: child.id } },
      },
    }))
    setSelectedId(child.id)
  }
  
  const exportData = async () => { // EXPORT: EMBED CHARACTER IMAGES AND SCENE IMAGES AS BASE64 FOR PORTABILITY
    try {
      const exportable = { ...data }
      if (exportable.characters?.length) {
        exportable.characters = await Promise.all(
          exportable.characters.map(async (c) => {
            if (c.image) {
              const b64 = await imagePathToBase64(c.image)
              return b64 ? { ...c, image: b64 } : c
            }
            return c
          })
        )
      }

      exportable.nodes = {} // EMBED SCENE IMAGES
      await Promise.all(
        Object.entries(data.nodes).map(async ([id, node]) => {
          if (node.image) {
            const b64 = await imagePathToBase64(node.image)
            exportable.nodes[id] = b64 ? { ...node, image: b64 } : node
          } else {
            exportable.nodes[id] = node
          }
        })
      )
      const blob = new Blob([JSON.stringify(exportable, null, 2)], { type: "application/json" })
      const a = Object.assign(document.createElement("a"), {
        href: URL.createObjectURL(blob), download: "branchforge-story.json",
      })
      a.click()
    } catch (err) {
      console.error("Export failed:", err)
      alert("Export failed: " + err.message)
    }
  }
  const importData = async (e) => {
    const f = e.target.files[0]
    if (!f) return
    e.target.value = ""
    try {
      const text = await f.text()
      const imported = JSON.parse(text)
      if (imported.characters?.length) {
        imported.characters = await Promise.all(
          imported.characters.map(async (c) => {
            if (c.image?.startsWith("data:")) {
              const path = await base64ToImageFile(c.id, c.image)
              return { ...c, image: path }
            }
            return c
          })
        )
      }
      if (imported.nodes) { // UNPACK SCENE IMAGES + SANITIZE LEGACY C/D KEYS
        await Promise.all(
          Object.entries(imported.nodes).map(async ([id, node]) => {
            if (node.image?.startsWith("data:")) {
              const path = await base64ToSceneImageFile(id, node.image)
              imported.nodes[id] = { ...node, image: path }
            }
            const n = imported.nodes[id]
            imported.nodes[id] = {
              ...n,
              choices:  { A: n.choices?.A ?? "", B: n.choices?.B ?? "" },
              childIds: { A: n.childIds?.A ?? null, B: n.childIds?.B ?? null },
              isFinal:  n.isFinal ?? false,
            }
          })
        )
      }
      setData(imported)
      setSelectedId(null)
    } catch (err) {
      alert("Invalid JSON file: " + (err.message || "parse error"))
    }
  }
  const nodeCount = Object.keys(nodes).length
  const ancestry = selected ? getAncestry(nodes, selected.id) : []
  const sceneImageUrl = useObjectUrl(selected?.image) // FOR RIGHT PANEL SCENE IMAGE PREVIEW

  // ==================== UPDATED HANDLER ====================
  const handleInjectNode = useCallback((sfNodes, anchorUpdate) => {
    setData(d => {
      const newNodes = { ...d.nodes }
      sfNodes.forEach(n => { newNodes[n.id] = n })
      if (anchorUpdate) {
        const { id, slot, choiceLabel } = anchorUpdate
        if (newNodes[id]) {
          newNodes[id] = {
            ...newNodes[id],
            childIds: { ...newNodes[id].childIds, [slot]: sfNodes[0].id },
            choices:  { ...newNodes[id].choices,  [slot]: choiceLabel },
          }
        }
      }
      return { ...d, nodes: newNodes }
    })
  }, [])

  return (
    <div style={{ display: "flex", height: "100vh", background: "#000", color: "#fff", overflow: "hidden", fontFamily: "SpaceLetters, monospace" }}>
      <svg
        ref={svgRef}
        style={{ flex: 1, display: "block", cursor: mergeMode ? "crosshair" : (drag?.type === "pan" ? "grabbing" : "grab") }}
        onMouseDown={onSvgDown}
        onMouseMove={onMove}
        onMouseUp={() => setDrag(null)}
        onMouseLeave={() => setDrag(null)}
      >
        <defs>
          <filter id="bf-glow">
            <feGaussianBlur stdDeviation="5" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <radialGradient id="bf-ng" cx="38%" cy="32%" r="65%">
            <stop offset="0%" stopColor="#3a006b" />
            <stop offset="100%" stopColor="#0b001c" />
          </radialGradient>
          <radialGradient id="bf-ng-sel" cx="38%" cy="32%" r="65%">
            <stop offset="0%" stopColor="#5600a8" />
            <stop offset="100%" stopColor="#170032" />
          </radialGradient>
          <radialGradient id="bf-ng-root" cx="38%" cy="32%" r="65%">
            <stop offset="0%" stopColor="#003a2a" />
            <stop offset="100%" stopColor="#001015" />
          </radialGradient>
          {/* PER NODE CLIP PATHS FOR SCENE IMAGES */}
          {Object.values(nodes).map((node) => node.image && (
            <clipPath key={`clip-${node.id}`} id={`clip-${node.id}`}>
              <circle r={NODE_R - 1.5} />
            </clipPath>
          ))}
        </defs>
        <rect width="100%" height="100%" fill="#000" data-bg="1" />
        {stars}
        <g transform={`translate(${pan.x} ${pan.y}) scale(${scale})`}>
          {edges.map(({ from, to, choice, isMerge }) => {
            const col = CHOICE_COLORS[choice]
            const mx = (from.x + to.x) / 2
            const my = (from.y + to.y) / 2
            return (
              <g key={`${from.id}-${choice}`}>
                <line x1={from.x} y1={from.y} x2={to.x} y2={to.y}
                  stroke={col} strokeWidth={isMerge ? 2.5 : 1.5}
                  opacity={isMerge ? 0.9 : 0.35}
                  strokeDasharray={isMerge ? "none" : "6 5"} />
                <circle cx={mx} cy={my} r={12} fill="#08001a" stroke={col} strokeWidth={1.2} />
                <text x={mx} y={my} textAnchor="middle" dominantBaseline="central"
                  fill={col} fontSize={10} fontWeight="bold"
                  style={{ userSelect: "none", pointerEvents: "none", fontFamily: "SpaceLetters, monospace" }}>
                  {choice}
                </text>
              </g>
            )
          })}
          {Object.values(nodes).map((node) => {
            const isSel = node.id === selectedId
            const isRoot = node.id === rootId
            const grad = isRoot ? "url(#bf-ng-root)" : isSel ? "url(#bf-ng-sel)" : "url(#bf-ng)"
            const stroke = isRoot ? "#58e84c71" : isSel ? "#a45aff79" : "#370058"
            return (
              <g key={node.id} transform={`translate(${node.x} ${node.y})`}
                onMouseDown={(e) => onNodeDown(e, node.id)}
                style={{ cursor: mergeMode ? "crosshair" : "pointer" }}>
                {isSel && (
                  <circle r={NODE_R + 12} fill="none" stroke="#667eea85" strokeWidth={1}
                    opacity={0.4} strokeDasharray="4 4" />
                )}
                {isRoot && (
                  <circle r={NODE_R + 7} fill="none" stroke="#830cde80" strokeWidth={0.8} opacity={0.3} />
                )}
                {node.isFinal && (
                  <circle r={NODE_R + 7} fill="none" stroke="#FFD70088" strokeWidth={1.5}
                    strokeDasharray="5 4" opacity={0.85} style={{ pointerEvents: "none" }} />
                )}
                <circle r={NODE_R} fill={grad} stroke={stroke} strokeWidth={isSel ? 2 : 1.5}
                  filter={isSel ? "url(#bf-glow)" : undefined} />
                {/* SCENE IMAGE — USING NODE COMPONENT */}
                {node.image && <NodeImage path={node.image} nodeId={node.id} nodeR={NODE_R} />}
                {node.isFinal ? (
                  /* FINAL NODE — SHOW ★ BADGE INSTEAD OF A/B DOTS */
                  <text textAnchor="middle" dominantBaseline="central"
                    y={NODE_R - 11} fontSize={13} fill="#FFD700"
                    style={{ pointerEvents: "none", userSelect: "none" }}>★</text>
                ) : (
                  Object.entries(CHOICE_COLORS).map(([ch, col], i) => {
                    const a = (i / 2) * Math.PI * 2 - Math.PI / 2
                    const hasChild = !!node.childIds[ch]
                    const hasText = !!node.choices[ch]
                    return (
                      <circle key={ch}
                        cx={Math.cos(a) * (NODE_R - 7)} cy={Math.sin(a) * (NODE_R - 7)}
                        r={5} fill={hasChild ? col : hasText ? col + "50" : "#1a0030"}
                        stroke={col} strokeWidth={0.8}
                        style={{ pointerEvents: "none" }} />
                    )
                  })
                )}
              </g>
            )
          })}
        </g>
      </svg>
      {/* TOOLBAR */}
      <div style={{
        position: "absolute", top: 0, left: 0, right: selected ? 390 : 0,
        padding: "12px 16px", background: "linear-gradient(to bottom, rgba(0,0,0,0.92), transparent)",
        display: "flex", alignItems: "center", gap: 10, zIndex: 100, pointerEvents: "none",
      }}>
        {/* BRANCHFORGE LOGO — MENU TRIGGER */}
        <div style={{ pointerEvents: "auto", position: "relative" }} ref={menuRef}>
          <div
            onClick={() => setShowMenu(m => !m)}
            style={{
              display: "flex", alignItems: "center", gap: "8px",
              color: "#A55AFF", fontSize: 18, fontWeight: "bold",
              letterSpacing: 3, padding: "7px 16px",
              background: "rgba(23,0,50,0.9)", border: "1px solid #37025a", borderRadius: 8,
              fontFamily: "SpaceLetters, monospace", cursor: "pointer", userSelect: "none", width: "280px",
            }}
          >
            <img src="/images/logo.png" alt="Brand Logo" style={{ height: "25px", width: "auto" }} />
            <span>BRANCHFORGE</span>
            <span style={{ fontSize: 18, color: "#9900ffb4", marginLeft: 2 }}>{showMenu ? "▲" : "▼"}</span>
          </div>

          {/* DROPDOWN */}
          {showMenu && (
            <div style={{
              position: "absolute", top: "calc(100% + 6px)", left: 0,
              background: "rgba(8,0,20,0.98)", border: "1px solid #37025a",
              borderRadius: 8, padding: 8,
              display: "flex", flexDirection: "column", gap: 5,
              width: 280, zIndex: 200,
              boxShadow: "0 8px 32px rgba(0,0,0,0.7), 0 0 24px rgba(165,90,255,0.1)",
            }}>
              <button onClick={() => { setShowCharacters(true); setShowMenu(false) }}
                style={{ ...S.btn("#A55AFF"), display: "flex", alignItems: "center", cursor: "pointer" }} className="glow-sweep">♜ CHARACTERS</button>
              <button onClick={() => { setShowSessionForge(true); setShowMenu(false) }}
                style={{ ...S.btn("#A55AFF"), display: "flex", alignItems: "center", cursor: "pointer" }} className="glow-sweep">⬡ CAMPAIGN MODE</button>
              {/*SPACER*/} <div style={{ height: 1, background: "#1a0030", margin: "3px 0" }} /> 
              {/*EXPORT*/} <button onClick={() => { exportData(); setShowMenu(false) }}
                style={{ ...S.btn("#A55AFF"), display: "flex", alignItems: "center", cursor: "pointer" }} className="glow-sweep">⇩ EXPORT JSON</button>
              {/*IMPORT*/} <label style={{ ...S.btn("#A55AFF"), display: "flex", alignItems: "center", cursor: "pointer" }}
                className="glow-sweep">⇧ IMPORT JSON<input type="file" accept=".json" onChange={(e) => { importData(e); setShowMenu(false) }} style={{ display: "none" }} /></label>
              {/*SPACER*/} <div style={{ height: 1, background: "#1a0030", margin: "3px 0" }} /> 
              {/*SIMULATOR*/} <button onClick={() => { setShowSimulator(true); setShowMenu(false) }} 
                style={{ ...S.btn("#A55AFF"), display: "flex", alignItems: "center", cursor: "pointer" }} className="glow-sweep">▶ SIMULATOR</button>
              {/*SPACER*/} <div style={{ height: 1, background: "#1a0030", margin: "3px 0" }} />
              {/*HELP*/} <button onClick={() => { setShowHelp(true); setShowMenu(false) }}
                style={{ ...S.btn("#A55AFF"), display: "flex", alignItems: "center", cursor: "pointer" }} className="glow-sweep">✦ HOW TO USE</button>
              {/*SPACER*/} <div style={{ height: 1, background: "#1a0030", margin: "3px 0" }} />
              {/*NEW STORY*/} <button onClick={() => {
                if (window.confirm("Delete this story and start fresh? This cannot be undone.")) {
                  const fresh = makeInitial()
                  setData(fresh)
                  setSelectedId(null)
                  setMergeMode(null)
                  saveStoryToDisk(fresh)
                  setShowMenu(false)
                }
              }} style={{ ...S.btn("#cc0000be"), display: "flex", alignItems: "center", cursor: "pointer" }} className="glow-sweep">✕ New Story</button>
            </div>
          )}
        </div>
        <div style={{ pointerEvents: "auto", marginLeft: "auto", display: "flex", alignItems: "center", gap: 12 }}>
          {savedAt && (
            <span style={{ color: "#9090C0", fontSize: 10, letterSpacing: 1, fontFamily: "SpaceLetters, monospace" }}>
              ● autosaved
            </span>
          )}
          <span style={{ color: "#4b0779", fontSize: 11, letterSpacing: 1, fontFamily: "SpaceLetters, monospace" }}>
            {nodeCount} {nodeCount === 1 ? "node" : "nodes"}
          </span>
        </div>
      </div>
      {/* ZOOM CONTROLS */}
      <div style={{ position: "absolute", bottom: 16, left: 16, display: "flex", flexDirection: "column", gap: 5, zIndex: 100 }}>
        {[
          ["+", () => setScale((s) => Math.min(s * 1.2, 4))],
          ["−", () => setScale((s) => Math.max(s * 0.8, 0.15))],
          ["⌂", () => {
            const el = svgRef.current
            if (el) { const r = el.getBoundingClientRect(); setPan({ x: r.width / 2, y: r.height / 2 }); setScale(1) }
          }],
        ].map(([lbl, fn]) => (
          <button key={lbl} onClick={fn} style={S.icon} className="glow-sweep">{lbl}</button>
        ))}
      </div>
      {/* MERGE MODE HINT */}
      {mergeMode && (
        <div style={{
          position: "absolute", bottom: 80, left: "50%", transform: "translateX(-50%)",
          background: "#A55AFF", color: "#000", padding: "6px 14px", borderRadius: 30,
          fontSize: 12, fontWeight: "bold", letterSpacing: 1, zIndex: 200,
          whiteSpace: "nowrap", pointerEvents: "none", boxShadow: "0 0 10px #A55AFF",
          fontFamily: "SpaceLetters, monospace",
        }}>
          🔗 MERGE MODE ACTIVE – click any node to link choice {mergeMode.choice} · ESC to cancel
        </div>
      )}
      {/* RIGHT PANEL */}
      {selected && (
        <div style={{
          width: 390, background: "rgba(8,0,20,0.98)", borderLeft: "1px solid #200040",
          display: "flex", flexDirection: "column", zIndex: 50,
        }}>
          <div style={{ padding: "13px 16px", borderBottom: "1px solid #1a0030", display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "#A55AFF", fontSize: 11, letterSpacing: 2, flex: 1, fontFamily: "SpaceLetters, monospace" }}>
              {selected.id === rootId ? "◉ ROOT NODE" : `◈ BRANCH · ${selected.parentChoice}`}
            </span>
            <button onClick={() => setShowStory(true)}
              style={{ ...S.btn("#8282b0"), fontSize: 11, padding: "4px 10px" }}
              title="View story path from this node to root"
              className="glow-sweep">✰ Story</button>
            {selected.id !== rootId && (
              <button onClick={() => deleteNode(selected.id)}
                style={{ ...S.icon, width: "auto", padding: "0 10px", color: "#cc0000be", border: "1px solid #550015", fontSize: 11 }}
                title="Delete node (preserves merged parents - cannot be undone)" className="glow-sweep">DELETE</button>
            )}
            <button onClick={() => setSelectedId(null)} style={S.closeIcon} className="glow-sweep">✕</button>
          </div>
          {ancestry.length > 1 && (
            <div style={{ padding: "7px 16px", borderBottom: "1px solid #1a0030", display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
              {ancestry.map((n, i) => (
                <span key={n.id} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  {i > 0 && <span style={{ color: "#37025a", fontSize: 10 }}>›</span>}
                  <span onClick={() => setSelectedId(n.id)} style={{
                    color: n.id === selectedId ? "#c4b5fd" : "#9090C0",
                    fontSize: 10, cursor: "pointer", letterSpacing: 1,
                    background: n.parentChoice ? CHOICE_COLORS[n.parentChoice] + "18" : "transparent",
                    padding: "1px 5px", borderRadius: 3,
                    fontFamily: "SpaceLetters, monospace",
                  }}>
                    {n.id === rootId ? "ROOT" : n.parentChoice}
                  </span>
                </span>
              ))}
            </div>
          )}
          <div style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 20 }}>
            {selected.id === rootId ? (
              <Field label="STORY PREMISE">
                <textarea value={data.premise ?? ""}
                  onChange={(e) => setData((d) => ({ ...d, premise: e.target.value }))}
                  placeholder="Set the stage — who, where, and what world is this…"
                  style={{ ...S.ta, height: 90 }} />
              </Field>
            ) : nodes[selected.parentId] && nodes[selected.parentId].choices[selected.parentChoice] ? (
              <Field label="BRANCHING CHOICE">
                <div style={{
                  background: "rgba(55,2,90,0.15)",
                  border: `1px solid ${CHOICE_COLORS[selected.parentChoice]}40`,
                  borderLeft: `3px solid ${CHOICE_COLORS[selected.parentChoice]}`,
                  borderRadius: 6,
                  color: `${CHOICE_COLORS[selected.parentChoice]}`,
                  padding: "8px 10px", fontSize: 12,
                  fontFamily: "monospace",
                  lineHeight: 1.6, fontStyle: "italic",
                }}>
                  {nodes[selected.parentId].choices[selected.parentChoice]}
                </div>
              </Field>
            ) : null}
            <Field label="SCENE">
              <textarea value={selected.prompt}
                onChange={(e) => upd(selected.id, { prompt: e.target.value })}
                placeholder="Describe the current reality state / scene…"
                style={{ ...S.ta, height: 115 }} />
            </Field>
            <Field label="SCENE IMAGE">
              {selected.image ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{
                    width: "100%", aspectRatio: "16/9", borderRadius: 8, overflow: "hidden",
                    border: "1px solid #37025a", background: "#000", position: "relative",
                  }}>
                    <img src={sceneImageUrl} alt="scene"
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <label style={{ ...S.btn("#9090C0"), fontSize: 10, cursor: "pointer", flex: 1, textAlign: "center" }} className="glow-sweep">
                      ↑ CHANGE
                      <input type="file" accept="image/*" style={{ display: "none" }} onChange={async (e) => {
                        const f = e.target.files[0]; e.target.value = ""
                        if (!f) return
                        if (selected.image) await deleteImageFromDisk(selected.image)
                        const path = await saveSceneImageToDisk(selected.id, f)
                        upd(selected.id, { image: path })
                      }} />
                    </label>
                    <button style={{ ...S.btn("#cc0000be"), fontSize: 10, flex: 1 }} className="glow-sweep"
                      onClick={async () => {
                        await deleteImageFromDisk(selected.image)
                        upd(selected.id, { image: null })
                      }}>✕ Remove Image</button>
                  </div>
                </div>
              ) : (
                <label style={{
                  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                  gap: 8, width: "100%", aspectRatio: "16/9", borderRadius: 8, cursor: "pointer",
                  border: "1.5px dashed #37025a", background: "rgba(55,2,90,0.08)",
                  transition: "border-color 0.2s, background 0.2s",
                }} className="glow-sweep">
                  <span style={{ fontSize: 22, opacity: 0.4 }}>🖼</span>
                  <span style={{ color: "#9090C0", fontSize: 11, fontFamily: "SpaceLetters, monospace", letterSpacing: 1 }}>Upload Scene Image</span>
                  <input type="file" accept="image/*" style={{ display: "none" }} onChange={async (e) => {
                    const f = e.target.files[0]; e.target.value = ""
                    if (!f) return
                    const path = await saveSceneImageToDisk(selected.id, f)
                    upd(selected.id, { image: path })
                  }} />
                </label>
              )}
            </Field>
            <Field label="PLAYER CHOICES">
              {/* FINAL SCENE TOGGLE */}
              <div
                onClick={() => upd(selected.id, { isFinal: !selected.isFinal })}
                style={{
                  display: "flex", alignItems: "center", gap: 10,
                  padding: "8px 12px", marginBottom: 12,
                  borderRadius: 8, cursor: "pointer",
                  background: selected.isFinal ? "rgba(255,215,0,0.08)" : "rgba(55,2,90,0.12)",
                  border: selected.isFinal ? "1px solid #FFD70060" : "1px solid #1a0030",
                  transition: "all 0.2s",
                }}>
                <div style={{
                  width: 32, height: 18, borderRadius: 9, position: "relative",
                  background: selected.isFinal ? "#FFD700" : "#200040",
                  border: selected.isFinal ? "1px solid #FFD700" : "1px solid #37025a",
                  transition: "background 0.2s",
                  flexShrink: 0,
                }}>
                  <div style={{
                    position: "absolute", top: 2,
                    left: selected.isFinal ? 14 : 2,
                    width: 12, height: 12, borderRadius: "50%",
                    background: selected.isFinal ? "#1a0030" : "#37025a",
                    transition: "left 0.2s",
                  }} />
                </div>
                <span style={{
                  fontSize: 10, letterSpacing: 1.5,
                  color: selected.isFinal ? "#FFD700" : "#9090C0",
                  fontFamily: "SpaceLetters, monospace",
                  transition: "color 0.2s",
                }}>
                  {selected.isFinal ? "★ FINAL SCENE" : "MARK AS FINAL SCENE"}
                </span>
              </div>

              {selected.isFinal ? (
                /* FINAL SCENE STATE — NO CHOICES */
                <div style={{
                  display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
                  padding: "14px 12px",
                  background: "rgba(255,215,0,0.04)",
                  border: "1px dashed #FFD70040",
                  borderRadius: 8,
                }}>
                  <span style={{ fontSize: 18, letterSpacing: 1 }}>★</span>
                  <span style={{
                    color: "#FFD70099", fontSize: 10, letterSpacing: 2.5,
                    fontFamily: "SpaceLetters, monospace", textAlign: "center",
                  }}>
                    This is an ending — no player choices will be shown.
                  </span>
                </div>
              ) : (
                /* NORMAL CHOICE EDITORS */
                ["A", "B"].map((ch) => {
                  const col = CHOICE_COLORS[ch]
                  const hasChild = !!selected.childIds[ch]
                  const hasText = !!selected.choices[ch]
                  return (
                    <div key={ch} style={{ display: "flex", gap: 6, marginBottom: 8, alignItems: "flex-start" }}>
                      <span style={{ color: col, fontWeight: "bold", fontSize: 11, minWidth: 16, paddingTop: 8, letterSpacing: 1, fontFamily: "SpaceLetters, monospace" }}>{ch}</span>
                      <textarea value={selected.choices[ch]}
                        onChange={(e) => updChoice(selected.id, ch, e.target.value)}
                        placeholder={`Choice ${ch}…`}
                        style={{ ...S.ta, height: 54, flex: 1, borderColor: col + "50", resize: "none" }} />
                      <div style={{ display: "flex", gap: 4, marginTop: 4 }}>
                        {hasText && !hasChild && (
                          <>
                            <button onClick={() => addChild(selected.id, ch)} title="Branch new node"
                              style={{ ...S.icon, color: col, border: `1px solid ${col}` }} className="glow-sweep">+</button>
                            <button onClick={() => setMergeMode({ fromId: selected.id, choice: ch })}
                              title="Merge to existing node (solid edge)"
                              style={{ ...S.icon, color: col, border: `1px solid ${col}` }} className="glow-sweep">⇢</button>
                          </>
                        )}
                        {hasChild && (
                          <button onClick={() => setSelectedId(selected.childIds[ch])} title="Go to child node"
                            style={{ ...S.icon, color: col, border: `1px solid ${col}` }} className="glow-sweep">→</button>
                        )}
                      </div>
                    </div>
                  )
                })
              )}
            </Field>
            <Field label="METADATA">
              <input value={selected.metadata.tone}
                onChange={(e) => updMeta(selected.id, "tone", e.target.value)}
                placeholder="Tone (tense, eerie, wry…)"
                style={{ ...S.inp, marginBottom: 8 }} />
              <input value={selected.metadata.tags}
                onChange={(e) => updMeta(selected.id, "tags", e.target.value)}
                placeholder="Tags (comma separated)"
                style={{ ...S.inp }} />
            </Field>
            <div style={{ height: 20 }} />
          </div>
        </div>
      )}
      {showCharacters && (
        <CharacterModal
          characters={data.characters ?? []}
          onChange={(chars) => setData((d) => ({ ...d, characters: chars }))}
          onClose={() => setShowCharacters(false)}
        />
      )}
      {showStory && selected && (
        <StoryModal
          startNodeId={selected.id}
          nodes={nodes}
          rootId={rootId}
          premise={data.premise ?? ""}
          onClose={() => setShowStory(false)}
        />
      )}
      {showSimulator && (
        <SimulatorModal
            startNodeId={rootId}
            nodes={nodes}
            rootId={rootId}
            premise={data.premise ?? ""}
            onClose={() => setShowSimulator(false)}
        />
      )}
      {showSessionForge && (
        <SessionForgeModal
          characters={data.characters ?? []}
          nodes={nodes}
          rootId={rootId}
          anchorNodeId={selectedId}
          anchorNodePrompt={selected?.prompt ?? ""}
          onContextChange={(val) => { if (selectedId) upd(selectedId, { prompt: val }) }}
          onInjectNode={handleInjectNode}
          onClose={() => setShowSessionForge(false)}
        />
      )}
      {showHelp && (
        <HelpModal onClose={() => setShowHelp(false)} />
      )}
      <style>{`
        @font-face {
          font-family: 'SpaceLetters';
          src: url('/assets/fonts/SpaceLetters.ttf') format('truetype');
          font-weight: normal;
          font-style: normal;
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        input, textarea, button { outline: none; }
        ::-webkit-scrollbar { width:8px; }
        ::-webkit-scrollbar-track { background: #080015; }
        ::-webkit-scrollbar-thumb { background: #43026e; border-radius: 3px; }
        ::-webkit-scrollbar-thumb:hover { background: #6602ad; }
        textarea { font-family: 'SpaceLetters', monospace; }
        button, input, select { font-family: 'SpaceLetters', monospace; }


        .glow-sweep {
            position: relative;
            overflow: hidden;
            background: rgba(255, 255, 255, 0.05);
            border: 1px solid #7b00ff75;
            padding: 0.4rem 1rem;
            border-radius: 10px;
            font-size: 1.1rem;
            transition: background 0.2s, border-color 0.2s;
            font-family: 'SpaceLetters';
            color: var(--BohrsBabyBlue);
            transition: border-color 0.2s, box-shadow 0.2s, color 0.2s, transform 0.15s;
            box-shadow: 0 0 18px rgba(140, 60, 255, 0.15);
            -webkit-tap-highlight-color: transparent;
            display: block;
        }

        .glow-sweep::before {
            content: '';
            position: absolute;
            top: 0; left: -100%;
            width: 50%; height: 100%;
            background: linear-gradient(120deg, transparent, rgba(255,255,255,0.25), transparent);
            transition: 0.2s;
        }

        .glow-sweep:hover::before,
        .glow-sweep:focus::before {
            left: 100%;
            }

        .glow-sweep:hover,
        .glow-sweep:focus {
            border-color: rgba(0, 221, 255, 0.32);
            box-shadow: 0 0 30px rgba(0, 200, 255, 0.1), 0 0 60px rgba(140, 60, 255, 0.15);
            outline: none;
            }

        input::placeholder,
          textarea::placeholder {
          color: #9090C0 !important;
          opacity: 0.8;
          font-family: monospace;
          }

      `}</style>
    </div>
  )
}