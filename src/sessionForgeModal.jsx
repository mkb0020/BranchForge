import { useState, useRef, useEffect, useCallback } from "react"
import * as THREE from "three"
import * as CANNON from "cannon-es"
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js"

// ── CONSTANTS ─────────────────────────────────────────────────────────────────
const STAT_KEYS = ["STR", "DEX", "CON", "INT", "WIS", "CHA"]
const ACTION_TYPES = ["Attack", "Skill Check", "Saving Throw", "Ability Check", "Custom"]
const ROLE_CYCLE = ["protagonist", "antagonist", "bystander", "none"]
const ROLE_COLORS = {
  protagonist: "#67FEBD",
  antagonist:  "#c71585",
  bystander:   "#fecd39",
  none:        "#6305a1",
}
const ROLE_LABELS = {
  protagonist: "PROTO",
  antagonist:  "ANTAG",
  bystander:   "NPC",
  none:        "—",
}

function statMod(val) { return Math.floor((Number(val) - 10) / 2) }
function modStr(val) { const m = statMod(val); return m >= 0 ? `+${m}` : `${m}` }
function makeSessionStats() {
  return { STR: 10, DEX: 10, CON: 10, INT: 10, WIS: 10, CHA: 10, hp: 20, maxHp: 20, status: "" }
}
function resolveCheck({ roll, modifier, dc }) {
  const total = roll + modifier
  if (roll === 20) return { total, result: "critical_success" }
  if (roll === 1)  return { total, result: "critical_failure" }
  return { total, result: total >= dc ? "success" : "failure" }
}

// ── STYLE TOKENS ──────────────────────────────────────────────────────────────
const S = {
  btn: (color, active = true) => ({
    background: active ? `${color}14` : "rgba(55,2,90,0.1)",
    border: `1px solid ${active ? color + "60" : "#1a0030"}`,
    color: active ? color : "#6305a1",
    padding: "5px 13px", borderRadius: 7, cursor: active ? "pointer" : "not-allowed",
    fontSize: 10, letterSpacing: 1.5, fontFamily: "SpaceLetters, monospace",
    transition: "all 0.15s",
  }),
  inp: {
    display: "block", width: "100%", background: "rgba(55,2,90,0.25)",
    border: "1px solid rgba(165,90,255,0.3)", borderRadius: 6, color: "#c4b5fd",
    padding: "6px 9px", fontSize: 11, fontFamily: "SpaceLetters, monospace",
  },
  dropInp: {
    display: "block", width: "100%", background: "#1a0030", 
    border: "1px solid rgba(165,90,255,0.3)", borderRadius: 6,
    color: "#c4b5fd",   
    padding: "6px 9px", fontSize: 11, fontFamily: "SpaceLetters, monospace",
  },
  ta: {
    display: "block", width: "100%", background: "rgba(55,2,90,0.25)",
    border: "1px solid rgba(165,90,255,0.3)", borderRadius: 6, color: "#c4b5fd",
    padding: "6px 9px", fontSize: 11, fontFamily: "monospace", resize: "vertical",
  },
  label: {
    display: "block", color: "#9090C0", fontSize: 9,
    letterSpacing: 2, marginBottom: 5, fontFamily: "SpaceLetters, monospace",
  },
  sectionHead: {
    padding: "9px 12px", borderBottom: "1px solid #0d0020", flexShrink: 0,
    color: "#9090C0", fontSize: 9, letterSpacing: 2, fontFamily: "SpaceLetters, monospace",
    display: "flex", alignItems: "center", gap: 8,
  },
}

