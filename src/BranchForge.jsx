import { useState, useRef, useCallback, useEffect, useMemo } from "react"

const CHOICE_COLORS = { A: "#67FEBD", B: "#A55AFF", C: "#dc4ce8", D: "#fecd39" }
const STORAGE_KEY = "branchforge_autosave"
const NODE_R = 54
const SPOKE = 280
let _uid = 1
const genId = () => `n${_uid++}_${Math.random().toString(36).slice(2, 6)}`
function makeNode(parentId = null, parentChoice = null, x = 0, y = 0) {
  return {
    id: genId(), prompt: "", parentId, parentChoice,
    choices: { A: "", B: "", C: "", D: "" },
    childIds: { A: null, B: null, C: null, D: null },
    metadata: { tone: "", tags: "" }, 
    x, y,
  }
}
function childPos(parent, choice) {
  const a = { A: -Math.PI / 2, B: 0, C: Math.PI / 2, D: Math.PI }[choice]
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
const ALIGNMENTS = [
  "", "Lawful Good", "Neutral Good", "Chaotic Good",
  "Lawful Neutral", "True Neutral", "Chaotic Neutral",
  "Lawful Evil", "Neutral Evil", "Chaotic Evil",
]
function makeCharacter() {
  return {
    id: genId(), name: "", alignment: "", species: "",
    skills: "", traits: "", background: "", flaws: "", motivations: "",
    image: null,
  }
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
  const delChar = (id) => {
    const next = characters.filter((c) => c.id !== id)
    onChange(next)
    if (selId === id) setSelId(next.length ? next[0].id : null)
  }
  const onImg = (e) => {
    const f = e.target.files[0]
    if (!f) return
    const r = new FileReader()
    r.onload = (ev) => upd({ image: ev.target.result })
    r.readAsDataURL(f)
    e.target.value = ""
  }
  const fieldStyle = { ...S.ta, height: 60, resize: "vertical" }
  const alignColor = {
    "Lawful Good": "#67FEBD", "Neutral Good": "#90fecc", "Chaotic Good": "#b0fedd",
    "Lawful Neutral": "#fecd39", "True Neutral": "#c4b5fd", "Chaotic Neutral": "#f0a0f0",
    "Lawful Evil": "#ff6060", "Neutral Evil": "#dc4ce8", "Chaotic Evil": "#A55AFF",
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
                  ? <img src={c.image} alt="" style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                  : <div style={{ width: 28, height: 28, borderRadius: "50%", background: "rgba(55,2,90,0.5)", border: "1px solid #37025a", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, color: "#555" }}>?</div>
                }
                <span style={{ color: c.name ? "#c4b5fd" : "#444", fontSize: 11, fontFamily: "SpaceLetters, monospace", letterSpacing: 0.5, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {c.name || "(unnamed)"}
                </span>
              </div>
            ))}
          </div>
          <div style={{ padding: 10, borderTop: "1px solid #1a0030" }}>
            <button onClick={addChar} style={{ ...S.btn("#67FEBD"), width: "100%", textAlign: "center" }} className="glow-sweep">+ New Character</button>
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
                style={{ ...S.icon, width: "auto", padding: "0 10px", color: "#cc0000", border: "1px solid #550015", marginRight: 8 }}
                title="Delete character" className="glow-sweep">DELETE</button>
            )}
            <button onClick={onClose} style={S.icon} className="glow-sweep">✕</button>
          </div>
          {sel ? (
            <div style={{ flex: 1, overflowY: "auto", padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
              {/* TOP: IMAGE + NAME + ALIGNMENT */}
              <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
                <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 88, height: 88, borderRadius: 10, overflow: "hidden", border: "2px solid #37025a", background: "rgba(55,2,90,0.4)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {sel.image
                      ? <img src={sel.image} alt="character" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      : <span style={{ fontSize: 30, color: "#37025a" }}>?</span>
                    }
                  </div>
                  <label style={{ ...S.btn("#A55AFF"), fontSize: 10, cursor: "pointer", textAlign: "center" }}>
                    {sel.image ? "Change" : "Upload"}
                    <input type="file" accept="image/*" onChange={onImg} style={{ display: "none" }} />
                  </label>
                  {sel.image && (
                    <button onClick={() => upd({ image: null })} style={{ ...S.btn("#dc4ce8"), fontSize: 10, padding: "4px 10px" }} className="glow-sweep">Remove</button>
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
                </div>
              </div>
              {/* REST OF SHEET */}
              {[
                ["SPECIAL SKILLS", "skills", "Combat, magic, stealth…"],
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
  ta: {
    width: "100%", background: "rgba(55,2,90,0.25)", border: "1px solid rgba(165,90,255,0.3)",
    borderRadius: 6, color: "#c4b5fd", padding: "8px 10px", fontSize: 12,
    fontFamily: "SpaceLetters, monospace", resize: "vertical",
  },
  inp: {
    display: "block", width: "100%", background: "rgba(55,2,90,0.25)",
    border: "1px solid rgba(165,90,255,0.3)", borderRadius: 6, color: "#c4b5fd",
    padding: "7px 10px", fontSize: 12, fontFamily: "SpaceLetters, monospace",
  },
  label: { display: "block", color: "#657383", fontSize: 10, letterSpacing: 2, marginBottom: 7, fontFamily: "SpaceLetters, monospace" },
}
const Field = ({ label, children }) => (
  <div>
    <span style={S.label}>{label}</span>
    {children}
  </div>
)
export default function BranchForge() {
  const [data, setData] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) return JSON.parse(saved)
    } catch {}
    return makeInitial()
  })
  const [selectedId, setSelectedId] = useState(null)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [scale, setScale] = useState(1)
  const [drag, setDrag] = useState(null)
  const [mergeMode, setMergeMode] = useState(null) // { fromId, choice }
  const [showCharacters, setShowCharacters] = useState(false)
  const [savedAt, setSavedAt] = useState(null) // TIMESTAMP OF LAST SAVE
  const svgRef = useRef()
  const { nodes, rootId } = data
  const selected = selectedId ? nodes[selectedId] : null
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
  // AUTO SAVE
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
      setSavedAt(Date.now())
    } catch {}
  }, [data])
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
  const exportData = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })
    const a = Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(blob), download: "branchforge-story.json",
    })
    a.click()
  }
  const importData = (e) => {
    const f = e.target.files[0]
    if (!f) return
    const r = new FileReader()
    r.onload = (ev) => {
      try { setData(JSON.parse(ev.target.result)); setSelectedId(null) }
      catch { alert("Invalid JSON file") }
    }
    r.readAsText(f)
    e.target.value = ""
  }
  const nodeCount = Object.keys(nodes).length
  const ancestry = selected ? getAncestry(nodes, selected.id) : []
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
            const stroke = isRoot ? "#67FEBD" : isSel ? "#A55AFF" : "#370058"
            return (
              <g key={node.id} transform={`translate(${node.x} ${node.y})`}
                onMouseDown={(e) => onNodeDown(e, node.id)}
                style={{ cursor: mergeMode ? "crosshair" : "pointer" }}>
                {isSel && (
                  <circle r={NODE_R + 12} fill="none" stroke="#A55AFF" strokeWidth={1}
                    opacity={0.4} strokeDasharray="4 4" />
                )}
                {isRoot && (
                  <circle r={NODE_R + 7} fill="none" stroke="#67FEBD" strokeWidth={0.8} opacity={0.3} />
                )}
                <circle r={NODE_R} fill={grad} stroke={stroke} strokeWidth={isSel ? 2 : 1.5}
                  filter={isSel ? "url(#bf-glow)" : undefined} />
                {Object.entries(CHOICE_COLORS).map(([ch, col], i) => {
                  const a = (i / 4) * Math.PI * 2 - Math.PI / 2
                  const hasChild = !!node.childIds[ch]
                  const hasText = !!node.choices[ch]
                  return (
                    <circle key={ch}
                      cx={Math.cos(a) * (NODE_R - 7)} cy={Math.sin(a) * (NODE_R - 7)}
                      r={5} fill={hasChild ? col : hasText ? col + "50" : "#1a0030"}
                      stroke={col} strokeWidth={0.8}
                      style={{ pointerEvents: "none" }} />
                  )
                })}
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
    <div style={{
        pointerEvents: "auto", display: "flex", alignItems: "center", gap: "8px",
        color: "#A55AFF", fontSize: 17, fontWeight: "bold",
        letterSpacing: 3, padding: "7px 16px",
        background: "rgba(23,0,50,0.9)", border: "1px solid #37025a", borderRadius: 8,
        fontFamily: "SpaceLetters, monospace",
        }}>
        <img src="/images/logo.png" alt="Brand Logo" style={{ height: "20px", width: "auto" }} />
        <span>BRANCHFORGE</span>
    </div>
        <div style={{ pointerEvents: "auto", display: "flex", gap: 6 }}>
          <button onClick={exportData} style={S.btn("#67FEBD")} className="glow-sweep">↓ Export</button>
          <label style={{ ...S.btn("#A55AFF"), display: "inline-flex", alignItems: "center" }} className="glow-sweep">
            ↑ Import<input type="file" accept=".json" onChange={importData} style={{ display: "none" }} />
          </label>
          <button onClick={() => setShowCharacters(true)} style={S.btn("#fecd39")} className="glow-sweep">⚔ Characters</button>
          <button onClick={() => {
            if (window.confirm("Delete this story and start fresh? This cannot be undone.")) {
              localStorage.removeItem(STORAGE_KEY)
              setData(makeInitial())
              setSelectedId(null)
              setMergeMode(null)
            }
          }} style={S.btn("#dc4ce8")} className="glow-sweep">✕ New Story</button>
        </div>
        <div style={{ pointerEvents: "auto", marginLeft: "auto", display: "flex", alignItems: "center", gap: 12 }}>
          {savedAt && (
            <span style={{ color: "#2a4a38", fontSize: 10, letterSpacing: 1, fontFamily: "SpaceLetters, monospace" }}>
              ● autosaved
            </span>
          )}
          <span style={{ color: "#37025a", fontSize: 11, letterSpacing: 1, fontFamily: "SpaceLetters, monospace" }}>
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
            {selected.id !== rootId && (
              <button onClick={() => deleteNode(selected.id)}
                style={{ ...S.icon, width: "auto", padding: "0 10px", color: "#cc0000", border: "1px solid #550015" }}
                title="Delete node (safe – preserves merged parents)" className="glow-sweep">DELETE</button>
            )}
            <button onClick={() => setSelectedId(null)} style={S.icon} className="glow-sweep">✕</button>
          </div>
          {ancestry.length > 1 && (
            <div style={{ padding: "7px 16px", borderBottom: "1px solid #1a0030", display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
              {ancestry.map((n, i) => (
                <span key={n.id} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  {i > 0 && <span style={{ color: "#37025a", fontSize: 10 }}>›</span>}
                  <span onClick={() => setSelectedId(n.id)} style={{
                    color: n.id === selectedId ? "#c4b5fd" : "#555",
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
                  color: `${CHOICE_COLORS[selected.parentChoice]}cc`,
                  padding: "8px 10px", fontSize: 12,
                  fontFamily: "SpaceLetters, monospace",
                  lineHeight: 1.6, fontStyle: "italic",
                }}>
                  {nodes[selected.parentId].choices[selected.parentChoice]}
                </div>
              </Field>
            ) : null}
            <Field label="SCENE PROMPT">
              <textarea value={selected.prompt}
                onChange={(e) => upd(selected.id, { prompt: e.target.value })}
                placeholder="Describe the current reality state / scene…"
                style={{ ...S.ta, height: 115 }} />
            </Field>
            <Field label="PLAYER CHOICES">
              {["A", "B", "C", "D"].map((ch) => {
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
              })}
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
      <style>{`
        @font-face {
          font-family: 'SpaceLetters';
          src: url('/assets/fonts/SpaceLetters.ttf') format('truetype');
          font-weight: normal;
          font-style: normal;
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        input, textarea, button { outline: none; }
        ::-webkit-scrollbar { width: 5px; }
        ::-webkit-scrollbar-track { background: #080015; }
        ::-webkit-scrollbar-thumb { background: #37025a; border-radius: 3px; }
        ::-webkit-scrollbar-thumb:hover { background: #5a009a; }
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


      `}</style>
    </div>
  )
}