// ── D20 ROLLER ─────────────────────────────────────────────────────────────────
function D20Roller({ onRollComplete, disabled }) {
  const containerRef  = useRef(null)
  const rollFnRef     = useRef(null)
  const cbRef         = useRef(onRollComplete)
  cbRef.current = onRollComplete   // ALWAYS FRESH - NO STALE CLOSURES

  const [rolling,    setRolling]    = useState(false)
  const [lastResult, setLastResult] = useState(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let animId
    let isRollingLocal = false
    let localCalmTimer = 0
    const diceVertices = []
    const diceFaces = [
      [0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],
      [1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
      [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],
      [4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1],
    ]

    const scene = new THREE.Scene()

    const bgMat = new THREE.ShaderMaterial({
      vertexShader:   `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position,1.0); }`,
      fragmentShader: `varying vec2 vUv; void main(){ vec3 top=vec3(0.12,0.01,0.19); vec3 bot=vec3(0.02,0.0,0.07); gl_FragColor=vec4(mix(bot,top,vUv.y),1.0); }`,
      depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    })
    const bgPlane = new THREE.Mesh(new THREE.PlaneGeometry(2,2), bgMat)
    bgPlane.frustumCulled = false
    const bgScene = new THREE.Scene()
    const bgCamera = new THREE.Camera()
    bgScene.add(bgCamera, bgPlane)

    const starCount = 200
    const starPos = new Float32Array(starCount * 3)
    for (let i = 0; i < starCount; i++) {
      starPos[i*3]   = (Math.random()-0.5)*60
      starPos[i*3+1] = (Math.random()-0.5)*60
      starPos[i*3+2] = -12 - Math.random()*25
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos,3))
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color:0xffffff, size:0.22, transparent:true, opacity:0.55 })))

    scene.add(new THREE.AmbientLight(0xffffff, 0.6))
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.7)
    dirLight.position.set(5, 12, 5)
    scene.add(dirLight)

    const camera = new THREE.PerspectiveCamera(60, container.clientWidth/container.clientHeight, 0.1, 1000)
    camera.position.set(0, 6, 9)

    const renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true })
    renderer.setPixelRatio(window.devicePixelRatio)
    renderer.setSize(container.clientWidth, container.clientHeight)
    container.appendChild(renderer.domElement)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true

    const world = new CANNON.World()
    world.gravity.set(0,-9.82,0)
    world.broadphase = new CANNON.NaiveBroadphase()
    world.solver.iterations = 25

    const floorMat = new CANNON.Material("floor")
    const diceMat  = new CANNON.Material("dice")

    const floorBody = new CANNON.Body({ mass:0, material:floorMat })
    floorBody.addShape(new CANNON.Plane())
    floorBody.quaternion.setFromAxisAngle(new CANNON.Vec3(-1,0,0), Math.PI/2)
    world.addBody(floorBody)

    world.addContactMaterial(new CANNON.ContactMaterial(floorMat, diceMat, { friction:0.2, restitution:0.55 }))

    ;[[0,2,-8,8,2,0.1],[0,2,8,8,2,0.1],[-8,2,0,0.1,2,8],[8,2,0,0.1,2,8]].forEach(([x,y,z,hx,hy,hz]) => {
      world.addBody(new CANNON.Body({ mass:0, shape: new CANNON.Box(new CANNON.Vec3(hx,hy,hz)), position: new CANNON.Vec3(x,y,z) }))
    })

    const diceGeometry = new THREE.IcosahedronGeometry(1, 0)
    const posAttr = diceGeometry.attributes.position
    for (let i = 0; i < posAttr.count; i++) diceVertices.push(new CANNON.Vec3(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)))

    const diceBody = new CANNON.Body({ mass:0.5, material:diceMat, linearDamping:0.5, angularDamping:0.8 })
    diceBody.addShape(new CANNON.ConvexPolyhedron({ vertices: diceVertices, faces: diceFaces }))
    diceBody.position.set(0,1,0)
    world.addBody(diceBody)

    const diceMesh = new THREE.Mesh(
      diceGeometry,
      new THREE.MeshNormalMaterial({ flatShading:false, transparent:true, opacity:0.95 })
    )
    scene.add(diceMesh)

    function getResult() {
      diceMesh.updateMatrixWorld()
      const m = diceMesh.matrixWorld
      let lowest = Infinity, faceIdx = 0
      for (let f = 0; f < diceFaces.length; f++) {
        const verts  = diceFaces[f].map(i => new THREE.Vector3().fromBufferAttribute(posAttr, i))
        const center = verts.reduce((a,b) => a.clone().add(b)).multiplyScalar(1/3).applyMatrix4(m)
        if (center.y < lowest) { lowest = center.y; faceIdx = f }
      }
      return (faceIdx % 20) + 1
    }

    const clock = new THREE.Clock()

    function animate() {
      animId = requestAnimationFrame(animate)
      const delta = clock.getDelta()
      world.step(1/60, delta, 3)
      diceMesh.position.copy(diceBody.position)
      diceMesh.quaternion.copy(diceBody.quaternion)

      if (isRollingLocal) {
        const vel = diceBody.velocity.length()
        const ang = diceBody.angularVelocity.length()
        if (vel < 0.5 && ang < 0.5) {
          localCalmTimer += delta
          if (localCalmTimer > 1.5) {
            diceBody.velocity.scale(0.1, diceBody.velocity)
            diceBody.angularVelocity.scale(0.1, diceBody.angularVelocity)
            localCalmTimer = 0
          }
        } else { localCalmTimer = 0 }

        if (vel < 0.02 && ang < 0.02) {
          const result = getResult()
          isRollingLocal = false
          setRolling(false)
          setLastResult(result)
          cbRef.current?.(result)
        }
      }

      controls.update()
      renderer.autoClear = false
      renderer.clear()
      renderer.render(bgScene, bgCamera)
      renderer.render(scene, camera)
    }
    animate()

    rollFnRef.current = () => {
      if (isRollingLocal) return
      isRollingLocal = true
      localCalmTimer = 0
      setRolling(true)
      setLastResult(null)
      diceBody.position.set((Math.random()-0.5), 5, (Math.random()-0.5))
      diceBody.velocity.set((Math.random()-0.5)*12, 12+Math.random()*4, (Math.random()-0.5)*12)
      diceBody.angularVelocity.set((Math.random()-0.5)*90, (Math.random()-0.5)*90, (Math.random()-0.5)*90)
    }

    const onResize = () => {
      camera.aspect = container.clientWidth / container.clientHeight
      camera.updateProjectionMatrix()
      renderer.setSize(container.clientWidth, container.clientHeight)
    }
    window.addEventListener("resize", onResize)

    return () => {
      cancelAnimationFrame(animId)
      window.removeEventListener("resize", onResize)
      controls.dispose()
      renderer.dispose()
      if (container.contains(renderer.domElement)) container.removeChild(renderer.domElement)
      rollFnRef.current = null
    }
  }, []) 

  const doRoll = useCallback(() => {
    if (!disabled && !rolling) rollFnRef.current?.()
  }, [disabled, rolling])

  const numColor = lastResult === 20 ? "#fecd39" : lastResult === 1 ? "#dc4ce8" : "#67FEBD"

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
      <div ref={containerRef}
        onClick={doRoll}
        style={{
          width:"100%", height:190, borderRadius:10, overflow:"hidden",
          border:"1px solid #37025a", cursor: disabled ? "not-allowed" : "pointer",
          position:"relative",
        }}
      />
      <div style={{ display:"flex", gap:10, alignItems:"center", justifyContent:"center" }}>
        <button onClick={doRoll} disabled={disabled || rolling} className="glow-sweep"
          style={{ fontSize:11, padding:"5px 20px", cursor: disabled || rolling ? "not-allowed" : "pointer",
            color: disabled ? "#37025a" : "#c4b5fd", letterSpacing:1, opacity: disabled ? 0.4 : 1 }}>
          {rolling ? "ROLLING…" : "ROLL"}
        </button>
        <span style={{ fontSize:9, color:"#6305a1", fontFamily:"SpaceLetters, monospace", letterSpacing:1 }}>
          CLICK TO ROLL
        </span>

      </div>
    </div>
  )
}

// ── MAIN MODAL ────────────────────────────────────────────────────────────────
export default function SessionForgeModal({ characters, nodes, rootId, anchorNodeId, anchorNodePrompt = "", onContextChange, onClose, onInjectNode }) {
  const [sessionMeta, setSessionMeta] = useState({ campaign:"", scene:"", actionTaken:"", outcomeNarration:"" })
  const [roleMap,     setRoleMap]     = useState({})
  const [activeCharId,setActiveCharId]= useState(null)
  const [currentTurn, setCurrentTurn] = useState({ actionType:"Skill Check", stat:"STR", dc:12, roll:null, currentScene: anchorNodePrompt })
  const [resolution,  setResolution]  = useState(null)
  const [sessionLog,  setSessionLog]  = useState([])
  const [injectFlash, setInjectFlash] = useState(false)

 
  useEffect(() => {
    setCurrentTurn(t => {
      const next = anchorNodePrompt ?? ""
      return t.currentScene !== next ? { ...t, currentScene: next } : t
    })
  }, [anchorNodePrompt])

  const cycleRole = (charId) => {
    const cur  = roleMap[charId] ?? "none"
    const next = ROLE_CYCLE[(ROLE_CYCLE.indexOf(cur) + 1) % ROLE_CYCLE.length]
    setRoleMap(r => ({ ...r, [charId]: next }))
  }

  const activeChar  = characters.find(c => c.id === activeCharId) ?? null
  const activeStats = activeChar
    ? { ...(activeChar.stats ?? { STR:10, DEX:10, CON:10, INT:10, WIS:10, CHA:10 }), hp: activeChar.hp ?? 20, maxHp: activeChar.maxHp ?? 20, status: activeChar.status ?? "" }
    : null

  const handleRollComplete = useCallback((result) => {
    setCurrentTurn(t => {
      const mod = activeStats ? statMod(activeStats[t.stat]) : 0
      const res = resolveCheck({ roll:result, modifier:mod, dc:t.dc })
      setResolution({ roll:result, modifier:mod, dc:t.dc, ...res })
      return { ...t, roll:result }
    })
  }, [activeStats])

  const commitTurn = () => {
    if (!activeChar || currentTurn.roll === null) return
    const mod = statMod(activeChar.stats?.[currentTurn.stat] ?? 10)
    const res   = resolveCheck({ roll:currentTurn.roll, modifier:mod, dc:currentTurn.dc })
    const entry = {
      turnNumber:       sessionLog.length + 1,
      actor:            activeChar.name || "(unnamed)",
      role:             roleMap[activeCharId] ?? "none",
      actionType:       currentTurn.actionType,
      stat:             currentTurn.stat,
      roll:             currentTurn.roll,
      modifier:         mod,
      total:            res.total,
      dc:               currentTurn.dc,
      result:           res.result,
      currentScene:     currentTurn.currentScene,
      actionTaken:      sessionMeta.actionTaken,
      outcomeNarration: sessionMeta.outcomeNarration,
      timestamp:        new Date().toISOString(),
    }
    const nextScene = sessionMeta.outcomeNarration  // CARRY FORWARD
    setSessionLog(l => [...l, entry])
    setCurrentTurn(t => ({ ...t, roll:null, currentScene: nextScene }))
    setResolution(null)
    setSessionMeta(m => ({ ...m, actionTaken:"", outcomeNarration:"" }))
  }

  const resetTurn = () => { setCurrentTurn(t => ({ ...t, roll:null })); setResolution(null) }

  // EXPORT HELPERS
  const buildExportData = () => ({
    session: {
      campaign: sessionMeta.campaign,
      scene:    sessionMeta.scene,
      turns:    sessionLog,
    },
    characters: characters.map(c => ({
      id:     c.id,
      name:   c.name,
      role:   roleMap[c.id] ?? "none",
      stats:  c.stats ?? { STR:10, DEX:10, CON:10, INT:10, WIS:10, CHA:10 },
      hp:     c.hp ?? 20,
      maxHp:  c.maxHp ?? 20,
      status: c.status ?? "",
    })),
  })

  const downloadJSON = () => {
    const blob = new Blob([JSON.stringify(buildExportData(), null, 2)], { type:"application/json" })
    Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(blob),
      download: `session-${sessionMeta.campaign.replace(/\s+/g,"_") || Date.now()}.json`,
    }).click()
  }

  // ==================== UPDATED EXPORT FUNCTION ====================
  const exportToBranchForge = () => {
    if (sessionLog.length === 0) return
    const now = Date.now()
    const roleTagStr = Object.entries(roleMap).map(([,v])=>v).filter(v=>v!=="none").join(",")

    const sfNodes = sessionLog.map((t, i) => {
      const nodeId = `sf_${now}_t${i}_${Math.random().toString(36).slice(2,6)}`
      const prevOutcome = i > 0 ? sessionLog[i - 1].outcomeNarration : ""
      const nodePrompt  = prevOutcome || t.currentScene || ""
      const choiceA     = t.actionTaken || `${t.actor}: ${t.result.replace("_"," ").toUpperCase()} (${t.actionType})`
      const rollSummary = `${t.stat} DC${t.dc}: ${t.roll}+${t.modifier}=${t.total} → ${t.result.replace("_"," ").toUpperCase()}`

      return {
        id:           nodeId,
        prompt:       nodePrompt,
        parentId:     null,
        parentChoice: null,
        choices:      { A: choiceA, B: "" },
        childIds:     { A: null, B: null },
        metadata:     {
          tone: "",
          tags: "",
          roll: rollSummary,
        },
        image: null,
        x:     0,
        y:     0,
      }
    })

    const last = sessionLog[sessionLog.length - 1]
    if (last?.outcomeNarration) {
      sfNodes.push({
        id:           `sf_${now}_outcome_${Math.random().toString(36).slice(2,6)}`,
        prompt:       last.outcomeNarration,
        parentId:     null,
        parentChoice: null,
        choices:      { A: "", B: "" },
        childIds:     { A: null, B: null },
        metadata:     { tone: "", tags: "", roll: "" },
        image: null,
        x: 0,
        y: 0,
      })
    }

    for (let i = 0; i < sfNodes.length - 1; i++) { // CHAIN NODES
      sfNodes[i].childIds.A      = sfNodes[i + 1].id
      sfNodes[i + 1].parentId    = sfNodes[i].id
      sfNodes[i + 1].parentChoice = "A"
    }

    const anchorNode = (anchorNodeId ? nodes?.[anchorNodeId] : null) ?? nodes?.[rootId] // POSITION AS VERTICAL CASCADE OFFSET FROM ANCHOR
    const baseX = (anchorNode?.x ?? 0) + 440
    const baseY = (anchorNode?.y ?? 0) - ((sfNodes.length - 1) * 200) / 2
    sfNodes.forEach((n, i) => {
      n.x = baseX + (Math.random() - 0.5) * 30
      n.y = baseY + i * 200
    })

    let anchorUpdate = null // LINK FIRST SF NODE TO ACTIVE BF NODE
    if (anchorNodeId && nodes?.[anchorNodeId]) {
      const anchor = nodes[anchorNodeId]
      const slot = ["A","B"].find(ch => !anchor.childIds[ch])
      if (slot) {
        sfNodes[0].parentId     = anchorNodeId
        sfNodes[0].parentChoice = slot
        anchorUpdate = {
          id:          anchorNodeId,
          slot,
          choiceLabel: `⚔ ${sessionMeta.campaign || sessionMeta.scene || "Session Forge"}`,
        }
      }
    }

    downloadJSON()
    onInjectNode?.(sfNodes, anchorUpdate)
    setInjectFlash(true)
    setTimeout(() => setInjectFlash(false), 2800)
  }

  const resultColor = resolution
    ? { critical_success:"#58e84c", success:"#67FEBD", critical_failure:"#cc0000", failure:"#c71585" }[resolution.result] ?? "#c4b5fd"
    : "#1a0030"

  const canCommit = !!activeChar && currentTurn.roll !== null

  return (
    <div
      style={{ position:"fixed", inset:0, zIndex:700, background:"rgba(0,0,0,0.88)", display:"flex", alignItems:"center", justifyContent:"center" }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div style={{
        width:1120, maxWidth:"98vw", height:"93vh",
        background:"rgba(6,0,16,0.99)", border:"1px solid #37025a",
        borderRadius:14, overflow:"hidden", display:"flex", flexDirection:"column",
        boxShadow:"0 0 80px rgba(103,254,189,0.07), 0 0 40px rgba(165,90,255,0.18)",
      }}>
        {/* ── HEADER ─────────────────────────────────────────────────────── */}
        <div style={{ padding:"11px 18px", borderBottom:"1px solid #1a0030", display:"flex", alignItems:"center", gap:10, flexShrink:0 }}>
          <span style={{ color:"#A55AFF", fontSize:16, lineHeight:1 }}>⚔</span>
          <span style={{ color:"#A55AFF", fontSize:11, letterSpacing:3, fontFamily:"SpaceLetters, monospace" }}>CAMPAIGN MODE</span>
          <div style={{ flex:1 }} />
          <input value={sessionMeta.campaign}
            onChange={e => setSessionMeta(m=>({...m,campaign:e.target.value}))}
            placeholder="Campaign name…"
            style={{ ...S.inp, width:175 }} />
          <input value={sessionMeta.scene}
            onChange={e => setSessionMeta(m=>({...m,scene:e.target.value}))}
            placeholder="Scene / context…"
            style={{ ...S.inp, width:175 }} />
          <button onClick={onClose} style={{ ...S.btn("#cc0000be"), padding:"4px 10px", border:"1px solid #cc0000be" }} className="glow-sweep">✕</button>
        </div>

        {/* ── BODY ───────────────────────────────────────────────────────── */}
        <div style={{ flex:1, display:"flex", overflow:"hidden", minHeight:0 }}>

          {/* ── LEFT: CHARACTER ROSTER ─────────────────────────────────── */}
          <div style={{ width:215, borderRight:"1px solid #1a0030", display:"flex", flexDirection:"column", overflow:"hidden" }}>
            <div style={S.sectionHead}>
              ROSTER
              <span style={{ marginLeft:"auto", color:"#6305a1" }}>{characters.length} chars</span>
            </div>

            <div style={{ flex:1, overflowY:"auto", padding:"8px 8px 0" }}>
              {characters.length === 0 ? (
                <div style={{ color:"#6305a1", fontSize:10, fontFamily:"SpaceLetters, monospace", textAlign:"center", padding:"20px 8px", letterSpacing:1, lineHeight:1.8 }}>
                  No characters yet.<br/>Add them via ⚔ Characters.
                </div>
              ) : characters.map(c => {
                const role      = roleMap[c.id] ?? "none"
                const roleColor = ROLE_COLORS[role]
                const isActive  = c.id === activeCharId
                const stats     = c.stats ?? { STR:10, DEX:10, CON:10, INT:10, WIS:10, CHA:10 }

                return (
                  <div key={c.id} onClick={() => setActiveCharId(c.id)} style={{
                    borderRadius:8, padding:"8px 9px", marginBottom:6, cursor:"pointer",
                    background: isActive ? "rgba(165,90,255,0.1)" : "rgba(55,2,90,0.08)",
                    border:`1px solid ${isActive ? "#A55AFF" : "#1a0030"}`,
                    transition:"all 0.15s",
                  }}>
                    {/* NAME + ROLE BADGE */}
                    <div style={{ display:"flex", alignItems:"center", gap:5, marginBottom:5 }}>
                      <span style={{ color: isActive ? "#c4b5fd" : "#9090C0", fontSize:11, fontFamily:"SpaceLetters, monospace", flex:1, fontWeight: isActive ? "bold" : "normal" }}>
                        {c.name || "(unnamed)"}
                      </span>
                      <button onClick={e => { e.stopPropagation(); cycleRole(c.id) }}
                        style={{ fontSize:8, padding:"2px 5px", borderRadius:4, cursor:"pointer",
                          background:`${roleColor}18`, border:`1px solid ${roleColor}55`,
                          color:roleColor, fontFamily:"SpaceLetters, monospace", letterSpacing:0.5 }}>
                        {ROLE_LABELS[role]}
                      </button>
                    </div>
                    {/* MINI STATS GRID */}
                    <div style={{ display:"grid", gridTemplateColumns:"repeat(6,1fr)", gap:2 }}>
                      {STAT_KEYS.map(sk => (
                        <div key={sk} style={{ textAlign:"center" }}>
                          <div style={{ fontSize:7, color:"#8a08e0", fontFamily:"SpaceLetters, monospace" }}>{sk}</div>
                          <div style={{ fontSize:9, color:"#c4b5fd", fontFamily:"SpaceLetters, monospace" }}>{stats[sk]}</div>
                        </div>
                      ))}
                    </div>
                    {/* HP MINI BAR */}
                    {(stats.hp < stats.maxHp) && (
                      <div style={{ height:3, borderRadius:2, background:"#1a0030", overflow:"hidden", marginTop:5 }}>
                        <div style={{ height:"100%", width:`${Math.max(0,Math.min(100,(stats.hp/stats.maxHp)*100))}%`,
                          background: stats.hp/stats.maxHp > 0.5 ? "#67FEBD" : stats.hp/stats.maxHp > 0.25 ? "#fecd39" : "#dc4ce8" }} />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* ── CENTER: PLAY AREA ────────────────────────────────────────── */}
          <div style={{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden", minWidth:0 }}>

            {/* D20 + RESOLUTION ROW */}
            <div style={{ display:"flex", gap:0, borderBottom:"1px solid #0d0020", flexShrink:0 }}>
              {/* D20 */}
              <div style={{ flex:1, padding:"12px 16px 10px" }}>
                <span style={S.label}>DICE ROLLER {!activeChar && "· select a character first"}</span>
                <D20Roller onRollComplete={handleRollComplete} disabled={!activeChar} />
              </div>

              {/* RESOLUTION PANEL  */}
              <div style={{ width:175, padding:"12px 14px", borderLeft:"1px solid #0d0020", display:"flex", flexDirection:"column", gap:8, flexShrink:0 }}>
                <span style={S.label}>RESOLUTION</span>
                {[
                  ["ROLL",  resolution?.roll ?? (currentTurn.roll ?? "—"), "#00ffff"],
                  ["MOD",   activeStats && currentTurn.stat ? modStr(activeStats[currentTurn.stat]) : "—", "#A55AFF"],
                  ["TOTAL", resolution?.total ?? "—", "#67FEBD"],
                  ["DC",    currentTurn.dc, "#9090C0"],
                ].map(([lbl, val, col]) => (
                  <div key={lbl}>
                    <div style={{ ...S.label, marginBottom:2 }}>{lbl}</div>
                    <div style={{ fontSize:20, color:col, fontFamily:"SpaceLetters, monospace", fontWeight:"bold",
                      textShadow: resolution ? `0 0 12px ${col}70` : "none" }}>
                      {val}
                    </div>
                  </div>
                ))}
                {resolution && (
                  <div style={{
                    padding:"7px 8px", borderRadius:7, textAlign:"center", marginTop:4,
                    background:`${resultColor}18`, border:`1px solid ${resultColor}55`,
                    color:resultColor, fontSize:10, fontFamily:"SpaceLetters, monospace",
                    letterSpacing:2, fontWeight:"bold", textShadow:`0 0 14px ${resultColor}`,
                  }}>
                    {resolution.result.replace(/_/g," ").toUpperCase()}
                  </div>
                )}
              </div>
            </div>

            {/* TURN INPUT */}
            <div style={{ padding:"12px 16px", borderBottom:"1px solid #0d0020", flexShrink:0 }}>
              <div style={{ display:"flex", gap:8, marginBottom:8 }}>
                <div style={{ flex:1 }}>
                  <span style={S.label}>ACTIVE CHARACTER</span>
                  <select value={activeCharId ?? ""}
                    onChange={e => setActiveCharId(e.target.value || null)}
                    style={{ ...S.dropInp }}>
                    <option value="">— select —</option>
                    {characters.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name || "(unnamed)"} [{ROLE_LABELS[roleMap[c.id] ?? "none"]}]
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ flex:1 }}>
                  <span style={S.label}>ACTION TYPE</span>
                  <select value={currentTurn.actionType}
                    onChange={e => setCurrentTurn(t => ({ ...t, actionType:e.target.value }))}
                    style={{ ...S.dropInp }}>
                    {ACTION_TYPES.map(a => <option key={a}>{a}</option>)}
                  </select>
                </div>
                <div style={{ width:88 }}>
                  <span style={S.label}>STAT</span>
                  <select value={currentTurn.stat}
                    onChange={e => setCurrentTurn(t => ({ ...t, stat:e.target.value }))}
                    style={{ ...S.dropInp }}>
                    {STAT_KEYS.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div style={{ width:66 }}>
                  <span style={S.label}>DC</span>
                  <input type="number" min={1} max={30} value={currentTurn.dc}
                    onChange={e => setCurrentTurn(t => ({ ...t, dc:Number(e.target.value) }))}
                    style={{ ...S.inp, textAlign:"center" }} />
                </div>
              </div>

              {/* ROW 2: CURRENT SCENE (SYNCED TO BF ANCHOR NODE) */}
              <div style={{ marginBottom:8 }}>
                <span style={S.label}>◊ CURRENT SCENE </span>
                <textarea value={currentTurn.currentScene}
                  onChange={e => {
                    const val = e.target.value
                    setCurrentTurn(t => ({ ...t, currentScene: val }))
                    onContextChange?.(val)
                  }}
                  placeholder="Current scene — this syncs with the selected BranchForge node"
                  style={{ ...S.ta, height:52 }} />
              </div>

              {/* ROW 3: ACTION TAKEN + OUTCOME NARRATION side by side */}
              <div style={{ display:"flex", gap:8 }}>
                <div style={{ flex:1 }}>
                  <span style={S.label}>◊ ACTION TAKEN </span>
                  <textarea value={sessionMeta.actionTaken}
                    onChange={e => setSessionMeta(m => ({ ...m, actionTaken:e.target.value }))}
                    placeholder="Action — including the stat to roll…"
                    style={{ ...S.ta, height:52 }} />
                </div>
                <div style={{ flex:1 }}>
                  <span style={S.label}>◊ OUTCOME </span>
                  <textarea value={sessionMeta.outcomeNarration}
                    onChange={e => setSessionMeta(m => ({ ...m, outcomeNarration:e.target.value }))}
                    placeholder="Roll outcome  — auto-carries to next turn's Current Scene on commit…"
                    style={{ ...S.ta, height:52 }} />
                </div>
              </div>
            </div>

            {/* ACTION BUTTONS */}
            <div style={{ padding:"10px 16px", display:"flex", gap:8, alignItems:"center", flexShrink:0, borderBottom:"1px solid #0d0020" }}>
              <button onClick={commitTurn} disabled={!canCommit} className="glow-sweep"
                style={{ ...S.btn(canCommit ? "#67FEBD" : "#6305a1", canCommit), fontSize:11, padding:"7px 20px" }}>
                ✓ COMMIT TURN
              </button>
              <button onClick={resetTurn} className="glow-sweep"
                style={{ ...S.btn("#A55AFF"), fontSize:11, padding:"7px 14px" }}>
                ↺ RESET TURN
              </button>
              <div style={{ flex:1 }} />
              <button onClick={downloadJSON} className="glow-sweep"
                style={{ ...S.btn("#9090C0"), fontSize:10, padding:"6px 14px" }}>
                ↓ EXPORT JSON
              </button>
              <button onClick={exportToBranchForge} className="glow-sweep"
                style={{ ...S.btn(injectFlash ? "#67FEBD" : "#00FFFF"), fontSize:10, padding:"6px 14px",
                  boxShadow: injectFlash ? "0 0 16px #67FEBD50" : undefined }}>
                {injectFlash ? "✓ INJECTED INTO GRAPH!" : "⇢ EXPORT TO BRANCHFORGE"}
              </button>
            </div>
          </div>

          {/* ── RIGHT: TURN LOG ──────────────────────────────────────────── */}
          <div style={{ width:272, borderLeft:"1px solid #1a0030", display:"flex", flexDirection:"column", overflow:"hidden" }}>
            <div style={{ ...S.sectionHead }}>
              SESSION LOG
              <span style={{ marginLeft:"auto", color:"#6305a1" }}>{sessionLog.length} turns</span>
            </div>
            <div style={{ flex:1, overflowY:"auto", padding:"8px 10px", display:"flex", flexDirection:"column", gap:6 }}>
              {sessionLog.length === 0 && (
                <div style={{ color:"#6305a1", fontSize:10, fontFamily:"SpaceLetters, monospace", textAlign:"center", marginTop:28, letterSpacing:1, lineHeight:1.8 }}>
                  No turns logged yet.<br/>Select a character, roll, and commit.
                </div>
              )}
              {[...sessionLog].reverse().map(entry => {
                const rCol = { critical_success:"#58e84c", success:"#67FEBD", critical_failure:"#cc0000", failure:"#c71585" }[entry.result] ?? "#c4b5fd"
                const roleColor = ROLE_COLORS[entry.role] ?? "#9090C0"
                return (
                  <div key={entry.timestamp} style={{
                    borderRadius:7, padding:"8px 10px",
                    background:"rgba(55,2,90,0.1)", border:"1px solid #1a0030",
                    borderLeft:`3px solid ${rCol}`,
                  }}>
                    <div style={{ display:"flex", alignItems:"center", gap:5, marginBottom:3 }}>
                      <span style={{ fontSize:8, color:"#6305a1", fontFamily:"SpaceLetters, monospace" }}>T{entry.turnNumber}</span>
                      <span style={{ fontSize:10, color:roleColor, fontFamily:"SpaceLetters, monospace", fontWeight:"bold", flex:1, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
                        {entry.actor}
                      </span>
                      <span style={{ fontSize:8, color:rCol, fontFamily:"SpaceLetters, monospace", letterSpacing:0.8, flexShrink:0 }}>
                        {entry.result.replace(/_/g," ").toUpperCase()}
                      </span>
                    </div>
                    <div style={{ fontSize:9, color:"#9090C0", fontFamily:"SpaceLetters, monospace", marginBottom:3 }}>
                      {entry.actionType} · {entry.stat} · DC{entry.dc}
                    </div>
                    <div style={{ fontSize:12, color:"#c4b5fd", fontFamily:"SpaceLetters, monospace" }}>
                      {entry.roll}{entry.modifier >= 0 ? "+" : ""}{entry.modifier}
                      {" = "}
                      <span style={{ color:rCol, fontWeight:"bold" }}>{entry.total}</span>
                    </div>
                    {entry.actionTaken && (
                      <div style={{ fontSize:9, color:"#A55AFF", fontFamily:"SpaceLetters, monospace", marginTop:4, fontStyle:"italic", borderTop:"1px solid #1a0030", paddingTop:3 }}>
                        ▶ {entry.actionTaken.slice(0,90)}{entry.actionTaken.length > 90 ? "…" : ""}
                      </div>
                    )}
                    {entry.outcomeNarration && (
                      <div style={{ fontSize:9, color:"#67FEBD80", fontFamily:"SpaceLetters, monospace", marginTop:3 }}>
                        ✦ {entry.outcomeNarration.slice(0,90)}{entry.outcomeNarration.length > 90 ? "…" : ""}
                      </div>
                    )}
                  </div>
                )
              })}
              <div style={{ height:8 }} />
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes pulse {
          0%   { transform: scale(1.4); opacity:0.5; }
          100% { transform: scale(1);   opacity:1;   }
        }

        input::placeholder,
          textarea::placeholder {
          color: #9090C0 !important;
          opacity: 0.8;
          font-family: monospace;
          }

        .forge-select option {
          background: #1a0030;   
          color: #c4b5fd;        
        }
        .forge-select option:checked {
          background: #2d0a5c;   
        }
      `}</style>
    </div>
  )
}